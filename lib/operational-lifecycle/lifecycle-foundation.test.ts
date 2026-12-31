import assert from "node:assert/strict";
import test from "node:test";
import type { Prisma } from "@prisma/client";
import {
  FUEL_MAINTENANCE_CATEGORY_GROUP,
  isFinalResponsibilityEligibleCategory,
  isTransportationCategory,
  TRANSPORTATION_CATEGORY_GROUP,
} from "../workflow/categories";
import {
  FUEL_REQUEST_TYPE_VALUES,
  isPreventiveOperationalType,
  isValidFuelRequestType,
  isValidMaintenanceType,
  MAINTENANCE_TYPE_VALUES,
  OperationalLifecycleError,
  requiresApprovalWorkflow,
} from "./types";
import {
  assertLifecycleStageTransition,
  assertLifecycleStageTransitionWithApproval,
  assertOccurrenceStatusTransition,
  canTransitionLifecycleStage,
  canTransitionOccurrenceStatus,
  isLifecycleStageCompatibleWithApproval,
} from "./transitions";
import {
  evaluateEvidenceSubmissionOwnership,
  evaluateEvidenceVerificationSeparation,
} from "./evidence-ownership";
import { buildPreventiveCycleKey } from "./occurrences";
import {
  evaluateEvidenceVerifierEligibility,
  evaluatePreventiveAuthorizerEligibility,
  resolveEvidenceVerificationRole,
  resolvePreventiveAuthorizationRole,
} from "./responsibilities";

test("reuses existing Fuel and Maintenance classifications without duplication", () => {
  assert.deepEqual([...FUEL_REQUEST_TYPE_VALUES], [
    "TRIP_BASED",
    "DAILY_OPERATION",
  ]);
  assert.equal(isValidFuelRequestType("TRIP_BASED"), true);
  assert.equal(isValidFuelRequestType("DAILY_OPERATION"), true);
  assert.equal(isValidFuelRequestType("UNKNOWN"), false);

  assert.deepEqual([...MAINTENANCE_TYPE_VALUES], [
    "PREVENTIVE",
    "CORRECTIVE",
    "INSPECTION",
    "OTHER",
  ]);
  for (const type of MAINTENANCE_TYPE_VALUES) {
    assert.equal(isValidMaintenanceType(type), true);
  }
  assert.equal(isValidMaintenanceType("AD_HOC"), false);

  assert.equal(requiresApprovalWorkflow("CORRECTIVE"), true);
  assert.equal(requiresApprovalWorkflow("PREVENTIVE"), false);
  assert.equal(isPreventiveOperationalType("PREVENTIVE"), true);
  assert.equal(isPreventiveOperationalType("CORRECTIVE"), false);
});

test("operational lifecycle stage transitions enforce strict separation and require reporting before closure", () => {
  assert.equal(
    canTransitionLifecycleStage("APPROVAL_PENDING", "READY_FOR_EXECUTION"),
    true,
  );
  assert.equal(
    canTransitionLifecycleStage("APPROVAL_PENDING", "IN_EXECUTION"),
    false,
  );
  assert.equal(
    canTransitionLifecycleStage("APPROVAL_PENDING", "CLOSED"),
    false,
  );
  assert.equal(
    canTransitionLifecycleStage("EVIDENCE_VERIFIED", "CLOSED"),
    false,
  );
  assert.equal(
    canTransitionLifecycleStage("EVIDENCE_VERIFIED", "REPORTING_PENDING"),
    true,
  );
  assert.equal(
    canTransitionLifecycleStage("REPORTING_PENDING", "CLOSED"),
    true,
  );
  assert.equal(canTransitionLifecycleStage("CLOSED", "IN_EXECUTION"), false);
  assert.equal(
    canTransitionLifecycleStage("REJECTED", "READY_FOR_EXECUTION"),
    false,
  );

  assert.throws(
    () => assertLifecycleStageTransition("EVIDENCE_VERIFIED", "CLOSED"),
    (err: unknown) =>
      err instanceof OperationalLifecycleError &&
      err.code === "INVALID_LIFECYCLE_TRANSITION",
  );
});

