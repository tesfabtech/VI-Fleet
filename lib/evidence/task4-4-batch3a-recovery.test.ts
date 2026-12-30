import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { BUILT_IN_ROLES, PERMISSIONS, type ActiveAssignment } from "@/lib/rbac";
import {
  evaluateDistributionRecoveryAuth,
  evaluateReportRecipientConfigAuth,
  validateManualRetryEligibility,
  type RecoveryAuthInput,
} from "./report-distribution-recovery";

function orgAdminAssignment(
  overrides: Partial<ActiveAssignment> = {},
): ActiveAssignment {
  return {
    id: "a-1",
    roleId: "r-admin",
    roleSlug: BUILT_IN_ROLES.ORG_ADMIN,
    roleName: "Organization Administrator",
    roleType: "BUILT_IN",
    scope: { type: "ORGANIZATION", organizationId: "org-1" },
    permissions: new Set<string>([PERMISSIONS.ORG_UPDATE]),
    ...overrides,
  };
}

function makeAuthCtx(
  overrides: Partial<RecoveryAuthInput> & { perms?: string[] } = {},
): RecoveryAuthInput {
  const perms = new Set(overrides.perms ?? []);
  return {
    userId: "u-admin",
    organizationId: "org-1",
    isSystemAdministrator: false,
    assignments: [],
    hasPermission: (code: string) => perms.has(code),
    ...overrides,
  };
}

test("Task 4.4 Batch 3A: evaluateReportRecipientConfigAuth enforces active RBAC org-admin + ORG_UPDATE", () => {
  // Unauthenticated rejected
  assert.equal(
    evaluateReportRecipientConfigAuth(makeAuthCtx({ userId: null })).code,
    "UNAUTHENTICATED",
  );

  // Inactive/missing org membership rejected
  assert.equal(
    evaluateReportRecipientConfigAuth(makeAuthCtx({ organizationId: null })).code,
    "ORGANIZATION_REQUIRED",
  );

  // System administrator rejected per /organization/settings policy
  assert.equal(
    evaluateReportRecipientConfigAuth(
      makeAuthCtx({
        isSystemAdministrator: true,
        assignments: [orgAdminAssignment()],
        perms: [PERMISSIONS.ORG_UPDATE],
      }),
    ).code,
    "SYSTEM_ADMIN_NOT_ALLOWED",
  );

  // Legacy-role-only admin (no active assignment) rejected
  assert.equal(
    evaluateReportRecipientConfigAuth(
      makeAuthCtx({
        assignments: [],
        perms: [PERMISSIONS.ORG_UPDATE],
      }),
    ).code,
    "ORG_ADMIN_REQUIRED",
  );

  // Custom role spoofing org-admin slug rejected
  assert.equal(
    evaluateReportRecipientConfigAuth(
      makeAuthCtx({
        assignments: [orgAdminAssignment({ roleType: "CUSTOM" })],
        perms: [PERMISSIONS.ORG_UPDATE],
      }),
    ).code,
    "ORG_ADMIN_REQUIRED",
  );

  // Department-scoped admin rejected
  assert.equal(
    evaluateReportRecipientConfigAuth(
      makeAuthCtx({
        assignments: [
          orgAdminAssignment({
            scope: { type: "DEPARTMENT", organizationId: "org-1", departmentId: "d-1" },
          }),
        ],
        perms: [PERMISSIONS.ORG_UPDATE],
      }),
    ).code,
    "ORG_ADMIN_REQUIRED",
  );

  // Missing ORG_UPDATE rejected
  assert.equal(
    evaluateReportRecipientConfigAuth(
      makeAuthCtx({
        assignments: [orgAdminAssignment()],
        perms: [],
      }),
    ).code,
    "PERMISSION_DENIED",
  );

  // Active built-in org admin (and vice org admin) with ORG_UPDATE accepted
  assert.equal(
    evaluateReportRecipientConfigAuth(
      makeAuthCtx({
        assignments: [orgAdminAssignment()],
        perms: [PERMISSIONS.ORG_UPDATE],
      }),
    ).allowed,
    true,
  );
  assert.equal(
    evaluateReportRecipientConfigAuth(
      makeAuthCtx({
        assignments: [orgAdminAssignment({ roleSlug: BUILT_IN_ROLES.VICE_ORG_ADMIN })],
        perms: [PERMISSIONS.ORG_UPDATE],
      }),
    ).allowed,
    true,
  );
});

