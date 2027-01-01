import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import {
  BASE_BACKOFF_SECONDS,
  buildDistributionFailedAdminAlertIdempotencyKey,
  computeDistributionNextRetryAt,
  DISTRIBUTION_LEASE_MS,
  evaluateReportDistributionReadiness,
  MAX_BACKOFF_SECONDS,
  MAX_DISTRIBUTION_ATTEMPTS,
  MISSING_REPORTS_BATCH_SIZE,
  processAllMissingRecipientReports,
  recoverMissingPermanentFailureAlertsCore,
  type PermanentFailureDistributionRecord,
} from "./report-distribution-service";

test("Task 4.2: exponential retry backoff starts at 30s and caps at 1 hour", () => {
  const now = new Date("2026-12-29T12:00:00.000Z");
  assert.equal(MAX_DISTRIBUTION_ATTEMPTS, 5);
  assert.equal(BASE_BACKOFF_SECONDS, 30);
  assert.equal(MAX_BACKOFF_SECONDS, 3600);
  assert.equal(DISTRIBUTION_LEASE_MS, 120_000);

  assert.equal(
    (computeDistributionNextRetryAt(1, now).getTime() - now.getTime()) / 1000,
    30,
  );
  assert.equal(
    (computeDistributionNextRetryAt(2, now).getTime() - now.getTime()) / 1000,
    60,
  );
  assert.equal(
    (computeDistributionNextRetryAt(3, now).getTime() - now.getTime()) / 1000,
    120,
  );
  assert.equal(
    (computeDistributionNextRetryAt(10, now).getTime() - now.getTime()) / 1000,
    3600,
  );
});

test("Task 4.2: evaluateReportDistributionReadiness covers every state strictly", () => {
  // Missing recipients NEVER counts as delivered / ready
  const missing = evaluateReportDistributionReadiness({
    requiredTotal: 0,
    requiredDelivered: 0,
    pendingCount: 0,
    processingCount: 0,
    failedRetryableCount: 0,
    failedPermanentCount: 0,
  });
  assert.equal(missing.status, "MISSING_RECIPIENTS");
  assert.equal(missing.missingRecipients, true);
  assert.equal(missing.readyForClosure, false);

  // All delivered -> readyForClosure true
  const done = evaluateReportDistributionReadiness({
    requiredTotal: 2,
    requiredDelivered: 2,
    pendingCount: 0,
    processingCount: 0,
    failedRetryableCount: 0,
    failedPermanentCount: 0,
  });
  assert.equal(done.status, "DELIVERED");
  assert.equal(done.readyForClosure, true);

  // Pending / Processing / Failed retryable / Failed permanent -> NOT ready
  assert.equal(
    evaluateReportDistributionReadiness({
      requiredTotal: 2,
      requiredDelivered: 1,
      pendingCount: 1,
      processingCount: 0,
      failedRetryableCount: 0,
      failedPermanentCount: 0,
    }).status,
    "PENDING",
  );
  assert.equal(
    evaluateReportDistributionReadiness({
      requiredTotal: 2,
      requiredDelivered: 1,
      pendingCount: 0,
      processingCount: 1,
      failedRetryableCount: 0,
      failedPermanentCount: 0,
    }).readyForClosure,
    false,
  );
  assert.equal(
    evaluateReportDistributionReadiness({
      requiredTotal: 2,
      requiredDelivered: 1,
      pendingCount: 0,
      processingCount: 0,
      failedRetryableCount: 1,
      failedPermanentCount: 0,
    }).status,
    "FAILED_RETRYABLE",
  );
  assert.equal(
    evaluateReportDistributionReadiness({
      requiredTotal: 2,
      requiredDelivered: 1,
      pendingCount: 0,
      processingCount: 0,
      failedRetryableCount: 0,
      failedPermanentCount: 1,
    }).status,
    "FAILED_PERMANENT",
  );
});

