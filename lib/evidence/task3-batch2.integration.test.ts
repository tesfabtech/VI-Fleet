import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { upsertOperationalResponsibilityConfig } from "@/lib/operational-lifecycle/responsibilities";
import { OperationalLifecycleError } from "@/lib/operational-lifecycle";
import { createCustomRole, PERMISSIONS } from "@/lib/rbac";
import { ConflictError } from "@/lib/driver-trip/types";
import { deleteUnboundEvidenceAtomically } from "./service";
import {
  decideExpenditureRevision,
  saveFuelEvidenceDraft,
  saveMaintenanceEvidenceDraft,
  submitFuelEvidenceDraft,
  submitMaintenanceEvidenceDraft,
} from "./report-revision-service";

/**
 * Integration tests for Issue #87 Task 3 — Batch 2.
 * Run ONLY against `vi_fleet_phase5_test`.
 */

function uniqueCode(prefix: string) {
  return `${prefix}-${Date.now()}-${Math.floor(Math.random() * 100000)}`.slice(0, 20);
}

function uniqueEmail(prefix = "t3b2") {
  return `${prefix}-${Date.now()}-${Math.floor(Math.random() * 100000)}@example.com`;
}

async function setupFixture() {
  const org = await prisma.organization.create({
    data: { name: `T3B2 Org ${uniqueCode("O")}`, code: uniqueCode("B2O"), status: "ACTIVE" },
  });
  await prisma.$executeRawUnsafe(
    `SELECT provision_organization_built_in_roles('${org.id}'::uuid);`,
  );

  const verifierRole = await createCustomRole(org.id, null, {
    name: `B2Ver-${uniqueCode("R")}`,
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
    data: { organizationId: org.id, userId: verifier.id, roleId: verifierRole.id, status: "ACTIVE" },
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
      model: "Prado",
      year: 2024,
      fuelType: "DIESEL",
      status: "ACTIVE",
      availability: "AVAILABLE",
    },
  });

  return { org, requester, otherUser, verifier, vehicle };
}