test("transition boundary enforces final approval, report distribution, and rejection separation", () => {
  // Cannot bypass final approval
  assert.throws(
    () =>
      assertLifecycleStageTransitionWithApproval({
        from: "APPROVAL_PENDING",
        to: "READY_FOR_EXECUTION",
        fromApprovalStatus: "PENDING",
        toApprovalStatus: "APPROVED",
        finalApproved: false,
      }),
    (err: unknown) =>
      err instanceof OperationalLifecycleError &&
      err.code === "FINAL_APPROVAL_REQUIRED",
  );
  assert.throws(
    () =>
      assertLifecycleStageTransitionWithApproval({
        from: "APPROVAL_PENDING",
        to: "READY_FOR_EXECUTION",
        fromApprovalStatus: "PENDING",
        toApprovalStatus: "PENDING",
        finalApproved: true,
      }),
    (err: unknown) =>
      err instanceof OperationalLifecycleError &&
      err.code === "FINAL_APPROVAL_REQUIRED",
  );
  assert.doesNotThrow(() =>
    assertLifecycleStageTransitionWithApproval({
      from: "APPROVAL_PENDING",
      to: "READY_FOR_EXECUTION",
      fromApprovalStatus: "PENDING",
      toApprovalStatus: "APPROVED",
      finalApproved: true,
    }),
  );

  // Cannot close before report distribution
  assert.throws(
    () =>
      assertLifecycleStageTransitionWithApproval({
        from: "REPORTING_PENDING",
        to: "CLOSED",
        fromApprovalStatus: "APPROVED",
        toApprovalStatus: "APPROVED",
        reportDistributed: false,
      }),
    (err: unknown) =>
      err instanceof OperationalLifecycleError &&
      err.code === "REPORT_DISTRIBUTION_REQUIRED",
  );
  assert.doesNotThrow(() =>
    assertLifecycleStageTransitionWithApproval({
      from: "REPORTING_PENDING",
      to: "CLOSED",
      fromApprovalStatus: "APPROVED",
      toApprovalStatus: "APPROVED",
      reportDistributed: true,
    }),
  );

  // Evidence rejection must preserve original approval status
  assert.throws(
    () =>
      assertLifecycleStageTransitionWithApproval({
        from: "EVIDENCE_SUBMITTED",
        to: "REJECTED",
        fromApprovalStatus: "APPROVED",
        toApprovalStatus: "REJECTED",
      }),
    (err: unknown) =>
      err instanceof OperationalLifecycleError &&
      err.code === "APPROVAL_STATUS_MUTATION_FORBIDDEN",
  );
  assert.doesNotThrow(() =>
    assertLifecycleStageTransitionWithApproval({
      from: "EVIDENCE_SUBMITTED",
      to: "REJECTED",
      fromApprovalStatus: "PURCHASED",
      toApprovalStatus: "PURCHASED",
    }),
  );

  // Approval rejection requires approvalStatus === REJECTED
  assert.throws(
    () =>
      assertLifecycleStageTransitionWithApproval({
        from: "APPROVAL_PENDING",
        to: "REJECTED",
        fromApprovalStatus: "PENDING",
        toApprovalStatus: "PENDING",
      }),
    (err: unknown) =>
      err instanceof OperationalLifecycleError &&
      err.code === "APPROVAL_COMPATIBILITY_VIOLATION",
  );
  assert.doesNotThrow(() =>
    assertLifecycleStageTransitionWithApproval({
      from: "APPROVAL_PENDING",
      to: "REJECTED",
      fromApprovalStatus: "PENDING",
      toApprovalStatus: "REJECTED",
    }),
  );
});

test("lifecycle stage compatibility is strict and prevents AWAITING_OPERATIONAL_AUTH misuse", () => {
  assert.equal(
    isLifecycleStageCompatibleWithApproval({
      approvalStatus: "PENDING",
      lifecycleStage: "AWAITING_OPERATIONAL_AUTH",
      isPreventiveOperational: false,
    }),
    false,
  );
  assert.equal(
    isLifecycleStageCompatibleWithApproval({
      approvalStatus: "PENDING",
      lifecycleStage: "AWAITING_OPERATIONAL_AUTH",
    }),
    false,
  );
  assert.equal(
    isLifecycleStageCompatibleWithApproval({
      approvalStatus: "PENDING",
      lifecycleStage: "AWAITING_OPERATIONAL_AUTH",
      isPreventiveOperational: true,
    }),
    true,
  );
  assert.equal(
    isLifecycleStageCompatibleWithApproval({
      approvalStatus: "PENDING",
      lifecycleStage: "APPROVAL_PENDING",
      isPreventiveOperational: true,
    }),
    false,
  );
  assert.equal(
    isLifecycleStageCompatibleWithApproval({
      approvalStatus: "REJECTED",
      lifecycleStage: "REJECTED",
      rejectionContext: "EVIDENCE",
    }),
    false,
  );
  assert.equal(
    isLifecycleStageCompatibleWithApproval({
      approvalStatus: "APPROVED",
      lifecycleStage: "REJECTED",
      rejectionContext: "EVIDENCE",
    }),
    true,
  );
  assert.equal(
    isLifecycleStageCompatibleWithApproval({
      approvalStatus: "PENDING",
      lifecycleStage: "IN_EXECUTION",
    }),
    false,
  );
  assert.equal(
    isLifecycleStageCompatibleWithApproval({
      approvalStatus: "CANCELLED",
      lifecycleStage: "CLOSED",
    }),
    false,
  );
});

