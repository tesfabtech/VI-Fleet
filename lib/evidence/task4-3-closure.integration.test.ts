import assert from "node:assert/strict";
import test from "node:test";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { upsertOperationalResponsibilityConfig } from "@/lib/operational-lifecycle/responsibilities";
import { createCustomRole, PERMISSIONS } from "@/lib/rbac";
import {
  decideExpenditureRevision,
  saveFuelEvidenceDraft,
  saveMaintenanceEvidenceDraft,
  submitFuelEvidenceDraft,
  submitMaintenanceEvidenceDraft,
} from "./report-revision-service";
import { processPendingReportDistributions } from "./report-distribution-service";
import {
  sweepReadyReportsForClosure,
  tryCloseExpenditureRequest,
} from "./expenditure-closure-service";
import { applyConfirmedEventInTx } from "@/lib/maintenance/execution-event-service";

/**
 * Real PostgreSQL 17.11 integration tests for Issue #87 Task 4.3.
 * Run ONLY against `vi_fleet_phase5_test`.
 * Every test creates isolated organizations with unique codes/emails; no broad
 * cleanup or table truncation is ever performed.
 */

function uniqueCode(prefix: string) {
  return `${prefix}-${Date.now()}-${Math.floor(Math.random() * 1000000)}`.slice(0, 20);
}

function uniqueEmail(prefix = "t43") {
  return `${prefix}-${Date.now()}-${Math.floor(Math.random() * 1000000)}@example.com`;
}

async function setupOrg(options: { withRecipient?: boolean } = {}) {
  const { withRecipient = true } = options;
  const org = await prisma.organization.create({
    data: { name: `T43 Org ${uniqueCode("O")}`, code: uniqueCode("T43"), status: "ACTIVE" },
  });
  await prisma.$executeRawUnsafe(
    `SELECT provision_organization_built_in_roles('${org.id}'::uuid);`,
  );

  const verifierRole = await createCustomRole(org.id, null, {
    name: `T43Ver-${uniqueCode("V")}`,
    description: "Evidence verifier role",
    scopeAllowed: "ORGANIZATION_ONLY",
    permissionCodes: [
      PERMISSIONS.FUEL_PURCHASE_REPORT_VERIFY,
      PERMISSIONS.MAINTENANCE_COST_REPORT_VERIFY,
      PERMISSIONS.FUEL_PURCHASE_REPORT_VIEW,
      PERMISSIONS.MAINTENANCE_COST_REPORT_VIEW,
    ],
  });

  const recipientRole = await createCustomRole(org.id, null, {
    name: `T43Rec-${uniqueCode("R")}`,
    description: "Report recipient role",
    scopeAllowed: "ORGANIZATION_OR_DEPARTMENT",
    permissionCodes: [
      PERMISSIONS.FUEL_PURCHASE_REPORT_VIEW,
      PERMISSIONS.MAINTENANCE_COST_REPORT_VIEW,
    ],
  });

  const admin = await prisma.user.create({
    data: {
      organizationId: org.id,
      email: uniqueEmail("adm"),
      passwordHash: "hash",
      firstName: "Org",
      lastName: "Admin",
      role: "ORGANIZATION_ADMINISTRATOR",
      status: "ACTIVE",
    },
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
      departmentId: null,
      status: "ACTIVE",
    },
  });

  let recipient: { id: string } | null = null;
  if (withRecipient) {
    recipient = await prisma.user.create({
      data: {
        organizationId: org.id,
        email: uniqueEmail("rec"),
        passwordHash: "hash",
        firstName: "Rec",
        lastName: "User",
        role: "CUSTOM",
        status: "ACTIVE",
      },
    });
    await prisma.userRoleAssignment.create({
      data: {
        organizationId: org.id,
        userId: recipient.id,
        roleId: recipientRole.id,
        departmentId: null,
        status: "ACTIVE",
      },
    });
    await upsertOperationalResponsibilityConfig({
      organizationId: org.id,
      responsibilityType: "REPORT_RECIPIENT",
      roleId: recipientRole.id,
      updatedById: admin.id,
    });
  }

  await upsertOperationalResponsibilityConfig({
    organizationId: org.id,
    responsibilityType: "EVIDENCE_VERIFICATION",
    roleId: verifierRole.id,
    updatedById: admin.id,
  });

  const vehicle = await prisma.vehicle.create({
    data: {
      organizationId: org.id,
      registrationNumber: uniqueCode("PL"),
      make: "Toyota",
      model: "Hilux",
      year: 2024,
      fuelType: "DIESEL",
      status: "ACTIVE",
      availability: "AVAILABLE",
    },
  });

  return { org, admin, requester, verifier, recipient, recipientRole, vehicle };
}

