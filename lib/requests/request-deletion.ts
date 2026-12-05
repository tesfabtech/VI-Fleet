import "server-only";

import type {
  ApprovalDecisionType,
  Prisma,
  TransportationRequestStatus,
  WorkflowEventType,
  WorkflowInstanceStatus,
} from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { PERMISSIONS, type AuthorizationContext } from "@/lib/rbac";

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Decision types created when an approver actually acts on a stage.
 * Every ApprovalDecision row represents an actual approver decision/action
 * (approve, reject, request changes, or explicit optional-stage skip).
 */
export const ACTUAL_APPROVAL_ACTION_DECISION_TYPES: readonly ApprovalDecisionType[] =
  ["APPROVE", "REJECT", "REQUEST_CHANGES", "SKIP"];

/**
 * Workflow events that indicate an approver has acted or the approval process
 * has advanced beyond initial submission/cancellation.
 * Initiation/cancellation lifecycle events (INSTANCE_STARTED, CYCLE_STARTED,
 * STAGE_ENTERED, INSTANCE_CANCELLED) do NOT count as approver actions.
 */
export const ACTUAL_APPROVAL_ACTION_EVENT_TYPES: readonly WorkflowEventType[] = [
  "DECISION_RECORDED",
  "STAGE_COMPLETED",
  "STAGE_SKIPPED",
  "INSTANCE_APPROVED",
  "INSTANCE_REJECTED",
  "CHANGES_REQUESTED",
  "REQUEST_RESUBMITTED",
];

const DECISION_TERMINAL_INSTANCE_STATUSES: readonly WorkflowInstanceStatus[] = [
  "APPROVED",
  "REJECTED",
  "CHANGES_REQUESTED",
];

export type RequestDeletionBlockerCode =
  | "NOT_FOUND"
  | "NOT_ARCHIVED"
  | "HAS_TRIP"
  | "APPROVAL_HISTORY";

export type RequestDeletionEligibility = {
  eligible: boolean;
  blockerCode: RequestDeletionBlockerCode | null;
  blockerReason: string | null;
  decisionCount: number;
  decisionTypes: ApprovalDecisionType[];
  advancingEventCount: number;
  hasWorkflowInstance: boolean;
  workflowInstanceId: string | null;
};

export type RequestAuthorizationTarget = {
  organizationId: string;
  departmentId: string;
  requestedById: string;
};

/**
 * Authoritative RBAC check for permanent deletion of a TransportationRequest:
 * 1. Requester may permanently delete their OWN request if they hold REQUESTS_CANCEL
 *    or REQUESTS_DELETE within that department (cannot delete another user's request).
 * 2. Authorized department personnel holding REQUESTS_DELETE within that department
 *    may permanently delete eligible archived requests within that department scope
 *    only (never cross-department or cross-tenant).
 */
export function canUserPermanentlyDeleteTransportationRequest(
  authContext: AuthorizationContext | null,
  request: RequestAuthorizationTarget,
): boolean {
  if (
    !authContext ||
    authContext.isSystemAdministrator ||
    !authContext.organizationId ||
    authContext.organizationId !== request.organizationId
  ) {
    return false;
  }

  const scope = {
    organizationId: request.organizationId,
    departmentId: request.departmentId,
  };

  if (authContext.hasPermission(PERMISSIONS.REQUESTS_DELETE, scope)) {
    return true;
  }

  if (
    request.requestedById === authContext.userId &&
    authContext.hasPermission(PERMISSIONS.REQUESTS_CANCEL, scope)
  ) {
    return true;
  }

  return false;
}

/**
 * Authoritative RBAC check for restoring an archived TransportationRequest:
 * Only the requester holding REQUESTS_CREATE within the request's department
 * (or authorized user holding REQUESTS_DELETE in that department if applicable — restricted here
 * strictly to requester with REQUESTS_CREATE so non-owners cannot restore others' requests).
 */
export function canUserRestoreTransportationRequest(
  authContext: AuthorizationContext | null,
  request: RequestAuthorizationTarget,
): boolean {
  if (
    !authContext ||
    authContext.isSystemAdministrator ||
    !authContext.organizationId ||
    authContext.organizationId !== request.organizationId
  ) {
    return false;
  }

  return (
    request.requestedById === authContext.userId &&
    authContext.hasPermission(PERMISSIONS.REQUESTS_CREATE, {
      organizationId: request.organizationId,
      departmentId: request.departmentId,
    })
  );
}

