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
import { generateVerificationReportInTx } from "./verification-report-service";

/**
 * Real PostgreSQL integration tests for Issue #87 Task 4.1.
 * Run ONLY against `vi_fleet_phase5_test`.
 */

function uniqueCode(prefix: string) {
  return `${prefix}-${Date.now()}-${Math.floor(Math.random() * 100000)}`.slice(0, 20);
}

function uniqueEmail(prefix = "t41") {
  return `${prefix}-${Date.now()}-${Math.floor(Math.random() * 100000)}@example.com`;
}

async function setupOrg() {
  const org = await prisma.organization.create({
    data: { name: `T41 Org ${uniqueCode("O")}`, code: uniqueCode("T41"), status: "ACTIVE" },
  });
  await prisma.$executeRawUnsafe(
    `SELECT provision_organization_built_in_roles('${org.id}'::uuid);`,
  );

  const verifierRole = await createCustomRole(org.id, null, {
    name: `T41Verifier-${uniqueCode("R")}`,
    description: "Evidence verifier role",
    scopeAllowed: "ORGANIZATION_ONLY",
    permissionCodes: [
      PERMISSIONS.FUEL_PURCHASE_REPORT_VERIFY,
      PERMISSIONS.MAINTENANCE_COST_REPORT_VERIFY,
      PERMISSIONS.FUEL_PURCHASE_REPORT_VIEW,
      PERMISSIONS.MAINTENANCE_COST_REPORT_VIEW,
    ],
  });

  const approverRole = await createCustomRole(org.id, null, {
    name: `Original Approver ${uniqueCode("A")}`,
    description: "Approver role",
    scopeAllowed: "ORGANIZATION_ONLY",
    permissionCodes: [PERMISSIONS.FUEL_REQUEST_APPROVE],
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

  const approver = await prisma.user.create({
    data: {
      organizationId: org.id,
      email: uniqueEmail("app"),
      passwordHash: "hash",
      firstName: "Alice",
      lastName: "Approver",
      role: "CUSTOM",
      status: "ACTIVE",
    },
  });
  await prisma.userRoleAssignment.create({
    data: { organizationId: org.id, userId: approver.id, roleId: approverRole.id, status: "ACTIVE" },
  });

  const verifier = await prisma.user.create({
    data: {
      organizationId: org.id,
      email: uniqueEmail("ver"),
      passwordHash: "hash",
      firstName: "Vera",
      lastName: "Verifier",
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
      model: "Hilux",
      year: 2024,
      fuelType: "DIESEL",
      status: "ACTIVE",
      availability: "AVAILABLE",
    },
  });

  return { org, verifierRole, approverRole, requester, approver, verifier, vehicle };
}

test("Task 4.1: atomic VERIFY (Fuel w/ renamed user/role snapshot, legacy fallback, concurrent VERIFY, cross-org, and immutability)", async () => {
  const { org, approverRole, requester, approver, verifier, vehicle } = await setupOrg();

  // 1. Fuel request WITH workflow cycle & approval decision snapshot
  const fuelReq = await prisma.fuelRequest.create({
    data: {
      organizationId: org.id,
      vehicleId: vehicle.id,
      requestType: "DAILY_OPERATION",
      fuelType: "DIESEL",
      estimatedLiters: new Prisma.Decimal("50"),
      estimatedUnitPrice: new Prisma.Decimal("100"),
      estimatedTotalCost: new Prisma.Decimal("5000"),
      purpose: "T4.1 Fuel",
      requestedDate: new Date(),
      status: "PURCHASED",
      lifecycleStage: "AWAITING_EVIDENCE",
      requestedById: requester.id,
    },
  });

  const wf = await prisma.approvalWorkflow.create({
    data: {
      organizationId: org.id,
      name: `T41 Fuel WF ${uniqueCode("W")}`,
      workflowType: "FUEL_REQUEST",
      status: "DRAFT",
      createdById: requester.id,
    },
  });
  const wfVer = await prisma.approvalWorkflowVersion.create({
    data: {
      organizationId: org.id,
      workflowId: wf.id,
      versionNumber: 1,
      status: "DRAFT",
    },
  });
  const stage = await prisma.approvalWorkflowStage.create({
    data: {
      organizationId: org.id,
      versionId: wfVer.id,
      stageOrder: 1,
      name: "Manager Review",
      approvalPolicy: "ANY_ONE",
    },
  });
  await prisma.approvalWorkflowVersion.update({
    where: { id: wfVer.id },
    data: {
      status: "PUBLISHED",
      publishedById: requester.id,
      publishedAt: new Date(),
    },
  });
  await prisma.approvalWorkflow.update({
    where: { id: wf.id },
    data: { status: "ACTIVE", currentVersionId: wfVer.id },
  });
  const wfInst = await prisma.approvalWorkflowInstance.create({
    data: {
      organizationId: org.id,
      workflowId: wf.id,
      workflowVersionId: wfVer.id,
      entityType: "FUEL_REQUEST",
      entityId: fuelReq.id,
      requesterId: requester.id,
      status: "APPROVED",
      completedAt: new Date(),
    },
  });
  const cycle = await prisma.approvalWorkflowCycle.create({
    data: {
      organizationId: org.id,
      instanceId: wfInst.id,
      workflowVersionId: wfVer.id,
      cycleNumber: 1,
      status: "IN_PROGRESS",
      startedById: requester.id,
      requestSnapshot: {
        estimatedLiters: "50",
        estimatedUnitPrice: "100",
        estimatedTotalCost: "5000",
        purpose: "T4.1 Fuel",
      },
    },
  });
  // Legitimate status/completedAt update MUST succeed
  await prisma.approvalWorkflowCycle.update({
    where: { id: cycle.id },
    data: { status: "APPROVED", completedAt: new Date() },
  });
  // Protected identity & request_snapshot UPDATE MUST fail with 23514
  await assert.rejects(() =>
    prisma.$executeRawUnsafe(
      `UPDATE approval_workflow_cycles SET cycle_number = 99 WHERE id = $1::uuid`,
      cycle.id,
    ),
  );
  await assert.rejects(() =>
    prisma.$executeRawUnsafe(
      `UPDATE approval_workflow_cycles SET request_snapshot = '{}'::jsonb WHERE id = $1::uuid`,
      cycle.id,
    ),
  );

  const stageInst = await prisma.approvalStageInstance.create({
    data: {
      organizationId: org.id,
      instanceId: wfInst.id,
      cycleId: cycle.id,
      cycleNumber: 1,
      stageId: stage.id,
      stageOrder: 1,
      status: "APPROVED",
      completedAt: new Date(),
    },
  });
  const appDec = await prisma.approvalDecision.create({
    data: {
      organizationId: org.id,
      instanceId: wfInst.id,
      stageInstanceId: stageInst.id,
      cycleNumber: 1,
      approverId: approver.id,
      matchedRoleId: approverRole.id,
      approverNameSnapshot: "Alice Approver",
      matchedRoleNameSnapshot: approverRole.name,
      decisionType: "APPROVE",
      comment: "Approved scope",
    },
  });

  // ApprovalDecision UPDATE & DELETE MUST fail with 23514
  await assert.rejects(() =>
    prisma.$executeRawUnsafe(
      `UPDATE approval_decisions SET comment = 'Tampered' WHERE id = $1::uuid`,
      appDec.id,
    ),
  );
  await assert.rejects(() =>
    prisma.$executeRawUnsafe(
      `DELETE FROM approval_decisions WHERE id = $1::uuid`,
      appDec.id,
    ),
  );

  // Rename user and role AFTER approval decision
  const originalRoleName = approverRole.name;
  await prisma.user.update({
    where: { id: approver.id },
    data: { firstName: "Renamed", lastName: "Person" },
  });
  await prisma.organizationRole.update({
    where: { id: approverRole.id },
    data: { name: `Renamed Role ${uniqueCode("RR")}` },
  });

  // Submit fuel evidence draft
  const draft = await saveFuelEvidenceDraft({
    organizationId: org.id,
    actorUserId: requester.id,
    actorOrganizationId: org.id,
    fuelRequestId: fuelReq.id,
    actualLiters: "40",
    actualUnitPrice: "100",
    actualTotalCost: "4000",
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
      storageKey: `orgs/${org.id}/t41-r1.jpg`,
      fileName: "r1.jpg",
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

  // Concurrent VERIFY attempts -> exactly 1 succeeds, 1 report created, lifecycle = REPORTING_PENDING
  const race = await Promise.allSettled([
    decideExpenditureRevision({
      organizationId: org.id,
      actorUserId: verifier.id,
      actorOrganizationId: org.id,
      revisionId: sub.revision.id,
      action: "VERIFY",
      reason: "Verified 1",
    }),
    decideExpenditureRevision({
      organizationId: org.id,
      actorUserId: verifier.id,
      actorOrganizationId: org.id,
      revisionId: sub.revision.id,
      action: "VERIFY",
      reason: "Verified 2",
    }),
  ]);
  assert.equal(race.filter((r) => r.status === "fulfilled").length, 1);
  assert.equal(race.filter((r) => r.status === "rejected").length, 1);

  const reports = await prisma.expenditureVerificationReport.findMany({
    where: { organizationId: org.id, revisionId: sub.revision.id },
  });
  assert.equal(reports.length, 1);

  const snap = reports[0].reportSnapshot as Record<string, unknown>;
  assert.equal(snap.historicalApprovalSource, "WORKFLOW_CYCLE_SNAPSHOT");
  const chain = snap.approvalChain as Array<Record<string, unknown>>;
  assert.equal(chain[0].approverName, "Alice Approver");
  assert.equal(chain[0].approverNameProvenance, "SNAPSHOT");
  assert.equal(chain[0].matchedRoleName, originalRoleName);
  assert.equal(chain[0].matchedRoleNameProvenance, "SNAPSHOT");

  const fuelAfter = await prisma.fuelRequest.findUniqueOrThrow({
    where: { id: fuelReq.id },
  });
  assert.equal(fuelAfter.status, "PURCHASED");
  assert.equal(fuelAfter.lifecycleStage, "REPORTING_PENDING");

  // Verification report UPDATE & DELETE MUST fail with 23514
  await assert.rejects(() =>
    prisma.$executeRawUnsafe(
      `UPDATE expenditure_verification_reports SET report_number = 'TAMPERED' WHERE id = $1::uuid`,
      reports[0].id,
    ),
  );
  await assert.rejects(() =>
    prisma.$executeRawUnsafe(
      `DELETE FROM expenditure_verification_reports WHERE id = $1::uuid`,
      reports[0].id,
    ),
  );

  // Cross-organization insert against same decision/revision MUST fail
  const otherOrg = await prisma.organization.create({
    data: { name: `Other ${uniqueCode("OO")}`, code: uniqueCode("T4O"), status: "ACTIVE" },
  });
  await assert.rejects(() =>
    prisma.expenditureVerificationReport.create({
      data: {
        organizationId: otherOrg.id,
        domain: "FUEL_PURCHASE_REPORT",
        decisionId: reports[0].decisionId,
        revisionId: sub.revision.id,
        fuelPurchaseReportId: draft.id,
        reportNumber: `XORG-${uniqueCode("R")}`,
        reportSnapshot: {},
        generatedById: verifier.id,
      },
    }),
  );

  // Legacy request with NO workflow instance -> LEGACY_UNAVAILABLE & approvedScopeSnapshot = null
  const legacyReq = await prisma.fuelRequest.create({
    data: {
      organizationId: org.id,
      vehicleId: vehicle.id,
      requestType: "DAILY_OPERATION",
      fuelType: "DIESEL",
      estimatedLiters: new Prisma.Decimal("20"),
      estimatedTotalCost: new Prisma.Decimal("2000"),
      purpose: "Legacy Fuel",
      requestedDate: new Date(),
      status: "PURCHASED",
      lifecycleStage: "AWAITING_EVIDENCE",
      requestedById: requester.id,
    },
  });
  const legDraft = await saveFuelEvidenceDraft({
    organizationId: org.id,
    actorUserId: requester.id,
    actorOrganizationId: org.id,
    fuelRequestId: legacyReq.id,
    actualLiters: "15",
    actualUnitPrice: "100",
    actualTotalCost: "1500",
    transactionDate: new Date(),
    stationProvider: "Shell",
    supplierPhone: "+251911223355",
  });
  await prisma.expenditureEvidence.create({
    data: {
      organizationId: org.id,
      entityType: "fuel_purchase_report",
      entityId: legDraft.id,
      category: "RECEIPT",
      storageKey: `orgs/${org.id}/t41-leg.jpg`,
      fileName: "leg.jpg",
      mimeType: "image/jpeg",
      sizeBytes: 256,
      uploadedById: requester.id,
    },
  });
  const legSub = await submitFuelEvidenceDraft({
    organizationId: org.id,
    actorUserId: requester.id,
    actorOrganizationId: org.id,
    reportId: legDraft.id,
  });
  const legDec = await decideExpenditureRevision({
    organizationId: org.id,
    actorUserId: verifier.id,
    actorOrganizationId: org.id,
    revisionId: legSub.revision.id,
    action: "VERIFY",
  });
  assert.ok(legDec.verificationReport);
  const legSnap = legDec.verificationReport.reportSnapshot as Record<string, unknown>;
  assert.equal(legSnap.historicalApprovalSource, "LEGACY_UNAVAILABLE");
  assert.equal(legSnap.approvedScopeSnapshot, null);
});

test("Task 4.1: forced report generation failure rolls back decision and keeps EVIDENCE_SUBMITTED", async () => {
  const { org, verifierRole, requester, verifier, vehicle } = await setupOrg();

  const maintReq = await prisma.maintenanceRequest.create({
    data: {
      organizationId: org.id,
      vehicleId: vehicle.id,
      maintenanceType: "CORRECTIVE",
      title: "Rollback Test",
      requestedDate: new Date(),
      status: "APPROVED",
      executionStatus: "COMPLETED",
      lifecycleStage: "AWAITING_EVIDENCE",
      requestedById: requester.id,
    },
  });
  const parts = [{ partName: "Filter", quantity: "1", unitPrice: "500", totalPrice: "500" }];
  const draft = await saveMaintenanceEvidenceDraft({
    organizationId: org.id,
    actorUserId: requester.id,
    actorOrganizationId: org.id,
    maintenanceRequestId: maintReq.id,
    actualCost: "500",
    parts,
    labourCost: "0",
    serviceProvider: "Garage Z",
    serviceProviderPhone: "+251911223366",
    serviceDate: new Date(),
    workReport: "Replaced filter",
    daysInGarage: 1,
  });
  await prisma.expenditureEvidence.createMany({
    data: [
      { organizationId: org.id, entityType: "maintenance_cost_report", entityId: draft.id, category: "RECEIPT", storageKey: `orgs/${org.id}/rb-r.pdf`, fileName: "r.pdf", mimeType: "application/pdf", sizeBytes: 100, uploadedById: requester.id },
      { organizationId: org.id, entityType: "maintenance_cost_report", entityId: draft.id, category: "BEFORE_IMAGE", storageKey: `orgs/${org.id}/rb-b.jpg`, fileName: "b.jpg", mimeType: "image/jpeg", sizeBytes: 100, uploadedById: requester.id },
      { organizationId: org.id, entityType: "maintenance_cost_report", entityId: draft.id, category: "AFTER_IMAGE", storageKey: `orgs/${org.id}/rb-a.jpg`, fileName: "a.jpg", mimeType: "image/jpeg", sizeBytes: 100, uploadedById: requester.id },
    ],
  });
  const sub = await submitMaintenanceEvidenceDraft({
    organizationId: org.id,
    actorUserId: requester.id,
    actorOrganizationId: org.id,
    reportId: draft.id,
    parts,
  });

  // Trigger rollback by supplying a nonexistent revisionId into generateVerificationReportInTx
  await assert.rejects(
    () =>
      prisma.$transaction(async (tx) => {
        await tx.expenditureVerificationDecision.create({
          data: {
            organizationId: org.id,
            revisionId: sub.revision.id,
            action: "VERIFY",
            decidedById: verifier.id,
          },
        });
        await generateVerificationReportInTx({
          tx,
          organizationId: org.id,
          domain: "MAINTENANCE_COST_REPORT",
          decisionId: "00000000-0000-0000-0000-000000000001",
          revisionId: "00000000-0000-0000-0000-000000000002",
          parentReportId: draft.id,
          requestId: maintReq.id,
          generatedById: verifier.id,
          verifiedAt: new Date(),
          verificationReason: null,
        });
      }),
    (err: unknown) =>
      err instanceof OperationalLifecycleError &&
      err.code === "REVISION_NOT_FOUND",
  );

  // Confirm ZERO verification decision persisted and lifecycle remained EVIDENCE_SUBMITTED
  const decCount = await prisma.expenditureVerificationDecision.count({
    where: { revisionId: sub.revision.id },
  });
  assert.equal(decCount, 0);

  const reqAfter = await prisma.maintenanceRequest.findUniqueOrThrow({
    where: { id: maintReq.id },
  });
  assert.equal(reqAfter.lifecycleStage, "EVIDENCE_SUBMITTED");

  // Also test preventive work-order selective immutability trigger (status transition still works!)
  const sched = await prisma.maintenanceSchedule.create({
    data: {
      organizationId: org.id,
      vehicleId: vehicle.id,
      title: "PM Trigger Test",
      maintenanceType: "PREVENTIVE",
      intervalDays: 90,
      status: "SCHEDULED",
      isRecurring: true,
      nextServiceDate: new Date(),
    },
  });
  const occ = await prisma.maintenanceScheduleOccurrence.create({
    data: {
      organizationId: org.id,
      scheduleId: sched.id,
      vehicleId: vehicle.id,
      cycleSequence: 1,
      cycleKey: `${sched.id}:cycle:1`,
      maintenanceType: "PREVENTIVE",
      status: "AUTHORIZED",
      workOrderNumber: `WO-T41-${uniqueCode("W")}`,
      workOrderSnapshot: { schemaVersion: 1, instructions: "Check brakes" },
      workOrderIssuedAt: new Date(),
      workOrderIssuedById: verifier.id,
      authorizedByRoleId: verifierRole.id,
      authorizedById: verifier.id,
      authorizedAt: new Date(),
    },
  });
  // Changing work_order_snapshot MUST fail
  await assert.rejects(() =>
    prisma.$executeRawUnsafe(
      `UPDATE maintenance_schedule_occurrences SET work_order_snapshot = '{}'::jsonb WHERE id = $1::uuid`,
      occ.id,
    ),
  );
  // Legitimate status transitions AUTHORIZED -> IN_EXECUTION -> COMPLETED MUST succeed
  await prisma.maintenanceScheduleOccurrence.update({
    where: { id: occ.id },
    data: { status: "IN_EXECUTION" },
  });
  await prisma.maintenanceScheduleOccurrence.update({
    where: { id: occ.id },
    data: { status: "COMPLETED" },
  });
});

test("Task 4.1: Corrective Maintenance successful atomic VERIFY uses WORKFLOW_CYCLE_SNAPSHOT and identity snapshots", async () => {
  const { org, approverRole, requester, approver, verifier, vehicle } = await setupOrg();

  const maintReq = await prisma.maintenanceRequest.create({
    data: {
      organizationId: org.id,
      vehicleId: vehicle.id,
      maintenanceType: "CORRECTIVE",
      title: "Brake Rotor Replacement",
      description: "Replace front brake rotors",
      estimatedCost: new Prisma.Decimal("6000.00"),
      requestedDate: new Date(),
      status: "APPROVED",
      executionStatus: "COMPLETED",
      lifecycleStage: "AWAITING_EVIDENCE",
      requestedById: requester.id,
    },
  });

  const wf = await prisma.approvalWorkflow.create({
    data: {
      organizationId: org.id,
      name: `T41 Corr WF ${uniqueCode("W")}`,
      workflowType: "MAINTENANCE_REQUEST",
      status: "DRAFT",
      createdById: requester.id,
    },
  });
  const wfVer = await prisma.approvalWorkflowVersion.create({
    data: {
      organizationId: org.id,
      workflowId: wf.id,
      versionNumber: 1,
      status: "DRAFT",
    },
  });
  const stage = await prisma.approvalWorkflowStage.create({
    data: {
      organizationId: org.id,
      versionId: wfVer.id,
      stageOrder: 1,
      name: "Maintenance Approval",
      approvalPolicy: "ANY_ONE",
    },
  });
  await prisma.approvalWorkflowVersion.update({
    where: { id: wfVer.id },
    data: { status: "PUBLISHED", publishedById: requester.id, publishedAt: new Date() },
  });
  await prisma.approvalWorkflow.update({
    where: { id: wf.id },
    data: { status: "ACTIVE", currentVersionId: wfVer.id },
  });
  const wfInst = await prisma.approvalWorkflowInstance.create({
    data: {
      organizationId: org.id,
      workflowId: wf.id,
      workflowVersionId: wfVer.id,
      entityType: "MAINTENANCE_REQUEST",
      entityId: maintReq.id,
      requesterId: requester.id,
      status: "APPROVED",
      completedAt: new Date(),
    },
  });
  const approvedScope = {
    vehicleId: vehicle.id,
    maintenanceType: "CORRECTIVE",
    title: "Brake Rotor Replacement",
    description: "Replace front brake rotors",
    estimatedCost: "6000",
  };
  const cycle = await prisma.approvalWorkflowCycle.create({
    data: {
      organizationId: org.id,
      instanceId: wfInst.id,
      workflowVersionId: wfVer.id,
      cycleNumber: 1,
      status: "APPROVED",
      startedById: requester.id,
      completedAt: new Date(),
      requestSnapshot: approvedScope,
    },
  });
  const stageInst = await prisma.approvalStageInstance.create({
    data: {
      organizationId: org.id,
      instanceId: wfInst.id,
      cycleId: cycle.id,
      cycleNumber: 1,
      stageId: stage.id,
      stageOrder: 1,
      status: "APPROVED",
      completedAt: new Date(),
    },
  });
  await prisma.approvalDecision.create({
    data: {
      organizationId: org.id,
      instanceId: wfInst.id,
      stageInstanceId: stageInst.id,
      cycleNumber: 1,
      approverId: approver.id,
      matchedRoleId: approverRole.id,
      approverNameSnapshot: "Alice Approver",
      matchedRoleNameSnapshot: approverRole.name,
      decisionType: "APPROVE",
      comment: "Approved corrective scope",
    },
  });

  // Rename user and role to verify snapshot provenance
  const originalRoleName = approverRole.name;
  await prisma.user.update({
    where: { id: approver.id },
    data: { firstName: "Changed", lastName: "Approver" },
  });
  await prisma.organizationRole.update({
    where: { id: approverRole.id },
    data: { name: `Changed Role ${uniqueCode("CR")}` },
  });

  const parts = [
    { partName: "Brake Rotor", quantity: "2", unitPrice: "1800.00", totalPrice: "3600.00" },
  ];
  const draft = await saveMaintenanceEvidenceDraft({
    organizationId: org.id,
    actorUserId: requester.id,
    actorOrganizationId: org.id,
    maintenanceRequestId: maintReq.id,
    actualCost: "4800.00",
    parts,
    labourCost: "1200.00",
    serviceProvider: "City Garage",
    serviceProviderPhone: "+251911334455",
    serviceDate: new Date(),
    workReport: "Replaced both front brake rotors.",
    daysInGarage: 2,
  });
  await prisma.expenditureEvidence.createMany({
    data: [
      { organizationId: org.id, entityType: "maintenance_cost_report", entityId: draft.id, category: "RECEIPT", storageKey: `orgs/${org.id}/corr-r.pdf`, fileName: "corr-r.pdf", mimeType: "application/pdf", sizeBytes: 400, uploadedById: requester.id },
      { organizationId: org.id, entityType: "maintenance_cost_report", entityId: draft.id, category: "BEFORE_IMAGE", storageKey: `orgs/${org.id}/corr-b.jpg`, fileName: "corr-b.jpg", mimeType: "image/jpeg", sizeBytes: 400, uploadedById: requester.id },
      { organizationId: org.id, entityType: "maintenance_cost_report", entityId: draft.id, category: "AFTER_IMAGE", storageKey: `orgs/${org.id}/corr-a.jpg`, fileName: "corr-a.jpg", mimeType: "image/jpeg", sizeBytes: 400, uploadedById: requester.id },
    ],
  });
  const sub = await submitMaintenanceEvidenceDraft({
    organizationId: org.id,
    actorUserId: requester.id,
    actorOrganizationId: org.id,
    reportId: draft.id,
    parts,
  });

  const verified = await decideExpenditureRevision({
    organizationId: org.id,
    actorUserId: verifier.id,
    actorOrganizationId: org.id,
    revisionId: sub.revision.id,
    action: "VERIFY",
    reason: "Corrective evidence verified",
  });
  assert.ok(verified.verificationReport);

  const decisions = await prisma.expenditureVerificationDecision.findMany({
    where: { revisionId: sub.revision.id },
  });
  assert.equal(decisions.length, 1);

  const reports = await prisma.expenditureVerificationReport.findMany({
    where: { organizationId: org.id, decisionId: decisions[0].id },
  });
  assert.equal(reports.length, 1);

  const reqAfter = await prisma.maintenanceRequest.findUniqueOrThrow({
    where: { id: maintReq.id },
  });
  assert.equal(reqAfter.lifecycleStage, "REPORTING_PENDING");
  assert.equal(reqAfter.status, "APPROVED");
  assert.equal(reqAfter.executionStatus, "COMPLETED");

  const snap = reports[0].reportSnapshot as Record<string, unknown>;
  assert.equal(snap.historicalApprovalSource, "WORKFLOW_CYCLE_SNAPSHOT");
  assert.deepEqual(snap.approvedScopeSnapshot, approvedScope);
  assert.equal(snap.preventiveAuthorizationSnapshot, null);

  const chain = snap.approvalChain as Array<Record<string, unknown>>;
  assert.equal(chain[0].approverName, "Alice Approver");
  assert.equal(chain[0].approverNameProvenance, "SNAPSHOT");
  assert.equal(chain[0].matchedRoleName, originalRoleName);
  assert.equal(chain[0].matchedRoleNameProvenance, "SNAPSHOT");

  const accepted = snap.acceptedRevision as {
    payloadSnapshot: Record<string, unknown>;
    parts: Array<Record<string, unknown>>;
    evidence: Array<Record<string, unknown>>;
  };
  assert.equal(accepted.payloadSnapshot.actualCost, "4800");
  assert.equal(accepted.parts.length, 1);
  assert.equal(accepted.parts[0].partName, "Brake Rotor");
  assert.equal(accepted.evidence.length, 3);
  for (const ev of accepted.evidence) {
    assert.equal("url" in ev, false);
    assert.equal("storageKey" in ev, false);
  }
});

test("Task 4.1: Preventive Maintenance successful atomic VERIFY uses PREVENTIVE_WORK_ORDER_SNAPSHOT", async () => {
  const { org, verifierRole, requester, verifier, vehicle } = await setupOrg();

  const sched = await prisma.maintenanceSchedule.create({
    data: {
      organizationId: org.id,
      vehicleId: vehicle.id,
      title: "10,000km Preventive Service",
      maintenanceType: "PREVENTIVE",
      intervalDays: 90,
      status: "SCHEDULED",
      isRecurring: true,
      nextServiceDate: new Date(),
    },
  });

  const maintReq = await prisma.maintenanceRequest.create({
    data: {
      organizationId: org.id,
      vehicleId: vehicle.id,
      maintenanceType: "PREVENTIVE",
      title: "10,000km Preventive Service",
      description: "Oil, filter, and brake inspection",
      estimatedCost: new Prisma.Decimal("5000.00"),
      requestedDate: new Date(),
      status: "APPROVED",
      executionStatus: "COMPLETED",
      lifecycleStage: "AWAITING_EVIDENCE",
      linkedScheduleId: sched.id,
      requestedById: requester.id,
    },
  });

  const issuedWorkOrder = {
    schemaVersion: 1,
    workOrderNumber: `WO-PM-${uniqueCode("WO")}`,
    instructions: "Oil, filter, and brake inspection",
    authorization: {
      authorizedById: verifier.id,
      authorizedByName: "Vera Verifier",
      authorizedByRoleId: verifierRole.id,
      authorizedByRoleName: verifierRole.name,
      authorizedAt: new Date().toISOString(),
    },
  };

  await prisma.maintenanceScheduleOccurrence.create({
    data: {
      organizationId: org.id,
      scheduleId: sched.id,
      vehicleId: vehicle.id,
      cycleSequence: 1,
      cycleKey: `${sched.id}:cycle:1`,
      maintenanceType: "PREVENTIVE",
      status: "COMPLETED",
      maintenanceRequestId: maintReq.id,
      workOrderNumber: issuedWorkOrder.workOrderNumber,
      workOrderSnapshot: issuedWorkOrder,
      workOrderIssuedAt: new Date(),
      workOrderIssuedById: verifier.id,
      authorizedByRoleId: verifierRole.id,
      authorizedById: verifier.id,
      authorizedAt: new Date(),
    },
  });

  const parts = [
    { partName: "Oil Filter", quantity: "1", unitPrice: "800.00", totalPrice: "800.00" },
    { partName: "Engine Oil 5L", quantity: "1", unitPrice: "2200.00", totalPrice: "2200.00" },
  ];
  const draft = await saveMaintenanceEvidenceDraft({
    organizationId: org.id,
    actorUserId: requester.id,
    actorOrganizationId: org.id,
    maintenanceRequestId: maintReq.id,
    actualCost: "4000.00",
    parts,
    labourCost: "1000.00",
    serviceProvider: "Auto Care Center",
    serviceProviderPhone: "+251911445566",
    serviceDate: new Date(),
    workReport: "Completed 10,000km preventive service.",
    daysInGarage: 1,
  });
  await prisma.expenditureEvidence.createMany({
    data: [
      { organizationId: org.id, entityType: "maintenance_cost_report", entityId: draft.id, category: "RECEIPT", storageKey: `orgs/${org.id}/pm-r.pdf`, fileName: "pm-r.pdf", mimeType: "application/pdf", sizeBytes: 400, uploadedById: requester.id },
      { organizationId: org.id, entityType: "maintenance_cost_report", entityId: draft.id, category: "BEFORE_IMAGE", storageKey: `orgs/${org.id}/pm-b.jpg`, fileName: "pm-b.jpg", mimeType: "image/jpeg", sizeBytes: 400, uploadedById: requester.id },
      { organizationId: org.id, entityType: "maintenance_cost_report", entityId: draft.id, category: "AFTER_IMAGE", storageKey: `orgs/${org.id}/pm-a.jpg`, fileName: "pm-a.jpg", mimeType: "image/jpeg", sizeBytes: 400, uploadedById: requester.id },
    ],
  });
  const sub = await submitMaintenanceEvidenceDraft({
    organizationId: org.id,
    actorUserId: requester.id,
    actorOrganizationId: org.id,
    reportId: draft.id,
    parts,
  });

  const verified = await decideExpenditureRevision({
    organizationId: org.id,
    actorUserId: verifier.id,
    actorOrganizationId: org.id,
    revisionId: sub.revision.id,
    action: "VERIFY",
    reason: "Preventive service verified",
  });
  assert.ok(verified.verificationReport);

  const decisions = await prisma.expenditureVerificationDecision.findMany({
    where: { revisionId: sub.revision.id },
  });
  assert.equal(decisions.length, 1);

  const reports = await prisma.expenditureVerificationReport.findMany({
    where: { organizationId: org.id, decisionId: decisions[0].id },
  });
  assert.equal(reports.length, 1);

  const reqAfter = await prisma.maintenanceRequest.findUniqueOrThrow({
    where: { id: maintReq.id },
  });
  assert.equal(reqAfter.lifecycleStage, "REPORTING_PENDING");
  assert.equal(reqAfter.status, "APPROVED");
  assert.equal(reqAfter.executionStatus, "COMPLETED");

  const snap = reports[0].reportSnapshot as Record<string, unknown>;
  assert.equal(snap.historicalApprovalSource, "PREVENTIVE_WORK_ORDER_SNAPSHOT");
  assert.deepEqual(snap.preventiveAuthorizationSnapshot, issuedWorkOrder);
  assert.deepEqual(snap.approvedScopeSnapshot, issuedWorkOrder);
  assert.deepEqual(snap.approvalChain, []);

  const accepted = snap.acceptedRevision as {
    payloadSnapshot: Record<string, unknown>;
    parts: Array<Record<string, unknown>>;
    evidence: Array<Record<string, unknown>>;
  };
  assert.equal(accepted.payloadSnapshot.actualCost, "4000");
  assert.equal(accepted.parts.length, 2);
  assert.equal(accepted.evidence.length, 3);
  for (const ev of accepted.evidence) {
    assert.equal("url" in ev, false);
    assert.equal("storageKey" in ev, false);
  }
});
