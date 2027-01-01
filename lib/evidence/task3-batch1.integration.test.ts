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
import { POST as fuelCollectionPost } from "@/app/api/v1/transport/fuel/purchase-reports/route";
import { POST as maintCollectionPost } from "@/app/api/v1/transport/maintenance/cost-reports/route";

/**
 * Real PostgreSQL integration tests for Issue #87 Task 3 — Batch 1 corrections.
 * Run ONLY against `vi_fleet_phase5_test`.
 */

function uniqueCode(prefix: string) {
  return `${prefix}-${Date.now()}-${Math.floor(Math.random() * 100000)}`.slice(0, 20);
}

function uniqueEmail(prefix = "t3b1") {
  return `${prefix}-${Date.now()}-${Math.floor(Math.random() * 100000)}@example.com`;
}

async function setupOrg() {
  const org = await prisma.organization.create({
    data: { name: `T3B1 Org ${uniqueCode("O")}`, code: uniqueCode("B1O"), status: "ACTIVE" },
  });
  await prisma.$executeRawUnsafe(
    `SELECT provision_organization_built_in_roles('${org.id}'::uuid);`,
  );

  const verifierRole = await createCustomRole(org.id, null, {
    name: `B1Verifier-${uniqueCode("R")}`,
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
      model: "Land Cruiser",
      year: 2024,
      fuelType: "DIESEL",
      status: "ACTIVE",
      availability: "AVAILABLE",
    },
  });

  return { org, verifierRole, requester, verifier, vehicle };
}

test("Batch 1: legacy direct-submit POST endpoints reject with 409", async () => {
  const fuelRes = await fuelCollectionPost();
  assert.equal(fuelRes.status, 409);
  const fuelJson = await fuelRes.json();
  assert.equal(fuelJson.code, "LEGACY_DIRECT_SUBMIT_DISABLED");

  const maintRes = await maintCollectionPost();
  assert.equal(maintRes.status, 409);
  const maintJson = await maintRes.json();
  assert.equal(maintJson.code, "LEGACY_DIRECT_SUBMIT_DISABLED");
});

test("Batch 1: Maintenance draft eligibility rejects PENDING, REJECTED, CANCELLED, and unfinished requests", async () => {
  const { org, requester, vehicle } = await setupOrg();

  const parts = [{ partName: "Filter", quantity: "1", unitPrice: "500", totalPrice: "500" }];
  const cases: Array<{
    status: "PENDING" | "REJECTED" | "CANCELLED" | "APPROVED";
    executionStatus: "SCHEDULED" | "IN_PROGRESS" | "COMPLETED";
    lifecycleStage: "AWAITING_EVIDENCE" | "EVIDENCE_VERIFIED" | "REJECTED";
    expectedCode: string;
  }> = [
    { status: "PENDING", executionStatus: "SCHEDULED", lifecycleStage: "AWAITING_EVIDENCE", expectedCode: "INVALID_REQUEST_STATUS" },
    { status: "REJECTED", executionStatus: "SCHEDULED", lifecycleStage: "REJECTED", expectedCode: "INVALID_REQUEST_STATUS" },
    { status: "CANCELLED", executionStatus: "SCHEDULED", lifecycleStage: "AWAITING_EVIDENCE", expectedCode: "INVALID_REQUEST_STATUS" },
    { status: "APPROVED", executionStatus: "IN_PROGRESS", lifecycleStage: "AWAITING_EVIDENCE", expectedCode: "EXECUTION_NOT_COMPLETED" },
    { status: "APPROVED", executionStatus: "COMPLETED", lifecycleStage: "EVIDENCE_VERIFIED", expectedCode: "INVALID_LIFECYCLE_STAGE" },
  ];

  for (const c of cases) {
    const req = await prisma.maintenanceRequest.create({
      data: {
        organizationId: org.id,
        vehicleId: vehicle.id,
        maintenanceType: "CORRECTIVE",
        title: `Test ${c.status}/${c.executionStatus}`,
        requestedDate: new Date(),
        status: c.status,
        executionStatus: c.executionStatus,
        lifecycleStage: c.lifecycleStage,
        requestedById: requester.id,
      },
    });

    await assert.rejects(
      async () =>
        saveMaintenanceEvidenceDraft({
          organizationId: org.id,
          actorUserId: requester.id,
          actorOrganizationId: org.id,
          maintenanceRequestId: req.id,
          actualCost: "500",
          parts,
          labourCost: "0",
          serviceProvider: "Garage A",
          serviceProviderPhone: "+251911000111",
          serviceDate: new Date(),
          workReport: "Replaced filter",
          daysInGarage: 1,
        }),
      (err: unknown) =>
        err instanceof OperationalLifecycleError && err.code === c.expectedCode,
    );
  }
});