function formatDecisionLabel(decisionType: ApprovalDecisionType): string {
  switch (decisionType) {
    case "APPROVE":
      return "Approved";
    case "REJECT":
      return "Rejected";
    case "REQUEST_CHANGES":
      return "Changes Requested";
    case "SKIP":
      return "Stage Skipped";
    default:
      return String(decisionType);
  }
}

export function buildEligibilityFromRecords(params: {
  request: {
    deletedAt: Date | null;
    status: TransportationRequestStatus;
    reviewedById: string | null;
    reviewedAt: Date | null;
    trip: { id: string } | null;
  };
  workflowInstance: {
    id: string;
    status: WorkflowInstanceStatus;
    decisions: Array<{ decisionType: ApprovalDecisionType }>;
    events: Array<{ eventType: WorkflowEventType }>;
  } | null;
}): RequestDeletionEligibility {
  const { request, workflowInstance } = params;
  const decisions = workflowInstance?.decisions ?? [];
  const events = workflowInstance?.events ?? [];
  const decisionTypes = Array.from(
    new Set(decisions.map((d) => d.decisionType)),
  );

  if (!request.deletedAt) {
    return {
      eligible: false,
      blockerCode: "NOT_ARCHIVED",
      blockerReason:
        "Request must be moved to the Archive before it can be permanently deleted.",
      decisionCount: decisions.length,
      decisionTypes,
      advancingEventCount: events.length,
      hasWorkflowInstance: Boolean(workflowInstance),
      workflowInstanceId: workflowInstance?.id ?? null,
    };
  }

  if (request.trip) {
    return {
      eligible: false,
      blockerCode: "HAS_TRIP",
      blockerReason:
        "Cannot permanently delete because a linked vehicle/driver trip record exists for operational audit history.",
      decisionCount: decisions.length,
      decisionTypes,
      advancingEventCount: events.length,
      hasWorkflowInstance: Boolean(workflowInstance),
      workflowInstanceId: workflowInstance?.id ?? null,
    };
  }

  if (decisions.length > 0) {
    const labels = decisionTypes.map(formatDecisionLabel).join(", ");
    return {
      eligible: false,
      blockerCode: "APPROVAL_HISTORY",
      blockerReason: `Retained for audit history: ${decisions.length} approver decision${decisions.length === 1 ? "" : "s"} recorded (${labels}).`,
      decisionCount: decisions.length,
      decisionTypes,
      advancingEventCount: events.length,
      hasWorkflowInstance: Boolean(workflowInstance),
      workflowInstanceId: workflowInstance?.id ?? null,
    };
  }

  if (
    events.length > 0 ||
    (workflowInstance &&
      DECISION_TERMINAL_INSTANCE_STATUSES.includes(workflowInstance.status))
  ) {
    return {
      eligible: false,
      blockerCode: "APPROVAL_HISTORY",
      blockerReason:
        "Retained for audit history: approval workflow decision or progression events have been recorded.",
      decisionCount: 0,
      decisionTypes: [],
      advancingEventCount: events.length,
      hasWorkflowInstance: Boolean(workflowInstance),
      workflowInstanceId: workflowInstance?.id ?? null,
    };
  }

  if (request.reviewedById !== null || request.reviewedAt !== null) {
    return {
      eligible: false,
      blockerCode: "APPROVAL_HISTORY",
      blockerReason:
        "Retained for audit history: reviewer action metadata has been recorded on this request.",
      decisionCount: 0,
      decisionTypes: [],
      advancingEventCount: 0,
      hasWorkflowInstance: Boolean(workflowInstance),
      workflowInstanceId: workflowInstance?.id ?? null,
    };
  }

  return {
    eligible: true,
    blockerCode: null,
    blockerReason: null,
    decisionCount: 0,
    decisionTypes: [],
    advancingEventCount: 0,
    hasWorkflowInstance: Boolean(workflowInstance),
    workflowInstanceId: workflowInstance?.id ?? null,
  };
}

/**
 * Evaluates permanent-deletion eligibility for a single TransportationRequest
 * against authoritative workflow decision and approval-event records.
 */
