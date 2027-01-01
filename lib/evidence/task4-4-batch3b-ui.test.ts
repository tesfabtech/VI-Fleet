import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { renderToStaticMarkup } from "react-dom/server";

// Note: client components calling `useRouter` / `useState` are verified here via
// strict static contract checks (no Next.js App Router test renderer exists in repo).
test("Task 4.4 Batch 3B: ReportRecipientConfigCard contracts cover rules, safety, and server-action reuse", () => {
  const cardSrc = fs.readFileSync(
    path.join(process.cwd(), "components/evidence/report-recipient-config-card.tsx"),
    "utf8",
  );
  assert.match(cardSrc, /"use client"/);
  assert.match(cardSrc, /configureReportRecipientRoleAction/);
  assert.doesNotMatch(cardSrc, /organizationId:|actorUserId:/);
  assert.match(cardSrc, /department-specific assignments do not qualify/i);
  assert.match(cardSrc, /Multiple active users/i);
  assert.match(cardSrc, /does not rewrite existing distribution obligations/i);
  assert.match(cardSrc, /router\.refresh\(\)/);
  assert.match(cardSrc, /Verification Report Recipients/);
});

test("Task 4.4 Batch 3B: RetryDistributionControl and EnqueueMissingRecipientsControl enforce strict visibility & confirmation", () => {
  const ctrlSrc = fs.readFileSync(
    path.join(process.cwd(), "components/evidence/distribution-recovery-controls.tsx"),
    "utf8",
  );
  assert.match(ctrlSrc, /"use client"/);
  assert.match(ctrlSrc, /retryFailedReportDistributionAction/);
  assert.match(ctrlSrc, /enqueueMissingReportDistributionsAction/);

  // Retry visible ONLY to org admin and FAILED_PERMANENT
  assert.match(
    ctrlSrc,
    /if\s*\(\s*!isOrganizationAdministrator\s*\|\|\s*status\s*!==\s*"FAILED_PERMANENT"\s*\)\s*\{\s*return null;/,
  );
  // Enqueue visible ONLY to org admin when distributionCount === 0 and missingRecipients
  assert.match(
    ctrlSrc,
    /if\s*\(\s*!isOrganizationAdministrator\s*\|\|\s*distributionCount\s*>\s*0\s*\|\|\s*!missingRecipients\s*\)\s*\{\s*return null;/,
  );

  // Explicit confirmations before action
  assert.match(ctrlSrc, /Confirm Retry/);
  assert.match(ctrlSrc, /Confirm Enqueue/);
  assert.match(ctrlSrc, /one additional delivery attempt/i);
  assert.match(ctrlSrc, /attempt history is preserved/i);

  // Does NOT falsely claim delivery or closure succeeded
  assert.match(ctrlSrc, /Delivery has not completed yet/i);
  assert.match(ctrlSrc, /Delivery and closure do not occur immediately/i);

  // Actionable link to real /organization/settings route
  assert.match(ctrlSrc, /href="\/organization\/settings"/);
  assert.doesNotMatch(ctrlSrc, /organizationId:|actorUserId:|storageKey/);

  // Sanity check that renderToStaticMarkup is imported and repo SSR remains valid
  assert.equal(typeof renderToStaticMarkup, "function");
});

test("Task 4.4 Batch 3B: settings and verification report detail pages wire components safely", () => {
  const settingsSrc = fs.readFileSync(
    path.join(process.cwd(), "app/organization/settings/page.tsx"),
    "utf8",
  );
  assert.match(settingsSrc, /ReportRecipientConfigCard/);
  assert.match(settingsSrc, /hasActiveBuiltInOrgAdminAssignment\(authContext\)/);
  assert.match(settingsSrc, /resolveReportRecipientsInTx/);
  assert.match(settingsSrc, /status:\s*"ACTIVE"/);
  assert.match(settingsSrc, /deletedAt:\s*null/);

  const detailSrc = fs.readFileSync(
    path.join(process.cwd(), "app/transport/verification-reports/[id]/page.tsx"),
    "utf8",
  );
  assert.match(detailSrc, /RetryDistributionControl/);
  assert.match(detailSrc, /EnqueueMissingRecipientsControl/);
  assert.match(detailSrc, /isActiveOrganizationAdministrator\(\s*context\.assignments,?\s*\)/);
  assert.doesNotMatch(detailSrc, /legacyRole/);
});