test("Batch 1: concurrent duplicate idempotencyKey submission recovers safely and cross-report reuse fails", async () => {
  const { org, requester, vehicle } = await setupOrg();

  const fuelReq1 = await prisma.fuelRequest.create({
    data: {
      organizationId: org.id,
      vehicleId: vehicle.id,
      requestType: "DAILY_OPERATION",
      fuelType: "DIESEL",
      estimatedLiters: new Prisma.Decimal("50"),
      estimatedTotalCost: new Prisma.Decimal("5000"),
      purpose: "Patrol 1",
      requestedDate: new Date(),
      status: "PURCHASED",
      lifecycleStage: "AWAITING_EVIDENCE",
      requestedById: requester.id,
    },
  });
  const draft1 = await saveFuelEvidenceDraft({
    organizationId: org.id,
    actorUserId: requester.id,
    actorOrganizationId: org.id,
    fuelRequestId: fuelReq1.id,
    actualLiters: "20",
    actualUnitPrice: "100",
    actualTotalCost: "2000",
    transactionDate: new Date(),
    stationProvider: "Total",
    supplierPhone: "+251911223344",
  });
  await prisma.expenditureEvidence.create({
    data: {
      organizationId: org.id,
      entityType: "fuel_purchase_report",
      entityId: draft1.id,
      category: "RECEIPT",
      storageKey: `orgs/${org.id}/idem-r1.jpg`,
      fileName: "idem-r1.jpg",
      mimeType: "image/jpeg",
      sizeBytes: 512,
      uploadedById: requester.id,
    },
  });

  const sharedKey = `fuel-idem-${Date.now()}`;
  const results = await Promise.all([
    submitFuelEvidenceDraft({
      organizationId: org.id,
      actorUserId: requester.id,
      actorOrganizationId: org.id,
      reportId: draft1.id,
      idempotencyKey: sharedKey,
    }),
    submitFuelEvidenceDraft({
      organizationId: org.id,
      actorUserId: requester.id,
      actorOrganizationId: org.id,
      reportId: draft1.id,
      idempotencyKey: sharedKey,
    }),
  ]);
  assert.equal(results[0].revision.id, results[1].revision.id);
  assert.equal(results.filter((r) => r.deduplicated).length, 1);

  // Cross-report reuse of the same idempotencyKey MUST throw IDEMPOTENCY_KEY_CONFLICT (409)
  const fuelReq2 = await prisma.fuelRequest.create({
    data: {
      organizationId: org.id,
      vehicleId: vehicle.id,
      requestType: "DAILY_OPERATION",
      fuelType: "DIESEL",
      estimatedLiters: new Prisma.Decimal("50"),
      estimatedTotalCost: new Prisma.Decimal("5000"),
      purpose: "Patrol 2",
      requestedDate: new Date(),
      status: "PURCHASED",
      lifecycleStage: "AWAITING_EVIDENCE",
      requestedById: requester.id,
    },
  });
  const draft2 = await saveFuelEvidenceDraft({
    organizationId: org.id,
    actorUserId: requester.id,
    actorOrganizationId: org.id,
    fuelRequestId: fuelReq2.id,
    actualLiters: "10",
    actualUnitPrice: "100",
    actualTotalCost: "1000",
    transactionDate: new Date(),
    stationProvider: "Total",
    supplierPhone: "+251911223344",
  });
  await prisma.expenditureEvidence.create({
    data: {
      organizationId: org.id,
      entityType: "fuel_purchase_report",
      entityId: draft2.id,
      category: "RECEIPT",
      storageKey: `orgs/${org.id}/idem-r2.jpg`,
      fileName: "idem-r2.jpg",
      mimeType: "image/jpeg",
      sizeBytes: 512,
      uploadedById: requester.id,
    },
  });

  await assert.rejects(
    async () =>
      submitFuelEvidenceDraft({
        organizationId: org.id,
        actorUserId: requester.id,
        actorOrganizationId: org.id,
        reportId: draft2.id,
        idempotencyKey: sharedKey,
      }),
    (err: unknown) =>
      err instanceof OperationalLifecycleError &&
      err.code === "IDEMPOTENCY_KEY_CONFLICT" &&
      err.statusCode === 409,
  );
});

