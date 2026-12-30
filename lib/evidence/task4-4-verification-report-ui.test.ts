import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import {
  canUserAccessVerificationReport,
  computeReadinessFromStatuses,
  isActiveOrganizationAdministrator,
  isValidVerificationReportUuid,
  parseVerificationReportSnapshot,
  parseVerificationReportSnapshotWithDiagnostics,
  sanitizeDistributionError,
} from "./verification-report-queries";
import {
  canAccessVerificationReportsNav,
  hasActiveBuiltInOrgAdminAssignment,
} from "@/lib/navigation";
import { buildCustomRoleNavigation } from "@/lib/workspace";
import { BUILT_IN_ROLES, PERMISSIONS, type ActiveAssignment, type AuthorizationContext } from "@/lib/rbac";

test("Task 4.4 Batch 1: UUID validation rejects malformed IDs", () => {
  assert.equal(isValidVerificationReportUuid("550e8400-e29b-41d4-a716-446655440000"), true);
  assert.equal(isValidVerificationReportUuid("not-a-uuid"), false);
  assert.equal(isValidVerificationReportUuid(""), false);
});

test("Task 4.4 Batch 1: canUserAccessVerificationReport enforces strict authorization rules", () => {
  const base = {
    userId: "u-1",
    isSystemAdministrator: false,
    isOrganizationAdministrator: false,
    hasFuelViewPermission: false,
    hasMaintenanceViewPermission: false,
    domain: "FUEL_PURCHASE_REPORT" as const,
    originalRequesterId: "u-owner",
    isReportRecipient: false,
  };

  // General user denied
  assert.equal(canUserAccessVerificationReport(base), false);

  // System admin and org admin allowed
  assert.equal(canUserAccessVerificationReport({ ...base, isSystemAdministrator: true }), true);
  assert.equal(canUserAccessVerificationReport({ ...base, isOrganizationAdministrator: true }), true);

  // Domain-specific view permissions do not cross domains
  assert.equal(canUserAccessVerificationReport({ ...base, hasFuelViewPermission: true }), true);
  assert.equal(canUserAccessVerificationReport({ ...base, hasMaintenanceViewPermission: true }), false);
  assert.equal(
    canUserAccessVerificationReport({
      ...base,
      domain: "MAINTENANCE_COST_REPORT",
      hasMaintenanceViewPermission: true,
    }),
    true,
  );
  assert.equal(
    canUserAccessVerificationReport({
      ...base,
      domain: "MAINTENANCE_COST_REPORT",
      hasFuelViewPermission: true,
    }),
    false,
  );

  // Original requester allowed only for their own report
  assert.equal(canUserAccessVerificationReport({ ...base, originalRequesterId: "u-1" }), true);

  // Actual recipient allowed only for the report they received
  assert.equal(canUserAccessVerificationReport({ ...base, isReportRecipient: true }), true);
  assert.equal(canUserAccessVerificationReport({ ...base, isReportRecipient: false }), false);
});

test("Task 4.4 Batch 1: sanitizeDistributionError scrubs URLs, tokens, and connection strings", () => {
  assert.equal(sanitizeDistributionError(null), null);
  assert.equal(sanitizeDistributionError("   "), null);

  const scrubbed = sanitizeDistributionError(
    "Failed connecting to postgresql://user:pass@localhost:5432/vi_fleet with Bearer abc.def.ghi and token=secret123 via https://internal.local/hook",
  );
  assert.ok(scrubbed);
  assert.equal(scrubbed.includes("pass"), false);
  assert.equal(scrubbed.includes("abc.def.ghi"), false);
  assert.equal(scrubbed.includes("secret123"), false);
  assert.equal(scrubbed.includes("internal.local"), false);
  assert.ok(scrubbed.includes("[redacted-db-url]"));
  assert.ok(scrubbed.includes("[redacted-url]"));

  const longErr = "x".repeat(400);
  assert.equal(sanitizeDistributionError(longErr)?.length, 300);
});

