import assert from "node:assert/strict";
import test from "node:test";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { upsertOperationalResponsibilityConfig } from "@/lib/operational-lifecycle/responsibilities";
import { OperationalLifecycleError } from "@/lib/operational-lifecycle";
import { createCustomRole, PERMISSIONS } from "@/lib/rbac";
import {
  decideExpenditureRevision,
  saveFuelEvidenceDraft,
  saveMaintenanceEvidenceDraft,
  submitFuelEvidenceDraft,
  submitMaintenanceEvidenceDraft,
} from "./report-revision-service";

/**
 * Real PostgreSQL integration tests for Issue #87 Task 3.
 * Run ONLY against the disposable test database (`vi_fleet_phase5_test`).
 */

function uniqueCode(prefix: string) {
  return `${prefix}-${Date.now()}-${Math.floor(Math.random() * 100000)}`.slice(
    0,
    20,
  );
}

function uniqueEmail(prefix = "t3") {
  return `${prefix}-${Date.now()}-${Math.floor(Math.random() * 100000)}@example.com`;
}

async function setupOrg() {
  const org = await prisma.organization.create({
    data: { name: `T3 Org ${uniqueCode("O")}`, code: uniqueCode("T3O"), status: "ACTIVE" },
  });
  await prisma.$executeRawUnsafe(
    `SELECT provision_organization_built_in_roles('${org.id}'::uuid);`,
  );

  const verifierRole = await createCustomRole(org.id, null, {
    name: `EvVerifier-${uniqueCode("R")}`,
    description: "Evidence verification role",
    scopeAllowed: "ORGANIZATION_ONLY",
    permissionCodes: [
      PERMISSIONS.FUEL_PURCHASE_REPORT_VERIFY,
      PERMISSIONS.MAINTENANCE_COST_REPORT_VERIFY,
      PERMISSIONS.FUEL_PURCHASE_REPORT_VIEW,
      PERMISSIONS.MAINTENANCE_COST_REPORT_VIEW,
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

  const verifier = await prisma.user.create({
    data: {
      organizationId: org.id,
      email: uniqueEmail("ver"),
      passwordHash: "hash",
      firstName: "Ver",
      lastName: "User",
      role: "CUSTOM",
      status: "ACTIVE",
    },
  });
  await prisma.userRoleAssignment.create({
    data: {
      organizationId: org.id,
      userId: verifier.id,
      roleId: verifierRole.id,
      status: "ACTIVE",
    },
  });

  const otherUser = await prisma.user.create({
    data: {
      organizationId: org.id,
      email: uniqueEmail("oth"),
      passwordHash: "hash",
      firstName: "Other",
      lastName: "User",
      role: "CUSTOM",
      status: "ACTIVE",
    },
  });

  await upsertOperationalResponsibilityConfig({
    organizationId: org.id,
    responsibilityType: "EVIDENCE_VERIFICATION",
    roleId: verifierRole.id,
    updatedById: verifier.id,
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

  return { org, verifierRole, requester, verifier, otherUser, vehicle };
}

test("Fuel draft, proxy block, immutable revision return/resubmit, concurrent decide, and verify keeps PURCHASED", async () => {
  const { org, requester, verifier, otherUser, vehicle } = await setupOrg();

  const fuelRequest = await prisma.fuelRequest.create({
    data: {
      organizationId: org.id,
      vehicleId: vehicle.id,
      requestType: "DAILY_OPERATION",
      fuelType: "DIESEL",
      estimatedLiters: new Prisma.Decimal("50"),
      estimatedUnitPrice: new Prisma.Decimal("100"),
      estimatedTotalCost: new Prisma.Decimal("5000"),
      purpose: "Daily patrol",
      requestedDate: new Date(),
      status: "PURCHASED",
      lifecycleStage: "AWAITING_EVIDENCE",
      requestedById: requester.id,
    },
  });

  // Proxy user cannot create draft on behalf of requester
  await assert.rejects(
    async () =>
      saveFuelEvidenceDraft({
        organizationId: org.id,
        actorUserId: otherUser.id,
        actorOrganizationId: org.id,
        fuelRequestId: fuelRequest.id,
        actualLiters: "40",
        actualUnitPrice: "100",
        actualTotalCost: "4000",
        transactionDate: new Date(),
        stationProvider: "Total",
        supplierPhone: "+251911223344",
      }),
    (err: unknown) =>
      err instanceof OperationalLifecycleError &&
      err.code === "EVIDENCE_OWNER_REQUIRED",
  );

  // Requester creates draft
  const draft = await saveFuelEvidenceDraft({
    organizationId: org.id,
    actorUserId: requester.id,
    actorOrganizationId: org.id,
    fuelRequestId: fuelRequest.id,
    actualLiters: "40",
    actualUnitPrice: "100",
    actualTotalCost: "4000",
    transactionDate: new Date(),
    stationProvider: "Total Station",
    supplierPhone: "+251911223344",
  });
  assert.equal(draft.status, "DRAFT");

  // Missing RECEIPT blocks submission
  await assert.rejects(
    async () =>
      submitFuelEvidenceDraft({
        organizationId: org.id,
        actorUserId: requester.id,
        actorOrganizationId: org.id,
        reportId: draft.id,
      }),
    (err: unknown) =>
      err instanceof OperationalLifecycleError &&
      err.code === "MISSING_REQUIRED_EVIDENCE",
  );

  // Attach RECEIPT to draft and submit Rev 1
  const att1 = await prisma.expenditureEvidence.create({
    data: {
      organizationId: org.id,
      entityType: "fuel_purchase_report",
      entityId: draft.id,
      category: "RECEIPT",
      storageKey: `orgs/${org.id}/r1.jpg`,
      fileName: "r1.jpg",
      mimeType: "image/jpeg",
      sizeBytes: 1234,
      uploadedById: requester.id,
    },
  });

  const sub1 = await submitFuelEvidenceDraft({
    organizationId: org.id,
    actorUserId: requester.id,
    actorOrganizationId: org.id,
    reportId: draft.id,
    idempotencyKey: `fuel-sub-1-${Date.now()}`,
  });
  assert.equal(sub1.revision.revisionNumber, 1);

  const boundAtt1 = await prisma.expenditureEvidence.findUniqueOrThrow({
    where: { id: att1.id },
  });
  assert.equal(boundAtt1.revisionId, sub1.revision.id);

  // Self-verification blocked
  await assert.rejects(
    async () =>
      decideExpenditureRevision({
        organizationId: org.id,
        actorUserId: requester.id,
        actorOrganizationId: org.id,
        revisionId: sub1.revision.id,
        action: "VERIFY",
      }),
    (err: unknown) =>
      err instanceof OperationalLifecycleError &&
      err.code === "VERIFIER_NOT_ELIGIBLE",
  );

  // Return requires non-empty reason
  await assert.rejects(
    async () =>
      decideExpenditureRevision({
        organizationId: org.id,
        actorUserId: verifier.id,
        actorOrganizationId: org.id,
        revisionId: sub1.revision.id,
        action: "RETURN",
        reason: "   ",
      }),
    (err: unknown) =>
      err instanceof OperationalLifecycleError &&
      err.code === "DECISION_REASON_REQUIRED",
  );

  // Return Rev 1
  await decideExpenditureRevision({
    organizationId: org.id,
    actorUserId: verifier.id,
    actorOrganizationId: org.id,
    revisionId: sub1.revision.id,
    action: "RETURN",
    reason: "Receipt blurred",
  });

  // Resubmit as Rev 2
  await saveFuelEvidenceDraft({
    organizationId: org.id,
    actorUserId: requester.id,
    actorOrganizationId: org.id,
    fuelRequestId: fuelRequest.id,
    actualLiters: "42",
    actualUnitPrice: "100",
    actualTotalCost: "4200",
    transactionDate: new Date(),
    stationProvider: "Total Station",
    supplierPhone: "+251911223344",
  });
  await prisma.expenditureEvidence.create({
    data: {
      organizationId: org.id,
      entityType: "fuel_purchase_report",
      entityId: draft.id,
      category: "RECEIPT",
      storageKey: `orgs/${org.id}/r2.jpg`,
      fileName: "r2.jpg",
      mimeType: "image/jpeg",
      sizeBytes: 2234,
      uploadedById: requester.id,
    },
  });
  const sub2 = await submitFuelEvidenceDraft({
    organizationId: org.id,
    actorUserId: requester.id,
    actorOrganizationId: org.id,
    reportId: draft.id,
  });
  assert.equal(sub2.revision.revisionNumber, 2);

  // Concurrent decisions on Rev 2 -> exactly 1 succeeds
  const race = await Promise.allSettled([
    decideExpenditureRevision({
      organizationId: org.id,
      actorUserId: verifier.id,
      actorOrganizationId: org.id,
      revisionId: sub2.revision.id,
      action: "VERIFY",
      reason: "Clear receipt",
    }),
    decideExpenditureRevision({
      organizationId: org.id,
      actorUserId: verifier.id,
      actorOrganizationId: org.id,
      revisionId: sub2.revision.id,
      action: "REJECT",
      reason: "Competing reject",
    }),
  ]);
  assert.equal(race.filter((r) => r.status === "fulfilled").length, 1);
  assert.equal(race.filter((r) => r.status === "rejected").length, 1);

  // Rev 1 decision remained untouched
  const rev1Dec = await prisma.expenditureVerificationDecision.findFirstOrThrow({
    where: { revisionId: sub1.revision.id },
  });
  assert.equal(rev1Dec.action, "RETURN");

  // FuelRequest.status MUST remain PURCHASED (never FULFILLED in Task 3)
  const reqFinal = await prisma.fuelRequest.findUniqueOrThrow({
    where: { id: fuelRequest.id },
  });
  assert.equal(reqFinal.status, "PURCHASED");
});

test("Maintenance draft, parts items, required before/after images, and reject preserves APPROVED/COMPLETED", async () => {
  const { org, requester, verifier, vehicle } = await setupOrg();

  const maintReq = await prisma.maintenanceRequest.create({
    data: {
      organizationId: org.id,
      vehicleId: vehicle.id,
      maintenanceType: "CORRECTIVE",
      title: "Brake Pad Replacement",
      description: "Replace front brake pads",
      estimatedCost: new Prisma.Decimal("5000"),
      requestedDate: new Date(),
      status: "APPROVED",
      executionStatus: "COMPLETED",
      lifecycleStage: "AWAITING_EVIDENCE",
      requestedById: requester.id,
    },
  });

  const parts = [
    { partName: "Brake Pads", quantity: "1", unitPrice: "2200.00", totalPrice: "2200.00" },
    { partName: "Brake Fluid", quantity: "2", unitPrice: "400.00", totalPrice: "800.00" },
  ];

  const draft = await saveMaintenanceEvidenceDraft({
    organizationId: org.id,
    actorUserId: requester.id,
    actorOrganizationId: org.id,
    maintenanceRequestId: maintReq.id,
    actualCost: "4000.00",
    parts,
    labourCost: "1000.00",
    otherCharges: "0.00",
    serviceProvider: "City Garage",
    serviceProviderPhone: "+251911334455",
    serviceDate: new Date(),
    workReport: "Replaced front brake pads and bled lines.",
    daysInGarage: 2,
  });

  // Attach only RECEIPT + BEFORE_IMAGE -> missing AFTER_IMAGE fails
  await prisma.expenditureEvidence.createMany({
    data: [
      {
        organizationId: org.id,
        entityType: "maintenance_cost_report",
        entityId: draft.id,
        category: "RECEIPT",
        storageKey: `orgs/${org.id}/m-rec.pdf`,
        fileName: "m-rec.pdf",
        mimeType: "application/pdf",
        sizeBytes: 1000,
        uploadedById: requester.id,
      },
      {
        organizationId: org.id,
        entityType: "maintenance_cost_report",
        entityId: draft.id,
        category: "BEFORE_IMAGE",
        storageKey: `orgs/${org.id}/m-before.jpg`,
        fileName: "m-before.jpg",
        mimeType: "image/jpeg",
        sizeBytes: 1000,
        uploadedById: requester.id,
      },
    ],
  });

  await assert.rejects(
    async () =>
      submitMaintenanceEvidenceDraft({
        organizationId: org.id,
        actorUserId: requester.id,
        actorOrganizationId: org.id,
        reportId: draft.id,
        parts,
      }),
    (err: unknown) =>
      err instanceof OperationalLifecycleError &&
      err.code === "MISSING_REQUIRED_EVIDENCE",
  );

  // Add AFTER_IMAGE and submit
  await prisma.expenditureEvidence.create({
    data: {
      organizationId: org.id,
      entityType: "maintenance_cost_report",
      entityId: draft.id,
      category: "AFTER_IMAGE",
      storageKey: `orgs/${org.id}/m-after.jpg`,
      fileName: "m-after.jpg",
      mimeType: "image/jpeg",
      sizeBytes: 1000,
      uploadedById: requester.id,
    },
  });

  const sub = await submitMaintenanceEvidenceDraft({
    organizationId: org.id,
    actorUserId: requester.id,
    actorOrganizationId: org.id,
    reportId: draft.id,
    parts,
  });

  const persistedParts = await prisma.maintenanceCostReportPartItem.findMany({
    where: { organizationId: org.id, revisionId: sub.revision.id },
  });
  assert.equal(persistedParts.length, 2);

  // Reject preserves original APPROVED status and COMPLETED executionStatus
  await decideExpenditureRevision({
    organizationId: org.id,
    actorUserId: verifier.id,
    actorOrganizationId: org.id,
    revisionId: sub.revision.id,
    action: "REJECT",
    reason: "Receipt does not match garage name",
  });

  const reqAfter = await prisma.maintenanceRequest.findUniqueOrThrow({
    where: { id: maintReq.id },
  });
  assert.equal(reqAfter.status, "APPROVED");
  assert.equal(reqAfter.executionStatus, "COMPLETED");
  assert.equal(reqAfter.lifecycleStage, "REJECTED");
});
