import "server-only";

import type { AlertSeverity, Prisma } from "@prisma/client";
import { PERMISSIONS, resolveAuthorizationContextForUser } from "@/lib/rbac";
import { getEligibleApproverIdsForStage } from "./eligibility";

interface CreateIdempotentAlertInput {
  tx: Prisma.TransactionClient;
  organizationId: string;
  recipientUserId: string;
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

async function createIdempotentAlert(input: CreateIdempotentAlertInput) {
  const {
    tx,
    organizationId,
    recipientUserId,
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
      ctx.hasPermission(PERMISSIONS.TRIPS_DISPATCH, {
        organizationId,
        departmentId,
      })
    ) {
      eligibleIds.push(userId);
    }
  }

  return eligibleIds;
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
      entityType: "TRANSPORTATION_REQUEST",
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
  } = params;

  // 1. Notify requester
  await createIdempotentAlert({
    tx,
    organizationId,
    recipientUserId: requesterId,
    alertType: "WORKFLOW_CHANGES_REQUESTED",
    severity: "WARNING",
    title: `Changes Requested: ${requestPurpose}`,
    message: `${actorName} requested changes at stage "${stageName}" (Cycle ${cycleNumber}): ${comment}`,
    entityType: "TRANSPORTATION_REQUEST",
    entityId: requestEntityId,
    actionUrl: `/department/requests/${requestEntityId}`,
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
      entityType: "TRANSPORTATION_REQUEST",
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
  } = params;

  await createIdempotentAlert({
    tx,
    organizationId,
    recipientUserId: requesterId,
    alertType: "WORKFLOW_REQUEST_REJECTED",
    severity: "WARNING",
    title: `Request Rejected: ${requestPurpose}`,
    message: `${actorName} rejected your request at stage "${stageName}" (Cycle ${cycleNumber}). Reason: ${reason}`,
    entityType: "TRANSPORTATION_REQUEST",
    entityId: requestEntityId,
    actionUrl: `/department/requests/${requestEntityId}`,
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
      entityType: "TRANSPORTATION_REQUEST",
      entityId: requestEntityId,
      actionUrl: `/approvals/${instanceId}`,
      idempotencyKey: `wf:${instanceId}:c${cycleNumber}:si:${stageInstanceId}:reject:prev:${prevApproverId}`,
    });
  }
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

  // 2. Notify eligible Transport Managers for dispatch handover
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
}