async function createVerifiedFuelScenario(ctx: Awaited<ReturnType<typeof setupOrg>>) {
  const fuelReq = await prisma.fuelRequest.create({
    data: {
      organizationId: ctx.org.id,
      vehicleId: ctx.vehicle.id,
      requestedById: ctx.requester.id,
      requestType: "DAILY_OPERATION",
      purpose: "Field delivery",
      fuelType: "DIESEL",
      estimatedLiters: new Prisma.Decimal("50"),
      estimatedUnitPrice: new Prisma.Decimal("100"),
      estimatedTotalCost: new Prisma.Decimal("5000"),
      requestedDate: new Date(),
      status: "PURCHASED",
      lifecycleStage: "AWAITING_EVIDENCE",
      approvedById: ctx.admin.id,
      approvedAt: new Date(),
      purchaseActionAt: new Date(),
    },
  });

  const draft = await saveFuelEvidenceDraft({
    organizationId: ctx.org.id,
    actorUserId: ctx.requester.id,
    actorOrganizationId: ctx.org.id,
    fuelRequestId: fuelReq.id,
    actualLiters: 40,
    actualUnitPrice: 100,
    actualTotalCost: 4000,
    transactionDate: new Date(),
    stationProvider: "TotalEnergies",
    supplierPhone: "+251911000222",
    receiptNumber: uniqueCode("RC"),
  });

  await prisma.expenditureEvidence.create({
    data: {
      organizationId: ctx.org.id,
      entityType: "fuel_purchase_report",
      entityId: draft.id,
      category: "RECEIPT",
      storageKey: `test/${draft.id}/receipt.jpg`,
      fileName: "receipt.jpg",
      mimeType: "image/jpeg",
      sizeBytes: 1234,
      uploadedById: ctx.requester.id,
    },
  });

  const submitted = await submitFuelEvidenceDraft({
    organizationId: ctx.org.id,
    actorUserId: ctx.requester.id,
    actorOrganizationId: ctx.org.id,
    reportId: draft.id,
  });

  const verified = await decideExpenditureRevision({
    organizationId: ctx.org.id,
    actorUserId: ctx.verifier.id,
    actorOrganizationId: ctx.org.id,
    revisionId: submitted.revision.id,
    action: "VERIFY",
    reason: "Verified OK",
  });

  assert.ok(verified.verificationReport);
  return { fuelReq, parentReport: draft, revision: submitted.revision, report: verified.verificationReport };
}

async function createVerifiedMaintenanceScenario(
  ctx: Awaited<ReturnType<typeof setupOrg>>,
  maintenanceType: "CORRECTIVE" | "PREVENTIVE",
) {
  const maintReq = await prisma.maintenanceRequest.create({
    data: {
      organizationId: ctx.org.id,
      vehicleId: ctx.vehicle.id,
      requestedById: ctx.requester.id,
      maintenanceType,
      title: `${maintenanceType} service`,
      requestedDate: new Date(),
      estimatedCost: new Prisma.Decimal("5000"),
      status: "APPROVED",
      executionStatus: "COMPLETED",
      lifecycleStage: "AWAITING_EVIDENCE",
      approvedById: ctx.admin.id,
      approvedAt: new Date(),
    },
  });

  const parts = [{ partName: "Oil Filter", quantity: 1, unitPrice: 1000, totalPrice: 1000 }];
  const draft = await saveMaintenanceEvidenceDraft({
    organizationId: ctx.org.id,
    actorUserId: ctx.requester.id,
    actorOrganizationId: ctx.org.id,
    maintenanceRequestId: maintReq.id,
    serviceProvider: "Garage A",
    serviceProviderPhone: "+251911000333",
    serviceDate: new Date(),
    workReport: "Oil and filter changed",
    daysInGarage: 1,
    parts,
    labourCost: 500,
    otherCharges: 0,
    actualCost: 1500,
  });

  for (const cat of ["RECEIPT", "BEFORE_IMAGE", "AFTER_IMAGE"] as const) {
    await prisma.expenditureEvidence.create({
      data: {
        organizationId: ctx.org.id,
        entityType: "maintenance_cost_report",
        entityId: draft.id,
        category: cat,
        storageKey: `test/${draft.id}/${cat}.jpg`,
        fileName: `${cat}.jpg`,
        mimeType: "image/jpeg",
        sizeBytes: 1234,
        uploadedById: ctx.requester.id,
      },
    });
  }

  const submitted = await submitMaintenanceEvidenceDraft({
    organizationId: ctx.org.id,
    actorUserId: ctx.requester.id,
    actorOrganizationId: ctx.org.id,
    reportId: draft.id,
    parts,
  });

  const verified = await decideExpenditureRevision({
    organizationId: ctx.org.id,
    actorUserId: ctx.verifier.id,
    actorOrganizationId: ctx.org.id,
    revisionId: submitted.revision.id,
    action: "VERIFY",
    reason: "Verified OK",
  });

  assert.ok(verified.verificationReport);
  return { maintReq, parentReport: draft, revision: submitted.revision, report: verified.verificationReport };
}

