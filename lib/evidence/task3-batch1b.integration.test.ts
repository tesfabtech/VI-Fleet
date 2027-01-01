import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import {
  evaluateEvidenceVerifierEligibility,
  upsertOperationalResponsibilityConfig,
} from "@/lib/operational-lifecycle/responsibilities";
import { createCustomRole, PERMISSIONS } from "@/lib/rbac";
import {
  decideExpenditureRevision,
  saveFuelEvidenceDraft,
  submitFuelEvidenceDraft,
} from "./report-revision-service";

/**
 * Integration tests for Issue #87 Task 3 — Batch 1B.
 * Run ONLY against `vi_fleet_phase5_test`.
 */

function uniqueCode(prefix: string) {
  return `${prefix}-${Date.now()}-${Math.floor(Math.random() * 100000)}`.slice(0, 20);
}

function uniqueEmail(prefix = "t3b1b") {
  return `${prefix}-${Date.now()}-${Math.floor(Math.random() * 100000)}@example.com`;
}

async function createOrgWithUsers() {
  const org = await prisma.organization.create({
    data: { name: `T3B1B Org ${uniqueCode("O")}`, code: uniqueCode("B1B"), status: "ACTIVE" },
  });
  await prisma.$executeRawUnsafe(
    `SELECT provision_organization_built_in_roles('${org.id}'::uuid);`,
  );

  const snapshotRole = await createCustomRole(org.id, null, {
    name: `SnapVer-${uniqueCode("S")}`,
    description: "Workflow snapshot verifier role",
    scopeAllowed: "ORGANIZATION_ONLY",
    permissionCodes: [
      PERMISSIONS.FUEL_PURCHASE_REPORT_VERIFY,
      PERMISSIONS.FUEL_PURCHASE_REPORT_VIEW,
    ],
  });

  const orgFallbackRole = await createCustomRole(org.id, null, {
    name: `FallbackVer-${uniqueCode("F")}`,
    description: "Org fallback verifier role",
    scopeAllowed: "ORGANIZATION_ONLY",
    permissionCodes: [
      PERMISSIONS.FUEL_PURCHASE_REPORT_VERIFY,
      PERMISSIONS.FUEL_PURCHASE_REPORT_VIEW,
    ],
  });

  const requester = await prisma.user.create({
    data: {
      organizationId: org.id,
      email: uniqueEmail("req"),
      passwordHash: "hash",
      firstName: "Req",
      lastName: "User",
      role: "DRIVER",
      status: "ACTIVE",
    },
  });

  const snapVerifier = await prisma.user.create({
    data: {
      organizationId: org.id,
      email: uniqueEmail("snapv"),
      passwordHash: "hash",
      firstName: "Snap",
      lastName: "Verifier",
      role: "CUSTOM",
      status: "ACTIVE",
    },
  });
  await prisma.userRoleAssignment.create({
    data: { organizationId: org.id, userId: snapVerifier.id, roleId: snapshotRole.id, status: "ACTIVE" },
  });

  const fallbackVerifier = await prisma.user.create({
    data: {
      organizationId: org.id,
      email: uniqueEmail("fbv"),
      passwordHash: "hash",
      firstName: "Fallback",
      lastName: "Verifier",
      role: "CUSTOM",
      status: "ACTIVE",
    },
  });
  await prisma.userRoleAssignment.create({
    data: { organizationId: org.id, userId: fallbackVerifier.id, roleId: orgFallbackRole.id, status: "ACTIVE" },
  });

  const unauthorizedMember = await prisma.user.create({
    data: {
      organizationId: org.id,
      email: uniqueEmail("unauth"),
      passwordHash: "hash",
      firstName: "Plain",
      lastName: "Member",
      role: "CUSTOM",
      status: "ACTIVE",
    },
  });

  await upsertOperationalResponsibilityConfig({
    organizationId: org.id,
    responsibilityType: "EVIDENCE_VERIFICATION",
    roleId: orgFallbackRole.id,
    updatedById: fallbackVerifier.id,
  });

  const vehicle = await prisma.vehicle.create({
    data: {
      organizationId: org.id,
      registrationNumber: uniqueCode("V"),
      make: "Toyota",
      model: "Hilux",
      year: 2024,
      fuelType: "DIESEL",
      status: "ACTIVE",
      availability: "AVAILABLE",
    },
  });

  return {
    org,
    snapshotRole,
    orgFallbackRole,
    requester,
    snapVerifier,
    fallbackVerifier,
    unauthorizedMember,
    vehicle,
  };
}