test("preventive occurrences cannot bypass operational authorization", () => {
  assert.equal(canTransitionOccurrenceStatus("DUE", "IN_EXECUTION"), false);
  assert.equal(canTransitionOccurrenceStatus("DUE", "COMPLETED"), false);
  assert.equal(
    canTransitionOccurrenceStatus("DUE", "AWAITING_AUTHORIZATION"),
    true,
  );
  assert.equal(
    canTransitionOccurrenceStatus("AWAITING_AUTHORIZATION", "AUTHORIZED"),
    true,
  );
  assert.equal(
    canTransitionOccurrenceStatus("AUTHORIZED", "IN_EXECUTION"),
    true,
  );
  assert.equal(
    canTransitionOccurrenceStatus("IN_EXECUTION", "COMPLETED"),
    true,
  );
  assert.equal(canTransitionOccurrenceStatus("COMPLETED", "DUE"), false);

  assert.throws(
    () => assertOccurrenceStatusTransition("DUE", "IN_EXECUTION"),
    (err: unknown) =>
      err instanceof OperationalLifecycleError &&
      err.code === "INVALID_OCCURRENCE_TRANSITION",
  );
});

test("evidence ownership restricts submission to original requester and blocks self-verification", () => {
  assert.deepEqual(
    evaluateEvidenceSubmissionOwnership({
      actorUserId: "user-req",
      actorOrganizationId: "org-1",
      targetOrganizationId: "org-1",
      originalRequesterId: "user-req",
    }),
    { allowed: true },
  );
  assert.deepEqual(
    evaluateEvidenceSubmissionOwnership({
      actorUserId: "user-other",
      actorOrganizationId: "org-1",
      targetOrganizationId: "org-1",
      originalRequesterId: "user-req",
    }),
    { allowed: false, reason: "NOT_ORIGINAL_REQUESTER" },
  );
  assert.deepEqual(
    evaluateEvidenceVerificationSeparation({
      verifierUserId: "user-req",
      verifierOrganizationId: "org-1",
      targetOrganizationId: "org-1",
      submittedById: "user-req",
    }),
    { allowed: false, reason: "SELF_VERIFICATION_PROHIBITED" },
  );
  assert.deepEqual(
    evaluateEvidenceVerificationSeparation({
      verifierUserId: "user-verifier",
      verifierOrganizationId: "org-1",
      targetOrganizationId: "org-1",
      submittedById: "user-req",
      originalRequesterId: "user-req",
    }),
    { allowed: true },
  );
});

test("preventive cycle key is stable by scheduleId and positive integer cycleSequence", () => {
  const key1 = buildPreventiveCycleKey({
    scheduleId: "sched-1",
    cycleSequence: 1,
  });
  const key1Again = buildPreventiveCycleKey({
    scheduleId: "sched-1",
    cycleSequence: 1,
  });
  const key2 = buildPreventiveCycleKey({
    scheduleId: "sched-1",
    cycleSequence: 2,
  });
  const otherSchedKey = buildPreventiveCycleKey({
    scheduleId: "sched-2",
    cycleSequence: 1,
  });

  assert.equal(key1, key1Again);
  assert.notEqual(key1, key2);
  assert.notEqual(key1, otherSchedKey);

  assert.throws(() =>
    buildPreventiveCycleKey({ scheduleId: "", cycleSequence: 1 }),
  );
  assert.throws(() =>
    buildPreventiveCycleKey({ scheduleId: "sched-1", cycleSequence: 0 }),
  );
  assert.throws(() =>
    buildPreventiveCycleKey({ scheduleId: "sched-1", cycleSequence: -2 }),
  );
  assert.throws(() =>
    buildPreventiveCycleKey({ scheduleId: "sched-1", cycleSequence: 1.5 }),
  );
});

