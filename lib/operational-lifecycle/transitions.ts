import type {
  OperationalLifecycleStage,
  PreventiveOccurrenceStatus,
} from "@prisma/client";
import { OperationalLifecycleError } from "./types";

export type LifecycleRejectionContext =
  | "APPROVAL"
  | "OPERATIONAL_AUTH"
  | "EVIDENCE";

/**
 * Explicit allowed transitions for the operational lifecycle stage.
 * Keeps approval, operational authorization, execution, evidence submission,
 * verification, reporting, and closure cleanly separated.
 *
 * NOTE:
 * - `EVIDENCE_VERIFIED` cannot jump directly to `CLOSED`; closure requires
 *   passing through `REPORTING_PENDING` after report distribution/recording.
 * - Transitioning `EVIDENCE_SUBMITTED` -> `REJECTED` represents evidence rejection
 *   and must NEVER alter or reverse the original approval decision.
 */
export const ALLOWED_LIFECYCLE_TRANSITIONS: Readonly<
  Record<OperationalLifecycleStage, readonly OperationalLifecycleStage[]>
> = {
  APPROVAL_PENDING: ["READY_FOR_EXECUTION", "REJECTED", "CANCELLED"],
  AWAITING_OPERATIONAL_AUTH: ["READY_FOR_EXECUTION", "REJECTED", "CANCELLED"],
  READY_FOR_EXECUTION: ["IN_EXECUTION", "CANCELLED"],
  IN_EXECUTION: ["AWAITING_EVIDENCE", "CANCELLED"],
  AWAITING_EVIDENCE: ["EVIDENCE_SUBMITTED", "CANCELLED"],
  EVIDENCE_SUBMITTED: ["EVIDENCE_VERIFIED", "EVIDENCE_RETURNED", "REJECTED"],
  EVIDENCE_RETURNED: ["EVIDENCE_SUBMITTED", "CANCELLED"],
  EVIDENCE_VERIFIED: ["REPORTING_PENDING"],
  REPORTING_PENDING: ["CLOSED"],
  CLOSED: [],
  CANCELLED: [],
  REJECTED: [],
};

/**
 * Explicit allowed transitions for preventive schedule occurrences.
 * Becoming DUE never auto-transitions directly to IN_EXECUTION or COMPLETED.
 */
export const ALLOWED_OCCURRENCE_TRANSITIONS: Readonly<
  Record<PreventiveOccurrenceStatus, readonly PreventiveOccurrenceStatus[]>
> = {
  DUE: ["AWAITING_AUTHORIZATION", "DEFERRED", "CANCELLED"],
  AWAITING_AUTHORIZATION: ["AUTHORIZED", "DEFERRED", "CANCELLED"],
  AUTHORIZED: ["IN_EXECUTION", "CANCELLED"],
  DEFERRED: ["AWAITING_AUTHORIZATION", "CANCELLED"],
  IN_EXECUTION: ["COMPLETED", "CANCELLED"],
  COMPLETED: [],
  CANCELLED: [],
};

const APPROVED_REQUEST_STATUSES: ReadonlySet<string> = new Set([
  "APPROVED",
  "PURCHASED",
  "FULFILLED",
  "COMPLETED",
]);

const PRE_EXECUTION_OR_PENDING_STATUSES: ReadonlySet<string> = new Set([
  "PENDING",
  "CHANGES_REQUESTED",
]);

const CANCELLABLE_REQUEST_STATUSES: ReadonlySet<string> = new Set([
  "PENDING",
  "CHANGES_REQUESTED",
  "APPROVED",
  "PURCHASED",
  "CANCELLED",
]);

export function canTransitionLifecycleStage(
  from: OperationalLifecycleStage,
  to: OperationalLifecycleStage,
): boolean {
  return ALLOWED_LIFECYCLE_TRANSITIONS[from].includes(to);
}

export function assertLifecycleStageTransition(
  from: OperationalLifecycleStage,
  to: OperationalLifecycleStage,
): void {
  if (!canTransitionLifecycleStage(from, to)) {
    throw new OperationalLifecycleError(
      `Invalid operational lifecycle transition from "${from}" to "${to}".`,
      "INVALID_LIFECYCLE_TRANSITION",
      409,
    );
  }
}

export function canTransitionOccurrenceStatus(
  from: PreventiveOccurrenceStatus,
  to: PreventiveOccurrenceStatus,
): boolean {
  return ALLOWED_OCCURRENCE_TRANSITIONS[from].includes(to);
}

export function assertOccurrenceStatusTransition(
  from: PreventiveOccurrenceStatus,
  to: PreventiveOccurrenceStatus,
): void {
  if (!canTransitionOccurrenceStatus(from, to)) {
    throw new OperationalLifecycleError(
      `Invalid preventive occurrence transition from "${from}" to "${to}".`,
      "INVALID_OCCURRENCE_TRANSITION",
      409,
    );
  }
}

export interface ApprovalCompatibilityParams {
  approvalStatus: string;
  lifecycleStage: OperationalLifecycleStage;
  /**
   * True only for preventive maintenance occurrences that use Transport Manager
   * operational authorization instead of the generic approval workflow.
   */
  isPreventiveOperational?: boolean;
  /**
   * Distinguishes approval rejection, operational authorization rejection,
   * and evidence rejection so original approval state is never conflated.
   */
  rejectionContext?: LifecycleRejectionContext;
}

/**
 * Strictly validates that an operational lifecycle stage is compatible with the
 * underlying request approval status. Fails closed (returns false) for every
 * unrecognized or invalid combination.
 */