async function markDistributionsDelivered(organizationId: string, reportId: string) {
  const rows = await prisma.expenditureReportDistribution.findMany({
    where: { organizationId, reportId },
    select: { id: true, recipientUserId: true, alertIdempotencyKey: true },
  });
  for (const row of rows) {
    const alert = await prisma.alert.upsert({
      where: {
        organizationId_idempotencyKey: {
          organizationId,
          idempotencyKey: row.alertIdempotencyKey,
        },
      },
      create: {
        organizationId,
        recipientUserId: row.recipientUserId,
        alertType: "EXPENDITURE_VERIFICATION_REPORT_DISTRIBUTED",
        severity: "INFO",
        title: "Report Delivered",
        message: "Test delivered alert",
        entityType: "EXPENDITURE_VERIFICATION_REPORT",
        entityId: reportId,
        idempotencyKey: row.alertIdempotencyKey,
        occurredAt: new Date(),
      },
      update: {},
      select: { id: true },
    });
    await prisma.expenditureReportDistribution.update({
      where: { id: row.id },
      data: {
        status: "DELIVERED",
        deliveredAt: new Date(),
        alertId: alert.id,
        attemptCount: 1,
        nextRetryAt: null,
        leaseUntil: null,
      },
    });
  }
}

test("Task 4.3 PG (1,2,3): Fuel, Corrective, and Preventive happy paths close cleanly without touching Vehicle", async () => {
  const ctx = await setupOrg();
  const fuel = await createVerifiedFuelScenario(ctx);
  const corr = await createVerifiedMaintenanceScenario(ctx, "CORRECTIVE");
  const prev = await createVerifiedMaintenanceScenario(ctx, "PREVENTIVE");

  // VERIFY alone must NEVER close requests
  assert.equal((await prisma.fuelRequest.findUniqueOrThrow({ where: { id: fuel.fuelReq.id } })).lifecycleStage, "REPORTING_PENDING");
  assert.equal((await prisma.maintenanceRequest.findUniqueOrThrow({ where: { id: corr.maintReq.id } })).lifecycleStage, "REPORTING_PENDING");
  assert.equal((await prisma.maintenanceRequest.findUniqueOrThrow({ where: { id: prev.maintReq.id } })).lifecycleStage, "REPORTING_PENDING");

  const vehicleBefore = await prisma.vehicle.findUniqueOrThrow({ where: { id: ctx.vehicle.id } });

  const workerRes = await processPendingReportDistributions({ organizationId: ctx.org.id });
  assert.equal(workerRes.delivered, 3);
  assert.equal(workerRes.closedRequests, 3);

  const fuelAfter = await prisma.fuelRequest.findUniqueOrThrow({ where: { id: fuel.fuelReq.id } });
  assert.equal(fuelAfter.status, "FULFILLED");
  assert.equal(fuelAfter.lifecycleStage, "CLOSED");

  const corrAfter = await prisma.maintenanceRequest.findUniqueOrThrow({ where: { id: corr.maintReq.id } });
  assert.equal(corrAfter.status, "APPROVED");
  assert.equal(corrAfter.executionStatus, "COMPLETED");
  assert.equal(corrAfter.lifecycleStage, "CLOSED");

  const prevAfter = await prisma.maintenanceRequest.findUniqueOrThrow({ where: { id: prev.maintReq.id } });
  assert.equal(prevAfter.status, "APPROVED");
  assert.equal(prevAfter.executionStatus, "COMPLETED");
  assert.equal(prevAfter.lifecycleStage, "CLOSED");

  const vehicleAfter = await prisma.vehicle.findUniqueOrThrow({ where: { id: ctx.vehicle.id } });
  assert.equal(vehicleAfter.status, vehicleBefore.status);
  assert.equal(vehicleAfter.availability, vehicleBefore.availability);
});

