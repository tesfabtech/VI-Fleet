/**
 * Pure evidence ownership & separation-of-duties guards (Issue #87 Task 1).
 *
 * Rules:
 * - Only the original requester may submit Fuel or Maintenance evidence.
 * - Arbitrary users holding report-create permission cannot submit on behalf of another requester.
 * - Delegation is not enabled.
 * - Evidence verification must be performed by an authorized user other than the submitter.
 */

export type EvidenceOwnershipDecision =
  | { allowed: true }
  | {
      allowed: false;
      reason:
        | "FORBIDDEN_ORG"
        | "NOT_ORIGINAL_REQUESTER"
        | "SELF_VERIFICATION_PROHIBITED"
        | "INVALID_ACTOR";
    };

export function evaluateEvidenceSubmissionOwnership(params: {
  actorUserId: string;
  actorOrganizationId: string | null;
  targetOrganizationId: string;
  originalRequesterId: string;
}): EvidenceOwnershipDecision {
  if (!params.actorUserId || !params.originalRequesterId) {
    return { allowed: false, reason: "INVALID_ACTOR" };
  }
  if (
    !params.actorOrganizationId ||
    params.actorOrganizationId !== params.targetOrganizationId
  ) {
    return { allowed: false, reason: "FORBIDDEN_ORG" };
  }
  if (params.actorUserId !== params.originalRequesterId) {
    return { allowed: false, reason: "NOT_ORIGINAL_REQUESTER" };
  }
  return { allowed: true };
}

export function evaluateEvidenceVerificationSeparation(params: {
  verifierUserId: string;
  verifierOrganizationId: string | null;
  targetOrganizationId: string;
  submittedById: string;
  originalRequesterId?: string | null;
}): EvidenceOwnershipDecision {
  if (!params.verifierUserId || !params.submittedById) {
    return { allowed: false, reason: "INVALID_ACTOR" };
  }
  if (
    !params.verifierOrganizationId ||
    params.verifierOrganizationId !== params.targetOrganizationId
  ) {
    return { allowed: false, reason: "FORBIDDEN_ORG" };
  }
  if (params.verifierUserId === params.submittedById) {
    return { allowed: false, reason: "SELF_VERIFICATION_PROHIBITED" };
  }
  if (
    params.originalRequesterId &&
    params.verifierUserId === params.originalRequesterId
  ) {
    return { allowed: false, reason: "SELF_VERIFICATION_PROHIBITED" };
  }
  return { allowed: true };
}
