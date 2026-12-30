import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { renderToStaticMarkup } from "react-dom/server";
import VerificationReportsSummaryPanel from "@/components/evidence/verification-reports-summary-panel";
import {
  computeReadinessFromStatuses,
  filterAuthorizedReportSummaries,
  type VerificationReportLinkSummary,
  type VerificationReportSummaryAuthCandidate,
} from "./verification-report-queries";

function makeSummary(
  overrides: Partial<VerificationReportLinkSummary> & {
    distributions?: ReadonlyArray<{ status: string; isRequired: boolean }>;
  } = {},
): VerificationReportLinkSummary {
  const { distributions, ...rest } = overrides;
  return {
    id: "550e8400-e29b-41d4-a716-446655440001",
    reportNumber: "VRF-20261229-ABCD1234-R01",
    generatedAt: new Date("2026-12-29T12:00:00.000Z"),
    readiness: computeReadinessFromStatuses(
      distributions ?? [{ status: "DELIVERED", isRequired: true }],
    ),
    ...rest,
  };
}

test("Task 4.4 Batch 2: Fuel parent with one verification report renders correct link and FULFILLED/CLOSED semantics", () => {
  const html = renderToStaticMarkup(
    VerificationReportsSummaryPanel({
      lifecycleStage: "CLOSED",
      requestStatus: "FULFILLED",
      reports: [makeSummary()],
    }),
  );

  assert.match(html, /VRF-20261229-ABCD1234-R01/);
  assert.match(html, /href="\/transport\/verification-reports\/550e8400-e29b-41d4-a716-446655440001"/);
  assert.match(html, /Lifecycle:\s*(?:<!-- -->)?CLOSED/);
  assert.match(html, /Status:\s*(?:<!-- -->)?FULFILLED/);
  assert.match(html, /Distribution:\s*(?:<!-- -->)?DELIVERED/);
  assert.match(html, /1\/1 required delivered/);
});

test("Task 4.4 Batch 2: Maintenance parent with one verification report preserves APPROVED and COMPLETED semantics", () => {
  const html = renderToStaticMarkup(
    VerificationReportsSummaryPanel({
      lifecycleStage: "REPORTING_PENDING",
      requestStatus: "APPROVED",
      executionStatus: "COMPLETED",
      reports: [
        makeSummary({
          id: "550e8400-e29b-41d4-a716-446655440002",
          reportNumber: "VRM-20261229-EFGH5678-R01",
          distributions: [{ status: "PENDING", isRequired: true }],
        }),
      ],
    }),
  );

  assert.match(html, /VRM-20261229-EFGH5678-R01/);
  assert.match(html, /href="\/transport\/verification-reports\/550e8400-e29b-41d4-a716-446655440002"/);
  assert.match(html, /Lifecycle:\s*(?:<!-- -->)?REPORTING_PENDING/);
  assert.match(html, /Status:\s*(?:<!-- -->)?APPROVED/);
  assert.match(html, /Execution:\s*(?:<!-- -->)?COMPLETED/);
  assert.match(html, /Distribution:\s*(?:<!-- -->)?PENDING/);
});

test("Task 4.4 Batch 2: multiple verification reports are all represented without dropping older obligations", () => {
  const html = renderToStaticMarkup(
    VerificationReportsSummaryPanel({
      lifecycleStage: "REPORTING_PENDING",
      requestStatus: "PURCHASED",
      reports: [
        makeSummary({
          id: "rep-1",
          reportNumber: "VRF-REV1",
          distributions: [{ status: "DELIVERED", isRequired: true }],
        }),
        makeSummary({
          id: "rep-2",
          reportNumber: "VRF-REV2",
          distributions: [
            { status: "DELIVERED", isRequired: true },
            { status: "FAILED_PERMANENT", isRequired: true },
          ],
        }),
      ],
    }),
  );

  assert.match(html, /VRF-REV1/);
  assert.match(html, /href="\/transport\/verification-reports\/rep-1"/);
  assert.match(html, /VRF-REV2/);
  assert.match(html, /href="\/transport\/verification-reports\/rep-2"/);
  // Mixed distribution statuses MUST NOT appear as fully delivered
  assert.match(html, /Distribution:\s*(?:<!-- -->)?FAILED_PERMANENT/);
  assert.match(html, /1\/2 required delivered/);
  assert.match(html, /1 permanent failure\(s\)/);
});