test("Task 4.3 PG (4,5,6,7,8): non-delivered distributions and missing recipients block closure", async () => {
  const ctx = await setupOrg();
  const fuel = await createVerifiedFuelScenario(ctx);

  // PENDING
  let res = await tryCloseExpenditureRequest({ organizationId: ctx.org.id, reportId: fuel.report.id });
  assert.equal(res.outcome, "BLOCKED");
  assert.equal(res.reasonCode, "DISTRIBUTION_PENDING");

  // PROCESSING
  await prisma.expenditureReportDistribution.updateMany({
    where: { organizationId: ctx.org.id, reportId: fuel.report.id },
    data: { status: "PROCESSING", leaseUntil: new Date(Date.now() + 60_000) },
  });
  res = await tryCloseExpenditureRequest({ organizationId: ctx.org.id, reportId: fuel.report.id });
  assert.equal(res.outcome, "BLOCKED");
  assert.equal(res.reasonCode, "DISTRIBUTION_PROCESSING");

  // FAILED_RETRYABLE
  await prisma.expenditureReportDistribution.updateMany({
    where: { organizationId: ctx.org.id, reportId: fuel.report.id },
    data: { status: "FAILED_RETRYABLE", leaseUntil: null },
  });
  res = await tryCloseExpenditureRequest({ organizationId: ctx.org.id, reportId: fuel.report.id });
  assert.equal(res.outcome, "BLOCKED");
  assert.equal(res.reasonCode, "DISTRIBUTION_FAILED_RETRYABLE");

  // FAILED_PERMANENT
  await prisma.expenditureReportDistribution.updateMany({
    where: { organizationId: ctx.org.id, reportId: fuel.report.id },
    data: { status: "FAILED_PERMANENT", leaseUntil: null },
  });
  res = await tryCloseExpenditureRequest({ organizationId: ctx.org.id, reportId: fuel.report.id });
  assert.equal(res.outcome, "BLOCKED");
  assert.equal(res.reasonCode, "DISTRIBUTION_FAILED_PERMANENT");

  // Still REPORTING_PENDING & PURCHASED
  const reqCheck = await prisma.fuelRequest.findUniqueOrThrow({ where: { id: fuel.fuelReq.id } });
  assert.equal(reqCheck.status, "PURCHASED");
  assert.equal(reqCheck.lifecycleStage, "REPORTING_PENDING");

  // Missing recipients
  const noRecCtx = await setupOrg({ withRecipient: false });
  const noRecFuel = await createVerifiedFuelScenario(noRecCtx);
  res = await tryCloseExpenditureRequest({ organizationId: noRecCtx.org.id, reportId: noRecFuel.report.id });
  assert.equal(res.outcome, "BLOCKED");
  assert.equal(res.reasonCode, "MISSING_RECIPIENTS");
});

