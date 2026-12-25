import "server-only";

import type { AlertSeverity, Prisma } from "@prisma/client";
import {
  hasOperationalGpsAuthority,
  hasTransportDispatchAuthority,
  PERMISSIONS,
  resolveAuthorizationContextForUser,
} from "@/lib/rbac";
import { getEligibleApproverIdsForStage } from "./eligibility";

export interface CreateIdempotentAlertInput {
  tx: Prisma.TransactionClient;
  organizationId: string;
  recipientUserId?: string | null;
  vehicleId?: string | null;
  geofenceId?: string | null;
  alertType: string;
  severity?: AlertSeverity;
  title: string;
  message: string;
  entityType: string;
  entityId: string;
  actionUrl: string;
  idempotencyKey: string;
  occurredAt?: Date;
}

export async function createIdempotentAlert(input: CreateIdempotentAlertInput) {
  const {
    tx,
    organizationId,
    recipientUserId = null,
    vehicleId = null,
    geofenceId = null,
    alertType,
    severity = "INFO",
    title,
    message,
    entityType,
    entityId,
    actionUrl,
    idempotencyKey,
    occurredAt = new Date(),
  } = input;

  await tx.alert.createMany({
    data: [
      {
        organizationId,
        recipientUserId,
        vehicleId,
        geofenceId,
        alertType,
        severity,
        title: title.slice(0, 200),
        message,
        entityType,
        entityId,
        actionUrl,
        idempotencyKey: idempotencyKey.slice(0, 255),
        status: "OPEN",
        occurredAt,
      },
    ],
    skipDuplicates: true,
  });
}

export async function getEligibleGpsAlertRecipientUserIds(
  tx: Prisma.TransactionClient,
  organizationId: string,
): Promise<string[]> {
  const candidates = await tx.userRoleAssignment.findMany({
    where: {
      organizationId,
      status: "ACTIVE",
      role: {
        status: "ACTIVE",
        deletedAt: null,
        OR: [
          { roleType: "CUSTOM" },
          { slug: { in: ["transport-manager", "vice-transport-manager"] } },
        ],
        rolePermissions: {
          some: {
            permission: {
              code: PERMISSIONS.GPS_VIEW,
              isPlatformOnly: false,
            },
          },
        },
      },
      user: {
        status: "ACTIVE",
        deletedAt: null,
        role: { not: "SYSTEM_ADMINISTRATOR" },
      },
    },
    select: {
      userId: true,
    },
  });

  const uniqueIds = Array.from(new Set(candidates.map((c) => c.userId)));
  const recipientIds: string[] = [];

  for (const userId of uniqueIds) {
    const ctx = await resolveAuthorizationContextForUser(userId, tx);
    if (ctx && ctx.organizationId === organizationId && hasOperationalGpsAuthority(ctx, PERMISSIONS.GPS_VIEW)) {
      recipientIds.push(userId);
    }
  }

  return recipientIds;
}

async function getPreviousParticipatingApprovers(
  tx: Prisma.TransactionClient,
  organizationId: string,
  instanceId: string,
  excludeUserIds: string[] = [],
): Promise<string[]> {
  const decisions = await tx.approvalDecision.findMany({
    where: {
      organizationId,
      instanceId,
    },
    select: { approverId: true },
  });

  const excludeSet = new Set(excludeUserIds);
  const ids = new Set<string>();
  for (const d of decisions) {
    if (!excludeSet.has(d.approverId)) {
      ids.add(d.approverId);
    }
  }
  return Array.from(ids);
}

async function getEligibleTransportManagerUserIds(
  tx: Prisma.TransactionClient,
  organizationId: string,
  departmentId: string | null,
): Promise<string[]> {
  const candidates = await tx.userRoleAssignment.findMany({
    where: {
      organizationId,
      status: "ACTIVE",
      role: {
        status: "ACTIVE",
        deletedAt: null,
        OR: [
          { roleType: "CUSTOM" },
          { slug: { in: ["transport-manager", "vice-transport-manager"] } },
        ],
        rolePermissions: {
          some: {
            permission: {
              code: PERMISSIONS.TRIPS_DISPATCH,
              isPlatformOnly: false,
            },
          },
        },
      },
      user: {
        status: "ACTIVE",
        deletedAt: null,
        role: { not: "SYSTEM_ADMINISTRATOR" },
      },
    },
    select: {
      userId: true,
    },
  });

  const uniqueCandidateIds = Array.from(new Set(candidates.map((c) => c.userId)));
  const eligibleIds: string[] = [];

  for (const userId of uniqueCandidateIds) {
    const ctx = await resolveAuthorizationContextForUser(userId, tx);
    if (
      ctx &&
      hasTransportDispatchAuthority(ctx, {
        organizationId,
        departmentId,
      })
    ) {
      eligibleIds.push(userId);
    }
  }

  return eligibleIds;
}

