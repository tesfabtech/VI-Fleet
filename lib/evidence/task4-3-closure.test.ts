import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import {
  assertLifecycleStageTransitionWithApproval,
} from "@/lib/operational-lifecycle/transitions";
import {
  evaluateClosureEligibility,
  type ClosureEligibilityInput,
  type VerificationReportClosureRecord,
} from "./expenditure-closure-service";
import type { ReportDistributionReadiness } from "./report-distribution-service";

function deliveredReadiness(count = 2): ReportDistributionReadiness {
  return {
    status: "DELIVERED",
    readyForClosure: true,
    requiredTotal: count,
    requiredDelivered: count,
    pendingCount: 0,
    processingCount: 0,
    failedRetryableCount: 0,
    failedPermanentCount: 0,
    missingRecipients: false,
  };
}

function baseFuelInput(
  overrides: Partial<ClosureEligibilityInput> = {},
): ClosureEligibilityInput {
  return {
    domain: "FUEL_PURCHASE_REPORT",
    requestDeletedAt: null,
    requestStatus: "PURCHASED",
    lifecycleStage: "REPORTING_PENDING",
    parentReportExists: true,
    parentReportDeletedAt: null,
    parentReportStatus: "VERIFIED",
    parentReportVerificationStatus: "VERIFIED",
    currentRevisionNumber: 1,
    verificationReports: [
      {
        id: "vr-1",
        revisionId: "rev-1",
        revisionNumber: 1,
        decisionAction: "VERIFY",
        readiness: deliveredReadiness(2),
      },
    ],
    ...overrides,
  };
}

function baseMaintenanceInput(
  overrides: Partial<ClosureEligibilityInput> = {},
): ClosureEligibilityInput {
  return {
    domain: "MAINTENANCE_COST_REPORT",
    requestDeletedAt: null,
    requestStatus: "APPROVED",
    executionStatus: "COMPLETED",
    lifecycleStage: "REPORTING_PENDING",
    parentReportExists: true,
    parentReportDeletedAt: null,
    parentReportStatus: "VERIFIED",
    parentReportVerificationStatus: "VERIFIED",
    currentRevisionNumber: 1,
    verificationReports: [
      {
        id: "vr-1",
        revisionId: "rev-1",
        revisionNumber: 1,
        decisionAction: "VERIFY",
        readiness: deliveredReadiness(1),
      },
    ],
    ...overrides,
  };
}