test("Task 4.2 contracts: IN_APP only, no email, no closure, FOR UPDATE SKIP LOCKED, and immutable attempt trigger", () => {
  const enumSql = fs.readFileSync(
    path.join(
      process.cwd(),
      "prisma/migrations/20261229190000_issue_87_task4_2_distribution_enums/migration.sql",
    ),
    "utf8",
  );
  assert.ok(enumSql.includes("'REPORT_RECIPIENT'"));
  assert.ok(enumSql.includes("'IN_APP'"));
  assert.equal(enumSql.includes("'EMAIL'"), false);

  const schemaSql = fs.readFileSync(
    path.join(
      process.cwd(),
      "prisma/migrations/20261229190100_issue_87_task4_2_distribution_schema/migration.sql",
    ),
    "utf8",
  );
  assert.ok(schemaSql.includes("trg_exp_rep_delivery_attempts_immutable"));
  assert.ok(schemaSql.includes("exp_rep_dist_org_report_recipient_channel_key"));
  assert.ok(schemaSql.includes("exp_rep_att_org_dist_num_key"));

  const distSrc = fs.readFileSync(
    path.join(process.cwd(), "lib/evidence/report-distribution-service.ts"),
    "utf8",
  );
  assert.ok(distSrc.includes("FOR UPDATE SKIP LOCKED"));
  assert.ok(distSrc.includes("createIdempotentAlert("));
  assert.equal(distSrc.includes("sendEmail"), false);
  assert.equal(distSrc.includes("RESEND_API_KEY"), false);
  // Task 4.3 delegates closure to expenditure-closure-service.ts (never mutates requests directly in the worker)
  assert.equal(distSrc.includes("tx.fuelRequest.update"), false);
  assert.equal(distSrc.includes("tx.maintenanceRequest.update"), false);
  assert.equal(distSrc.includes('"FULFILLED"'), false);

  const revSrc = fs.readFileSync(
    path.join(process.cwd(), "lib/evidence/report-revision-service.ts"),
    "utf8",
  );
  assert.ok(revSrc.includes("enqueueReportDistributionsInTx("));
  assert.equal(revSrc.includes("createIdempotentAlert("), false);
});

test("Task 4.2 M2: processAllMissingRecipientReports paginates past 50 reports without starvation", async () => {
  const allReports = Array.from({ length: 125 }, (_, i) => ({
    id: `rep-${String(i + 1).padStart(4, "0")}`,
  }));
  const seen: string[] = [];

  const total = await processAllMissingRecipientReports(
    async (cursorId, batchSize) => {
      const start = cursorId
        ? allReports.findIndex((r) => r.id === cursorId) + 1
        : 0;
      return allReports.slice(start, start + batchSize);
    },
    async (report) => {
      seen.push(report.id);
    },
    MISSING_REPORTS_BATCH_SIZE,
  );

  assert.equal(MISSING_REPORTS_BATCH_SIZE, 50);
  assert.equal(total, 125);
  assert.equal(seen.length, 125);
  assert.equal(new Set(seen).size, 125);
  assert.equal(seen[0], "rep-0001");
  assert.equal(seen[124], "rep-0125");
});

test("Task 4.2 audit fixes: H1 fencing, H2 final-attempt sweep, M1 org-wide scope, L1 tenant-scoped join", () => {
  const distSrc = fs.readFileSync(
    path.join(process.cwd(), "lib/evidence/report-distribution-service.ts"),
    "utf8",
  );

  // H1: conditional updateMany fencing on both completion and failure
  assert.ok(distSrc.includes("updateMany({"));
  assert.ok(distSrc.includes('status: "PROCESSING"'));
  assert.ok(distSrc.includes("attemptCount: row.attempt_count"));
  assert.ok(distSrc.includes("if (updated.count === 0)"));

  // H2: final-attempt expired lease finalization sweep with skipDuplicates
  assert.ok(distSrc.includes("finalizeExpiredFinalAttemptDistributions("));
  assert.ok(distSrc.includes("d.attempt_count >= d.max_attempts"));
  assert.ok(distSrc.includes("skipDuplicates: true"));

  // M1: org-wide recipient scope (departmentId: null)
  assert.ok(distSrc.includes("departmentId: null"));

  // L1: explicit tenant-scoped join (no redundant subquery, valid PostgreSQL UPDATE FROM)
  assert.ok(
    distSrc.includes("AND r.id = d.report_id") &&
      distSrc.includes("AND r.organization_id = d.organization_id"),
  );
  assert.equal(
    distSrc.includes("SELECT report_id FROM expenditure_report_distributions WHERE id = c.id"),
    false,
  );
});