export async function evaluateRequestPermanentDeletionEligibility(
  organizationId: string,
  requestId: string,
  tx: Prisma.TransactionClient = prisma,
): Promise<RequestDeletionEligibility | null> {
  if (!UUID_PATTERN.test(organizationId) || !UUID_PATTERN.test(requestId)) {
    return null;
  }

  const [request, workflowInstance] = await Promise.all([
    tx.transportationRequest.findFirst({
      where: { id: requestId, organizationId },
      select: {
        deletedAt: true,
        status: true,
        reviewedById: true,
        reviewedAt: true,
        trip: { select: { id: true } },
      },
    }),
    tx.approvalWorkflowInstance.findFirst({
      where: {
        organizationId,
        entityType: "TRANSPORTATION_REQUEST",
        entityId: requestId,
      },
      select: {
        id: true,
        status: true,
        decisions: {
          where: {
            decisionType: { in: [...ACTUAL_APPROVAL_ACTION_DECISION_TYPES] },
          },
          select: { decisionType: true },
        },
        events: {
          where: {
            eventType: { in: [...ACTUAL_APPROVAL_ACTION_EVENT_TYPES] },
          },
          select: { eventType: true },
        },
      },
    }),
  ]);

  if (!request) {
    return null;
  }

  return buildEligibilityFromRecords({ request, workflowInstance });
}

/**
 * Batch-evaluates permanent-deletion eligibility for a list of archived requests
 * in constant query count for Archive UI rendering.
 */
export async function getRequestDeletionEligibilityMap(
  organizationId: string,
  requests: Array<{
    id: string;
    deletedAt: Date | null;
    status: TransportationRequestStatus;
    reviewedById: string | null;
    reviewedAt: Date | null;
    trip: { id: string } | null;
  }>,
): Promise<Map<string, RequestDeletionEligibility>> {
  const result = new Map<string, RequestDeletionEligibility>();
  if (requests.length === 0 || !UUID_PATTERN.test(organizationId)) {
    return result;
  }

  const requestIds = requests.map((r) => r.id);
  const instances = await prisma.approvalWorkflowInstance.findMany({
    where: {
      organizationId,
      entityType: "TRANSPORTATION_REQUEST",
      entityId: { in: requestIds },
    },
    select: {
      id: true,
      entityId: true,
      status: true,
      decisions: {
        where: {
          decisionType: { in: [...ACTUAL_APPROVAL_ACTION_DECISION_TYPES] },
        },
        select: { decisionType: true },
      },
      events: {
        where: {
          eventType: { in: [...ACTUAL_APPROVAL_ACTION_EVENT_TYPES] },
        },
        select: { eventType: true },
      },
    },
  });

  const instanceByEntityId = new Map(instances.map((i) => [i.entityId, i]));

  for (const req of requests) {
    const wf = instanceByEntityId.get(req.id) ?? null;
    result.set(
      req.id,
      buildEligibilityFromRecords({
        request: req,
        workflowInstance: wf,
      }),
    );
  }

  return result;
}

export type PermanentDeleteExecutionResult =
  | { ok: true; requestId: string }
  | {
      ok: false;
      code:
        | "INVALID_ID"
        | "UNAUTHORIZED"
        | "NOT_FOUND"
        | "NOT_ARCHIVED"
        | "HAS_TRIP"
        | "APPROVAL_HISTORY"
        | "CONFLICT";
      error: string;
    };

/**
 * Transactional, concurrency-safe permanent deletion of an archived TransportationRequest.
 * Acquires row locks in strict deadlock-free order matching the workflow engine:
 *   1. approval_workflow_instances FOR UPDATE (if present)
 *   2. transportation_requests FOR UPDATE
 * Prevents race conditions between concurrent approvals/rejections/changes-requested and deletion.
 */