export function isLifecycleStageCompatibleWithApproval(
  params: ApprovalCompatibilityParams,
): boolean {
  const {
    approvalStatus,
    lifecycleStage,
    isPreventiveOperational = false,
    rejectionContext,
  } = params;

  switch (lifecycleStage) {
    case "APPROVAL_PENDING":
      // Preventive operational authorization does not use generic approval pending.
      if (isPreventiveOperational) return false;
      return PRE_EXECUTION_OR_PENDING_STATUSES.has(approvalStatus);

    case "AWAITING_OPERATIONAL_AUTH":
      // Only valid for preventive operational authorization; never implies
      // generic final approval is pending or has been bypassed.
      if (!isPreventiveOperational) return false;
      return approvalStatus === "PENDING";

    case "READY_FOR_EXECUTION":
    case "IN_EXECUTION":
    case "AWAITING_EVIDENCE":
    case "EVIDENCE_SUBMITTED":
    case "EVIDENCE_RETURNED":
    case "EVIDENCE_VERIFIED":
    case "REPORTING_PENDING":
    case "CLOSED":
      return APPROVED_REQUEST_STATUSES.has(approvalStatus);

    case "REJECTED":
      if (rejectionContext === "APPROVAL") {
        return approvalStatus === "REJECTED";
      }
      if (rejectionContext === "EVIDENCE") {
        // Evidence rejection MUST preserve the original approved status.
        return APPROVED_REQUEST_STATUSES.has(approvalStatus);
      }
      if (rejectionContext === "OPERATIONAL_AUTH") {
        return (
          isPreventiveOperational &&
          (approvalStatus === "PENDING" || approvalStatus === "REJECTED")
        );
      }
      // Without explicit context, allow only terminal approval rejection or
      // post-approval operational/evidence rejection (never PENDING/CHANGES_REQUESTED/CANCELLED).
      return (
        approvalStatus === "REJECTED" ||
        APPROVED_REQUEST_STATUSES.has(approvalStatus)
      );

    case "CANCELLED":
      return CANCELLABLE_REQUEST_STATUSES.has(approvalStatus);

    default:
      return false;
  }
}

export interface TransitionWithApprovalParams {
  from: OperationalLifecycleStage;
  to: OperationalLifecycleStage;
  fromApprovalStatus: string;
  toApprovalStatus: string;
  isPreventiveOperational?: boolean;
  /**
   * Must be explicitly true when transitioning APPROVAL_PENDING -> READY_FOR_EXECUTION.
   * Prevents treating a stage change alone as proof that final approval occurred.
   */
  finalApproved?: boolean;
  /**
   * Must be explicitly true when transitioning REPORTING_PENDING -> CLOSED.
   * Prevents closing a request before report distribution/recording completes.
   */
  reportDistributed?: boolean;
}

/**
 * Transition-validation boundary enforcing stage transitions, approval-status
 * compatibility, mandatory final approval, report distribution before closure,
 * and preservation of original approval state during evidence rejection.
 */
export function assertLifecycleStageTransitionWithApproval(
  params: TransitionWithApprovalParams,
): void {
  const {
    from,
    to,
    fromApprovalStatus,
    toApprovalStatus,
    isPreventiveOperational = false,
    finalApproved = false,
    reportDistributed = false,
  } = params;

  assertLifecycleStageTransition(from, to);

  // Validate source approval status compatibility as well as destination
  const sourceCompatible = isLifecycleStageCompatibleWithApproval({
    approvalStatus: fromApprovalStatus,
    lifecycleStage: from,
    isPreventiveOperational,
  });
  if (!sourceCompatible) {
    throw new OperationalLifecycleError(
      `Source lifecycle stage "${from}" is incompatible with approval status "${fromApprovalStatus}".`,
      "APPROVAL_COMPATIBILITY_VIOLATION",
      409,
    );
  }

  if (from === "APPROVAL_PENDING" && to === "READY_FOR_EXECUTION") {
    if (!finalApproved || !APPROVED_REQUEST_STATUSES.has(toApprovalStatus)) {
      throw new OperationalLifecycleError(
        "Cannot move from APPROVAL_PENDING to READY_FOR_EXECUTION without confirmed final approval.",
        "FINAL_APPROVAL_REQUIRED",
        409,
      );
    }
  }

  if (from === "REPORTING_PENDING" && to === "CLOSED") {
    if (!reportDistributed) {
      throw new OperationalLifecycleError(
        "Cannot close request before report distribution and recording are complete.",
        "REPORT_DISTRIBUTION_REQUIRED",
        409,
      );
    }
  }

  let rejectionContext: LifecycleRejectionContext | undefined;
  if (to === "REJECTED") {
    if (from === "APPROVAL_PENDING") {
      rejectionContext = "APPROVAL";
    } else if (from === "AWAITING_OPERATIONAL_AUTH") {
      rejectionContext = "OPERATIONAL_AUTH";
    } else if (from === "EVIDENCE_SUBMITTED") {
      rejectionContext = "EVIDENCE";
      if (toApprovalStatus !== fromApprovalStatus) {
        throw new OperationalLifecycleError(
          "Evidence rejection must not alter or reverse the original approval status.",
          "APPROVAL_STATUS_MUTATION_FORBIDDEN",
          409,
        );
      }
    }
  }

  const compatible = isLifecycleStageCompatibleWithApproval({
    approvalStatus: toApprovalStatus,
    lifecycleStage: to,
    isPreventiveOperational,
    rejectionContext,
  });

  if (!compatible) {
    throw new OperationalLifecycleError(
      `Lifecycle stage "${to}" is incompatible with approval status "${toApprovalStatus}".`,
      "APPROVAL_COMPATIBILITY_VIOLATION",
      409,
    );
  }
}
