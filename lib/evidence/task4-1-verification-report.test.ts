import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import {
  buildVerificationReportSnapshot,
  generateVerificationReportNumber,
} from "./verification-report-service";

test("generateVerificationReportNumber is deterministic and domain-prefixed", () => {
  const verifiedAt = new Date("2026-12-29T14:30:00.000Z");
  const requestId = "12345678-abcd-ef01-2345-6789abcdef01";

  const fuelNo = generateVerificationReportNumber({
    domain: "FUEL_PURCHASE_REPORT",
    requestId,
    revisionNumber: 2,
    verifiedAt,
  });
  const maintNo = generateVerificationReportNumber({
    domain: "MAINTENANCE_COST_REPORT",
    requestId,
    revisionNumber: 1,
    verifiedAt,
  });

  assert.equal(fuelNo, "VRF-20261229-12345678-R02");
  assert.equal(maintNo, "VRM-20261229-12345678-R01");

  // Deterministic across retries
  assert.equal(
    fuelNo,
    generateVerificationReportNumber({
      domain: "FUEL_PURCHASE_REPORT",
      requestId,
      revisionNumber: 2,
      verifiedAt,
    }),
  );
});

test("buildVerificationReportSnapshot preserves LEGACY_UNAVAILABLE and excludes signed URLs", () => {
  const snapshot = buildVerificationReportSnapshot({
    reportNumber: "VRF-20261229-12345678-R01",
    generatedAt: "2026-12-29T14:30:00.000Z",
    organizationId: "org-1",
    domain: "FUEL_PURCHASE_REPORT",
    requestId: "12345678-abcd-ef01-2345-6789abcdef01",
    parentReportId: "rep-1",
    historicalApprovalSource: "LEGACY_UNAVAILABLE",
    approvedScopeSnapshot: null,
    preventiveAuthorizationSnapshot: null,
    approvalChain: [
      {
        decisionId: "dec-1",
        cycleNumber: 1,
        stageInstanceId: "stg-1",
        decisionType: "APPROVE",
        comment: "OK",
        decidedAt: "2026-12-28T10:00:00.000Z",
        approverId: "u-1",
        approverName: "Jane Doe",
        approverNameProvenance: "SNAPSHOT",
        matchedRoleId: "r-1",
        matchedRoleName: "Transport Manager",
        matchedRoleNameProvenance: "SNAPSHOT",
      },
    ],
    amendmentHistory: { workflowCycles: [], evidenceRevisions: [] },
    acceptedRevision: {
      revisionId: "rev-1",
      revisionNumber: 1,
      submittedAt: "2026-12-29T12:00:00.000Z",
      submittedById: "u-2",
      payloadSnapshot: { actualTotalCost: "2000.00" },
      parts: [],
      evidence: [
        {
          id: "ev-1",
          category: "RECEIPT",
          fileName: "receipt.jpg",
          mimeType: "image/jpeg",
          sizeBytes: 1024,
          uploadedById: "u-2",
          uploadedAt: "2026-12-29T11:55:00.000Z",
        },
      ],
    },
    verificationDecision: {
      decisionId: "vdec-1",
      action: "VERIFY",
      decidedById: "u-3",
      decidedByName: "John Verifier",
      decidedAt: "2026-12-29T14:30:00.000Z",
      reason: "Receipt matches",
    },
    legacyContextNotice:
      "No approval workflow instance exists for this request (legacy record).",
  });

  assert.equal(snapshot.schemaVersion, 1);
  assert.equal(snapshot.historicalApprovalSource, "LEGACY_UNAVAILABLE");
  assert.equal(snapshot.approvedScopeSnapshot, null);
  assert.equal(snapshot.approvalChain[0].approverNameProvenance, "SNAPSHOT");
  assert.equal("url" in snapshot.acceptedRevision.evidence[0], false);
});

test("Task 4.1 contracts: Cycle 1 snapshots complete, decision identity snapshotted, VERIFY transitions to REPORTING_PENDING", () => {
  const fuelSrc = fs.readFileSync(
    path.join(process.cwd(), "lib/fuel/request-service.ts"),
    "utf8",
  );
  for (const field of [
    "estimatedUnitPrice:",
    "currentOdometer:",
    "distanceKm:",
    "consumptionRate:",
    "consumptionRateSource:",
    "calculationSnapshot:",
  ]) {
    assert.ok(fuelSrc.includes(field), `Fuel Cycle 1 snapshot missing ${field}`);
  }

  const maintSrc = fs.readFileSync(
    path.join(process.cwd(), "lib/maintenance/request-service.ts"),
    "utf8",
  );
  for (const field of [
    "description:",
    "odometer:",
    "preferredServiceDate:",
    "driverId:",
    "beneficiaryId:",
  ]) {
    assert.ok(
      maintSrc.includes(field),
      `Corrective Maintenance Cycle 1 snapshot missing ${field}`,
    );
  }

  const engineSrc = fs.readFileSync(
    path.join(process.cwd(), "lib/workflow/engine.ts"),
    "utf8",
  );
  assert.ok(engineSrc.includes("resolveApprovalDecisionIdentitySnapshots("));
  assert.ok(engineSrc.includes("approverNameSnapshot:"));
  assert.ok(engineSrc.includes("matchedRoleNameSnapshot:"));

  const revisionSrc = fs.readFileSync(
    path.join(process.cwd(), "lib/evidence/report-revision-service.ts"),
    "utf8",
  );
  assert.ok(revisionSrc.includes("generateVerificationReportInTx("));
  assert.ok(revisionSrc.includes('to: "REPORTING_PENDING"'));
  assert.equal(revisionSrc.includes('to: "CLOSED"'), false);

  const migrationSql = fs.readFileSync(
    path.join(
      process.cwd(),
      "prisma/migrations/20261229180000_issue_87_task4_1_verification_reports/migration.sql",
    ),
    "utf8",
  );
  assert.ok(migrationSql.includes("trg_approval_decisions_immutable"));
  assert.ok(migrationSql.includes("trg_maintenance_occurrences_protect_work_order"));
  assert.ok(migrationSql.includes("trg_approval_workflow_cycles_protect_identity"));
  assert.ok(migrationSql.includes("trg_exp_ver_reports_immutable"));
  assert.equal(
    migrationSql.includes('BEFORE DELETE ON "approval_workflow_cycles"'),
    false,
    "Must NOT add blanket DELETE trigger on approval_workflow_cycles",
  );
});