test("Batch 2: legacy Maintenance DRAFT is reused in place, parts & snapshots stay immutable across return/resubmit, and unauthorized edit fails", async () => {
  const { org, requester, otherUser, verifier, vehicle } = await setupFixture();

  const maintReq = await prisma.maintenanceRequest.create({
    data: {
      organizationId: org.id,
      vehicleId: vehicle.id,
      maintenanceType: "PREVENTIVE",
      title: "10,000km Service",
      description: "Scheduled oil & filter service",
      estimatedCost: new Prisma.Decimal("8000.00"),
      requestedDate: new Date(),
      status: "APPROVED",
      executionStatus: "COMPLETED",
      lifecycleStage: "AWAITING_EVIDENCE",
      requestedById: requester.id,
    },
  });

  // Simulate legacy completion action creating a DRAFT row with missing Task 3 fields
  const legacyDraft = await prisma.maintenanceCostReport.create({
    data: {
      organizationId: org.id,
      maintenanceRequestId: maintReq.id,
      vehicleId: vehicle.id,
      actualCost: new Prisma.Decimal("3000.00"),
      serviceDate: new Date(),
      status: "DRAFT",
      verificationStatus: "PENDING",
      submittedById: requester.id,
      currentRevisionNumber: 0,
    },
  });

  // Unauthorized user cannot edit the draft
  await assert.rejects(
    async () =>
      saveMaintenanceEvidenceDraft({
        organizationId: org.id,
        actorUserId: otherUser.id,
        actorOrganizationId: org.id,
        maintenanceRequestId: maintReq.id,
        actualCost: "3000.00",
        parts: [],
        labourCost: "3000.00",
        serviceProvider: "Garage X",
        serviceProviderPhone: "+251911000222",
        serviceDate: new Date(),
        workReport: "Unauthorized attempt",
        daysInGarage: 1,
      }),
    (err: unknown) =>
      err instanceof OperationalLifecycleError &&
      err.code === "EVIDENCE_OWNER_REQUIRED",
  );

  // Requester updates the SAME legacy draft row (no duplicate created)
  const partsV1 = [{ partName: "Oil Filter", quantity: "1", unitPrice: "1000.00", totalPrice: "1000.00" }];
  const updatedDraft = await saveMaintenanceEvidenceDraft({
    organizationId: org.id,
    actorUserId: requester.id,
    actorOrganizationId: org.id,
    maintenanceRequestId: maintReq.id,
    actualCost: "2500.00",
    parts: partsV1,
    labourCost: "1500.00",
    serviceProvider: "City Service",
    serviceProviderPhone: "+251911112233",
    serviceDate: new Date(),
    workReport: "Initial oil change report",
    daysInGarage: 1,
  });
  assert.equal(updatedDraft.id, legacyDraft.id);

  const draftCount = await prisma.maintenanceCostReport.count({
    where: { organizationId: org.id, maintenanceRequestId: maintReq.id },
  });
  assert.equal(draftCount, 1);

  await prisma.expenditureEvidence.createMany({
    data: [
      { organizationId: org.id, entityType: "maintenance_cost_report", entityId: legacyDraft.id, category: "RECEIPT", storageKey: `orgs/${org.id}/b2-r1.pdf`, fileName: "r1.pdf", mimeType: "application/pdf", sizeBytes: 100, uploadedById: requester.id },
      { organizationId: org.id, entityType: "maintenance_cost_report", entityId: legacyDraft.id, category: "BEFORE_IMAGE", storageKey: `orgs/${org.id}/b2-b1.jpg`, fileName: "b1.jpg", mimeType: "image/jpeg", sizeBytes: 100, uploadedById: requester.id },
      { organizationId: org.id, entityType: "maintenance_cost_report", entityId: legacyDraft.id, category: "AFTER_IMAGE", storageKey: `orgs/${org.id}/b2-a1.jpg`, fileName: "a1.jpg", mimeType: "image/jpeg", sizeBytes: 100, uploadedById: requester.id },
    ],
  });

  const sub1 = await submitMaintenanceEvidenceDraft({
    organizationId: org.id,
    actorUserId: requester.id,
    actorOrganizationId: org.id,
    reportId: legacyDraft.id,
    parts: partsV1,
  });
  assert.equal(sub1.revision.revisionNumber, 1);

  // Return Rev 1
  await decideExpenditureRevision({
    organizationId: org.id,
    actorUserId: verifier.id,
    actorOrganizationId: org.id,
    revisionId: sub1.revision.id,
    action: "RETURN",
    reason: "Include engine oil line item",
  });

  // Resubmit Rev 2 with updated parts and work report
  const partsV2 = [
    { partName: "Oil Filter", quantity: "1", unitPrice: "1000.00", totalPrice: "1000.00" },
    { partName: "Synthetic Oil 5L", quantity: "1", unitPrice: "2500.00", totalPrice: "2500.00" },
  ];
  await saveMaintenanceEvidenceDraft({
    organizationId: org.id,
    actorUserId: requester.id,
    actorOrganizationId: org.id,
    maintenanceRequestId: maintReq.id,
    actualCost: "5000.00",
    parts: partsV2,
    labourCost: "1500.00",
    serviceProvider: "City Service",
    serviceProviderPhone: "+251911112233",
    serviceDate: new Date(),
    workReport: "Updated oil change report with synthetic oil",
    daysInGarage: 2,
  });
  await prisma.expenditureEvidence.createMany({
    data: [
      { organizationId: org.id, entityType: "maintenance_cost_report", entityId: legacyDraft.id, category: "RECEIPT", storageKey: `orgs/${org.id}/b2-r2.pdf`, fileName: "r2.pdf", mimeType: "application/pdf", sizeBytes: 100, uploadedById: requester.id },
      { organizationId: org.id, entityType: "maintenance_cost_report", entityId: legacyDraft.id, category: "BEFORE_IMAGE", storageKey: `orgs/${org.id}/b2-b2.jpg`, fileName: "b2.jpg", mimeType: "image/jpeg", sizeBytes: 100, uploadedById: requester.id },
      { organizationId: org.id, entityType: "maintenance_cost_report", entityId: legacyDraft.id, category: "AFTER_IMAGE", storageKey: `orgs/${org.id}/b2-a2.jpg`, fileName: "a2.jpg", mimeType: "image/jpeg", sizeBytes: 100, uploadedById: requester.id },
    ],
  });

  const sub2 = await submitMaintenanceEvidenceDraft({
    organizationId: org.id,
    actorUserId: requester.id,
    actorOrganizationId: org.id,
    reportId: legacyDraft.id,
    parts: partsV2,
  });
  assert.equal(sub2.revision.revisionNumber, 2);

  // Verify Rev 1 snapshot and part count remained untouched
  const rev1Parts = await prisma.maintenanceCostReportPartItem.findMany({
    where: { organizationId: org.id, revisionId: sub1.revision.id },
  });
  const rev2Parts = await prisma.maintenanceCostReportPartItem.findMany({
    where: { organizationId: org.id, revisionId: sub2.revision.id },
  });
  assert.equal(rev1Parts.length, 1);
  assert.equal(rev2Parts.length, 2);

  const rev1Reloaded = await prisma.expenditureReportRevision.findUniqueOrThrow({
    where: { id: sub1.revision.id },
  });
  const snap1 = rev1Reloaded.payloadSnapshot as Record<string, unknown>;
  assert.equal(snap1.actualCost, "2500");
  assert.equal(
    (snap1.approvedRequestContext as Record<string, unknown>).maintenanceType,
    "PREVENTIVE",
  );
});