test("Task 4.3 unit: Fuel and Maintenance happy-path closure eligibility", () => {
  assert.equal(evaluateClosureEligibility(baseFuelInput()).outcome, "ELIGIBLE");
  assert.equal(evaluateClosureEligibility(baseMaintenanceInput()).outcome, "ELIGIBLE");

  // Transition assertion matches exact Fuel & Maintenance rules
  assert.doesNotThrow(() =>
    assertLifecycleStageTransitionWithApproval({
      from: "REPORTING_PENDING",
      to: "CLOSED",
      fromApprovalStatus: "PURCHASED",
      toApprovalStatus: "FULFILLED",
      reportDistributed: true,
    }),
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
  assert.throws(
    () =>
      assertLifecycleStageTransitionWithApproval({
        from: "REPORTING_PENDING",
        to: "CLOSED",
        fromApprovalStatus: "APPROVED",
        toApprovalStatus: "APPROVED",
        reportDistributed: false,
      }),
    /REPORT_DISTRIBUTION_REQUIRED|report distribution/i,
  );
});

test("Task 4.3 unit: missing verification report blocks closure", () => {
  const res = evaluateClosureEligibility(
    baseFuelInput({ verificationReports: [] }),
  );
  assert.equal(res.outcome, "BLOCKED");
  assert.equal(res.reasonCode, "VERIFICATION_REPORT_MISSING");
});

test("Task 4.3 unit: latest revision without VERIFY report blocks closure", () => {
  const res = evaluateClosureEligibility(
    baseFuelInput({
      currentRevisionNumber: 2,
      verificationReports: [
        {
          id: "vr-1",
          revisionId: "rev-1",
          revisionNumber: 1,
          decisionAction: "VERIFY",
          readiness: deliveredReadiness(1),
        },
      ],
    }),
  );
  assert.equal(res.outcome, "BLOCKED");
  assert.equal(res.reasonCode, "LATEST_VERIFY_REPORT_MISSING");

  const wrongAction = evaluateClosureEligibility(
    baseFuelInput({
      verificationReports: [
        {
          id: "vr-1",
          revisionId: "rev-1",
          revisionNumber: 1,
          decisionAction: "RETURN",
          readiness: deliveredReadiness(1),
        },
      ],
    }),
  );
  assert.equal(wrongAction.outcome, "BLOCKED");
  assert.equal(wrongAction.reasonCode, "LATEST_VERIFY_REPORT_MISSING");
});

test("Task 4.3 unit: multiple verification reports with one undelivered blocks closure", () => {
  const reports: VerificationReportClosureRecord[] = [
    {
      id: "vr-1",
      revisionId: "rev-1",
      revisionNumber: 1,
      decisionAction: "VERIFY",
      readiness: {
        status: "PENDING",
        readyForClosure: false,
        requiredTotal: 1,
        requiredDelivered: 0,
        pendingCount: 1,
        processingCount: 0,
        failedRetryableCount: 0,
        failedPermanentCount: 0,
        missingRecipients: false,
      },
    },
    {
      id: "vr-2",
      revisionId: "rev-2",
      revisionNumber: 2,
      decisionAction: "VERIFY",
      readiness: deliveredReadiness(1),
    },
  ];
  const res = evaluateClosureEligibility(
    baseFuelInput({
      currentRevisionNumber: 2,
      verificationReports: reports,
    }),
  );
  assert.equal(res.outcome, "BLOCKED");
  assert.equal(res.reasonCode, "DISTRIBUTION_PENDING");
});

test("Task 4.3 unit: every non-delivered distribution state blocks closure", () => {
  const states: Array<{
    name: string;
    readiness: ReportDistributionReadiness;
    expectedCode: string;
  }> = [
    {
      name: "MISSING_RECIPIENTS",
      readiness: {
        status: "MISSING_RECIPIENTS",
        readyForClosure: false,
        requiredTotal: 0,
        requiredDelivered: 0,
        pendingCount: 0,
        processingCount: 0,
        failedRetryableCount: 0,
        failedPermanentCount: 0,
        missingRecipients: true,
      },
      expectedCode: "MISSING_RECIPIENTS",
    },
    {
      name: "PENDING",
      readiness: {
        status: "PENDING",
        readyForClosure: false,
        requiredTotal: 2,
        requiredDelivered: 1,
        pendingCount: 1,
        processingCount: 0,
        failedRetryableCount: 0,
        failedPermanentCount: 0,
        missingRecipients: false,
      },
      expectedCode: "DISTRIBUTION_PENDING",
    },
    {
      name: "PROCESSING",
      readiness: {
        status: "PROCESSING",
        readyForClosure: false,
        requiredTotal: 2,
        requiredDelivered: 1,
        pendingCount: 0,
        processingCount: 1,
        failedRetryableCount: 0,
        failedPermanentCount: 0,
        missingRecipients: false,
      },
      expectedCode: "DISTRIBUTION_PROCESSING",
    },
    {
      name: "FAILED_RETRYABLE",
      readiness: {
        status: "FAILED_RETRYABLE",
        readyForClosure: false,
        requiredTotal: 2,
        requiredDelivered: 1,
        pendingCount: 0,
        processingCount: 0,
        failedRetryableCount: 1,
        failedPermanentCount: 0,
        missingRecipients: false,
      },
      expectedCode: "DISTRIBUTION_FAILED_RETRYABLE",
    },
    {
      name: "FAILED_PERMANENT",
      readiness: {
        status: "FAILED_PERMANENT",
        readyForClosure: false,
        requiredTotal: 2,
        requiredDelivered: 1,
        pendingCount: 0,
        processingCount: 0,
        failedRetryableCount: 0,
        failedPermanentCount: 1,
        missingRecipients: false,
      },
      expectedCode: "DISTRIBUTION_FAILED_PERMANENT",
    },
  ];

  for (const s of states) {
    const res = evaluateClosureEligibility(
      baseMaintenanceInput({
        verificationReports: [
          {
            id: "vr-1",
            revisionId: "rev-1",
            revisionNumber: 1,
            decisionAction: "VERIFY",
            readiness: s.readiness,
          },
        ],
      }),
    );
    assert.equal(res.outcome, "BLOCKED", `Expected BLOCKED for ${s.name}`);
    assert.equal(res.reasonCode, s.expectedCode, `Mismatch for ${s.name}`);
  }
});

test("Task 4.3 unit: already-closed idempotency, deleted, invalid status, and invalid execution status", () => {
  assert.equal(
    evaluateClosureEligibility(baseFuelInput({ lifecycleStage: "CLOSED", requestStatus: "FULFILLED" })).outcome,
    "ALREADY_CLOSED",
  );
  assert.equal(
    evaluateClosureEligibility(baseMaintenanceInput({ lifecycleStage: "CLOSED" })).outcome,
    "ALREADY_CLOSED",
  );
  assert.equal(
    evaluateClosureEligibility(baseFuelInput({ requestDeletedAt: new Date() })).reasonCode,
    "REQUEST_DELETED",
  );
  assert.equal(
    evaluateClosureEligibility(baseFuelInput({ lifecycleStage: "EVIDENCE_VERIFIED" })).reasonCode,
    "INVALID_LIFECYCLE_STAGE",
  );
  assert.equal(
    evaluateClosureEligibility(baseFuelInput({ requestStatus: "APPROVED" })).reasonCode,
    "INVALID_FUEL_STATUS",
  );
  assert.equal(
    evaluateClosureEligibility(baseMaintenanceInput({ requestStatus: "COMPLETED" })).reasonCode,
    "INVALID_MAINTENANCE_STATUS",
  );
  assert.equal(
    evaluateClosureEligibility(baseMaintenanceInput({ executionStatus: "IN_PROGRESS" })).reasonCode,
    "INVALID_EXECUTION_STATUS",
  );
  assert.equal(
    evaluateClosureEligibility(baseFuelInput({ parentReportStatus: "SUBMITTED" })).reasonCode,
    "PARENT_REPORT_NOT_VERIFIED",
  );
  assert.equal(
    evaluateClosureEligibility(baseFuelInput({ parentReportVerificationStatus: "PENDING" })).reasonCode,
    "PARENT_REPORT_NOT_VERIFIED",
  );
  assert.equal(
    evaluateClosureEligibility(baseFuelInput({ parentReportDeletedAt: new Date() })).reasonCode,
    "PARENT_REPORT_MISSING",
  );
});

test("Task 4.3 unit: static source guards confirm tenant scoping, no vehicle mutation, and closed-request protection", () => {
  const closureSrc = fs.readFileSync(
    path.join(process.cwd(), "lib/evidence/expenditure-closure-service.ts"),
    "utf8",
  );
  assert.match(closureSrc, /organization_id = \$2::uuid FOR UPDATE/);
  assert.match(closureSrc, /assertLifecycleStageTransitionWithApproval/);
  assert.match(closureSrc, /getReportDistributionReadiness/);
  assert.doesNotMatch(closureSrc, /\.vehicle\.update/);
  assert.doesNotMatch(closureSrc, /maintenanceRequest\.updateMany\(\{[\s\S]*?status:\s*"COMPLETED"/);

  const workerSrc = fs.readFileSync(
    path.join(process.cwd(), "lib/evidence/report-distribution-service.ts"),
    "utf8",
  );
  assert.match(workerSrc, /if \(completed\)\s*\{[\s\S]*?tryCloseExpenditureRequest/);
  assert.match(workerSrc, /sweepReadyReportsForClosure/);

  const maintSrc = fs.readFileSync(
    path.join(process.cwd(), "lib/maintenance/request-service.ts"),
    "utf8",
  );
  const closedGuards = maintSrc.match(/if \(existing\.lifecycleStage === "CLOSED"\)/g) ?? [];
  assert.ok(
    closedGuards.length >= 3,
    `Expected CLOSED guards on complete, schedule, and cancel maintenance methods (found ${closedGuards.length})`,
  );

  const fuelSrc = fs.readFileSync(
    path.join(process.cwd(), "lib/fuel/request-service.ts"),
    "utf8",
  );
  assert.match(fuelSrc, /if \(existing\.lifecycleStage === "CLOSED"\)/);

  // H1: applyConfirmedEventInTx locks and rejects CLOSED requests before any write
  const execSrc = fs.readFileSync(
    path.join(process.cwd(), "lib/maintenance/execution-event-service.ts"),
    "utf8",
  );
  assert.match(execSrc, /export async function applyConfirmedEventInTx/);
  assert.match(execSrc, /REQUEST_ALREADY_CLOSED/);
  assert.match(execSrc, /organization_id = \$2::uuid FOR UPDATE/);

  // M3: legacy completion & purchase paths lock and guard CLOSED explicitly
  const legacyMaintSrc = fs.readFileSync(
    path.join(process.cwd(), "app/dashboard/maintenance/actions.ts"),
    "utf8",
  );
  assert.match(legacyMaintSrc, /if \(request\.lifecycleStage === "CLOSED"\)/);
  assert.match(legacyMaintSrc, /OR: \[\{ lifecycleStage: null \}, \{ lifecycleStage: \{ not: "CLOSED" \} \}\]/);

  const legacyFuelSrc = fs.readFileSync(
    path.join(process.cwd(), "lib/fuel/purchase-report-service.ts"),
    "utf8",
  );
  assert.match(legacyFuelSrc, /if \(fuelRequest\.lifecycleStage === "CLOSED"\)/);
  assert.match(legacyFuelSrc, /OR: \[\{ lifecycleStage: null \}, \{ lifecycleStage: \{ not: "CLOSED" \} \}\]/);

  // Structured logging replaces silent catch {} blocks
  assert.match(workerSrc, /EXPENDITURE_CLOSURE_AFTER_DELIVERY_FAILED/);
  assert.match(workerSrc, /EXPENDITURE_CLOSURE_SWEEP_FAILED/);
  assert.match(closureSrc, /EXPENDITURE_CLOSURE_SWEEP_ITEM_FAILED/);
});
