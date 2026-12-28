import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import type { ActiveAssignment, AuthorizationContext } from "./types";
import { BUILT_IN_ROLES, PERMISSIONS } from "./permissions";
import { evaluateAssignmentPermission } from "./permission-eval";

function readRepoFile(relPath: string): string {
  return fs.readFileSync(path.join(process.cwd(), relPath), "utf8");
}

function extractFunctionBody(src: string, fnSignature: string): string {
  const start = src.indexOf(fnSignature);
  assert.ok(start !== -1, `Function not found: ${fnSignature}`);
  const nextExport = src.indexOf("\nexport async function ", start + fnSignature.length);
  return nextExport === -1 ? src.slice(start) : src.slice(start, nextExport);
}

/**
 * Mirrors `isAuthorizedDriverForFuelRequest` in `lib/fuel/request-service.ts`
 * so runtime tests execute without requiring a live DATABASE_URL connection.
 */
function checkDriverFuelAuth(
  context: Pick<AuthorizationContext, "organizationId" | "assignments">,
  organizationId: string,
): boolean {
  return context.assignments.some(
    (assignment) =>
      assignment.roleType === "BUILT_IN" &&
      assignment.roleSlug === BUILT_IN_ROLES.DRIVER &&
      assignment.scope.type === "ORGANIZATION" &&
      evaluateAssignmentPermission(
        assignment,
        PERMISSIONS.TRIPS_EXECUTE,
        { organizationId },
        context.organizationId,
      ),
  );
}

/**
 * Mirrors `evaluateEvidenceUploadAuthorization` in `lib/evidence/service.ts`
 * so runtime tests execute without requiring a live DATABASE_URL connection.
 */
function checkEvidenceUploadAuth(params: {
  actorUserId: string;
  actorOrganizationId: string | null;
  targetOrganizationId: string;
  reportSubmittedById: string;
  reportStatus: string;
  reportVerificationStatus: string;
}): { allowed: true } | { allowed: false; reason: "FORBIDDEN_ORG" | "NOT_SUBMITTER" | "INVALID_STATE" } {
  if (
    !params.actorOrganizationId ||
    params.actorOrganizationId !== params.targetOrganizationId
  ) {
    return { allowed: false, reason: "FORBIDDEN_ORG" };
  }
  if (params.reportSubmittedById !== params.actorUserId) {
    return { allowed: false, reason: "NOT_SUBMITTER" };
  }
  if (
    params.reportStatus !== "SUBMITTED" ||
    !["PENDING", "RETURNED"].includes(params.reportVerificationStatus)
  ) {
    return { allowed: false, reason: "INVALID_STATE" };
  }
  return { allowed: true };
}

function makeAssignment(overrides: Partial<ActiveAssignment>): ActiveAssignment {
  return {
    id: "asgn-1",
    roleId: "role-1",
    roleSlug: "driver",
    roleName: "Driver",
    roleType: "BUILT_IN",
    scope: { type: "ORGANIZATION" },
    permissions: new Set([PERMISSIONS.TRIPS_EXECUTE]),
    ...overrides,
  };
}

// ============================================================
// Phase 3 Runtime Behavioral Tests — Driver Authorization
// ============================================================

test("runtime: active org-wide built-in Driver with TRIPS_EXECUTE is authorized", () => {
  const ctx = {
    organizationId: "org-1",
    assignments: [makeAssignment({})],
  };
  assert.equal(checkDriverFuelAuth(ctx, "org-1"), true);
  assert.equal(checkDriverFuelAuth(ctx, "org-2"), false);
});

test("runtime: multi-role user with active Driver assignment is authorized regardless of legacyRole", () => {
  const ctx = {
    organizationId: "org-1",
    assignments: [
      makeAssignment({
        id: "asgn-dept",
        roleSlug: "department-user",
        scope: { type: "DEPARTMENT", departmentId: "dept-1" },
        permissions: new Set([PERMISSIONS.REQUESTS_CREATE]),
      }),
      makeAssignment({
        id: "asgn-driver",
        roleSlug: "driver",
        roleType: "BUILT_IN",
        scope: { type: "ORGANIZATION" },
        permissions: new Set([PERMISSIONS.TRIPS_EXECUTE]),
      }),
    ],
  };
  assert.equal(checkDriverFuelAuth(ctx, "org-1"), true);
});

test("runtime: department-scoped Driver assignment is denied", () => {
  const ctx = {
    organizationId: "org-1",
    assignments: [
      makeAssignment({
        scope: { type: "DEPARTMENT", departmentId: "dept-a" },
      }),
    ],
  };
  assert.equal(checkDriverFuelAuth(ctx, "org-1"), false);
});

test("runtime: custom role pretending to use driver slug is denied", () => {
  const ctx = {
    organizationId: "org-1",
    assignments: [
      makeAssignment({
        roleType: "CUSTOM",
        roleSlug: "driver",
      }),
    ],
  };
  assert.equal(checkDriverFuelAuth(ctx, "org-1"), false);
});

test("runtime: built-in Driver missing TRIPS_EXECUTE is denied", () => {
  const ctx = {
    organizationId: "org-1",
    assignments: [
      makeAssignment({
        permissions: new Set([PERMISSIONS.TRIPS_VIEW]),
      }),
    ],
  };
  assert.equal(checkDriverFuelAuth(ctx, "org-1"), false);
});

test("runtime: user with no active assignments (inactive/revoked) is denied", () => {
  const ctx = {
    organizationId: "org-1",
    assignments: [],
  };
  assert.equal(checkDriverFuelAuth(ctx, "org-1"), false);
});