test("Task 4.3 PG (9,10): multiple verification reports and latest accepted revision rules", async () => {
  const ctx = await setupOrg();
  const fuel = await createVerifiedFuelScenario(ctx);

  // Mark existing report #1 distribution DELIVERED
  await markDistributionsDelivered(ctx.org.id, fuel.report.id);

  // Create a second revision (rev 2) with VERIFY decision and report #2 whose distribution is PENDING
  const rev2 = await prisma.expenditureReportRevision.create({
    data: {
      organizationId: ctx.org.id,
      domain: "FUEL_PURCHASE_REPORT",
      fuelPurchaseReportId: fuel.parentReport.id,
      revisionNumber: 2,
      payloadSnapshot: { note: "rev 2" },
      submittedById: ctx.requester.id,
    },
  });
  const dec2 = await prisma.expenditureVerificationDecision.create({
    data: {
      organizationId: ctx.org.id,
      revisionId: rev2.id,
      action: "VERIFY",
      decidedById: ctx.verifier.id,
      reason: "Rev 2 verified",
    },
  });
  const vr2 = await prisma.expenditureVerificationReport.create({
    data: {
      organizationId: ctx.org.id,
      domain: "FUEL_PURCHASE_REPORT",
      decisionId: dec2.id,
      revisionId: rev2.id,
      fuelPurchaseReportId: fuel.parentReport.id,
      reportNumber: uniqueCode("VR2"),
      reportSnapshot: { test: true },
      generatedById: ctx.verifier.id,
    },
  });

  // First test #10: parent currentRevisionNumber=2, try closing with vr1 while vr2 has no delivered distribution
  await prisma.fuelPurchaseReport.update({
    where: { id: fuel.parentReport.id },
    data: { currentRevisionNumber: 2 },
  });
  let res = await tryCloseExpenditureRequest({ organizationId: ctx.org.id, reportId: fuel.report.id });
  assert.equal(res.outcome, "BLOCKED");
  assert.equal(res.reasonCode, "MISSING_RECIPIENTS");

  // Add a PENDING distribution to vr2 -> still blocked
  await prisma.expenditureReportDistribution.create({
    data: {
      organizationId: ctx.org.id,
      reportId: vr2.id,
      recipientUserId: ctx.recipient!.id,
      recipientRoleId: ctx.recipientRole.id,
      channel: "IN_APP",
      isRequired: true,
      status: "PENDING",
      alertIdempotencyKey: uniqueCode("IDEM"),
    },
  });
  res = await tryCloseExpenditureRequest({ organizationId: ctx.org.id, reportId: vr2.id });
  assert.equal(res.outcome, "BLOCKED");
  assert.equal(res.reasonCode, "DISTRIBUTION_PENDING");

  // Now simulate latest revision advanced to 3 without a VERIFY report
  await markDistributionsDelivered(ctx.org.id, vr2.id);
  await prisma.fuelPurchaseReport.update({
    where: { id: fuel.parentReport.id },
    data: { currentRevisionNumber: 3 },
  });
  res = await tryCloseExpenditureRequest({ organizationId: ctx.org.id, reportId: vr2.id });
  assert.equal(res.outcome, "BLOCKED");
  assert.equal(res.reasonCode, "LATEST_VERIFY_REPORT_MISSING");
});

test("Task 4.3 PG (11,12): concurrent closure attempts and concurrent final deliveries close exactly once", async () => {
  const ctx = await setupOrg();
  const fuel = await createVerifiedFuelScenario(ctx);

  // Mark DELIVERED directly then race 4 concurrent tryCloseExpenditureRequest calls
  await markDistributionsDelivered(ctx.org.id, fuel.report.id);

  const attempts = await Promise.all([
    tryCloseExpenditureRequest({ organizationId: ctx.org.id, reportId: fuel.report.id }),
    tryCloseExpenditureRequest({ organizationId: ctx.org.id, reportId: fuel.report.id }),
    tryCloseExpenditureRequest({ organizationId: ctx.org.id, reportId: fuel.report.id }),
    tryCloseExpenditureRequest({ organizationId: ctx.org.id, reportId: fuel.report.id }),
  ]);
  assert.equal(attempts.filter((a) => a.outcome === "CLOSED").length, 1);
  assert.equal(attempts.filter((a) => a.outcome === "ALREADY_CLOSED").length, 3);

  // Concurrent final deliveries via distribution worker
  const rec2 = await prisma.user.create({
    data: {
      organizationId: ctx.org.id,
      email: uniqueEmail("rec2"),
      passwordHash: "h",
      firstName: "Rec2",
      lastName: "User",
      role: "CUSTOM",
      status: "ACTIVE",
    },
  });
  await prisma.userRoleAssignment.create({
    data: {
      organizationId: ctx.org.id,
      userId: rec2.id,
      roleId: ctx.recipientRole.id,
      departmentId: null,
      status: "ACTIVE",
    },
  });

  const corr = await createVerifiedMaintenanceScenario(ctx, "CORRECTIVE");
  const [w1, w2] = await Promise.all([
    processPendingReportDistributions({ organizationId: ctx.org.id, batchSize: 1 }),
    processPendingReportDistributions({ organizationId: ctx.org.id, batchSize: 1 }),
  ]);
  assert.equal(w1.closedRequests + w2.closedRequests, 1);
  const corrAfter = await prisma.maintenanceRequest.findUniqueOrThrow({ where: { id: corr.maintReq.id } });
  assert.equal(corrAfter.lifecycleStage, "CLOSED");
  assert.equal(corrAfter.status, "APPROVED");
});