export async function executePermanentDeleteTransportationRequest(params: {
  requestId: string;
  authContext: AuthorizationContext | null;
}): Promise<PermanentDeleteExecutionResult> {
  const { requestId, authContext } = params;
  const trimmedId = requestId.trim();

  if (!UUID_PATTERN.test(trimmedId)) {
    return { ok: false, code: "INVALID_ID", error: "Invalid request ID." };
  }

  if (
    !authContext ||
    authContext.isSystemAdministrator ||
    !authContext.organizationId
  ) {
    return {
      ok: false,
      code: "UNAUTHORIZED",
      error: "You are not authorized to delete transportation requests.",
    };
  }

  const organizationId = authContext.organizationId;

  return prisma.$transaction(async (tx) => {
    // 1. Lock workflow instance first (identical lock order to lib/workflow/engine.ts)
    const lockedInstances = await tx.$queryRaw<{ id: string }[]>`
      SELECT id FROM approval_workflow_instances
      WHERE organization_id = ${organizationId}::uuid
        AND entity_type = 'TRANSPORTATION_REQUEST'
        AND entity_id = ${trimmedId}
      FOR UPDATE
    `;

    // 2. Lock transportation request row
    const lockedRequests = await tx.$queryRaw<{ id: string }[]>`
      SELECT id FROM transportation_requests
      WHERE id = ${trimmedId}::uuid
        AND organization_id = ${organizationId}::uuid
      FOR UPDATE
    `;

    if (lockedRequests.length === 0) {
      return {
        ok: false,
        code: "NOT_FOUND",
        error: "Transportation request not found.",
      };
    }

    // 3. Re-read authoritative request + approval state under lock
    const req = await tx.transportationRequest.findFirst({
      where: { id: trimmedId, organizationId },
      select: {
        id: true,
        organizationId: true,
        departmentId: true,
        requestedById: true,
        status: true,
        reviewedById: true,
        reviewedAt: true,
        deletedAt: true,
        trip: { select: { id: true } },
      },
    });

    if (!req) {
      return {
        ok: false,
        code: "NOT_FOUND",
        error: "Transportation request not found.",
      };
    }

    // 4. Authoritative server-side RBAC + ownership + department scope verification
    if (!canUserPermanentlyDeleteTransportationRequest(authContext, req)) {
      return {
        ok: false,
        code: "UNAUTHORIZED",
        error:
          "You are not authorized to permanently delete this transportation request.",
      };
    }

    const lockedInstanceId = lockedInstances[0]?.id ?? null;
    const workflowInstance = lockedInstanceId
      ? await tx.approvalWorkflowInstance.findFirst({
          where: { id: lockedInstanceId, organizationId },
          select: {
            id: true,
            status: true,
            decisions: {
              where: {
                decisionType: { in: [...ACTUAL_APPROVAL_ACTION_DECISION_TYPES] },
              },
              select: { decisionType: true },
            },
            events: {
              where: {
                eventType: { in: [...ACTUAL_APPROVAL_ACTION_EVENT_TYPES] },
              },
              select: { eventType: true },
            },
          },
        })
      : await tx.approvalWorkflowInstance.findFirst({
          where: {
            organizationId,
            entityType: "TRANSPORTATION_REQUEST",
            entityId: trimmedId,
          },
          select: {
            id: true,
            status: true,
            decisions: {
              where: {
                decisionType: { in: [...ACTUAL_APPROVAL_ACTION_DECISION_TYPES] },
              },
              select: { decisionType: true },
            },
            events: {
              where: {
                eventType: { in: [...ACTUAL_APPROVAL_ACTION_EVENT_TYPES] },
              },
              select: { eventType: true },
            },
          },
        });

    const eligibility = buildEligibilityFromRecords({
      request: req,
      workflowInstance,
    });

    if (!eligibility.eligible) {
      const failureCode =
        eligibility.blockerCode === "NOT_ARCHIVED" ||
        eligibility.blockerCode === "HAS_TRIP" ||
        eligibility.blockerCode === "APPROVAL_HISTORY"
          ? eligibility.blockerCode
          : "APPROVAL_HISTORY";
      return {
        ok: false,
        code: failureCode,
        error:
          eligibility.blockerReason ??
          "This transportation request cannot be permanently deleted.",
      };
    }

    // 5. Remove related notifications and un-acted workflow instance records in FK-safe order
    await tx.alert.deleteMany({
      where: {
        organizationId,
        entityType: "TRANSPORTATION_REQUEST",
        entityId: trimmedId,
      },
    });

    if (workflowInstance) {
      // approval_workflow_events has onDelete: Restrict against approval_stage_instances
      await tx.approvalWorkflowEvent.deleteMany({
        where: { organizationId, instanceId: workflowInstance.id },
      });
      await tx.approvalStageInstance.deleteMany({
        where: { organizationId, instanceId: workflowInstance.id },
      });
      await tx.approvalWorkflowCycle.deleteMany({
        where: { organizationId, instanceId: workflowInstance.id },
      });
      await tx.approvalWorkflowInstance.deleteMany({
        where: { id: workflowInstance.id, organizationId },
      });
    }

    const deleted = await tx.transportationRequest.deleteMany({
      where: {
        id: trimmedId,
        organizationId,
        deletedAt: { not: null },
      },
    });

    if (deleted.count === 0) {
      return {
        ok: false,
        code: "CONFLICT",
        error: "Request state changed concurrently. Please refresh.",
      };
    }

    return { ok: true, requestId: trimmedId };
  });
}