test("Batch 1: DB triggers block UPDATE/DELETE of submitted revisions, decisions, parts, bound evidence, and cross-domain binds", async () => {
  const { org, requester, verifier, vehicle } = await setupOrg();

  // Create & submit a Fuel revision
  const fuelReq = await prisma.fuelRequest.create({
    data: {
      organizationId: org.id,
      vehicleId: vehicle.id,
      requestType: "DAILY_OPERATION",
      fuelType: "DIESEL",
      estimatedLiters: new Prisma.Decimal("50"),
      estimatedTotalCost: new Prisma.Decimal("5000"),
      purpose: "Trigger test",
      requestedDate: new Date(),
      status: "PURCHASED",
      lifecycleStage: "AWAITING_EVIDENCE",
      requestedById: requester.id,
    },
  });
  const fuelDraft = await saveFuelEvidenceDraft({
    organizationId: org.id,
    actorUserId: requester.id,
    actorOrganizationId: org.id,
    fuelRequestId: fuelReq.id,
    actualLiters: "25",
    actualUnitPrice: "100",
    actualTotalCost: "2500",
    transactionDate: new Date(),
    stationProvider: "Shell",
    supplierPhone: "+251911223355",
  });
  const unboundAtt = await prisma.expenditureEvidence.create({
    data: {
      organizationId: org.id,
      entityType: "fuel_purchase_report",
      entityId: fuelDraft.id,
      category: "RECEIPT",
      storageKey: `orgs/${org.id}/trig-rec.jpg`,
      fileName: "trig-rec.jpg",
      mimeType: "image/jpeg",
      sizeBytes: 512,
      uploadedById: requester.id,
    },
  });
  // Unbound draft attachment CAN be updated before submission
  await prisma.expenditureEvidence.update({
    where: { id: unboundAtt.id },
    data: { fileName: "trig-rec-renamed.jpg" },
  });

  const fuelSub = await submitFuelEvidenceDraft({
    organizationId: org.id,
    actorUserId: requester.id,
    actorOrganizationId: org.id,
    reportId: fuelDraft.id,
  });

  // 1. UPDATE & DELETE on expenditure_report_revisions MUST fail
  await assert.rejects(() =>
    prisma.$executeRawUnsafe(
      `UPDATE expenditure_report_revisions SET revision_number = 99 WHERE id = $1::uuid`,
      fuelSub.revision.id,
    ),
  );
  await assert.rejects(() =>
    prisma.$executeRawUnsafe(
      `DELETE FROM expenditure_report_revisions WHERE id = $1::uuid`,
      fuelSub.revision.id,
    ),
  );

  // 2. UPDATE & DELETE on bound expenditure_evidence MUST fail
  await assert.rejects(() =>
    prisma.expenditureEvidence.update({
      where: { id: unboundAtt.id },
      data: { fileName: "tampered.jpg" },
    }),
  );
  await assert.rejects(() =>
    prisma.expenditureEvidence.delete({ where: { id: unboundAtt.id } }),
  );

  // 3. Maintenance part item linked to FUEL revision MUST fail
  await assert.rejects(() =>
    prisma.maintenanceCostReportPartItem.create({
      data: {
        organizationId: org.id,
        revisionId: fuelSub.revision.id,
        partName: "Invalid Fuel Part",
        quantity: new Prisma.Decimal("1"),
        unitPrice: new Prisma.Decimal("100"),
        totalPrice: new Prisma.Decimal("100"),
      },
    }),
  );

  // 4. Evidence bound to wrong parent report ID MUST fail
  await assert.rejects(() =>
    prisma.expenditureEvidence.create({
      data: {
        organizationId: org.id,
        entityType: "maintenance_cost_report",
        entityId: fuelDraft.id,
        category: "RECEIPT",
        revisionId: fuelSub.revision.id,
        storageKey: `orgs/${org.id}/wrong-parent.jpg`,
        fileName: "wrong.jpg",
        mimeType: "image/jpeg",
        sizeBytes: 100,
        uploadedById: requester.id,
      },
    }),
  );

  // 5. Decide and verify UPDATE/DELETE on expenditure_verification_decisions MUST fail
  const dec = await decideExpenditureRevision({
    organizationId: org.id,
    actorUserId: verifier.id,
    actorOrganizationId: org.id,
    revisionId: fuelSub.revision.id,
    action: "VERIFY",
    reason: "All good",
  });
  await assert.rejects(() =>
    prisma.$executeRawUnsafe(
      `UPDATE expenditure_verification_decisions SET reason = 'Tampered' WHERE id = $1::uuid`,
      dec.decision.id,
    ),
  );
  await assert.rejects(() =>
    prisma.$executeRawUnsafe(
      `DELETE FROM expenditure_verification_decisions WHERE id = $1::uuid`,
      dec.decision.id,
    ),
  );

  // 6. Verify decideExpenditureRevision rejects report whose status is no longer SUBMITTED
  await assert.rejects(
    async () =>
      decideExpenditureRevision({
        organizationId: org.id,
        actorUserId: verifier.id,
        actorOrganizationId: org.id,
        revisionId: fuelSub.revision.id,
        action: "REJECT",
        reason: "Duplicate attempt",
      }),
    (err: unknown) =>
      err instanceof OperationalLifecycleError &&
      err.code === "REVISION_ALREADY_DECIDED",
  );

  // 7. Maintenance parts immutability check
  const maintReq = await prisma.maintenanceRequest.create({
    data: {
      organizationId: org.id,
      vehicleId: vehicle.id,
      maintenanceType: "CORRECTIVE",
      title: "Parts Trigger Test",
      requestedDate: new Date(),
      status: "APPROVED",
      executionStatus: "COMPLETED",
      lifecycleStage: "AWAITING_EVIDENCE",
      requestedById: requester.id,
    },
  });
  const parts = [{ partName: "Spark Plug", quantity: "4", unitPrice: "250", totalPrice: "1000" }];
  const mDraft = await saveMaintenanceEvidenceDraft({
    organizationId: org.id,
    actorUserId: requester.id,
    actorOrganizationId: org.id,
    maintenanceRequestId: maintReq.id,
    actualCost: "1000",
    parts,
    labourCost: "0",
    serviceProvider: "Garage B",
    serviceProviderPhone: "+251911223366",
    serviceDate: new Date(),
    workReport: "Replaced spark plugs",
    daysInGarage: 1,
  });
  await prisma.expenditureEvidence.createMany({
    data: [
      {
        organizationId: org.id,
        entityType: "maintenance_cost_report",
        entityId: mDraft.id,
        category: "RECEIPT",
        storageKey: `orgs/${org.id}/mp-rec.pdf`,
        fileName: "mp-rec.pdf",
        mimeType: "application/pdf",
        sizeBytes: 500,
        uploadedById: requester.id,
      },
      {
        organizationId: org.id,
        entityType: "maintenance_cost_report",
        entityId: mDraft.id,
        category: "BEFORE_IMAGE",
        storageKey: `orgs/${org.id}/mp-bef.jpg`,
        fileName: "mp-bef.jpg",
        mimeType: "image/jpeg",
        sizeBytes: 500,
        uploadedById: requester.id,
      },
      {
        organizationId: org.id,
        entityType: "maintenance_cost_report",
        entityId: mDraft.id,
        category: "AFTER_IMAGE",
        storageKey: `orgs/${org.id}/mp-aft.jpg`,
        fileName: "mp-aft.jpg",
        mimeType: "image/jpeg",
        sizeBytes: 500,
        uploadedById: requester.id,
      },
    ],
  });
  const mSub = await submitMaintenanceEvidenceDraft({
    organizationId: org.id,
    actorUserId: requester.id,
    actorOrganizationId: org.id,
    reportId: mDraft.id,
    parts,
  });
  const partRow = await prisma.maintenanceCostReportPartItem.findFirstOrThrow({
    where: { organizationId: org.id, revisionId: mSub.revision.id },
  });
  await assert.rejects(() =>
    prisma.maintenanceCostReportPartItem.update({
      where: { id: partRow.id },
      data: { totalPrice: new Prisma.Decimal("9999") },
    }),
  );
  await assert.rejects(() =>
    prisma.maintenanceCostReportPartItem.delete({ where: { id: partRow.id } }),
  );
});