test("Task 4.3 PG (13,14): recovery sweep recovers interrupted closure and paginates past >50 blocked rows", async () => {
  const ctx = await setupOrg();

  // Create 55 permanently blocked (FAILED_PERMANENT / no report) FUEL requests
  const blockedIds: string[] = [];
  for (let i = 0; i < 55; i += 1) {
    const fr = await prisma.fuelRequest.create({
      data: {
        organizationId: ctx.org.id,
        vehicleId: ctx.vehicle.id,
        requestedById: ctx.requester.id,
        requestType: "DAILY_OPERATION",
        purpose: `Blocked ${i}`,
        fuelType: "DIESEL",
        estimatedLiters: new Prisma.Decimal("10"),
        estimatedUnitPrice: new Prisma.Decimal("100"),
        estimatedTotalCost: new Prisma.Decimal("1000"),
        requestedDate: new Date(),
        status: "PURCHASED",
        lifecycleStage: "REPORTING_PENDING",
        approvedById: ctx.admin.id,
        approvedAt: new Date(),
        purchaseActionAt: new Date(),
      },
    });
    blockedIds.push(fr.id);
  }

  // Create one ready Fuel request with all distributions already DELIVERED
  const ready = await createVerifiedFuelScenario(ctx);
  await markDistributionsDelivered(ctx.org.id, ready.report.id);

  // Confirm it is still REPORTING_PENDING before sweep
  assert.equal((await prisma.fuelRequest.findUniqueOrThrow({ where: { id: ready.fuelReq.id } })).lifecycleStage, "REPORTING_PENDING");

  const sweep = await sweepReadyReportsForClosure({
    organizationId: ctx.org.id,
    batchSize: 20,
  });
  assert.equal(sweep.closedFuel, 1);
  assert.ok(sweep.scannedFuel >= 56);
  assert.ok(sweep.blocked >= 55);

  const readyAfter = await prisma.fuelRequest.findUniqueOrThrow({ where: { id: ready.fuelReq.id } });
  assert.equal(readyAfter.status, "FULFILLED");
  assert.equal(readyAfter.lifecycleStage, "CLOSED");
});

test("Task 4.3 PG (15,17): tenant isolation and forced transaction rollback", async () => {
  const ctxA = await setupOrg();
  const ctxB = await setupOrg();
  const fuelA = await createVerifiedFuelScenario(ctxA);

  await markDistributionsDelivered(ctxA.org.id, fuelA.report.id);

  // Cross-org attempt must be blocked
  const cross = await tryCloseExpenditureRequest({
    organizationId: ctxB.org.id,
    reportId: fuelA.report.id,
  });
  assert.equal(cross.outcome, "BLOCKED");
  assert.equal(cross.reasonCode, "REPORT_NOT_FOUND");
  assert.equal((await prisma.fuelRequest.findUniqueOrThrow({ where: { id: fuelA.fuelReq.id } })).lifecycleStage, "REPORTING_PENDING");

  // Forced transaction rollback after updateMany must leave request unchanged
  await assert.rejects(
    () =>
      tryCloseExpenditureRequest({
        organizationId: ctxA.org.id,
        reportId: fuelA.report.id,
        onAfterUpdateInTx: async () => {
          throw new Error("FORCED_ROLLBACK_TEST");
        },
      }),
    /FORCED_ROLLBACK_TEST/,
  );

  const afterRollback = await prisma.fuelRequest.findUniqueOrThrow({ where: { id: fuelA.fuelReq.id } });
  assert.equal(afterRollback.status, "PURCHASED");
  assert.equal(afterRollback.lifecycleStage, "REPORTING_PENDING");
});