test("Task 4.4 Batch 1: computeReadinessFromStatuses requires ALL required distributions delivered", () => {
  // Zero required distributions -> MISSING_RECIPIENTS
  const missing = computeReadinessFromStatuses([]);
  assert.equal(missing.status, "MISSING_RECIPIENTS");
  assert.equal(missing.readyForClosure, false);

  // One delivered + one pending -> NOT fully delivered
  const partialPending = computeReadinessFromStatuses([
    { status: "DELIVERED", isRequired: true },
    { status: "PENDING", isRequired: true },
  ]);
  assert.equal(partialPending.status, "PENDING");
  assert.equal(partialPending.readyForClosure, false);
  assert.equal(partialPending.requiredDelivered, 1);
  assert.equal(partialPending.requiredTotal, 2);

  // One delivered + one failed permanent -> NOT fully delivered
  const partialFailed = computeReadinessFromStatuses([
    { status: "DELIVERED", isRequired: true },
    { status: "FAILED_PERMANENT", isRequired: true },
  ]);
  assert.equal(partialFailed.status, "FAILED_PERMANENT");
  assert.equal(partialFailed.readyForClosure, false);

  // All required delivered (optional pending ignored) -> DELIVERED
  const complete = computeReadinessFromStatuses([
    { status: "DELIVERED", isRequired: true },
    { status: "DELIVERED", isRequired: true },
    { status: "PENDING", isRequired: false },
  ]);
  assert.equal(complete.status, "DELIVERED");
  assert.equal(complete.readyForClosure, true);
});

test("Task 4.4 Batch 1: parseVerificationReportSnapshot validates v1 snapshots and rejects invalid shapes", () => {
  assert.equal(parseVerificationReportSnapshot(null), null);
  assert.equal(parseVerificationReportSnapshot({ schemaVersion: 2 }), null);
  assert.equal(parseVerificationReportSnapshot({ schemaVersion: 1, reportNumber: "VRF-1" }), null);

  const valid = parseVerificationReportSnapshot({
    schemaVersion: 1,
    reportNumber: "VRF-20261229-ABCD1234-R01",
    generatedAt: "2026-12-29T12:00:00.000Z",
    organizationId: "org-1",
    domain: "FUEL_PURCHASE_REPORT",
    requestId: "req-1",
    parentReportId: "rep-1",
    historicalApprovalSource: "WORKFLOW_CYCLE_SNAPSHOT",
    approvedScopeSnapshot: { estimatedLiters: "50" },
    preventiveAuthorizationSnapshot: null,
    approvalChain: [],
    amendmentHistory: { workflowCycles: [], evidenceRevisions: [] },
    acceptedRevision: {
      revisionId: "rev-1",
      revisionNumber: 1,
      submittedAt: "2026-12-29T11:00:00.000Z",
      submittedById: "u-1",
      payloadSnapshot: { actualLiters: "45" },
      parts: [],
      evidence: [],
    },
    verificationDecision: {
      decisionId: "dec-1",
      action: "VERIFY",
      decidedById: "u-2",
      decidedByName: "Verifier",
      decidedAt: "2026-12-29T12:00:00.000Z",
      reason: "OK",
    },
    legacyContextNotice: null,
  });
  assert.ok(valid);
  assert.equal(valid.domain, "FUEL_PURCHASE_REPORT");
});

test("Task 4.4 Batch 1: static source guards confirm auth, read-only pages, signed evidence URLs, and nav gating", () => {
  const listSrc = fs.readFileSync(
    path.join(process.cwd(), "app/transport/verification-reports/page.tsx"),
    "utf8",
  );
  const detailSrc = fs.readFileSync(
    path.join(process.cwd(), "app/transport/verification-reports/[id]/page.tsx"),
    "utf8",
  );
  const navSrc = fs.readFileSync(
    path.join(process.cwd(), "lib/navigation.ts"),
    "utf8",
  );
  const querySrc = fs.readFileSync(
    path.join(process.cwd(), "lib/evidence/verification-report-queries.ts"),
    "utf8",
  );

  // Auth & tenant isolation
  assert.match(listSrc, /requireAuthorizationContext\(\)/);
  assert.match(detailSrc, /requireAuthorizationContext\(\)/);
  assert.match(detailSrc, /notFound\(\)/);
  assert.match(querySrc, /organizationId:\s*params\.organizationId/);
  assert.doesNotMatch(querySrc, /(:\s*any\b|\bas\s+any\b)/);

  // Read-only page rendering: recovery controls are delegated to Batch 3B server-action components
  assert.doesNotMatch(detailSrc, /prisma\.\w+\.(create|update|delete)/);
  assert.doesNotMatch(listSrc, /prisma\.\w+\.(create|update|delete)/);

  // Evidence attachments route through authorized signed-URL endpoint
  assert.match(detailSrc, /\/api\/v1\/transport\/evidence\/\$\{e\.id\}/);
  assert.doesNotMatch(detailSrc, /storageKey/);

  // Navigation entry is permission-gated via canAccessVerificationReportsNav
  assert.match(navSrc, /canAccessVerificationReportsNav/);
  assert.match(navSrc, /\/transport\/verification-reports/);

  // F1: neither verification report page trusts legacyRole
  assert.doesNotMatch(listSrc, /legacyRole/);
  assert.doesNotMatch(detailSrc, /legacyRole/);
  assert.match(listSrc, /isActiveOrganizationAdministrator\(\s*context\.assignments,?\s*\)/);
  assert.match(detailSrc, /isActiveOrganizationAdministrator\(\s*context\.assignments,?\s*\)/);

  // F2: getEvidenceSignedUrl enforces tenant-scoped recipient + exact revision + snapshot evidence ID
  const evidenceSrc = fs.readFileSync(
    path.join(process.cwd(), "lib/evidence/service.ts"),
    "utf8",
  );
  assert.match(evidenceSrc, /revisionId:\s*evidence\.revisionId/);
  assert.match(evidenceSrc, /recipientUserId:\s*context\.userId/);
  assert.match(evidenceSrc, /revObj\?\.revisionId === evidence\.revisionId/);
  assert.match(evidenceSrc, /\.id === evidenceId/);
});