async function getEligibleOrganizationAdminObserverIds(
  tx: Prisma.TransactionClient,
  organizationId: string,
  excludeUserIds: string[] = [],
): Promise<string[]> {
  const candidates = await tx.userRoleAssignment.findMany({
    where: {
      organizationId,
      status: "ACTIVE",
      role: {
        status: "ACTIVE",
        deletedAt: null,
        slug: { in: ["org-admin", "vice-org-admin"] },
      },
      user: {
        status: "ACTIVE",
        deletedAt: null,
        role: { not: "SYSTEM_ADMINISTRATOR" },
      },
    },
    select: {
      userId: true,
    },
  });

  const excludeSet = new Set(excludeUserIds);
  const uniqueIds = Array.from(new Set(candidates.map((c) => c.userId))).filter(
    (id) => !excludeSet.has(id),
  );

  const observerIds: string[] = [];
  for (const userId of uniqueIds) {
    const ctx = await resolveAuthorizationContextForUser(userId, tx);
    if (
      ctx &&
      ctx.hasPermission(PERMISSIONS.ORG_VIEW) &&
      ctx.hasPermission(PERMISSIONS.REQUESTS_VIEW)
    ) {
      observerIds.push(userId);
    }
  }

  return observerIds;
}

/**
 * Notifies eligible approvers when a request enters an approval stage.
 */
export async function notifyStageEntered(params: {
  tx: Prisma.TransactionClient;
  organizationId: string;
  instanceId: string;
  stageInstanceId: string;
  stageId: string;
  stageName: string;
  stageOrder: number;
  cycleNumber: number;
  requesterId: string;
  departmentId: string | null;
  requestPurpose: string;
  requestEntityId: string;
  entityType?: string;
  isResubmission?: boolean;
}) {
  const {
    tx,
    organizationId,
    instanceId,
    stageInstanceId,
    stageId,
    stageName,
    stageOrder,
    cycleNumber,
    requesterId,
    departmentId,
    requestPurpose,
    requestEntityId,
    entityType = "TRANSPORTATION_REQUEST",
    isResubmission = false,
  } = params;

  const approverIds = await getEligibleApproverIdsForStage({
    organizationId,
    stageId,
    requesterId,
    departmentId,
    tx,
  });

  const prefix = isResubmission ? "Resubmitted Request Awaiting Review" : "Approval Required";
  const alertType = isResubmission
    ? "WORKFLOW_REQUEST_RESUBMITTED"
    : "WORKFLOW_STAGE_ENTERED";

  for (const approverId of approverIds) {
    await createIdempotentAlert({
      tx,
      organizationId,
      recipientUserId: approverId,
      alertType,
      severity: "INFO",
      title: `${prefix}: ${requestPurpose}`,
      message: `Cycle ${cycleNumber} • Stage ${stageOrder} (${stageName}) is awaiting your review decision.`,
      entityType,
      entityId: requestEntityId,
      actionUrl: `/approvals/${instanceId}`,
      idempotencyKey: `wf:${instanceId}:c${cycleNumber}:si:${stageInstanceId}:enter:${approverId}`,
    });
  }
}

/**
 * Notifies requester and previous participating approvers when changes are requested.
 */