test("missing or mismatched workflow instance/version fails closed without falling back to org config", async () => {
  let orgConfigQueried = false;
  const txMissingInstance = {
    approvalWorkflowInstance: { findFirst: async () => null },
    approvalWorkflowVersion: { findFirst: async () => null },
    operationalResponsibilityConfig: {
      findFirst: async () => {
        orgConfigQueried = true;
        return { roleId: "org-fallback-role" };
      },
    },
    organizationRole: {
      findFirst: async () => ({
        id: "org-fallback-role",
        name: "Org Fallback",
        slug: "org-fallback",
        status: "ACTIVE",
      }),
    },
  } as unknown as Prisma.TransactionClient;

  const missingInst = await resolveEvidenceVerificationRole({
    organizationId: "org-1",
    workflowInstanceId: "inst-missing",
    tx: txMissingInstance,
  });
  assert.equal(missingInst.allowed, false);
  assert.equal(orgConfigQueried, false);
  assert.match(missingInst.reason ?? "", /instance not found/i);

  const missingVer = await resolveEvidenceVerificationRole({
    organizationId: "org-1",
    workflowVersionId: "ver-missing",
    tx: txMissingInstance,
  });
  assert.equal(missingVer.allowed, false);
  assert.equal(orgConfigQueried, false);
  assert.match(missingVer.reason ?? "", /version not found/i);

  const txMismatch = {
    approvalWorkflowInstance: {
      findFirst: async () => ({
        workflowVersionId: "ver-actual",
        evidenceVerificationRoleId: "role-1",
        finalResponsibleRoleId: null,
        workflowVersion: {
          evidenceVerificationRoleId: null,
          finalResponsibleRoleId: null,
        },
      }),
    },
    operationalResponsibilityConfig: {
      findFirst: async () => {
        orgConfigQueried = true;
        return { roleId: "org-fallback-role" };
      },
    },
  } as unknown as Prisma.TransactionClient;

  const mismatch = await resolveEvidenceVerificationRole({
    organizationId: "org-1",
    workflowInstanceId: "inst-1",
    workflowVersionId: "ver-other",
    tx: txMismatch,
  });
  assert.equal(mismatch.allowed, false);
  assert.equal(orgConfigQueried, false);
  assert.match(mismatch.reason ?? "", /does not match/i);
});

test("missing or inactive responsibility configuration fails closed", async () => {
  const emptyTx = {
    operationalResponsibilityConfig: { findFirst: async () => null },
    organizationRole: { findFirst: async () => null },
  } as unknown as Prisma.TransactionClient;

  const evRes = await resolveEvidenceVerificationRole({
    organizationId: "org-1",
    tx: emptyTx,
  });
  assert.equal(evRes.allowed, false);

  const pmRes = await resolvePreventiveAuthorizationRole({
    organizationId: "org-1",
    tx: emptyTx,
  });
  assert.equal(pmRes.allowed, false);

  const inactiveUserTx = {
    operationalResponsibilityConfig: {
      findFirst: async () => ({ roleId: "role-tm" }),
    },
    organizationRole: {
      findFirst: async () => ({
        id: "role-tm",
        name: "Transport Manager",
        slug: "transport-manager",
        status: "ACTIVE",
      }),
    },
    user: { findFirst: async () => null },
  } as unknown as Prisma.TransactionClient;

  const verifierInactive = await evaluateEvidenceVerifierEligibility({
    organizationId: "org-1",
    userId: "user-inactive",
    userOrganizationId: "org-1",
    domain: "FUEL",
    submittedById: "user-submitter",
    tx: inactiveUserTx,
  });
  assert.equal(verifierInactive.allowed, false);

  const authorizerInactive = await evaluatePreventiveAuthorizerEligibility({
    organizationId: "org-1",
    userId: "user-inactive",
    tx: inactiveUserTx,
  });
  assert.equal(authorizerInactive.allowed, false);
});

test("evidence verification role defaults to Issue #83 final responsible role when no override exists", async () => {
  const tx = {
    approvalWorkflowInstance: {
      findFirst: async () => ({
        workflowVersionId: "ver-1",
        evidenceVerificationRoleId: null,
        finalResponsibleRoleId: "role-final",
        workflowVersion: {
          evidenceVerificationRoleId: null,
          finalResponsibleRoleId: "role-final",
        },
      }),
    },
    organizationRole: {
      findFirst: async ({ where }: { where: { id: string } }) =>
        where.id === "role-final"
          ? {
              id: "role-final",
              name: "Finance Director",
              slug: "finance-director",
              status: "ACTIVE",
            }
          : null,
    },
  } as unknown as Prisma.TransactionClient;

  const resolved = await resolveEvidenceVerificationRole({
    organizationId: "org-1",
    workflowInstanceId: "inst-1",
    workflowVersionId: "ver-1",
    tx,
  });
  assert.equal(resolved.allowed, true);
  assert.equal(resolved.roleId, "role-final");
  assert.equal(resolved.source, "FINAL_RESPONSIBLE_ROLE_DEFAULT");
});

test("transportation workflow categories remain unchanged and separate from final responsibility", () => {
  for (const cat of TRANSPORTATION_CATEGORY_GROUP) {
    assert.equal(isTransportationCategory(cat), true);
    assert.equal(isFinalResponsibilityEligibleCategory(cat), false);
  }
  for (const cat of FUEL_MAINTENANCE_CATEGORY_GROUP) {
    assert.equal(isTransportationCategory(cat), false);
    assert.equal(isFinalResponsibilityEligibleCategory(cat), true);
  }
});