test("Task 4.4 Batch 2: missing verification report produces no broken link", () => {
  const html = renderToStaticMarkup(
    VerificationReportsSummaryPanel({
      lifecycleStage: "AWAITING_EVIDENCE",
      requestStatus: "APPROVED",
      reports: [],
    }),
  );

  assert.match(html, /No immutable verification report has been generated yet/);
  assert.doesNotMatch(html, /href="\/transport\/verification-reports\//);
});

test("Task 4.4 Batch 2: missing recipients and retryable failures are clearly shown", () => {
  const missingHtml = renderToStaticMarkup(
    VerificationReportsSummaryPanel({
      lifecycleStage: "REPORTING_PENDING",
      requestStatus: "PURCHASED",
      reports: [makeSummary({ distributions: [] })],
    }),
  );
  assert.match(missingHtml, /MISSING_RECIPIENTS/);
  assert.match(missingHtml, /No active recipients configured/);

  const retryHtml = renderToStaticMarkup(
    VerificationReportsSummaryPanel({
      lifecycleStage: "REPORTING_PENDING",
      requestStatus: "PURCHASED",
      reports: [
        makeSummary({
          distributions: [
            { status: "DELIVERED", isRequired: true },
            { status: "FAILED_RETRYABLE", isRequired: true },
          ],
        }),
      ],
    }),
  );
  assert.match(retryHtml, /FAILED_RETRYABLE/);
  assert.match(retryHtml, /1\/2 required delivered/);
  assert.match(retryHtml, /1 retryable failure\(s\)/);
});

test("Task 4.4 Batch 2: static source guards confirm tenant scoping, no retry/config UI, and no sensitive fields", () => {
  const querySrc = fs.readFileSync(
    path.join(process.cwd(), "lib/evidence/verification-report-queries.ts"),
    "utf8",
  );
  const panelSrc = fs.readFileSync(
    path.join(process.cwd(), "components/evidence/verification-reports-summary-panel.tsx"),
    "utf8",
  );

  // Tenant scoping on both new helpers
  assert.match(querySrc, /getVerificationReportSummariesForParent/);
  assert.match(querySrc, /getVerificationReportSummariesForRequest/);
  assert.match(querySrc, /fuelPurchaseReport:\s*\{\s*organizationId:\s*params\.organizationId/);
  assert.match(querySrc, /maintenanceCostReport:\s*\{\s*organizationId:\s*params\.organizationId/);

  // No retry buttons, no recipient config, no storageKey, no raw errors
  assert.doesNotMatch(panelSrc, /<button|retryDistribution|manualRetry|storageKey|lastError|REPORT_RECIPIENT/i);

  // All 4 target pages import VerificationReportsSummaryPanel
  for (const rel of [
    "app/transport/fuel/purchase-reports/[id]/page.tsx",
    "app/transport/maintenance/cost-reports/[id]/page.tsx",
    "app/transport/fuel/requests/[id]/page.tsx",
    "app/transport/maintenance/requests/[id]/page.tsx",
  ]) {
    const src = fs.readFileSync(path.join(process.cwd(), rel), "utf8");
    assert.match(src, /VerificationReportsSummaryPanel/, `Missing panel in ${rel}`);
  }
});

test("Task 4.4 Batch 2 HIGH fix: filterAuthorizedReportSummaries prevents metadata disclosure across all user categories (A-G)", () => {
  const fuelReport1: VerificationReportSummaryAuthCandidate = {
    id: "vr-fuel-1",
    organizationId: "org-1",
    domain: "FUEL_PURCHASE_REPORT",
    reportNumber: "VRF-SECRET-001",
    generatedAt: new Date("2026-12-29T10:00:00.000Z"),
    originalRequesterId: "u-fuel-owner",
    distributions: [
      { status: "DELIVERED", isRequired: true, recipientUserId: "u-rec-1" },
      { status: "FAILED_PERMANENT", isRequired: true, recipientUserId: "u-rec-other" },
    ],
  };
  const fuelReport2: VerificationReportSummaryAuthCandidate = {
    id: "vr-fuel-2",
    organizationId: "org-1",
    domain: "FUEL_PURCHASE_REPORT",
    reportNumber: "VRF-SECRET-002",
    generatedAt: new Date("2026-12-29T11:00:00.000Z"),
    originalRequesterId: "u-fuel-owner-2",
    distributions: [
      { status: "PENDING", isRequired: true, recipientUserId: "u-rec-other" },
    ],
  };
  const maintReport1: VerificationReportSummaryAuthCandidate = {
    id: "vr-maint-1",
    organizationId: "org-1",
    domain: "MAINTENANCE_COST_REPORT",
    reportNumber: "VRM-SECRET-001",
    generatedAt: new Date("2026-12-29T12:00:00.000Z"),
    originalRequesterId: "u-maint-owner",
    distributions: [
      { status: "DELIVERED", isRequired: true, recipientUserId: "u-rec-1" },
    ],
  };
  const otherOrgReport: VerificationReportSummaryAuthCandidate = {
    id: "vr-org2-1",
    organizationId: "org-2",
    domain: "FUEL_PURCHASE_REPORT",
    reportNumber: "VRF-ORG2-999",
    generatedAt: new Date("2026-12-29T12:30:00.000Z"),
    originalRequesterId: "u-request-view-only",
    distributions: [
      { status: "DELIVERED", isRequired: true, recipientUserId: "u-request-view-only" },
    ],
  };
  const all = [fuelReport1, fuelReport2, maintReport1, otherOrgReport];

  const baseViewer = {
    organizationId: "org-1",
    userId: "u-request-view-only",
    isSystemAdministrator: false,
    isOrganizationAdministrator: false,
    hasFuelViewPermission: false,
    hasMaintenanceViewPermission: false,
  };

  // A. Request-view-only user receives NO unauthorized report summaries or metadata
  const deniedList = filterAuthorizedReportSummaries(all, baseViewer);
  assert.equal(deniedList.length, 0);
  const deniedHtml = renderToStaticMarkup(
    VerificationReportsSummaryPanel({
      lifecycleStage: "REPORTING_PENDING",
      requestStatus: "PURCHASED",
      reports: deniedList,
    }),
  );
  assert.doesNotMatch(deniedHtml, /VRF-SECRET-001|VRF-SECRET-002|VRM-SECRET-001|vr-fuel-1|FAILED_PERMANENT|1\/2 required delivered/);

  // B. Domain report-view permission grants ONLY that domain inside same org
  const fuelViewer = filterAuthorizedReportSummaries(all, {
    ...baseViewer,
    hasFuelViewPermission: true,
  });
  assert.deepEqual(
    fuelViewer.map((r) => r.id),
    ["vr-fuel-1", "vr-fuel-2"],
  );
  const maintViewer = filterAuthorizedReportSummaries(all, {
    ...baseViewer,
    hasMaintenanceViewPermission: true,
  });
  assert.deepEqual(
    maintViewer.map((r) => r.id),
    ["vr-maint-1"],
  );

  // C. Original requester sees ONLY their own report
  const fuelOwner = filterAuthorizedReportSummaries(all, {
    ...baseViewer,
    userId: "u-fuel-owner",
  });
  assert.deepEqual(
    fuelOwner.map((r) => r.id),
    ["vr-fuel-1"],
  );

  // D & G. Exact report recipient sees ONLY assigned reports (never vr-fuel-2)
  const recipient = filterAuthorizedReportSummaries(all, {
    ...baseViewer,
    userId: "u-rec-1",
  });
  assert.deepEqual(
    recipient.map((r) => r.id),
    ["vr-fuel-1", "vr-maint-1"],
  );

  // E. Active organization administrator sees all same-org reports (never org-2)
  const orgAdmin = filterAuthorizedReportSummaries(all, {
    ...baseViewer,
    isOrganizationAdministrator: true,
  });
  assert.deepEqual(
    orgAdmin.map((r) => r.id),
    ["vr-fuel-1", "vr-fuel-2", "vr-maint-1"],
  );

  // F. Cross-organization user cannot see org-1 reports
  const org2Admin = filterAuthorizedReportSummaries(all, {
    ...baseViewer,
    organizationId: "org-2",
    isOrganizationAdministrator: true,
  });
  assert.deepEqual(
    org2Admin.map((r) => r.id),
    ["vr-org2-1"],
  );
});