test("Batch 2: Fuel & Maintenance UI contracts include supplierPhone, EvidenceUploadPanel, payloadSnapshot rendering, and signed URL route links", () => {
  const fuelForm = fs.readFileSync(
    path.join(process.cwd(), "app/transport/fuel/purchase-reports/new/fuel-purchase-report-form.tsx"),
    "utf8",
  );
  assert.ok(fuelForm.includes('name="supplierPhone"'));
  assert.ok(fuelForm.includes("Save Draft"));

  const fuelDetail = fs.readFileSync(
    path.join(process.cwd(), "app/transport/fuel/purchase-reports/[id]/page.tsx"),
    "utf8",
  );
  assert.ok(fuelDetail.includes("EvidenceUploadPanel"));
  assert.ok(fuelDetail.includes("readSnapshotString("));
  assert.ok(fuelDetail.includes("/api/v1/transport/evidence/${e.id}"));

  const maintDetail = fs.readFileSync(
    path.join(process.cwd(), "app/transport/maintenance/cost-reports/[id]/page.tsx"),
    "utf8",
  );
  assert.ok(maintDetail.includes("EvidenceUploadPanel"));
  assert.ok(maintDetail.includes("MaintenancePartsEditor"));
  assert.ok(maintDetail.includes("readSnapshotString("));
  assert.ok(maintDetail.includes("/api/v1/transport/evidence/${e.id}"));
});

test("Batch 2 fix: deleteUnboundEvidenceAtomically handles bound, missing, and concurrent delete-vs-submit safely", async () => {
  const { org, requester, vehicle } = await setupFixture();

  const fuelReq = await prisma.fuelRequest.create({
    data: {
      organizationId: org.id,
      vehicleId: vehicle.id,
      requestType: "DAILY_OPERATION",
      fuelType: "DIESEL",
      estimatedLiters: new Prisma.Decimal("50"),
      estimatedTotalCost: new Prisma.Decimal("5000"),
      purpose: "Delete race test",
      requestedDate: new Date(),
      status: "PURCHASED",
      lifecycleStage: "AWAITING_EVIDENCE",
      requestedById: requester.id,
    },
  });
  const draft = await saveFuelEvidenceDraft({
    organizationId: org.id,
    actorUserId: requester.id,
    actorOrganizationId: org.id,
    fuelRequestId: fuelReq.id,
    actualLiters: "20",
    actualUnitPrice: "100",
    actualTotalCost: "2000",
    transactionDate: new Date(),
    stationProvider: "Total",
    supplierPhone: "+251911223344",
  });

  // 1. Unbound draft attachment deletes cleanly; second delete throws controlled ConflictError
  const attTemp = await prisma.expenditureEvidence.create({
    data: {
      organizationId: org.id,
      entityType: "fuel_purchase_report",
      entityId: draft.id,
      category: "SUPPORTING_DOCUMENT",
      storageKey: `orgs/${org.id}/del-temp.pdf`,
      fileName: "temp.pdf",
      mimeType: "application/pdf",
      sizeBytes: 256,
      uploadedById: requester.id,
    },
  });
  await deleteUnboundEvidenceAtomically(org.id, attTemp.id);
  await assert.rejects(
    () => deleteUnboundEvidenceAtomically(org.id, attTemp.id),
    (err: unknown) => err instanceof ConflictError && err.statusCode === 409,
  );

  // 2. Concurrent delete vs submit: either delete removes it before submit (submit fails
  //    with MISSING_REQUIRED_EVIDENCE), OR submit binds it first (delete fails with controlled
  //    ConflictError 409 — never a raw trigger exception).
  const attRace = await prisma.expenditureEvidence.create({
    data: {
      organizationId: org.id,
      entityType: "fuel_purchase_report",
      entityId: draft.id,
      category: "RECEIPT",
      storageKey: `orgs/${org.id}/del-race.jpg`,
      fileName: "race.jpg",
      mimeType: "image/jpeg",
      sizeBytes: 512,
      uploadedById: requester.id,
    },
  });

  const [delRes, subRes] = await Promise.allSettled([
    deleteUnboundEvidenceAtomically(org.id, attRace.id),
    submitFuelEvidenceDraft({
      organizationId: org.id,
      actorUserId: requester.id,
      actorOrganizationId: org.id,
      reportId: draft.id,
    }),
  ]);

  if (subRes.status === "fulfilled") {
    assert.equal(delRes.status, "rejected");
    assert.ok(
      delRes.reason instanceof ConflictError && delRes.reason.statusCode === 409,
      "Expected controlled ConflictError (409) when delete loses race to submit",
    );
    // Bound attachment still exists and repeated delete still returns controlled ConflictError
    const stillBound = await prisma.expenditureEvidence.findUnique({
      where: { id: attRace.id },
    });
    assert.ok(stillBound && stillBound.revisionId === subRes.value.revision.id);
    await assert.rejects(
      () => deleteUnboundEvidenceAtomically(org.id, attRace.id),
      (err: unknown) => err instanceof ConflictError && err.statusCode === 409,
    );
  } else {
    assert.equal(delRes.status, "fulfilled");
    assert.ok(
      subRes.reason instanceof OperationalLifecycleError &&
        subRes.reason.code === "MISSING_REQUIRED_EVIDENCE",
    );
  }
});