export async function notifyChangesRequested(params: {
  tx: Prisma.TransactionClient;
  organizationId: string;
  instanceId: string;
  stageInstanceId: string;
  stageName: string;
  cycleNumber: number;
  actorId: string;
  actorName: string;
  requesterId: string;
  requestPurpose: string;
  requestEntityId: string;
  comment: string;
  entityType?: string;
  requesterActionUrl?: string;
}) {
  const {
    tx,
    organizationId,
    instanceId,
    stageInstanceId,
    stageName,
    cycleNumber,
    actorId,
    actorName,
    requesterId,
    requestPurpose,
    requestEntityId,
    comment,
    entityType = "TRANSPORTATION_REQUEST",
    requesterActionUrl,
  } = params;

  const resolvedRequesterUrl =
    requesterActionUrl ?? `/department/requests/${requestEntityId}`;

  // 1. Notify requester
  await createIdempotentAlert({
    tx,
    organizationId,
    recipientUserId: requesterId,
    alertType: "WORKFLOW_CHANGES_REQUESTED",
    severity: "WARNING",
    title: `Changes Requested: ${requestPurpose}`,
    message: `${actorName} requested changes at stage "${stageName}" (Cycle ${cycleNumber}): ${comment}`,
    entityType,
    entityId: requestEntityId,
    actionUrl: resolvedRequesterUrl,
    idempotencyKey: `wf:${instanceId}:c${cycleNumber}:si:${stageInstanceId}:changes:req:${requesterId}`,
  });

  // 2. Notify previous participating approvers
  const priorApprovers = await getPreviousParticipatingApprovers(
    tx,
    organizationId,
    instanceId,
    [actorId, requesterId],
  );
  for (const prevApproverId of priorApprovers) {
    await createIdempotentAlert({
      tx,
      organizationId,
      recipientUserId: prevApproverId,
      alertType: "WORKFLOW_CHANGES_REQUESTED",
      severity: "INFO",
      title: `Changes Requested on Reviewed Request: ${requestPurpose}`,
      message: `${actorName} requested changes at stage "${stageName}" (Cycle ${cycleNumber}). Reason: ${comment}`,
      entityType,
      entityId: requestEntityId,
      actionUrl: `/approvals/${instanceId}`,
      idempotencyKey: `wf:${instanceId}:c${cycleNumber}:si:${stageInstanceId}:changes:prev:${prevApproverId}`,
    });
  }
}

/**
 * Notifies requester and previous participating approvers when a request is rejected.
 */
export async function notifyWorkflowRejected(params: {
  tx: Prisma.TransactionClient;
  organizationId: string;
  instanceId: string;
  stageInstanceId: string;
  stageName: string;
  cycleNumber: number;
  actorId: string;
  actorName: string;
  requesterId: string;
  requestPurpose: string;
  requestEntityId: string;
  reason: string;
  entityType?: string;
  requesterActionUrl?: string;
}) {
  const {
    tx,
    organizationId,
    instanceId,
    stageInstanceId,
    stageName,
    cycleNumber,
    actorId,
    actorName,
    requesterId,
    requestPurpose,
    requestEntityId,
    reason,
    entityType = "TRANSPORTATION_REQUEST",
    requesterActionUrl,
  } = params;

  const resolvedRequesterUrl =
    requesterActionUrl ?? `/department/requests/${requestEntityId}`;

  await createIdempotentAlert({
    tx,
    organizationId,
    recipientUserId: requesterId,
    alertType: "WORKFLOW_REQUEST_REJECTED",
    severity: "WARNING",
    title: `Request Rejected: ${requestPurpose}`,
    message: `${actorName} rejected your request at stage "${stageName}" (Cycle ${cycleNumber}). Reason: ${reason}`,
    entityType,
    entityId: requestEntityId,
    actionUrl: resolvedRequesterUrl,
    idempotencyKey: `wf:${instanceId}:c${cycleNumber}:si:${stageInstanceId}:reject:req:${requesterId}`,
  });

  const priorApprovers = await getPreviousParticipatingApprovers(
    tx,
    organizationId,
    instanceId,
    [actorId, requesterId],
  );
  for (const prevApproverId of priorApprovers) {
    await createIdempotentAlert({
      tx,
      organizationId,
      recipientUserId: prevApproverId,
      alertType: "WORKFLOW_REQUEST_REJECTED",
      severity: "INFO",
      title: `Previously Reviewed Request Rejected: ${requestPurpose}`,
      message: `${actorName} rejected the request at stage "${stageName}" (Cycle ${cycleNumber}). Reason: ${reason}`,
      entityType,
      entityId: requestEntityId,
      actionUrl: `/approvals/${instanceId}`,
      idempotencyKey: `wf:${instanceId}:c${cycleNumber}:si:${stageInstanceId}:reject:prev:${prevApproverId}`,
    });
  }
}

/**
 * Notifies the requester when a non-transportation operational workflow
 * (FUEL_REQUEST, MAINTENANCE_REQUEST) completes approval.
 */