test("Task 4.4 Batch 1 (F1): isActiveOrganizationAdministrator trusts only active org-scoped BUILT_IN admin assignments", () => {
  const makeAssignment = (
    overrides: Partial<ActiveAssignment>,
  ): ActiveAssignment => ({
    id: "a-1",
    roleId: "r-1",
    roleSlug: BUILT_IN_ROLES.ORG_ADMIN,
    roleName: "Organization Administrator",
    roleType: "BUILT_IN",
    scope: { type: "ORGANIZATION", organizationId: "org-1" },
    permissions: new Set<string>(),
    ...overrides,
  });

  // Active built-in org admin & vice org admin allowed
  assert.equal(isActiveOrganizationAdministrator([makeAssignment({})]), true);
  assert.equal(
    isActiveOrganizationAdministrator([
      makeAssignment({ roleSlug: BUILT_IN_ROLES.VICE_ORG_ADMIN }),
    ]),
    true,
  );

  // Revoked/empty assignments denied (even if legacyRole were org admin)
  assert.equal(isActiveOrganizationAdministrator([]), false);

  // Custom role spoofing slug denied
  assert.equal(
    isActiveOrganizationAdministrator([makeAssignment({ roleType: "CUSTOM" })]),
    false,
  );

  // Department-scoped assignment denied
  assert.equal(
    isActiveOrganizationAdministrator([
      makeAssignment({
        scope: { type: "DEPARTMENT", organizationId: "org-1", departmentId: "d-1" },
      }),
    ]),
    false,
  );

  // Other built-in roles denied
  assert.equal(
    isActiveOrganizationAdministrator([
      makeAssignment({ roleSlug: BUILT_IN_ROLES.TRANSPORT_MANAGER }),
    ]),
    false,
  );
  assert.equal(
    isActiveOrganizationAdministrator([
      makeAssignment({ roleSlug: BUILT_IN_ROLES.DRIVER }),
    ]),
    false,
  );
});

test("Task 4.4 Batch 1B (F3): canAccessVerificationReportsNav matches active RBAC and recipient rules", () => {
  const makeCtx = (
    overrides: Partial<AuthorizationContext> & { perms?: string[] } = {},
  ): AuthorizationContext => {
    const perms = new Set(overrides.perms ?? []);
    return {
      userId: "u-1",
      userEmail: "u@example.com",
      userName: "User",
      legacyRole: "DRIVER",
      organizationId: "org-1",
      organizationName: "Org",
      departmentId: null,
      isSystemAdministrator: false,
      assignments: [],
      effectivePermissions: perms,
      hasPermission: (code: string) => perms.has(code),
      hasAnyPermission: (codes: string[]) => codes.some((c) => perms.has(c)),
      hasAllPermissions: (codes: string[]) => codes.every((c) => perms.has(c)),
      requirePermission: () => {},
      ...overrides,
    };
  };

  // Unrelated user denied
  assert.equal(canAccessVerificationReportsNav(makeCtx()), false);

  // Stale legacyRole alone does NOT show link
  assert.equal(
    canAccessVerificationReportsNav(makeCtx({ legacyRole: "ORGANIZATION_ADMINISTRATOR" })),
    false,
  );
  assert.equal(
    hasActiveBuiltInOrgAdminAssignment(makeCtx({ legacyRole: "ORGANIZATION_ADMINISTRATOR" })),
    false,
  );

  // Active built-in org admin assignment shows link
  const activeOrgAdmin = makeCtx({
    assignments: [
      {
        id: "a-1",
        roleId: "r-1",
        roleSlug: BUILT_IN_ROLES.ORG_ADMIN,
        roleName: "Org Admin",
        roleType: "BUILT_IN",
        scope: { type: "ORGANIZATION", organizationId: "org-1" },
        permissions: new Set<string>(),
      },
    ],
  });
  assert.equal(canAccessVerificationReportsNav(activeOrgAdmin), true);

  // System admin, Fuel viewer, Maintenance viewer show link
  assert.equal(canAccessVerificationReportsNav(makeCtx({ isSystemAdministrator: true })), true);
  assert.equal(
    canAccessVerificationReportsNav(makeCtx({ perms: [PERMISSIONS.FUEL_PURCHASE_REPORT_VIEW] })),
    true,
  );
  assert.equal(
    canAccessVerificationReportsNav(makeCtx({ perms: [PERMISSIONS.MAINTENANCE_COST_REPORT_VIEW] })),
    true,
  );

  // Recipient-only user shows link only when hasVerificationReportRecipientDuties is true
  assert.equal(
    canAccessVerificationReportsNav(makeCtx(), {
      hasVerificationReportRecipientDuties: true,
    }),
    true,
  );
  assert.equal(
    canAccessVerificationReportsNav(makeCtx(), {
      hasVerificationReportRecipientDuties: false,
    }),
    false,
  );
});