test("Task 4.2: recoverMissingPermanentFailureAlertsCore recovers missing alerts idempotently, concurrently, and isolates failures", async () => {
  const rows: PermanentFailureDistributionRecord[] = [
    {
      id: "dist-1",
      organizationId: "org-a",
      reportId: "rep-1",
      reportNumber: "VRF-20261229-0001-R01",
      attemptCount: 5,
      maxAttempts: 5,
      lastError: "Worker lease expired",
    },
    {
      id: "dist-2",
      organizationId: "org-a",
      reportId: "rep-2",
      reportNumber: "VRF-20261229-0002-R01",
      attemptCount: 5,
      maxAttempts: 5,
      lastError: "Permanent error",
    },
    {
      id: "dist-3",
      organizationId: "org-b",
      reportId: "rep-3",
      reportNumber: "VRM-20261229-0003-R01",
      attemptCount: 5,
      maxAttempts: 5,
      lastError: "Tenant B error",
    },
  ];

  // Key matches the exact existing notifyOrgAdminsOfDistributionIssue format
  assert.equal(
    buildDistributionFailedAdminAlertIdempotencyKey("rep-1", "dist-1", "admin-a"),
    "exp-ver-report:rep-1:dist-failed:dist-1:admin-a",
  );

  // Simulated idempotent alert store scoped by (orgId, key)
  const alertStore = new Set<string>();
  let failOnceOnDist1 = true;

  const makeParams = () => ({
    fetchPage: async (cursorId: string | null, batchSize: number) => {
      const start = cursorId ? rows.findIndex((r) => r.id === cursorId) + 1 : 0;
      return rows.slice(start, start + batchSize);
    },
    findActiveAdmins: async (organizationId: string) =>
      organizationId === "org-a" ? [{ id: "admin-a" }] : [{ id: "admin-b" }],
    findExistingAlertKeys: async (organizationId: string, keys: string[]) =>
      new Set(keys.filter((k) => alertStore.has(`${organizationId}::${k}`))),
    createAdminAlert: async ({
      distribution,
      idempotencyKey,
    }: {
      distribution: PermanentFailureDistributionRecord;
      adminUserId: string;
      idempotencyKey: string;
    }) => {
      if (distribution.id === "dist-1" && failOnceOnDist1) {
        failOnceOnDist1 = false;
        throw new Error("Simulated transient alert write failure");
      }
      alertStore.add(`${distribution.organizationId}::${idempotencyKey}`);
    },
  });

  // A & D: dist-1 fails transiently, dist-2 and dist-3 STILL recover cleanly
  const first = await recoverMissingPermanentFailureAlertsCore(makeParams());
  assert.equal(first.errors, 1);
  assert.equal(first.alertsCreated, 2);
  assert.equal(alertStore.size, 2);

  // A & E: next tick recovers dist-1 while preserving tenant isolation
  const second = await recoverMissingPermanentFailureAlertsCore(makeParams());
  assert.equal(second.errors, 0);
  assert.equal(second.alertsCreated, 1);
  assert.equal(alertStore.size, 3);
  assert.ok(alertStore.has("org-a::exp-ver-report:rep-1:dist-failed:dist-1:admin-a"));
  assert.ok(alertStore.has("org-a::exp-ver-report:rep-2:dist-failed:dist-2:admin-a"));
  assert.ok(alertStore.has("org-b::exp-ver-report:rep-3:dist-failed:dist-3:admin-b"));

  // B: repeated recovery after alerts exist creates ZERO duplicates
  const third = await recoverMissingPermanentFailureAlertsCore(makeParams());
  assert.equal(third.alertsCreated, 0);
  assert.equal(alertStore.size, 3);

  // C: concurrent recovery executions never create duplicate keys in alertStore
  await Promise.all([
    recoverMissingPermanentFailureAlertsCore(makeParams()),
    recoverMissingPermanentFailureAlertsCore(makeParams()),
  ]);
  assert.equal(alertStore.size, 3);

  // F: original distribution records are completely untouched (status/counts/error)
  assert.equal(rows[0].attemptCount, 5);
  assert.equal(rows[0].lastError, "Worker lease expired");
});