export async function notifyOperationalWorkflowApproved(params: {
  tx: Prisma.TransactionClient;
  organizationId: string;
  instanceId: string;
  cycleNumber: number;
  actorName: string;
  requesterId: string;
  entityType: "FUEL_REQUEST" | "MAINTENANCE_REQUEST";
  requestEntityId: string;
  requestTitle: string;
  actionUrl: string;
  message?: string;
}) {
  const {
    tx,
    organizationId,
    instanceId,
    cycleNumber,
    actorName,
    requesterId,
    entityType,
    requestEntityId,
    requestTitle,
    actionUrl,
    message,
  } = params;

  const defaultMessage =
    entityType === "FUEL_REQUEST"
      ? `${actorName} completed approval (Cycle ${cycleNumber}). Fuel purchase is now authorized; please confirm purchase separately once completed.`
      : `${actorName} completed approval (Cycle ${cycleNumber}). Your corrective maintenance request is now approved.`;

  await createIdempotentAlert({
    tx,
    organizationId,
    recipientUserId: requesterId,
    alertType:
      entityType === "FUEL_REQUEST"
        ? "FUEL_REQUEST_APPROVED"
        : "MAINTENANCE_REQUEST_APPROVED",
    severity: "INFO",
    title: `Request Approved: ${requestTitle}`,
    message: message ?? defaultMessage,
    entityType,
    entityId: requestEntityId,
    actionUrl,
    idempotencyKey: `wf:${instanceId}:approved:req:${requesterId}`,
  });
}

/**
 * Notifies requester and eligible Transport Managers exactly once upon final approval handover.
 */
export async function notifyApprovalCompletedAndTransportHandover(params: {
  tx: Prisma.TransactionClient;
  organizationId: string;
  instanceId: string;
  cycleNumber: number;
  actorName: string;
  requesterId: string;
  departmentId: string | null;
  departmentName: string;
  requestPurpose: string;
  origin: string;
  destination: string;
  passengerCount: number;
  isUrgent?: boolean;
  requestEntityId: string;
  comment?: string | null;
}) {
  const {
    tx,
    organizationId,
    instanceId,
    cycleNumber,
    actorName,
    requesterId,
    departmentId,
    departmentName,
    requestPurpose,
    origin,
    destination,
    passengerCount,
    isUrgent = false,
    requestEntityId,
    comment,
  } = params;

  // 1. Notify requester of final approval
  await createIdempotentAlert({
    tx,
    organizationId,
    recipientUserId: requesterId,
    alertType: "WORKFLOW_REQUEST_APPROVED",
    severity: "INFO",
    title: `Request Approved: ${requestPurpose}`,
    message: `All approval stages completed (Cycle ${cycleNumber}). Handed over to the Transport Manager for scheduling and dispatch.`,
    entityType: "TRANSPORTATION_REQUEST",
    entityId: requestEntityId,
    actionUrl: `/department/requests/${requestEntityId}`,
    idempotencyKey: `wf:${instanceId}:approved:req:${requesterId}`,
  });

  // 2. Notify eligible Transport Managers for dispatch handover (links to TM scheduling workspace)
  const tmUserIds = await getEligibleTransportManagerUserIds(
    tx,
    organizationId,
    departmentId,
  );

  for (const tmId of tmUserIds) {
    await createIdempotentAlert({
      tx,
      organizationId,
      recipientUserId: tmId,
      alertType: "REQUEST_APPROVED_FOR_DISPATCH",
      severity: isUrgent ? "WARNING" : "INFO",
      title: `${isUrgent ? "[URGENT] " : ""}Approved for Dispatch: ${requestPurpose}`,
      message: `${actorName} completed final workflow approval for ${departmentName} (${origin} → ${destination}, ${passengerCount} pax).${comment ? ` Note: ${comment}` : ""}`,
      entityType: "TRANSPORTATION_REQUEST",
      entityId: requestEntityId,
      actionUrl: `/transport/trips/schedule/${requestEntityId}`,
      idempotencyKey: `wf:${instanceId}:handover:tm:${tmId}`,
    });
  }

  // 3. Send informational approval status alert to Organization Admins (stays in Org Dashboard; cannot schedule)
  const adminObserverIds = await getEligibleOrganizationAdminObserverIds(
    tx,
    organizationId,
    [requesterId, ...tmUserIds],
  );

  for (const adminId of adminObserverIds) {
    await createIdempotentAlert({
      tx,
      organizationId,
      recipientUserId: adminId,
      alertType: "WORKFLOW_REQUEST_APPROVED",
      severity: isUrgent ? "WARNING" : "INFO",
      title: `${isUrgent ? "[URGENT] " : ""}Request Approved — Ready for Scheduling: ${requestPurpose}`,
      message: `${actorName} completed final approval for ${departmentName} (${origin} → ${destination}, ${passengerCount} pax). Handed over to the Transport Manager for driver & vehicle assignment.${comment ? ` Note: ${comment}` : ""}`,
      entityType: "TRANSPORTATION_REQUEST",
      entityId: requestEntityId,
      actionUrl: `/organization/requests/${requestEntityId}`,
      idempotencyKey: `wf:${instanceId}:approved:admin:${adminId}`,
    });
  }
}

