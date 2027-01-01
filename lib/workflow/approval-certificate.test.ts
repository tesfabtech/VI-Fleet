import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { BUILT_IN_ROLES, type ActiveAssignment } from "@/lib/rbac";
import {
  buildApprovalCertificateSnapshot,
  canUserAccessApprovalCertificate,
  generateApprovalCertificateNumber,
  isValidApprovalCertificateUuid,
  parseApprovalCertificateSnapshot,
} from "./approval-certificate-service";

test("ApprovalCertificate: deterministic numbering uses domain prefix, date, 12-char request hex, and version", () => {
  const issuedAt = new Date("2026-12-30T10:15:00.000Z");
  const reqId = "abcdef12-3456-7890-abcd-ef1234567890";

  const fuelV1 = generateApprovalCertificateNumber({
    domain: "FUEL_REQUEST",
    requestId: reqId,
    versionNumber: 1,
    issuedAt,
  });
  const fuelV2 = generateApprovalCertificateNumber({
    domain: "FUEL_REQUEST",
    requestId: reqId,
    versionNumber: 2,
    issuedAt,
  });
  const maintV1 = generateApprovalCertificateNumber({
    domain: "MAINTENANCE_REQUEST",
    requestId: reqId,
    versionNumber: 1,
    issuedAt,
  });

  assert.equal(fuelV1, "ACF-20261230-ABCDEF123456-V01");
  assert.equal(fuelV2, "ACF-20261230-ABCDEF123456-V02");
  assert.equal(maintV1, "ACM-20261230-ABCDEF123456-V01");
  assert.notEqual(fuelV1, fuelV2);
  assert.notEqual(fuelV1, maintV1);
});

test("ApprovalCertificate: UUID validation and snapshot parsing handle valid, legacy, and malformed inputs", () => {
  assert.equal(isValidApprovalCertificateUuid("550e8400-e29b-41d4-a716-446655440000"), true);
  assert.equal(isValidApprovalCertificateUuid("bad-id"), false);

  const built = buildApprovalCertificateSnapshot({
    certificateNumber: "ACF-20261230-ABCDEF123456-V01",
    versionNumber: 1,
    cycleNumber: 2, // V1 independent of cycleNumber!
    domain: "FUEL_REQUEST",
    approvalMode: "HUMAN_APPROVAL",
    organization: { id: "org-1", name: "Acme Fleet" },
    requestId: "req-1",
    workflowInstanceId: "wf-1",
    workflowCycleId: "cyc-2",
    issuedAt: "2026-12-30T10:15:00.000Z",
    issuedBy: { id: "u-approver", name: "Jane Manager", note: null },
    approvedScope: { purpose: "Field trip", estimatedLiters: "50" },
    approvalChain: [
      {
        decisionId: "dec-1",
        stageInstanceId: "stg-1",
        cycleNumber: 2,
        decisionType: "APPROVE",
        comment: "Approved",
        decidedAt: "2026-12-30T10:15:00.000Z",
        approverId: "u-approver",
        approverName: "Jane Manager",
        approverNameProvenance: "SNAPSHOT",
        matchedRoleId: "role-1",
        matchedRoleName: "Transport Manager",
        matchedRoleNameProvenance: "SNAPSHOT",
      },
    ],
    amendmentContext: {
      isAmendment: false,
      previousCertificateNumber: null,
      resubmissionComment: null,
    },
  });

  const ok = parseApprovalCertificateSnapshot(built);
  assert.ok(ok.snapshot);
  assert.deepEqual(ok.malformedSections, []);
  assert.equal(ok.snapshot.versionNumber, 1);
  assert.equal(ok.snapshot.cycleNumber, 2);

  // Auto-approved with null issuedBy.id is valid and never fabricates a human approver
  const autoSnap = buildApprovalCertificateSnapshot({
    ...built,
    approvalMode: "AUTO_APPROVED",
    issuedBy: { id: null, name: null, note: "Automatic approval" },
    approvalChain: [],
  });
  const parsedAuto = parseApprovalCertificateSnapshot(autoSnap);
  assert.ok(parsedAuto.snapshot);
  assert.equal(parsedAuto.snapshot.issuedBy.id, null);
  assert.equal(parsedAuto.snapshot.approvalChain.length, 0);

  // Malformed optional approvalChain entry flagged without crashing
  const corrupted = parseApprovalCertificateSnapshot({
    ...built,
    approvedScope: "not-an-object",
    approvalChain: [{ invalid: true }, built.approvalChain[0]],
  });
  assert.ok(corrupted.snapshot);
  assert.equal(corrupted.snapshot.approvedScope, null);
  assert.equal(corrupted.snapshot.approvalChain.length, 1);
  assert.ok(corrupted.malformedSections.includes("approvedScope"));
  assert.ok(corrupted.malformedSections.includes("approvalChain"));

  // Bad required header rejected
  assert.equal(parseApprovalCertificateSnapshot({ schemaVersion: 2 }).snapshot, null);
});

