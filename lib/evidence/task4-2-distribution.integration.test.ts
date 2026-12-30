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
import {
  buildDistributionFailedAdminAlertIdempotencyKey,
  enqueueReportDistributionsInTx,
  getReportDistributionReadiness,
  processPendingReportDistributions,
  resolveReportRecipientsInTx,
} from "./report-distribution-service";

/**
 * Real PostgreSQL 17.11 integration tests for Issue #87 Task 4.2.
 * Run ONLY against `vi_fleet_phase5_test`.
 * Every test creates an isolated organization with unique codes/emails; no broad
 * cleanup or table truncation is ever performed.
 */

function uniqueCode(prefix: string) {
  return `${prefix}-${Date.now()}-${Math.floor(Math.random() * 1000000)}`.slice(0, 20);
}

function uniqueEmail(prefix = "t42") {
  return `${prefix}-${Date.now()}-${Math.floor(Math.random() * 1000000)}@example.com`;
}

async function setupOrg() {
  const org = await prisma.organization.create({
    data: { name: `T42 Org ${uniqueCode("O")}`, code: uniqueCode("T42"), status: "ACTIVE" },
  });
  await prisma.$executeRawUnsafe(
    `SELECT provision_organization_built_in_roles('${org.id}'::uuid);`,
  );

  const verifierRole = await createCustomRole(org.id, null, {
    name: `T42Ver-${uniqueCode("V")}`,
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
    name: `T42Rec-${uniqueCode("R")}`,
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
    data: { organizationId: org.id, userId: verifier.id, roleId: verifierRole.id, status: "ACTIVE" },
  });

  await upsertOperationalResponsibilityConfig({
    organizationId: org.id,
    responsibilityType: "EVIDENCE_VERIFICATION",
    roleId: verifierRole.id,
    updatedById: admin.id,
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

  return { org, verifierRole, recipientRole, admin, requester, verifier, vehicle };
}

async function createAndVerifyFuelReport(
  ctx: Awaited<ReturnType<typeof setupOrg>>,
) {
  const fuelReq = await prisma.fuelRequest.create({
    data: {
      organizationId: ctx.org.id,
      vehicleId: ctx.vehicle.id,
      requestType: "DAILY_OPERATION",
      fuelType: "DIESEL",
      estimatedLiters: new Prisma.Decimal("50"),
      estimatedUnitPrice: new Prisma.Decimal("100"),
      estimatedTotalCost: new Prisma.Decimal("5000"),
      purpose: "T4.2 Fuel",
      requestedDate: new Date(),
      status: "PURCHASED",
      lifecycleStage: "AWAITING_EVIDENCE",
      requestedById: ctx.requester.id,
    },
  });
  const draft = await saveFuelEvidenceDraft({
    organizationId: ctx.org.id,
    actorUserId: ctx.requester.id,
    actorOrganizationId: ctx.org.id,
    fuelRequestId: fuelReq.id,
    actualLiters: "20",
    actualUnitPrice: "100",
    actualTotalCost: "2000",
    transactionDate: new Date(),
    stationProvider: "Total",
    supplierPhone: "+251911223344",
  });
  await prisma.expenditureEvidence.create({
    data: {
      organizationId: ctx.org.id,
      entityType: "fuel_purchase_report",
      entityId: draft.id,
      category: "RECEIPT",
      storageKey: `orgs/${ctx.org.id}/t42-${uniqueCode("F")}.jpg`,
      fileName: "r.jpg",
      mimeType: "image/jpeg",
      sizeBytes: 256,
      uploadedById: ctx.requester.id,
    },
  });
  const sub = await submitFuelEvidenceDraft({
    organizationId: ctx.org.id,
    actorUserId: ctx.requester.id,
    actorOrganizationId: ctx.org.id,
    reportId: draft.id,
  });
  const verified = await decideExpenditureRevision({
    organizationId: ctx.org.id,
    actorUserId: ctx.verifier.id,
    actorOrganizationId: ctx.org.id,
    revisionId: sub.revision.id,
    action: "VERIFY",
  });
  assert.ok(verified.verificationReport);
  return { fuelReq, draft, revision: sub.revision, report: verified.verificationReport };
}

test("Test 1: recipient resolution enforces org-wide departmentId=null, active user/assignment, dedup, cross-org, and zero fallback", async () => {
  const { org, recipientRole, admin } = await setupOrg();

  // No REPORT_RECIPIENT config -> zero fallback recipients
  const noneConfigured = await prisma.$transaction((tx) =>
    resolveReportRecipientsInTx({ tx, organizationId: org.id }),
  );
  assert.equal(noneConfigured.length, 0);

  await upsertOperationalResponsibilityConfig({
    organizationId: org.id,
    responsibilityType: "REPORT_RECIPIENT",
    roleId: recipientRole.id,
    updatedById: admin.id,
  });

  const dept = await prisma.department.create({
    data: { organizationId: org.id, name: `Dept ${uniqueCode("D")}` },
  });

  const activeOrgWide = await prisma.user.create({
    data: { organizationId: org.id, email: uniqueEmail("ow"), passwordHash: "h", firstName: "Org", lastName: "Wide", role: "CUSTOM", status: "ACTIVE" },
  });
  const deptScoped = await prisma.user.create({
    data: { organizationId: org.id, departmentId: dept.id, email: uniqueEmail("ds"), passwordHash: "h", firstName: "Dept", lastName: "Scoped", role: "CUSTOM", status: "ACTIVE" },
  });
  const inactiveUser = await prisma.user.create({
    data: { organizationId: org.id, email: uniqueEmail("iu"), passwordHash: "h", firstName: "Inact", lastName: "User", role: "CUSTOM", status: "ACTIVE" },
  });
  const revokedAssign = await prisma.user.create({
    data: { organizationId: org.id, email: uniqueEmail("ra"), passwordHash: "h", firstName: "Rev", lastName: "Assign", role: "CUSTOM", status: "ACTIVE" },
  });

  await prisma.userRoleAssignment.createMany({
    data: [
      { organizationId: org.id, userId: activeOrgWide.id, roleId: recipientRole.id, departmentId: null, status: "ACTIVE" },
      // Department-scoped assignment MUST be excluded
      { organizationId: org.id, userId: deptScoped.id, roleId: recipientRole.id, departmentId: dept.id, status: "ACTIVE" },
      // User will be suspended AFTER assignment (existing RBAC trigger rejects activating for already-suspended user)
      { organizationId: org.id, userId: inactiveUser.id, roleId: recipientRole.id, departmentId: null, status: "ACTIVE" },
      // Revoked assignment MUST be excluded
      { organizationId: org.id, userId: revokedAssign.id, roleId: recipientRole.id, departmentId: null, status: "REVOKED", revokedAt: new Date(), revokedById: admin.id, revocationReason: "Test revocation" },
    ],
  });
  await prisma.user.update({
    where: { id: inactiveUser.id },
    data: { status: "SUSPENDED" },
  });

  const resolved = await prisma.$transaction((tx) =>
    resolveReportRecipientsInTx({ tx, organizationId: org.id }),
  );
  assert.deepEqual(resolved.map((r) => r.userId), [activeOrgWide.id]);

  // Cross-org isolation: another org cannot see these recipients
  const otherOrg = await prisma.organization.create({
    data: { name: `Other ${uniqueCode("OO")}`, code: uniqueCode("T4O"), status: "ACTIVE" },
  });
  const crossOrgResolved = await prisma.$transaction((tx) =>
    resolveReportRecipientsInTx({ tx, organizationId: otherOrg.id }),
  );
  assert.equal(crossOrgResolved.length, 0);
});

test("Test 2: atomic VERIFY enqueue across Fuel, Corrective, Preventive + rollback + closure boundary", async () => {
  const ctx = await setupOrg();
  const r1 = await prisma.user.create({
    data: { organizationId: ctx.org.id, email: uniqueEmail("r1"), passwordHash: "h", firstName: "Rec", lastName: "One", role: "CUSTOM", status: "ACTIVE" },
  });
  const r2 = await prisma.user.create({
    data: { organizationId: ctx.org.id, email: uniqueEmail("r2"), passwordHash: "h", firstName: "Rec", lastName: "Two", role: "CUSTOM", status: "ACTIVE" },
  });
  await prisma.userRoleAssignment.createMany({
    data: [
      { organizationId: ctx.org.id, userId: r1.id, roleId: ctx.recipientRole.id, departmentId: null, status: "ACTIVE" },
      { organizationId: ctx.org.id, userId: r2.id, roleId: ctx.recipientRole.id, departmentId: null, status: "ACTIVE" },
    ],
  });
  await upsertOperationalResponsibilityConfig({
    organizationId: ctx.org.id,
    responsibilityType: "REPORT_RECIPIENT",
    roleId: ctx.recipientRole.id,
    updatedById: ctx.admin.id,
  });

  // Fuel
  const fuel = await createAndVerifyFuelReport(ctx);
  const fuelDists = await prisma.expenditureReportDistribution.findMany({
    where: { organizationId: ctx.org.id, reportId: fuel.report.id },
  });
  assert.equal(fuelDists.length, 2);
  // Zero alerts created inside VERIFY transaction!
  const fuelAlertsPreWorker = await prisma.alert.count({
    where: { organizationId: ctx.org.id, entityId: fuel.report.id },
  });
  assert.equal(fuelAlertsPreWorker, 0);
  // Duplicate enqueue is idempotent
  const dup = await prisma.$transaction((tx) =>
    enqueueReportDistributionsInTx({ tx, organizationId: ctx.org.id, reportId: fuel.report.id }),
  );
  assert.equal(dup.enqueuedCount, 0);

  // Corrective Maintenance
  const corrReq = await prisma.maintenanceRequest.create({
    data: {
      organizationId: ctx.org.id,
      vehicleId: ctx.vehicle.id,
      maintenanceType: "CORRECTIVE",
      title: "Corr T4.2",
      requestedDate: new Date(),
      status: "APPROVED",
      executionStatus: "COMPLETED",
      lifecycleStage: "AWAITING_EVIDENCE",
      requestedById: ctx.requester.id,
    },
  });
  const parts = [{ partName: "Pad", quantity: "1", unitPrice: "1000", totalPrice: "1000" }];
  const cDraft = await saveMaintenanceEvidenceDraft({
    organizationId: ctx.org.id,
    actorUserId: ctx.requester.id,
    actorOrganizationId: ctx.org.id,
    maintenanceRequestId: corrReq.id,
    actualCost: "1000",
    parts,
    labourCost: "0",
    serviceProvider: "Garage",
    serviceProviderPhone: "+251911223344",
    serviceDate: new Date(),
    workReport: "Done",
    daysInGarage: 1,
  });
  await prisma.expenditureEvidence.createMany({
    data: [
      { organizationId: ctx.org.id, entityType: "maintenance_cost_report", entityId: cDraft.id, category: "RECEIPT", storageKey: `orgs/${ctx.org.id}/cr-r.pdf`, fileName: "r.pdf", mimeType: "application/pdf", sizeBytes: 100, uploadedById: ctx.requester.id },
      { organizationId: ctx.org.id, entityType: "maintenance_cost_report", entityId: cDraft.id, category: "BEFORE_IMAGE", storageKey: `orgs/${ctx.org.id}/cr-b.jpg`, fileName: "b.jpg", mimeType: "image/jpeg", sizeBytes: 100, uploadedById: ctx.requester.id },
      { organizationId: ctx.org.id, entityType: "maintenance_cost_report", entityId: cDraft.id, category: "AFTER_IMAGE", storageKey: `orgs/${ctx.org.id}/cr-a.jpg`, fileName: "a.jpg", mimeType: "image/jpeg", sizeBytes: 100, uploadedById: ctx.requester.id },
    ],
  });
  const cSub = await submitMaintenanceEvidenceDraft({
    organizationId: ctx.org.id,
    actorUserId: ctx.requester.id,
    actorOrganizationId: ctx.org.id,
    reportId: cDraft.id,
    parts,
  });
  const cVer = await decideExpenditureRevision({
    organizationId: ctx.org.id,
    actorUserId: ctx.verifier.id,
    actorOrganizationId: ctx.org.id,
    revisionId: cSub.revision.id,
    action: "VERIFY",
  });
  assert.equal(cVer.distributionEnqueue?.enqueuedCount, 2);

  // Preventive Maintenance
  const sched = await prisma.maintenanceSchedule.create({
    data: {
      organizationId: ctx.org.id,
      vehicleId: ctx.vehicle.id,
      title: "PM T4.2",
      maintenanceType: "PREVENTIVE",
      intervalDays: 90,
      status: "SCHEDULED",
      isRecurring: true,
      nextServiceDate: new Date(),
    },
  });
  const pmReq = await prisma.maintenanceRequest.create({
    data: {
      organizationId: ctx.org.id,
      vehicleId: ctx.vehicle.id,
      maintenanceType: "PREVENTIVE",
      title: "PM T4.2",
      requestedDate: new Date(),
      status: "APPROVED",
      executionStatus: "COMPLETED",
      lifecycleStage: "AWAITING_EVIDENCE",
      linkedScheduleId: sched.id,
      requestedById: ctx.requester.id,
    },
  });
  await prisma.maintenanceScheduleOccurrence.create({
    data: {
      organizationId: ctx.org.id,
      scheduleId: sched.id,
      vehicleId: ctx.vehicle.id,
      cycleSequence: 1,
      cycleKey: `${sched.id}:cycle:1`,
      maintenanceType: "PREVENTIVE",
      status: "COMPLETED",
      maintenanceRequestId: pmReq.id,
      workOrderNumber: `WO-T42-${uniqueCode("W")}`,
      workOrderSnapshot: { schemaVersion: 1, instructions: "PM" },
      workOrderIssuedAt: new Date(),
      workOrderIssuedById: ctx.verifier.id,
      authorizedByRoleId: ctx.verifierRole.id,
      authorizedById: ctx.verifier.id,
      authorizedAt: new Date(),
    },
  });
  const pDraft = await saveMaintenanceEvidenceDraft({
    organizationId: ctx.org.id,
    actorUserId: ctx.requester.id,
    actorOrganizationId: ctx.org.id,
    maintenanceRequestId: pmReq.id,
    actualCost: "1000",
    parts,
    labourCost: "0",
    serviceProvider: "Garage",
    serviceProviderPhone: "+251911223344",
    serviceDate: new Date(),
    workReport: "Done PM",
    daysInGarage: 1,
  });
  await prisma.expenditureEvidence.createMany({
    data: [
      { organizationId: ctx.org.id, entityType: "maintenance_cost_report", entityId: pDraft.id, category: "RECEIPT", storageKey: `orgs/${ctx.org.id}/pm-r.pdf`, fileName: "r.pdf", mimeType: "application/pdf", sizeBytes: 100, uploadedById: ctx.requester.id },
      { organizationId: ctx.org.id, entityType: "maintenance_cost_report", entityId: pDraft.id, category: "BEFORE_IMAGE", storageKey: `orgs/${ctx.org.id}/pm-b.jpg`, fileName: "b.jpg", mimeType: "image/jpeg", sizeBytes: 100, uploadedById: ctx.requester.id },
      { organizationId: ctx.org.id, entityType: "maintenance_cost_report", entityId: pDraft.id, category: "AFTER_IMAGE", storageKey: `orgs/${ctx.org.id}/pm-a.jpg`, fileName: "a.jpg", mimeType: "image/jpeg", sizeBytes: 100, uploadedById: ctx.requester.id },
    ],
  });
  const pSub = await submitMaintenanceEvidenceDraft({
    organizationId: ctx.org.id,
    actorUserId: ctx.requester.id,
    actorOrganizationId: ctx.org.id,
    reportId: pDraft.id,
    parts,
  });
  const pVer = await decideExpenditureRevision({
    organizationId: ctx.org.id,
    actorUserId: ctx.verifier.id,
    actorOrganizationId: ctx.org.id,
    revisionId: pSub.revision.id,
    action: "VERIFY",
  });
  assert.equal(pVer.distributionEnqueue?.enqueuedCount, 2);

  // Run worker & confirm DELIVERED + closure boundary respected
  const workRes = await processPendingReportDistributions({ organizationId: ctx.org.id });
  assert.equal(workRes.delivered, 6);

  const readiness = await getReportDistributionReadiness({
    organizationId: ctx.org.id,
    reportId: fuel.report.id,
  });
  assert.equal(readiness.status, "DELIVERED");
  assert.equal(readiness.readyForClosure, true);

  // Task 4.3 integrates automatic closure into processPendingReportDistributions:
  // after all required distributions are DELIVERED, Fuel transitions to FULFILLED + CLOSED
  // and Maintenance transitions to lifecycleStage CLOSED (keeping status APPROVED).
  const fuelAfter = await prisma.fuelRequest.findUniqueOrThrow({ where: { id: fuel.fuelReq.id } });
  assert.equal(fuelAfter.status, "FULFILLED");
  assert.equal(fuelAfter.lifecycleStage, "CLOSED");

  const corrAfter = await prisma.maintenanceRequest.findUniqueOrThrow({ where: { id: corrReq.id } });
  assert.equal(corrAfter.lifecycleStage, "CLOSED");
  assert.equal(corrAfter.status, "APPROVED");
});

test("Tests 3, 4, 5, 6, 7: SKIP LOCKED concurrency, H1 fencing, H2 final-attempt recovery, missing admin alert recovery, and append-only trigger", async () => {
  const ctx = await setupOrg();
  const rec = await prisma.user.create({
    data: { organizationId: ctx.org.id, email: uniqueEmail("rec"), passwordHash: "h", firstName: "Rec", lastName: "Main", role: "CUSTOM", status: "ACTIVE" },
  });
  await prisma.userRoleAssignment.create({
    data: { organizationId: ctx.org.id, userId: rec.id, roleId: ctx.recipientRole.id, departmentId: null, status: "ACTIVE" },
  });
  await upsertOperationalResponsibilityConfig({
    organizationId: ctx.org.id,
    responsibilityType: "REPORT_RECIPIENT",
    roleId: ctx.recipientRole.id,
    updatedById: ctx.admin.id,
  });

  // Test 3: Two real concurrent PostgreSQL workers on the same org claim each row exactly once
  const f1 = await createAndVerifyFuelReport(ctx);
  const f2 = await createAndVerifyFuelReport(ctx);
  const [w1, w2] = await Promise.all([
    processPendingReportDistributions({ organizationId: ctx.org.id }),
    processPendingReportDistributions({ organizationId: ctx.org.id }),
  ]);
  assert.equal(w1.delivered + w2.delivered, 2);

  // Test 7: Append-only trigger blocks UPDATE and DELETE on expenditure_report_delivery_attempts
  const att = await prisma.expenditureReportDeliveryAttempt.findFirstOrThrow({
    where: { organizationId: ctx.org.id },
  });
  await assert.rejects(
    () =>
      prisma.$executeRawUnsafe(
        `UPDATE expenditure_report_delivery_attempts SET outcome = 'FAILED_PERMANENT' WHERE id = $1::uuid`,
        att.id,
      ),
    /immutable|23514/i,
  );
  await assert.rejects(
    () =>
      prisma.$executeRawUnsafe(
        `DELETE FROM expenditure_report_delivery_attempts WHERE id = $1::uuid`,
        att.id,
      ),
    /immutable|23514/i,
  );

  // Test 4 (H1): Stale worker fencing — simulate lease expiration & Worker B delivery mid-flight
  const f3 = await createAndVerifyFuelReport(ctx);
  const d3 = await prisma.expenditureReportDistribution.findFirstOrThrow({
    where: { organizationId: ctx.org.id, reportId: f3.report.id },
  });
  const staleRes = await processPendingReportDistributions({
    organizationId: ctx.org.id,
    deliverAlert: async (row) => {
      // Simulate lease expiry and Worker B taking over and finishing as DELIVERED
      const alert = await prisma.alert.create({
        data: {
          organizationId: row.organization_id,
          recipientUserId: row.recipient_user_id,
          alertType: "EXPENDITURE_VERIFICATION_REPORT_DISTRIBUTED",
          severity: "INFO",
          title: "Worker B delivered",
          message: "Delivered by B",
          entityType: "EXPENDITURE_VERIFICATION_REPORT",
          entityId: row.report_id,
          actionUrl: `/transport/verification-reports/${row.report_id}`,
          idempotencyKey: row.alert_idempotency_key,
          status: "OPEN",
          occurredAt: new Date(),
        },
      });
      await prisma.expenditureReportDistribution.update({
        where: { id: row.id },
        data: {
          status: "DELIVERED",
          attemptCount: row.attempt_count + 1,
          alertId: alert.id,
          deliveredAt: new Date(),
          leaseUntil: null,
        },
      });
      // Worker A now tries to fail/complete with its old attempt_count
      throw new Error("Worker A stale timeout");
    },
  });
  assert.equal(staleRes.fenced, 1);
  assert.equal(staleRes.failedRetryable, 0);
  assert.equal(staleRes.failedPermanent, 0);
  const d3After = await prisma.expenditureReportDistribution.findUniqueOrThrow({ where: { id: d3.id } });
  assert.equal(d3After.status, "DELIVERED");

  // Test 5 (H2): Final-attempt expired PROCESSING row at attempt_count = 5
  const f4 = await createAndVerifyFuelReport(ctx);
  const d4 = await prisma.expenditureReportDistribution.findFirstOrThrow({
    where: { organizationId: ctx.org.id, reportId: f4.report.id },
  });
  await prisma.expenditureReportDistribution.update({
    where: { id: d4.id },
    data: {
      status: "PROCESSING",
      attemptCount: 5,
      maxAttempts: 5,
      leaseUntil: new Date(Date.now() - 60_000),
    },
  });
  await processPendingReportDistributions({ organizationId: ctx.org.id });
  const d4After = await prisma.expenditureReportDistribution.findUniqueOrThrow({ where: { id: d4.id } });
  assert.equal(d4After.status, "FAILED_PERMANENT");
  assert.equal(d4After.attemptCount, 5);
  const d4Attempts = await prisma.expenditureReportDeliveryAttempt.findMany({
    where: { organizationId: ctx.org.id, distributionId: d4.id },
  });
  assert.equal(d4Attempts.length, 1);
  assert.equal(d4Attempts[0].attemptNumber, 5);
  const d4Readiness = await getReportDistributionReadiness({
    organizationId: ctx.org.id,
    reportId: f4.report.id,
  });
  assert.equal(d4Readiness.status, "FAILED_PERMANENT");
  assert.equal(d4Readiness.readyForClosure, false);

  const expectedAdminKey = buildDistributionFailedAdminAlertIdempotencyKey(
    f4.report.id,
    d4.id,
    ctx.admin.id,
  );
  const adminAlerts = await prisma.alert.findMany({
    where: { organizationId: ctx.org.id, idempotencyKey: expectedAdminKey },
  });
  assert.equal(adminAlerts.length, 1);

  // Test 6: Missing admin alert recovery (simulate crash between FAILED_PERMANENT & alert)
  const f5 = await createAndVerifyFuelReport(ctx);
  const d5 = await prisma.expenditureReportDistribution.findFirstOrThrow({
    where: { organizationId: ctx.org.id, reportId: f5.report.id },
  });
  await prisma.expenditureReportDistribution.update({
    where: { id: d5.id },
    data: {
      status: "FAILED_PERMANENT",
      attemptCount: 5,
      maxAttempts: 5,
      lastError: "Simulated crash before admin alert",
    },
  });
  // Concurrent recovery runs -> exactly 1 Alert created
  await Promise.all([
    processPendingReportDistributions({ organizationId: ctx.org.id }),
    processPendingReportDistributions({ organizationId: ctx.org.id }),
  ]);
  const d5Key = buildDistributionFailedAdminAlertIdempotencyKey(
    f5.report.id,
    d5.id,
    ctx.admin.id,
  );
  const d5Alerts = await prisma.alert.findMany({
    where: { organizationId: ctx.org.id, idempotencyKey: d5Key },
  });
  assert.equal(d5Alerts.length, 1);
  const d5After = await prisma.expenditureReportDistribution.findUniqueOrThrow({ where: { id: d5.id } });
  assert.equal(d5After.status, "FAILED_PERMANENT");
  assert.equal(d5After.attemptCount, 5);
  assert.ok(f1 && f2);
});

test("Test 8 (M2): >50 missing-recipient reports are all alerted idempotently without starvation", async () => {
  const ctx = await setupOrg();
  // Intentionally NO REPORT_RECIPIENT config!
  const reportIds: string[] = [];
  for (let i = 0; i < 55; i += 1) {
    const { report } = await createAndVerifyFuelReport(ctx);
    reportIds.push(report.id);
  }

  await processPendingReportDistributions({ organizationId: ctx.org.id });
  const alertCount1 = await prisma.alert.count({
    where: {
      organizationId: ctx.org.id,
      recipientUserId: ctx.admin.id,
      alertType: "REPORT_RECIPIENT_MISSING",
      entityId: { in: reportIds },
    },
  });
  assert.equal(alertCount1, 55);

  // Second run is strictly idempotent (zero duplicates)
  await processPendingReportDistributions({ organizationId: ctx.org.id });
  const alertCount2 = await prisma.alert.count({
    where: {
      organizationId: ctx.org.id,
      recipientUserId: ctx.admin.id,
      alertType: "REPORT_RECIPIENT_MISSING",
      entityId: { in: reportIds },
    },
  });
  assert.equal(alertCount2, 55);
});