async function getEligibleRequestAdminRecipientIds(
  tx: Prisma.TransactionClient,
  organizationId: string,
  departmentId: string | null,
  extraCandidateIds: Array<string | null | undefined> = [],
): Promise<string[]> {
  const candidates = await tx.userRoleAssignment.findMany({
    where: {
      organizationId,
      status: "ACTIVE",
      role: {
        status: "ACTIVE",
        deletedAt: null,
        rolePermissions: {
          some: {
            permission: {
              code: { in: [PERMISSIONS.REQUESTS_CANCEL, PERMISSIONS.REQUESTS_APPROVE] },
              isPlatformOnly: false,
            },
          },
        },
      },
      user: {
        status: "ACTIVE",
        deletedAt: null,
        role: { not: "SYSTEM_ADMINISTRATOR" },
      },
    },
    select: { userId: true },
  });

  const candidateIds = new Set<string>(candidates.map((c) => c.userId));
  for (const extraId of extraCandidateIds) {
    if (extraId) candidateIds.add(extraId);
  }

  const eligibleIds: string[] = [];
  for (const userId of candidateIds) {
    const ctx = await resolveAuthorizationContextForUser(userId, tx);
    if (!ctx) continue;
    const isAdminOrApprover =
      ctx.hasPermission(PERMISSIONS.REQUESTS_CANCEL, {
        organizationId,
        departmentId,
      }) ||
      ctx.hasPermission(PERMISSIONS.REQUESTS_APPROVE, {
        organizationId,
        departmentId,
      });
    if (isAdminOrApprover) {
      eligibleIds.push(userId);
    }
  }
  return eligibleIds;
}

export async function notifyTransportManagerChangesRequested(params: {
  tx: Prisma.TransactionClient;
  organizationId: string;
  requestId: string;
  requestPurpose: string;
  requesterId: string;
  actorId: string;
  actorName: string;
  reason: string;
  cycleNumber?: number | null;
  instanceId?: string | null;
}) {
  const {
    tx,
    organizationId,
    requestId,
    requestPurpose,
    requesterId,
    actorId,
    actorName,
    reason,
    cycleNumber,
    instanceId,
  } = params;

  const eventKey = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

  await createIdempotentAlert({
    tx,
    organizationId,
    recipientUserId: requesterId,
    alertType: "WORKFLOW_CHANGES_REQUESTED",
    severity: "WARNING",
    title: `Changes Requested by Transport Manager: ${requestPurpose}`,
    message: `${actorName} requested changes before dispatch${cycleNumber ? ` (Cycle ${cycleNumber})` : ""}: ${reason}`,
    entityType: "TRANSPORTATION_REQUEST",
    entityId: requestId,
    actionUrl: `/department/requests/${requestId}`,
    idempotencyKey: `tm:${requestId}:changes:req:${requesterId}:${eventKey}`,
  });

  if (instanceId) {
    const priorApprovers = await getPreviousParticipatingApprovers(
      tx,
      organizationId,
      instanceId,
      [actorId, requesterId],
    );
    for (const approverId of priorApprovers) {
      await createIdempotentAlert({
        tx,
        organizationId,
        recipientUserId: approverId,
        alertType: "WORKFLOW_CHANGES_REQUESTED",
        severity: "INFO",
        title: `Transport Manager Requested Changes: ${requestPurpose}`,
        message: `${actorName} returned an approved request for revision: ${reason}`,
        entityType: "TRANSPORTATION_REQUEST",
        entityId: requestId,
        actionUrl: `/approvals/${instanceId}`,
        idempotencyKey: `tm:${requestId}:changes:prev:${approverId}:${eventKey}`,
      });
    }
  }
}