test("Task 4.4 Batch 3A: evaluateDistributionRecoveryAuth requires active built-in org admin", () => {
  assert.equal(
    evaluateDistributionRecoveryAuth(makeAuthCtx({ userId: null })).code,
    "UNAUTHENTICATED",
  );
  assert.equal(
    evaluateDistributionRecoveryAuth(makeAuthCtx({ organizationId: null })).code,
    "ORGANIZATION_REQUIRED",
  );
  assert.equal(
    evaluateDistributionRecoveryAuth(makeAuthCtx({ assignments: [] })).code,
    "ORG_ADMIN_REQUIRED",
  );
  assert.equal(
    evaluateDistributionRecoveryAuth(
      makeAuthCtx({ assignments: [orgAdminAssignment({ roleType: "CUSTOM" })] }),
    ).code,
    "ORG_ADMIN_REQUIRED",
  );
  assert.equal(
    evaluateDistributionRecoveryAuth(
      makeAuthCtx({ assignments: [orgAdminAssignment()] }),
    ).allowed,
    true,
  );
});

test("Task 4.4 Batch 3A: validateManualRetryEligibility accepts only FAILED_PERMANENT with active same-org recipient", () => {
  const base = {
    organizationId: "org-1",
    distributionOrganizationId: "org-1",
    distributionStatus: "FAILED_PERMANENT",
    recipientOrganizationId: "org-1",
    recipientStatus: "ACTIVE",
    recipientDeletedAt: null,
  };

  // Eligible happy path
  assert.equal(validateManualRetryEligibility(base).allowed, true);

  // Non-eligible statuses rejected
  for (const status of [
    "PENDING",
    "PROCESSING",
    "DELIVERED",
    "FAILED_RETRYABLE",
    "UNKNOWN_STATUS",
  ]) {
    const res = validateManualRetryEligibility({
      ...base,
      distributionStatus: status,
    });
    assert.equal(res.allowed, false, `Expected rejection for status ${status}`);
    assert.equal(res.code, "INVALID_DISTRIBUTION_STATUS");
  }

  // Inactive / deleted / cross-org recipient rejected
  assert.equal(
    validateManualRetryEligibility({ ...base, recipientStatus: "INACTIVE" }).code,
    "RECIPIENT_INACTIVE",
  );
  assert.equal(
    validateManualRetryEligibility({ ...base, recipientDeletedAt: new Date() }).code,
    "RECIPIENT_INACTIVE",
  );
  assert.equal(
    validateManualRetryEligibility({ ...base, recipientOrganizationId: "org-2" }).code,
    "RECIPIENT_INACTIVE",
  );

  // Cross-org distribution rejected
  assert.equal(
    validateManualRetryEligibility({ ...base, distributionOrganizationId: "org-2" }).code,
    "DISTRIBUTION_NOT_FOUND",
  );
});

test("Task 4.4 Batch 3A: static contracts confirm atomic +1 max_attempts, no attempt_count reset, FOR UPDATE recovery, and reused services", () => {
  const recoverySrc = fs.readFileSync(
    path.join(process.cwd(), "lib/evidence/report-distribution-recovery.ts"),
    "utf8",
  );
  const actionsSrc = fs.readFileSync(
    path.join(process.cwd(), "lib/evidence/report-distribution-recovery-actions.ts"),
    "utf8",
  );

  // Reuses existing services verbatim
  assert.match(recoverySrc, /upsertOperationalResponsibilityConfig\(/);
  assert.match(recoverySrc, /resolveReportRecipientsInTx\(/);
  assert.match(recoverySrc, /enqueueReportDistributionsInTx\(/);

  // Manual retry increments max_attempts by +1 and NEVER resets attempt_count
  assert.match(recoverySrc, /max_attempts = max_attempts \+ 1/);
  assert.doesNotMatch(recoverySrc, /attempt_count\s*=\s*0/);
  assert.match(recoverySrc, /AND status = 'FAILED_PERMANENT'/);
  assert.match(recoverySrc, /AND attempt_count = \$\{existing\.attemptCount\}/);

  // Missing-recipient recovery locks report row and refuses to overwrite existing rows
  assert.match(recoverySrc, /FROM expenditure_verification_reports WHERE id = \$1::uuid AND organization_id = \$2::uuid FOR UPDATE/);
  assert.match(recoverySrc, /DISTRIBUTIONS_ALREADY_EXIST/);
  assert.match(recoverySrc, /NO_ELIGIBLE_RECIPIENTS/);

  // Actions derive organizationId and actorUserId solely from requireAuthorizationContext()
  assert.match(actionsSrc, /"use server"/);
  assert.match(actionsSrc, /requireAuthorizationContext\(\)/);
  assert.match(actionsSrc, /organizationId:\s*context\.organizationId/);
  assert.match(actionsSrc, /actorUserId:\s*context\.userId/);
  assert.doesNotMatch(actionsSrc, /input\.organizationId|input\.actorUserId/);

  // Audit logs MUST be emitted strictly AFTER prisma.$transaction(...) resolves
  assert.equal((recoverySrc.match(/const result = await prisma\.\$transaction/g) ?? []).length, 3);
  assert.equal((recoverySrc.match(/\}\);\s*\n\s*console\.info\(/g) ?? []).length, 3);
});