test("Task 4.4 Batch 1B (F4): nested snapshot validator catches malformed sections without crashing or substituting live data", () => {
  const baseValid = {
    schemaVersion: 1,
    reportNumber: "VRF-20261229-ABCD1234-R01",
    generatedAt: "2026-12-29T12:00:00.000Z",
    organizationId: "org-1",
    domain: "MAINTENANCE_COST_REPORT",
    requestId: "req-1",
    parentReportId: "rep-1",
    historicalApprovalSource: "WORKFLOW_CYCLE_SNAPSHOT",
    approvedScopeSnapshot: { estimatedCost: "5000" },
    preventiveAuthorizationSnapshot: null,
    approvalChain: [
      {
        decisionId: "dec-1",
        cycleNumber: 1,
        stageInstanceId: "st-1",
        decisionType: "APPROVE",
        comment: "OK",
        decidedAt: "2026-12-29T11:00:00.000Z",
        approverId: "u-2",
        approverName: "Manager",
        approverNameProvenance: "SNAPSHOT",
        matchedRoleId: "r-1",
        matchedRoleName: "TM",
        matchedRoleNameProvenance: "SNAPSHOT",
      },
    ],
    amendmentHistory: {
      workflowCycles: [
        {
          cycleNumber: 1,
          status: "APPROVED",
          startedAt: "2026-12-29T10:00:00.000Z",
          completedAt: "2026-12-29T11:00:00.000Z",
          resubmissionComment: null,
          hasRequestSnapshot: true,
        },
      ],
      evidenceRevisions: [
        {
          revisionId: "rev-1",
          revisionNumber: 1,
          submittedAt: "2026-12-29T11:30:00.000Z",
          submittedById: "u-1",
          decisionAction: "VERIFY",
          decisionReason: "Good",
          decidedAt: "2026-12-29T12:00:00.000Z",
        },
      ],
    },
    acceptedRevision: {
      revisionId: "rev-1",
      revisionNumber: 1,
      submittedAt: "2026-12-29T11:30:00.000Z",
      submittedById: "u-1",
      payloadSnapshot: { actualCost: "4500" },
      parts: [
        {
          id: "p-1",
          partName: "Oil Filter",
          partNumber: "OF-1",
          quantity: "1",
          unitPrice: "500",
          totalPrice: "500",
          notes: null,
        },
      ],
      evidence: [
        {
          id: "e-1",
          category: "RECEIPT",
          fileName: "r.pdf",
          mimeType: "application/pdf",
          sizeBytes: 1234,
          uploadedById: "u-1",
          uploadedAt: "2026-12-29T11:25:00.000Z",
        },
      ],
    },
    verificationDecision: {
      decisionId: "vdec-1",
      action: "VERIFY",
      decidedById: "u-3",
      decidedByName: "Verifier",
      decidedAt: "2026-12-29T12:00:00.000Z",
      reason: "Approved",
    },
    legacyContextNotice: null,
  };

  // Valid complete snapshot -> zero malformed sections
  const ok = parseVerificationReportSnapshotWithDiagnostics(baseValid);
  assert.ok(ok.snapshot);
  assert.deepEqual(ok.malformedSections, []);
  assert.equal(ok.snapshot.approvalChain.length, 1);
  assert.equal(ok.snapshot.acceptedRevision.parts.length, 1);
  assert.equal(ok.snapshot.acceptedRevision.evidence.length, 1);

  // Valid legacy snapshot with null optional sections -> accepted with zero malformed warnings
  const legacy = parseVerificationReportSnapshotWithDiagnostics({
    ...baseValid,
    historicalApprovalSource: "LEGACY_UNAVAILABLE",
    approvedScopeSnapshot: null,
    preventiveAuthorizationSnapshot: null,
    approvalChain: [],
    legacyContextNotice: "Historical approval snapshot unavailable.",
  });
  assert.ok(legacy.snapshot);
  assert.deepEqual(legacy.malformedSections, []);

  // Malformed nested arrays & objects -> preserved valid shell, bad entries dropped, sections flagged
  const corrupted = parseVerificationReportSnapshotWithDiagnostics({
    ...baseValid,
    approvedScopeSnapshot: "not-an-object",
    approvalChain: [{ bad: true }, baseValid.approvalChain[0]],
    acceptedRevision: {
      ...baseValid.acceptedRevision,
      parts: "not-an-array",
      evidence: [{ id: 123 }],
    },
    amendmentHistory: {
      workflowCycles: [{ cycleNumber: "one" }],
      evidenceRevisions: "oops",
    },
  });
  assert.ok(corrupted.snapshot);
  assert.equal(corrupted.snapshot.approvedScopeSnapshot, null);
  assert.equal(corrupted.snapshot.approvalChain.length, 1);
  assert.equal(corrupted.snapshot.acceptedRevision.parts.length, 0);
  assert.equal(corrupted.snapshot.acceptedRevision.evidence.length, 0);
  assert.ok(corrupted.malformedSections.includes("approvedScopeSnapshot"));
  assert.ok(corrupted.malformedSections.includes("approvalChain"));
  assert.ok(corrupted.malformedSections.includes("acceptedRevision.parts"));
  assert.ok(corrupted.malformedSections.includes("acceptedRevision.evidence"));
  assert.ok(corrupted.malformedSections.includes("amendmentHistory.workflowCycles"));
  assert.ok(corrupted.malformedSections.includes("amendmentHistory.evidenceRevisions"));

  // Corrupted required verificationDecision -> rejected (snapshot null)
  const badRequired = parseVerificationReportSnapshotWithDiagnostics({
    ...baseValid,
    verificationDecision: { action: 123 },
  });
  assert.equal(badRequired.snapshot, null);
  assert.ok(badRequired.malformedSections.includes("verificationDecision"));
});