export async function notifyTransportManagerCancelledRequest(params: {
  tx: Prisma.TransactionClient;
  organizationId: string;
  requestId: string;
  requestPurpose: string;
  origin: string;
  destination: string;
  requesterId: string;
  reviewedById?: string | null;
  actorId: string;
  actorName: string;
  reason: string;
  hadScheduledTrip: boolean;
}) {
  const {
    tx,
    organizationId,
    requestId,
    requestPurpose,
    origin,
    destination,
    requesterId,
    reviewedById,
    actorId,
    actorName,
    reason,
    hadScheduledTrip,
  } = params;

  const eventKey = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const tripDetail = hadScheduledTrip
    ? " The scheduled trip was also cancelled and assigned resources released."
    : "";

  await createIdempotentAlert({
    tx,
    organizationId,
    recipientUserId: requesterId,
    alertType: "TRANSPORT_MANAGER_CANCELLED_REQUEST",
    severity: "WARNING",
    title: `Request Cancelled by Transport Manager: ${requestPurpose}`,
    message: `${actorName} cancelled your transportation request (${origin} → ${destination}). Reason: ${reason}.${tripDetail}`,
    entityType: "TRANSPORTATION_REQUEST",
    entityId: requestId,
    actionUrl: `/department/requests/${requestId}`,
    idempotencyKey: `tm:${requestId}:cancel:req:${requesterId}:${eventKey}`,
  });

  if (reviewedById && reviewedById !== requesterId && reviewedById !== actorId) {
    const reviewer = await tx.user.findFirst({
      where: {
        id: reviewedById,
        organizationId,
        status: "ACTIVE",
        deletedAt: null,
      },
      select: { id: true },
    });
    if (reviewer) {
      await createIdempotentAlert({
        tx,
        organizationId,
        recipientUserId: reviewer.id,
        alertType: "TRANSPORT_MANAGER_CANCELLED_REQUEST",
        severity: "INFO",
        title: `Approved Request Cancelled: ${requestPurpose}`,
        message: `${actorName} cancelled approved request (${origin} → ${destination}). Reason: ${reason}.`,
        entityType: "TRANSPORTATION_REQUEST",
        entityId: requestId,
        actionUrl: `/organization/requests/${requestId}`,
        idempotencyKey: `tm:${requestId}:cancel:rev:${reviewer.id}:${eventKey}`,
      });
    }
  }
}

export async function notifyRequestFlaggedUnfulfillable(params: {
  tx: Prisma.TransactionClient;
  organizationId: string;
  departmentId: string;
  requestId: string;
  requestPurpose: string;
  origin: string;
  destination: string;
  requesterId: string;
  reviewedById?: string | null;
  actorId: string;
  actorName: string;
  reason: string;
}) {
  const {
    tx,
    organizationId,
    departmentId,
    requestId,
    requestPurpose,
    origin,
    destination,
    requesterId,
    reviewedById,
    actorId,
    actorName,
    reason,
  } = params;

  const eventKey = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

  // 1. Always notify the requester directly
  await createIdempotentAlert({
    tx,
    organizationId,
    recipientUserId: requesterId,
    alertType: "DISPATCH_UNFULFILLABLE",
    severity: "WARNING",
    title: `Request Marked Unfulfillable: ${requestPurpose}`,
    message: `Transport Manager (${actorName}) marked your approved request (${origin} → ${destination}) as unfulfillable: ${reason}`,
    entityType: "TRANSPORTATION_REQUEST",
    entityId: requestId,
    actionUrl: `/department/requests/${requestId}`,
    idempotencyKey: `tm:${requestId}:unfulfillable:req:${requesterId}:${eventKey}`,
  });

  // 2. Notify eligible organization/department administrators
  const adminRecipientIds = await getEligibleRequestAdminRecipientIds(
    tx,
    organizationId,
    departmentId,
    [reviewedById],
  );

  for (const adminId of adminRecipientIds) {
    if (adminId === requesterId || adminId === actorId) continue;
    await createIdempotentAlert({
      tx,
      organizationId,
      recipientUserId: adminId,
      alertType: "DISPATCH_UNFULFILLABLE",
      severity: "WARNING",
      title: `Cannot Fulfil Approved Request: ${requestPurpose}`,
      message: `Transport Manager (${actorName}) flagged request (${origin} → ${destination}) as unfulfillable: ${reason}`,
      entityType: "TRANSPORTATION_REQUEST",
      entityId: requestId,
      actionUrl: `/organization/requests/${requestId}`,
      idempotencyKey: `tm:${requestId}:unfulfillable:admin:${adminId}:${eventKey}`,
    });
  }
}