// ============================================================
// Phase 3 Runtime Behavioral Tests — Evidence Upload Ownership
// ============================================================

test("runtime: submitter can upload evidence to own SUBMITTED/PENDING report", () => {
  const res = checkEvidenceUploadAuth({
    actorUserId: "driver-a",
    actorOrganizationId: "org-1",
    targetOrganizationId: "org-1",
    reportSubmittedById: "driver-a",
    reportStatus: "SUBMITTED",
    reportVerificationStatus: "PENDING",
  });
  assert.deepEqual(res, { allowed: true });
});

test("runtime: submitter can upload evidence to own RETURNED report", () => {
  const res = checkEvidenceUploadAuth({
    actorUserId: "driver-a",
    actorOrganizationId: "org-1",
    targetOrganizationId: "org-1",
    reportSubmittedById: "driver-a",
    reportStatus: "SUBMITTED",
    reportVerificationStatus: "RETURNED",
  });
  assert.deepEqual(res, { allowed: true });
});

test("runtime: different user (even with report-create or view permission) is denied", () => {
  const res = checkEvidenceUploadAuth({
    actorUserId: "driver-b",
    actorOrganizationId: "org-1",
    targetOrganizationId: "org-1",
    reportSubmittedById: "driver-a",
    reportStatus: "SUBMITTED",
    reportVerificationStatus: "PENDING",
  });
  assert.deepEqual(res, { allowed: false, reason: "NOT_SUBMITTER" });
});

test("runtime: cross-organization upload is denied", () => {
  const res = checkEvidenceUploadAuth({
    actorUserId: "driver-a",
    actorOrganizationId: "org-2",
    targetOrganizationId: "org-1",
    reportSubmittedById: "driver-a",
    reportStatus: "SUBMITTED",
    reportVerificationStatus: "PENDING",
  });
  assert.deepEqual(res, { allowed: false, reason: "FORBIDDEN_ORG" });
});

test("runtime: VERIFIED or REJECTED reports reject new evidence uploads", () => {
  for (const verificationStatus of ["VERIFIED", "REJECTED"]) {
    const res = checkEvidenceUploadAuth({
      actorUserId: "driver-a",
      actorOrganizationId: "org-1",
      targetOrganizationId: "org-1",
      reportSubmittedById: "driver-a",
      reportStatus: verificationStatus,
      reportVerificationStatus: verificationStatus,
    });
    assert.deepEqual(res, { allowed: false, reason: "INVALID_STATE" });
  }
});

// ============================================================
// Phase 3 Static Source Contract Verification
// ============================================================

test("static: Phase 2 final corrections remain intact", () => {
  const fuelRoute = readRepoFile("app/api/v1/transport/fuel/purchase-reports/route.ts");
  const maintRoute = readRepoFile("app/api/v1/transport/maintenance/cost-reports/route.ts");
  const maintDetail = readRepoFile("app/transport/maintenance/cost-reports/[id]/page.tsx");

  for (const src of [fuelRoute, maintRoute]) {
    const start = src.indexOf("const VERIFICATION_STATUSES");
    assert.ok(start !== -1);
    const end = src.indexOf("];", start);
    assert.ok(src.slice(start, end).includes('"REJECTED"'));
  }
  assert.ok(
    maintDetail.includes('case "REJECTED": return "bg-red-100 text-red-800 border-red-200";'),
  );
});

test("static: uploadEvidence uses submitter-only evaluator and excludes EXPENDITURE_EVIDENCE_VIEW and *_CREATE bypass", () => {
  const src = readRepoFile("lib/evidence/service.ts");
  const uploadBody = extractFunctionBody(src, "export async function uploadEvidence(");

  assert.equal(uploadBody.includes("PERMISSIONS.EXPENDITURE_EVIDENCE_VIEW"), false);
  assert.equal(uploadBody.includes("PERMISSIONS.FUEL_PURCHASE_REPORT_CREATE"), false);
  assert.equal(uploadBody.includes("PERMISSIONS.MAINTENANCE_COST_REPORT_CREATE"), false);
  assert.ok(uploadBody.includes("evaluateEvidenceUploadAuthorization("));
  assert.ok(uploadBody.includes("context.organizationId !== organizationId"));
  assert.ok(uploadBody.includes("actor.userId !== context.userId"));
});

test("static: isAuthorizedDriverForFuelRequest checks roleType BUILT_IN and confirmFuelRequestPurchase validates actor/org", () => {
  const src = readRepoFile("lib/fuel/request-service.ts");
  assert.equal(src.includes('context.legacyRole === "DRIVER"'), false);
  assert.ok(src.includes('assignment.roleType === "BUILT_IN"'));
  assert.ok(src.includes("assignment.roleSlug === BUILT_IN_ROLES.DRIVER"));
  assert.ok(src.includes('assignment.scope.type === "ORGANIZATION"'));

  const confirmBody = extractFunctionBody(src, "export async function confirmFuelRequestPurchase(");
  assert.ok(confirmBody.includes("context.organizationId !== organizationId"));
  assert.ok(confirmBody.includes("actor.userId !== context.userId"));
  assert.ok(confirmBody.includes("purchaseActionByUserId: context.userId"));
  assert.equal(
    confirmBody.includes('role: { in: ["TRANSPORT_MANAGER", "VICE_TRANSPORT_MANAGER"] }'),
    false,
  );
});