test("Task 4.4 Batch 1 final: buildCustomRoleNavigation exposes Verification Reports only to actual recipients without granting domain links", () => {
  const customCtx: AuthorizationContext = {
    userId: "u-custom",
    userEmail: "custom@example.com",
    userName: "Custom Recipient",
    legacyRole: "CUSTOM",
    organizationId: "org-1",
    organizationName: "Org",
    departmentId: null,
    isSystemAdministrator: false,
    assignments: [],
    effectivePermissions: new Set<string>(),
    hasPermission: () => false,
    hasAnyPermission: () => false,
    hasAllPermissions: () => false,
    requirePermission: () => {},
  };

  // Nonrecipient sees no Verification Reports link
  const nonRecipientNav = buildCustomRoleNavigation(customCtx, {
    hasVerificationReportRecipientDuties: false,
  });
  assert.equal(
    nonRecipientNav.some((i) => i.href === "/transport/verification-reports"),
    false,
  );
  assert.equal(
    buildCustomRoleNavigation(customCtx).some(
      (i) => i.href === "/transport/verification-reports",
    ),
    false,
  );

  // Actual recipient sees Verification Reports exactly once and NO Fuel/Maintenance/Transport links
  const recipientNav = buildCustomRoleNavigation(customCtx, {
    hasVerificationReportRecipientDuties: true,
  });
  const vrItems = recipientNav.filter(
    (i) => i.href === "/transport/verification-reports",
  );
  assert.equal(vrItems.length, 1);
  assert.equal(
    recipientNav.some((i) => i.href?.startsWith("/transport/fuel")),
    false,
  );
  assert.equal(
    recipientNav.some((i) => i.href?.startsWith("/transport/maintenance")),
    false,
  );
  assert.equal(
    recipientNav.some((i) => i.href === "/transport/vehicles"),
    false,
  );
});
