import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";

function readRepoFile(relPath: string): string {
  return fs.readFileSync(path.join(process.cwd(), relPath), "utf8");
}

function extractFunctionBody(src: string, fnSignature: string): string {
  const start = src.indexOf(fnSignature);
  assert.ok(start !== -1, `Function not found: ${fnSignature}`);
  const nextExport = src.indexOf("\nexport async function ", start + fnSignature.length);
  return nextExport === -1 ? src.slice(start) : src.slice(start, nextExport);
}

// ============================================================
// Phase 2A: Maintenance Execution Permissions & Fallback Removal
// ============================================================

test("Phase 2A: schedule, start, and complete maintenance require MAINTENANCE_UPDATE (not APPROVE)", () => {
  const src = readRepoFile("lib/maintenance/request-service.ts");

  for (const fn of [
    "export async function scheduleMaintenanceRequest(",
    "export async function startMaintenanceWork(",
    "export async function completeMaintenanceRequest(",
  ]) {
    const body = extractFunctionBody(src, fn);
    assert.ok(
      body.includes("context.requirePermission(PERMISSIONS.MAINTENANCE_UPDATE"),
      `${fn} must require MAINTENANCE_UPDATE`,
    );
    assert.equal(
      body.includes("PERMISSIONS.MAINTENANCE_REQUEST_APPROVE"),
      false,
      `${fn} must not use MAINTENANCE_REQUEST_APPROVE`,
    );
  }
});

test("Phase 2A: decideMaintenanceRequest keeps APPROVE/REJECT and throws ConflictError when no workflow instance exists", () => {
  const src = readRepoFile("lib/maintenance/request-service.ts");
  const body = extractFunctionBody(src, "export async function decideMaintenanceRequest(");

  assert.ok(body.includes("context.requirePermission(PERMISSIONS.MAINTENANCE_REQUEST_APPROVE"));
  assert.ok(body.includes("context.requirePermission(PERMISSIONS.MAINTENANCE_REQUEST_REJECT"));
  assert.ok(body.includes("throw new ConflictError("));
  assert.ok(body.includes("has no associated approval workflow instance and cannot be decided directly"));
  assert.equal(
    body.includes('input.action === "APPROVE" ? "APPROVED" : "REJECTED"'),
    false,
    "Direct-update fallback must be removed",
  );
});

// ============================================================
// Phase 2B: Fuel Lifecycle & Distinct VerificationStatus.REJECTED
// ============================================================

test("Phase 2B: VerificationStatus schema and migration include REJECTED", () => {
  const schema = readRepoFile("prisma/schema.prisma");
  const enumStart = schema.indexOf("enum VerificationStatus {");
  assert.ok(enumStart !== -1);
  const enumEnd = schema.indexOf("}", enumStart);
  const enumBlock = schema.slice(enumStart, enumEnd);
  assert.ok(enumBlock.includes("PENDING"));
  assert.ok(enumBlock.includes("VERIFIED"));
  assert.ok(enumBlock.includes("RETURNED"));
  assert.ok(enumBlock.includes("REJECTED"));

  const migration = readRepoFile(
    "prisma/migrations/20261227112000_add_rejected_verification_status/migration.sql",
  );
  assert.ok(migration.includes(`ALTER TYPE "VerificationStatus" ADD VALUE IF NOT EXISTS 'REJECTED';`));
});