test("Batch 1B: workflow-instance verifier snapshot overrides org fallback; unauthorized, self, and cross-org denied", async () => {
  const {
    org,
    snapshotRole,
    requester,
    snapVerifier,
    fallbackVerifier,
    unauthorizedMember,
    vehicle,
  } = await createOrgWithUsers();

  const otherOrg = await prisma.organization.create({
    data: { name: `Other Org ${uniqueCode("OO")}`, code: uniqueCode("OTHO"), status: "ACTIVE" },
  });
  const otherOrgUser = await prisma.user.create({
    data: {
      organizationId: otherOrg.id,
      email: uniqueEmail("xorg"),
      passwordHash: "hash",
      firstName: "Cross",
      lastName: "Org",
      role: "CUSTOM",
      status: "ACTIVE",
    },
  });

  const fuelReq = await prisma.fuelRequest.create({
    data: {
      organizationId: org.id,
      vehicleId: vehicle.id,
      requestType: "DAILY_OPERATION",
      fuelType: "DIESEL",
      estimatedLiters: new Prisma.Decimal("50"),
      estimatedTotalCost: new Prisma.Decimal("5000"),
      purpose: "Snapshot test",
      requestedDate: new Date(),
      status: "PURCHASED",
      lifecycleStage: "AWAITING_EVIDENCE",
      requestedById: requester.id,
    },
  });

  // Create a published workflow definition, version, and instance pinned to snapshotRole
  const wfDef = await prisma.approvalWorkflow.create({
    data: {
      organizationId: org.id,
      name: `Fuel WF ${uniqueCode("W")}`,
      workflowType: "FUEL_REQUEST",
      status: "DRAFT",
      createdById: requester.id,
    },
  });
  const wfVer = await prisma.approvalWorkflowVersion.create({
    data: {
      organizationId: org.id,
      workflowId: wfDef.id,
      versionNumber: 1,
      status: "PUBLISHED",
      evidenceVerificationRoleId: snapshotRole.id,
      publishedById: requester.id,
      publishedAt: new Date(),
    },
  });
  await prisma.approvalWorkflow.update({
    where: { id: wfDef.id },
    data: { status: "ACTIVE", currentVersionId: wfVer.id },
  });
  const wfInstance = await prisma.approvalWorkflowInstance.create({
    data: {
      organizationId: org.id,
      workflowId: wfDef.id,
      workflowVersionId: wfVer.id,
      entityType: "FUEL_REQUEST",
      entityId: fuelReq.id,
      requesterId: requester.id,
      status: "APPROVED",
      evidenceVerificationRoleId: snapshotRole.id,
      completedAt: new Date(),
    },
  });

  // 1. Snapshot verifier ALLOWED when workflowInstanceId is provided
  const snapAllowed = await evaluateEvidenceVerifierEligibility({
    organizationId: org.id,
    userId: snapVerifier.id,
    userOrganizationId: org.id,
    domain: "FUEL",
    submittedById: requester.id,
    originalRequesterId: requester.id,
    workflowInstanceId: wfInstance.id,
  });
  assert.equal(snapAllowed.allowed, true);

  // 2. Org-level fallback verifier DENIED when workflowInstanceId pins snapshotRole
  const fallbackDeniedOnSnap = await evaluateEvidenceVerifierEligibility({
    organizationId: org.id,
    userId: fallbackVerifier.id,
    userOrganizationId: org.id,
    domain: "FUEL",
    submittedById: requester.id,
    originalRequesterId: requester.id,
    workflowInstanceId: wfInstance.id,
  });
  assert.equal(fallbackDeniedOnSnap.allowed, false);

  // 3. Fallback verifier ALLOWED when NO workflowInstanceId snapshot exists
  const fallbackAllowedNoSnap = await evaluateEvidenceVerifierEligibility({
    organizationId: org.id,
    userId: fallbackVerifier.id,
    userOrganizationId: org.id,
    domain: "FUEL",
    submittedById: requester.id,
    originalRequesterId: requester.id,
    workflowInstanceId: null,
  });
  assert.equal(fallbackAllowedNoSnap.allowed, true);

  // 4. Unauthorized org member DENIED
  const unauthDenied = await evaluateEvidenceVerifierEligibility({
    organizationId: org.id,
    userId: unauthorizedMember.id,
    userOrganizationId: org.id,
    domain: "FUEL",
    submittedById: requester.id,
    originalRequesterId: requester.id,
    workflowInstanceId: wfInstance.id,
  });
  assert.equal(unauthDenied.allowed, false);

  // 5. Cross-organization user DENIED
  const crossOrgDenied = await evaluateEvidenceVerifierEligibility({
    organizationId: org.id,
    userId: otherOrgUser.id,
    userOrganizationId: otherOrg.id,
    domain: "FUEL",
    submittedById: requester.id,
    originalRequesterId: requester.id,
    workflowInstanceId: wfInstance.id,
  });
  assert.equal(crossOrgDenied.allowed, false);

  // 6. Self-verification DENIED even if requester holds the snapshotRole
  await prisma.userRoleAssignment.create({
    data: { organizationId: org.id, userId: requester.id, roleId: snapshotRole.id, status: "ACTIVE" },
  });
  const selfDenied = await evaluateEvidenceVerifierEligibility({
    organizationId: org.id,
    userId: requester.id,
    userOrganizationId: org.id,
    domain: "FUEL",
    submittedById: requester.id,
    originalRequesterId: requester.id,
    workflowInstanceId: wfInstance.id,
  });
  assert.equal(selfDenied.allowed, false);

  // 7. Concurrent decideExpenditureRevision race with parent-before-revision lock order
  const draft = await saveFuelEvidenceDraft({
    organizationId: org.id,
    actorUserId: requester.id,
    actorOrganizationId: org.id,
    fuelRequestId: fuelReq.id,
    actualLiters: "25",
    actualUnitPrice: "100",
    actualTotalCost: "2500",
    transactionDate: new Date(),
    stationProvider: "Total",
    supplierPhone: "+251911223344",
  });
  await prisma.expenditureEvidence.create({
    data: {
      organizationId: org.id,
      entityType: "fuel_purchase_report",
      entityId: draft.id,
      category: "RECEIPT",
      storageKey: `orgs/${org.id}/snap-r1.jpg`,
      fileName: "snap-r1.jpg",
      mimeType: "image/jpeg",
      sizeBytes: 512,
      uploadedById: requester.id,
    },
  });
  const sub = await submitFuelEvidenceDraft({
    organizationId: org.id,
    actorUserId: requester.id,
    actorOrganizationId: org.id,
    reportId: draft.id,
  });

  const race = await Promise.allSettled([
    decideExpenditureRevision({
      organizationId: org.id,
      actorUserId: snapVerifier.id,
      actorOrganizationId: org.id,
      revisionId: sub.revision.id,
      action: "VERIFY",
      reason: "Snapshot verifier approved",
    }),
    decideExpenditureRevision({
      organizationId: org.id,
      actorUserId: snapVerifier.id,
      actorOrganizationId: org.id,
      revisionId: sub.revision.id,
      action: "REJECT",
      reason: "Competing reject",
    }),
  ]);
  assert.equal(race.filter((r) => r.status === "fulfilled").length, 1);
  assert.equal(race.filter((r) => r.status === "rejected").length, 1);
});

test("Batch 1B: legacy direct-submit paths no longer write status: SUBMITTED without revisions", () => {
  const fuelNewAction = fs.readFileSync(
    path.join(process.cwd(), "app/transport/fuel/purchase-reports/new/actions.ts"),
    "utf8",
  );
  assert.ok(fuelNewAction.includes("saveFuelEvidenceDraft("));
  assert.equal(fuelNewAction.includes("createFuelPurchaseReport("), false);

  for (const rel of [
    "app/dashboard/maintenance/actions.ts",
    "app/transport/maintenance/scheduled/complete/actions.ts",
    "lib/maintenance/request-service.ts",
  ]) {
    const src = fs.readFileSync(path.join(process.cwd(), rel), "utf8");
    const creates = [...src.matchAll(/maintenanceCostReport\.(?:create|update)\(\{[\s\S]{0,600}?\}\)/g)];
    for (const m of creates) {
      assert.equal(
        /status:\s*"SUBMITTED"/.test(m[0]),
        false,
        `${rel} must not directly write status: "SUBMITTED" on MaintenanceCostReport`,
      );
    }
  }
});