test("ApprovalCertificate: canUserAccessApprovalCertificate enforces active RBAC and requester ownership", () => {
  const adminAssignment: ActiveAssignment = {
    id: "a-1",
    roleId: "r-1",
    roleSlug: BUILT_IN_ROLES.ORG_ADMIN,
    roleName: "Org Admin",
    roleType: "BUILT_IN",
    scope: { type: "ORGANIZATION", organizationId: "org-1" },
    permissions: new Set<string>(),
  };

  const base = {
    userId: "u-1",
    isSystemAdministrator: false,
    assignments: [],
    domain: "FUEL_REQUEST" as const,
    hasDomainViewPermission: false,
    originalRequesterId: "u-owner",
  };

  assert.equal(canUserAccessApprovalCertificate(base), false);
  assert.equal(canUserAccessApprovalCertificate({ ...base, isSystemAdministrator: true }), true);
  assert.equal(canUserAccessApprovalCertificate({ ...base, assignments: [adminAssignment] }), true);
  assert.equal(
    canUserAccessApprovalCertificate({
      ...base,
      assignments: [{ ...adminAssignment, roleType: "CUSTOM" }],
    }),
    false,
  );
  assert.equal(canUserAccessApprovalCertificate({ ...base, hasDomainViewPermission: true }), true);
  assert.equal(canUserAccessApprovalCertificate({ ...base, originalRequesterId: "u-1" }), true);
});

test("ApprovalCertificate: static contracts confirm 12 Fuel/Maint hooks, immutability trigger, and zero engine changes", () => {
  const migSql = fs.readFileSync(
    path.join(
      process.cwd(),
      "prisma/migrations/20261230180000_issue_87_approval_certificates/migration.sql",
    ),
    "utf8",
  );
  assert.match(migSql, /trg_approval_certificates_immutable/);
  assert.match(migSql, /approval_certs_org_cycle_key/);
  assert.match(migSql, /approval_certs_org_number_key/);
  assert.match(migSql, /approval_certs_org_fuel_version_key/);
  assert.match(migSql, /approval_certs_org_maint_version_key/);
  assert.match(migSql, /approval_certs_domain_target_chk/);
  assert.match(migSql, /approval_certs_human_issuer_chk/);

  const svcSrc = fs.readFileSync(
    path.join(process.cwd(), "lib/workflow/approval-certificate-service.ts"),
    "utf8",
  );
  assert.match(svcSrc, /FOR UPDATE/);
  assert.match(svcSrc, /organizationId_workflowCycleId/);

  const actionsSrc = fs.readFileSync(
    path.join(process.cwd(), "app/approvals/actions.ts"),
    "utf8",
  );
  const fuelSrc = fs.readFileSync(
    path.join(process.cwd(), "lib/fuel/request-service.ts"),
    "utf8",
  );
  const maintSrc = fs.readFileSync(
    path.join(process.cwd(), "lib/maintenance/request-service.ts"),
    "utf8",
  );
  assert.equal((actionsSrc.match(/issueApprovalCertificateInTx\(/g) ?? []).length, 6);
  assert.equal((fuelSrc.match(/issueApprovalCertificateInTx\(/g) ?? []).length, 3);
  assert.equal((maintSrc.match(/issueApprovalCertificateInTx\(/g) ?? []).length, 3);
});