test("Phase 2B: createFuelPurchaseReport keeps PURCHASED and verifyFuelPurchaseReport delegates to decideExpenditureRevision (Task 3)", () => {
  const src = readRepoFile("lib/fuel/purchase-report-service.ts");
  const revisionSrc = readRepoFile("lib/evidence/report-revision-service.ts");

  const createBody = extractFunctionBody(src, "export async function createFuelPurchaseReport(");
  assert.ok(
    createBody.includes('status: fuelRequest.status === "FULFILLED" ? "FULFILLED" : "PURCHASED"'),
    "Submitting a purchase report must keep the request PURCHASED while awaiting verification",
  );
  assert.equal(
    createBody.includes('status: "FULFILLED",'),
    false,
    "Must not unconditionally set FULFILLED before verification",
  );

  const verifyBody = extractFunctionBody(src, "export async function verifyFuelPurchaseReport(");
  assert.ok(verifyBody.includes("decideExpenditureRevision("), "Must delegate to immutable revision decision service");
  assert.ok(verifyBody.includes("PERMISSIONS.FUEL_PURCHASE_REPORT_VERIFY"));
  assert.ok(verifyBody.includes("if (!latestRevision)"), "Must fail closed when no submitted revision exists");
  assert.equal(
    verifyBody.includes('status: "FULFILLED"'),
    false,
    "Task 3 must NOT prematurely set FuelRequest.status to FULFILLED on verification",
  );

  const decideBody = extractFunctionBody(revisionSrc, "export async function decideExpenditureRevision(");
  assert.ok(decideBody.includes("evaluateEvidenceVerifierEligibility("), "Must enforce verifier eligibility & non-self-verification");
  assert.ok(decideBody.includes('"EVIDENCE_VERIFIED"'));
  assert.ok(decideBody.includes('"EVIDENCE_RETURNED"'));
  assert.ok(decideBody.includes('"REJECTED"'));
});

test("Phase 2B: verifyMaintenanceCostReport delegates to decideExpenditureRevision and preserves REJECTED semantics", () => {
  const src = readRepoFile("lib/maintenance/cost-report-service.ts");
  const verifyBody = extractFunctionBody(src, "export async function verifyMaintenanceCostReport(");
  const inTxBody = extractFunctionBody(src, "export async function verifyMaintenanceCostReportInTx(");

  assert.ok(verifyBody.includes("decideExpenditureRevision("), "Must delegate to immutable revision decision service");
  assert.ok(verifyBody.includes("PERMISSIONS.MAINTENANCE_COST_REPORT_VERIFY"));
  assert.ok(verifyBody.includes("if (!latestRevision)"), "Must fail closed when no submitted revision exists");

  assert.ok(inTxBody.includes("if (existing.currentRevisionNumber > 0)"), "Legacy internal tx helper must block revision-managed reports");
  assert.ok(inTxBody.includes("if (existing.submittedById === actor.userId)"), "Legacy internal tx helper retains self-verification guard");
  assert.ok(inTxBody.includes('newVerificationStatus = "VERIFIED"'));
  assert.ok(inTxBody.includes('newVerificationStatus = "RETURNED"'));
  assert.ok(inTxBody.includes('newVerificationStatus = "REJECTED"'));
});

// ============================================================
// Phase 2C: Cancellation Ownership Enforcement
// ============================================================

test("Phase 2C: cancelFuelRequest requires requester ownership OR APPROVE/REJECT authority", () => {
  const src = readRepoFile("lib/fuel/request-service.ts");
  const body = extractFunctionBody(src, "export async function cancelFuelRequest(");

  assert.ok(body.includes("PERMISSIONS.FUEL_REQUEST_APPROVE"));
  assert.ok(body.includes("PERMISSIONS.FUEL_REQUEST_REJECT"));
  assert.ok(body.includes("PERMISSIONS.FUEL_REQUEST_CREATE"));
  assert.ok(body.includes("if (!canManageOrApprove && existing.requestedById !== actor.userId)"));
  assert.ok(body.includes("throw new ForbiddenError("));
});

test("Phase 2C: cancelMaintenanceRequest requires requester ownership OR APPROVE/REJECT authority", () => {
  const src = readRepoFile("lib/maintenance/request-service.ts");
  const body = extractFunctionBody(src, "export async function cancelMaintenanceRequest(");

  assert.ok(body.includes("PERMISSIONS.MAINTENANCE_REQUEST_APPROVE"));
  assert.ok(body.includes("PERMISSIONS.MAINTENANCE_REQUEST_REJECT"));
  assert.ok(body.includes("PERMISSIONS.MAINTENANCE_REQUEST_CREATE"));
  assert.ok(body.includes("if (!canManageOrApprove && existing.requestedById !== actor.userId)"));
  assert.ok(body.includes("throw new ForbiddenError("));
});

test("Phase 2 UI: maintenance detail page labels REJECTED verificationStatus distinctively", () => {
  const src = readRepoFile("app/dashboard/maintenance/[id]/page.tsx");
  assert.ok(src.includes('REJECTED: "Rejected"'));
  assert.ok(src.includes('report.verificationStatus === "REJECTED"'));
});