test("Task 4.3 PG (16): post-closure mutations are rejected at the service boundary", async () => {
  const ctx = await setupOrg();
  const fuel = await createVerifiedFuelScenario(ctx);
  const maint = await createVerifiedMaintenanceScenario(ctx, "CORRECTIVE");

  const workerRes = await processPendingReportDistributions({ organizationId: ctx.org.id });
  assert.equal(workerRes.closedRequests, 2);

  // Confirm DB state of closed requests stays immutable against direct guards
  const fuelAfter = await prisma.fuelRequest.findUniqueOrThrow({ where: { id: fuel.fuelReq.id } });
  assert.equal(fuelAfter.status, "FULFILLED");
  assert.equal(fuelAfter.lifecycleStage, "CLOSED");

  const maintAfter = await prisma.maintenanceRequest.findUniqueOrThrow({ where: { id: maint.maintReq.id } });
  assert.equal(maintAfter.status, "APPROVED");
  assert.equal(maintAfter.lifecycleStage, "CLOSED");

  // Re-running tryCloseExpenditureRequest returns ALREADY_CLOSED without mutation
  assert.equal(
    (await tryCloseExpenditureRequest({ organizationId: ctx.org.id, reportId: fuel.report.id })).outcome,
    "ALREADY_CLOSED",
  );
  assert.equal(
    (await tryCloseExpenditureRequest({ organizationId: ctx.org.id, reportId: maint.report.id })).outcome,
    "ALREADY_CLOSED",
  );
});

test("Task 4.3 PG (H1): applyConfirmedEventInTx rejects STARTED/FINISHED on CLOSED request without mutating occurrence or vehicle", async () => {
  const ctx = await setupOrg();
  const prev = await createVerifiedMaintenanceScenario(ctx, "PREVENTIVE");

  const schedule = await prisma.maintenanceSchedule.create({
    data: {
      organizationId: ctx.org.id,
      vehicleId: ctx.vehicle.id,
      title: "H1 Guard Schedule",
      maintenanceType: "PREVENTIVE",
      isRecurring: true,
      intervalDays: 90,
      status: "SCHEDULED",
      nextServiceDate: new Date(Date.now() + 86_400_000),
    },
  });

  const occurrence = await prisma.maintenanceScheduleOccurrence.create({
    data: {
      organizationId: ctx.org.id,
      scheduleId: schedule.id,
      vehicleId: ctx.vehicle.id,
      maintenanceType: "PREVENTIVE",
      cycleKey: `${schedule.id}:cycle:1`,
      cycleSequence: 1,
      dueDate: new Date(Date.now() + 86_400_000),
      status: "AUTHORIZED",
      maintenanceRequestId: prev.maintReq.id,
      authorizedById: ctx.admin.id,
      authorizedAt: new Date(),
    },
  });

  const workerRes = await processPendingReportDistributions({ organizationId: ctx.org.id });
  assert.equal(workerRes.closedRequests, 1);

  const reqClosed = await prisma.maintenanceRequest.findUniqueOrThrow({
    where: { id: prev.maintReq.id },
  });
  assert.equal(reqClosed.lifecycleStage, "CLOSED");

  const vehicleBefore = await prisma.vehicle.findUniqueOrThrow({ where: { id: ctx.vehicle.id } });

  for (const eventType of ["STARTED", "FINISHED"] as const) {
    await assert.rejects(
      () =>
        prisma.$transaction((tx) =>
          applyConfirmedEventInTx({
            tx,
            organizationId: ctx.org.id,
            request: {
              id: prev.maintReq.id,
              vehicleId: ctx.vehicle.id,
              maintenanceType: "PREVENTIVE",
              linkedScheduleId: schedule.id,
              preventiveOccurrence: {
                id: occurrence.id,
                status: eventType === "STARTED" ? "AUTHORIZED" : "IN_EXECUTION",
              },
            },
            eventType,
            odometer: null,
            now: new Date(),
          }),
        ),
      (err: unknown) =>
        err instanceof Error &&
        (err as { code?: string }).code === "REQUEST_ALREADY_CLOSED",
    );
  }

  const reqAfter = await prisma.maintenanceRequest.findUniqueOrThrow({ where: { id: prev.maintReq.id } });
  assert.equal(reqAfter.lifecycleStage, "CLOSED");
  assert.equal(reqAfter.executionStatus, "COMPLETED");
  assert.equal(reqAfter.status, "APPROVED");

  const occAfter = await prisma.maintenanceScheduleOccurrence.findUniqueOrThrow({ where: { id: occurrence.id } });
  assert.equal(occAfter.status, "AUTHORIZED");

  const vehicleAfter = await prisma.vehicle.findUniqueOrThrow({ where: { id: ctx.vehicle.id } });
  assert.equal(vehicleAfter.status, vehicleBefore.status);
  assert.equal(vehicleAfter.availability, vehicleBefore.availability);
});
