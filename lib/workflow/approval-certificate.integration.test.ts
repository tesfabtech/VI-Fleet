import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { createCustomRole, PERMISSIONS } from "@/lib/rbac";
import {
  getAuthorizedApprovalCertificateDetail,
  issueApprovalCertificateInTx,
  parseApprovalCertificateSnapshot,
} from "./approval-certificate-service";

/**
 * Real PostgreSQL integration tests for Issue #87 Official Immutable Approval Certificates.
 * Run ONLY against `vi_fleet_phase5_test`.
 */

function uniqueCode(prefix: string) {
  return `${prefix}-${Date.now()}-${Math.floor(Math.random() * 100000)}`.slice(0, 20);
}

function uniqueEmail(prefix = "ac") {
  return `${prefix}-${Date.now()}-${Math.floor(Math.random() * 100000)}@example.com`;
}

async function setupOrg(label = "AC") {
  const org = await prisma.organization.create({
    data: {
      name: `${label} Org ${uniqueCode("O")}`,
      code: uniqueCode(label),
      status: "ACTIVE",
    },
  });
  await prisma.$executeRawUnsafe(
    `SELECT provision_organization_built_in_roles('${org.id}'::uuid);`,
  );

  const approverRole = await createCustomRole(org.id, null, {
    name: `${label} Approver ${uniqueCode("R")}`,
    description: "Approval certificate test approver role",
    scopeAllowed: "ORGANIZATION_ONLY",
    permissionCodes: [
      PERMISSIONS.FUEL_REQUEST_APPROVE,
      PERMISSIONS.FUEL_REQUEST_VIEW,
      PERMISSIONS.MAINTENANCE_REQUEST_APPROVE,
      PERMISSIONS.MAINTENANCE_REQUEST_VIEW,
    ],
  });

  const requester = await prisma.user.create({
    data: {
      organizationId: org.id,
      email: uniqueEmail("req"),
      passwordHash: "hash",
      firstName: "Req",
      lastName: "Tester",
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
    data: {
      organizationId: org.id,
      userId: approver.id,
      roleId: approverRole.id,
      status: "ACTIVE",
    },
  });

  const skipper = await prisma.user.create({
    data: {
      organizationId: org.id,
      email: uniqueEmail("skip"),
      passwordHash: "hash",
      firstName: "Sam",
      lastName: "Skipper",
      role: "CUSTOM",
      status: "ACTIVE",
    },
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

  return { org, approverRole, requester, approver, skipper, vehicle };
}

async function createWorkflowFixture(params: {
  organizationId: string;
  workflowType: "FUEL_REQUEST" | "MAINTENANCE_REQUEST";
  entityType: "FUEL_REQUEST" | "MAINTENANCE_REQUEST";
  entityId: string;
  requesterId: string;
  reuse?: {
    wf: { id: string };
    wfVer: { id: string };
    stage: { id: string };
  };
}) {
  if (params.reuse) {
    const wfInst = await prisma.approvalWorkflowInstance.create({
      data: {
        organizationId: params.organizationId,
        workflowId: params.reuse.wf.id,
        workflowVersionId: params.reuse.wfVer.id,
        entityType: params.entityType,
        entityId: params.entityId,
        requesterId: params.requesterId,
        status: "APPROVED",
        completedAt: new Date(),
      },
    });
    return { ...params.reuse, wfInst };
  }
  const wf = await prisma.approvalWorkflow.create({
    data: {
      organizationId: params.organizationId,
      name: `AC WF ${uniqueCode("W")}`,
      workflowType: params.workflowType,
      status: "DRAFT",
      createdById: params.requesterId,
    },
  });
  const wfVer = await prisma.approvalWorkflowVersion.create({
    data: {
      organizationId: params.organizationId,
      workflowId: wf.id,
      versionNumber: 1,
      status: "DRAFT",
    },
  });
  const stage = await prisma.approvalWorkflowStage.create({
    data: {
      organizationId: params.organizationId,
      versionId: wfVer.id,
      stageOrder: 1,
      name: "Final Review",
      approvalPolicy: "ANY_ONE",
    },
  });
  await prisma.approvalWorkflowVersion.update({
    where: { id: wfVer.id },
    data: {
      status: "PUBLISHED",
      publishedById: params.requesterId,
      publishedAt: new Date(),
    },
  });
  await prisma.approvalWorkflow.update({
    where: { id: wf.id },
    data: { status: "ACTIVE", currentVersionId: wfVer.id },
  });
  const wfInst = await prisma.approvalWorkflowInstance.create({
    data: {
      organizationId: params.organizationId,
      workflowId: wf.id,
      workflowVersionId: wfVer.id,
      entityType: params.entityType,
      entityId: params.entityId,
      requesterId: params.requesterId,
      status: "APPROVED",
      completedAt: new Date(),
    },
  });
  return { wf, wfVer, stage, wfInst };
}

async function createCycleWithOptionalDecision(params: {
  organizationId: string;
  instanceId: string;
  workflowVersionId: string;
  stageId: string;
  cycleNumber: number;
  startedById: string;
  resubmissionComment?: string | null;
  requestSnapshot: Prisma.InputJsonValue;
  decision?: {
    approverId: string;
    matchedRoleId: string;
    approverNameSnapshot: string;
    matchedRoleNameSnapshot: string;
    comment?: string | null;
  };
}) {
  const cycle = await prisma.approvalWorkflowCycle.create({
    data: {
      organizationId: params.organizationId,
      instanceId: params.instanceId,
      workflowVersionId: params.workflowVersionId,
      cycleNumber: params.cycleNumber,
      status: "APPROVED",
      startedById: params.startedById,
      completedAt: new Date(),
      resubmissionComment: params.resubmissionComment ?? null,
      requestSnapshot: params.requestSnapshot,
    },
  });

  if (params.decision) {
    const stageInst = await prisma.approvalStageInstance.create({
      data: {
        organizationId: params.organizationId,
        instanceId: params.instanceId,
        cycleId: cycle.id,
        cycleNumber: params.cycleNumber,
        stageId: params.stageId,
        stageOrder: 1,
        status: "APPROVED",
        completedAt: new Date(),
      },
    });
    await prisma.approvalDecision.create({
      data: {
        organizationId: params.organizationId,
        instanceId: params.instanceId,
        stageInstanceId: stageInst.id,
        cycleNumber: params.cycleNumber,
        approverId: params.decision.approverId,
        matchedRoleId: params.decision.matchedRoleId,
        approverNameSnapshot: params.decision.approverNameSnapshot,
        matchedRoleNameSnapshot: params.decision.matchedRoleNameSnapshot,
        decisionType: "APPROVE",
        comment: params.decision.comment ?? null,
      },
    });
  }

  return cycle;
}

test("Approval Certificates (PG): Fuel V1, immutable snapshot after parent mutation, amendment V2, and trigger protection", async () => {
  const { org, approverRole, requester, approver, vehicle } = await setupOrg("ACF");

  const fuelReq = await prisma.fuelRequest.create({
    data: {
      organizationId: org.id,
      vehicleId: vehicle.id,
      requestType: "DAILY_OPERATION",
      fuelType: "DIESEL",
      estimatedLiters: new Prisma.Decimal("50"),
      estimatedUnitPrice: new Prisma.Decimal("100"),
      estimatedTotalCost: new Prisma.Decimal("5000"),
      purpose: "Initial approved trip",
      requestedDate: new Date(),
      status: "APPROVED",
      lifecycleStage: "READY_FOR_EXECUTION",
      requestedById: requester.id,
    },
  });

  const { wfVer, stage, wfInst } = await createWorkflowFixture({
    organizationId: org.id,
    workflowType: "FUEL_REQUEST",
    entityType: "FUEL_REQUEST",
    entityId: fuelReq.id,
    requesterId: requester.id,
  });

  const cycle1 = await createCycleWithOptionalDecision({
    organizationId: org.id,
    instanceId: wfInst.id,
    workflowVersionId: wfVer.id,
    stageId: stage.id,
    cycleNumber: 1,
    startedById: requester.id,
    requestSnapshot: {
      purpose: "Initial approved trip",
      estimatedLiters: "50",
      estimatedUnitPrice: "100",
      estimatedTotalCost: "5000",
      currentOdometer: "12000",
      distanceKm: "250",
    },
    decision: {
      approverId: approver.id,
      matchedRoleId: approverRole.id,
      approverNameSnapshot: "Alice Approver",
      matchedRoleNameSnapshot: approverRole.name,
      comment: "Approved V1",
    },
  });

  // Scenario 1: Fuel final approval creates atomic V1 certificate
  const certV1 = await prisma.$transaction((tx) =>
    issueApprovalCertificateInTx({
      tx,
      organizationId: org.id,
      domain: "FUEL_REQUEST",
      requestId: fuelReq.id,
      workflowInstanceId: wfInst.id,
      cycleNumber: 1,
      issuedById: approver.id,
      approvalMode: "HUMAN_APPROVAL",
      issuedAt: new Date("2026-12-30T10:00:00.000Z"),
    }),
  );

  assert.equal(certV1.versionNumber, 1);
  assert.equal(certV1.cycleNumber, 1);
  assert.equal(certV1.domain, "FUEL_REQUEST");
  assert.equal(certV1.fuelRequestId, fuelReq.id);
  assert.equal(certV1.maintenanceRequestId, null);
  assert.equal(certV1.issuedById, approver.id);
  assert.match(certV1.certificateNumber, /^ACF-20261230-[A-F0-9]{12}-V01$/);

  // Scenario 5: Parent request mutation does not change historical certificate snapshot
  await prisma.fuelRequest.update({
    where: { id: fuelReq.id },
    data: {
      purpose: "Mutated live purpose after approval",
      estimatedLiters: new Prisma.Decimal("999"),
      estimatedTotalCost: new Prisma.Decimal("99900"),
    },
  });

  const reloadedV1 = await prisma.approvalCertificate.findUniqueOrThrow({
    where: { id: certV1.id },
  });
  const parsedV1 = parseApprovalCertificateSnapshot(reloadedV1.certificateSnapshot);
  assert.ok(parsedV1.snapshot);
  assert.equal(parsedV1.malformedSections.length, 0);
  assert.equal(parsedV1.snapshot.approvedScope?.purpose, "Initial approved trip");
  assert.equal(parsedV1.snapshot.approvedScope?.estimatedLiters, "50");
  assert.equal(parsedV1.snapshot.approvedScope?.estimatedTotalCost, "5000");

  // Scenario 6: Amendment and reapproval create V2 while preserving V1
  await createCycleWithOptionalDecision({
    organizationId: org.id,
    instanceId: wfInst.id,
    workflowVersionId: wfVer.id,
    stageId: stage.id,
    cycleNumber: 2,
    startedById: requester.id,
    resubmissionComment: "Extended route distance",
    requestSnapshot: {
      purpose: "Amended approved trip",
      estimatedLiters: "75",
      estimatedUnitPrice: "100",
      estimatedTotalCost: "7500",
    },
    decision: {
      approverId: approver.id,
      matchedRoleId: approverRole.id,
      approverNameSnapshot: "Alice Approver",
      matchedRoleNameSnapshot: approverRole.name,
      comment: "Approved V2",
    },
  });

  const certV2 = await prisma.$transaction((tx) =>
    issueApprovalCertificateInTx({
      tx,
      organizationId: org.id,
      domain: "FUEL_REQUEST",
      requestId: fuelReq.id,
      workflowInstanceId: wfInst.id,
      cycleNumber: 2,
      issuedById: approver.id,
      approvalMode: "HUMAN_APPROVAL",
      issuedAt: new Date("2026-12-30T11:00:00.000Z"),
    }),
  );

  assert.equal(certV2.versionNumber, 2);
  assert.equal(certV2.cycleNumber, 2);
  assert.match(certV2.certificateNumber, /^ACF-20261230-[A-F0-9]{12}-V02$/);
  const parsedV2 = parseApprovalCertificateSnapshot(certV2.certificateSnapshot);
  assert.ok(parsedV2.snapshot);
  assert.equal(parsedV2.snapshot.amendmentContext.isAmendment, true);
  assert.equal(
    parsedV2.snapshot.amendmentContext.previousCertificateNumber,
    certV1.certificateNumber,
  );
  assert.equal(
    parsedV2.snapshot.amendmentContext.resubmissionComment,
    "Extended route distance",
  );

  // V1 still preserved verbatim
  const preservedV1 = await prisma.approvalCertificate.findUniqueOrThrow({
    where: { id: certV1.id },
  });
  assert.equal(preservedV1.certificateNumber, certV1.certificateNumber);
  assert.equal(preservedV1.workflowCycleId, cycle1.id);

  // Scenario 9: UPDATE and DELETE rejected by trg_approval_certificates_immutable
  await assert.rejects(
    () =>
      prisma.$executeRawUnsafe(
        `UPDATE approval_certificates SET version_number = 99 WHERE id = $1::uuid`,
        certV1.id,
      ),
    /immutable/i,
  );
  await assert.rejects(
    () =>
      prisma.$executeRawUnsafe(
        `DELETE FROM approval_certificates WHERE id = $1::uuid`,
        certV1.id,
      ),
    /immutable/i,
  );

  // Scenario 12: Cross-organization lookup cannot expose another tenant's certificate
  const otherOrg = await setupOrg("ACO");
  const crossOrgDetail = await getAuthorizedApprovalCertificateDetail({
    organizationId: otherOrg.org.id,
    certificateId: certV1.id,
    userId: otherOrg.approver.id,
    isSystemAdministrator: true,
    assignments: [],
    hasFuelViewPermission: true,
    hasMaintenanceViewPermission: true,
  });
  assert.equal(crossOrgDetail, null);
});

test("Approval Certificates (PG): Corrective Maintenance V1 and independent version vs cycle numbering", async () => {
  const { org, approverRole, requester, approver, vehicle } = await setupOrg("ACM");

  const maintReq = await prisma.maintenanceRequest.create({
    data: {
      organizationId: org.id,
      vehicleId: vehicle.id,
      title: "Brake pad replacement",
      description: "Front and rear brake pads worn",
      maintenanceType: "CORRECTIVE",
      urgency: "HIGH",
      estimatedCost: new Prisma.Decimal("12500"),
      odometer: 45000,
      issueCategory: "BRAKES",
      requestedDate: new Date(),
      status: "APPROVED",
      lifecycleStage: "READY_FOR_EXECUTION",
      requestedById: requester.id,
    },
  });

  const { wfVer, stage, wfInst } = await createWorkflowFixture({
    organizationId: org.id,
    workflowType: "MAINTENANCE_REQUEST",
    entityType: "MAINTENANCE_REQUEST",
    entityId: maintReq.id,
    requesterId: requester.id,
  });

  // Simulate Cycle 1 being returned (no certificate issued)
  await prisma.approvalWorkflowCycle.create({
    data: {
      organizationId: org.id,
      instanceId: wfInst.id,
      workflowVersionId: wfVer.id,
      cycleNumber: 1,
      status: "CHANGES_REQUESTED",
      startedById: requester.id,
      completedAt: new Date(),
      requestSnapshot: { title: "Draft returned" },
    },
  });

  // Scenario 2 & 7: Cycle 2 is first approved cycle -> must get versionNumber 1 (NOT 2!)
  await createCycleWithOptionalDecision({
    organizationId: org.id,
    instanceId: wfInst.id,
    workflowVersionId: wfVer.id,
    stageId: stage.id,
    cycleNumber: 2,
    startedById: requester.id,
    requestSnapshot: {
      title: "Brake pad replacement",
      description: "Front and rear brake pads worn",
      estimatedCost: "12500",
      urgency: "HIGH",
      odometer: "45000",
      issueCategory: "BRAKES",
      requestedDate: new Date(),
    },
    decision: {
      approverId: approver.id,
      matchedRoleId: approverRole.id,
      approverNameSnapshot: "Alice Approver",
      matchedRoleNameSnapshot: approverRole.name,
    },
  });

  const certCycle2 = await prisma.$transaction((tx) =>
    issueApprovalCertificateInTx({
      tx,
      organizationId: org.id,
      domain: "MAINTENANCE_REQUEST",
      requestId: maintReq.id,
      workflowInstanceId: wfInst.id,
      cycleNumber: 2,
      issuedById: approver.id,
      approvalMode: "HUMAN_APPROVAL",
      issuedAt: new Date("2026-12-30T12:00:00.000Z"),
    }),
  );

  assert.equal(certCycle2.domain, "MAINTENANCE_REQUEST");
  assert.equal(certCycle2.maintenanceRequestId, maintReq.id);
  assert.equal(certCycle2.fuelRequestId, null);
  assert.equal(certCycle2.cycleNumber, 2);
  assert.equal(certCycle2.versionNumber, 1);
  assert.match(certCycle2.certificateNumber, /^ACM-20261230-[A-F0-9]{12}-V01$/);

  // Cycle 3 approved -> versionNumber 2
  await createCycleWithOptionalDecision({
    organizationId: org.id,
    instanceId: wfInst.id,
    workflowVersionId: wfVer.id,
    stageId: stage.id,
    cycleNumber: 3,
    startedById: requester.id,
    resubmissionComment: "Added rotor resurfacing",
    requestSnapshot: {
      title: "Brake pad & rotor service",
      estimatedCost: "16000",
    },
    decision: {
      approverId: approver.id,
      matchedRoleId: approverRole.id,
      approverNameSnapshot: "Alice Approver",
      matchedRoleNameSnapshot: approverRole.name,
    },
  });

  const certCycle3 = await prisma.$transaction((tx) =>
    issueApprovalCertificateInTx({
      tx,
      organizationId: org.id,
      domain: "MAINTENANCE_REQUEST",
      requestId: maintReq.id,
      workflowInstanceId: wfInst.id,
      cycleNumber: 3,
      issuedById: approver.id,
      approvalMode: "HUMAN_APPROVAL",
      issuedAt: new Date("2026-12-30T12:30:00.000Z"),
    }),
  );

  assert.equal(certCycle3.cycleNumber, 3);
  assert.equal(certCycle3.versionNumber, 2);
  assert.match(certCycle3.certificateNumber, /^ACM-20261230-[A-F0-9]{12}-V02$/);
});

test("Approval Certificates (PG): AUTO_APPROVED, OPTIONAL_STAGE_SKIPPED provenance, concurrency idempotency, and CHECK constraints", async () => {
  const { org, approverRole, requester, approver, skipper, vehicle } = await setupOrg("ACC");

  const fuelAuto = await prisma.fuelRequest.create({
    data: {
      organizationId: org.id,
      vehicleId: vehicle.id,
      requestType: "DAILY_OPERATION",
      fuelType: "DIESEL",
      estimatedLiters: new Prisma.Decimal("20"),
      estimatedUnitPrice: new Prisma.Decimal("100"),
      estimatedTotalCost: new Prisma.Decimal("2000"),
      purpose: "Auto-approved small fuel top-up",
      requestedDate: new Date(),
      status: "APPROVED",
      lifecycleStage: "READY_FOR_EXECUTION",
      requestedById: requester.id,
    },
  });

  const wfAuto = await createWorkflowFixture({
    organizationId: org.id,
    workflowType: "FUEL_REQUEST",
    entityType: "FUEL_REQUEST",
    entityId: fuelAuto.id,
    requesterId: requester.id,
  });

  const autoCycle = await createCycleWithOptionalDecision({
    organizationId: org.id,
    instanceId: wfAuto.wfInst.id,
    workflowVersionId: wfAuto.wfVer.id,
    stageId: wfAuto.stage.id,
    cycleNumber: 1,
    startedById: requester.id,
    requestSnapshot: { purpose: "Auto-approved small fuel top-up", estimatedLiters: "20" },
  });

  // Scenario 3: AUTO_APPROVED records issuedById = null and correct approvalMode
  const autoCert = await prisma.$transaction((tx) =>
    issueApprovalCertificateInTx({
      tx,
      organizationId: org.id,
      domain: "FUEL_REQUEST",
      requestId: fuelAuto.id,
      workflowInstanceId: wfAuto.wfInst.id,
      cycleNumber: 1,
      issuedById: null,
      approvalMode: "AUTO_APPROVED",
      issuedAt: new Date("2026-12-30T13:00:00.000Z"),
      issuerNote: "No human approval required for this workflow version.",
    }),
  );

  assert.equal(autoCert.issuedById, null);
  assert.equal(autoCert.approvalMode, "AUTO_APPROVED");

  // Scenario 8: Duplicate and concurrent issuance for one cycle produces exactly one certificate
  const [dup1, dup2, dup3] = await Promise.all([
    prisma.$transaction((tx) =>
      issueApprovalCertificateInTx({
        tx,
        organizationId: org.id,
        domain: "FUEL_REQUEST",
        requestId: fuelAuto.id,
        workflowInstanceId: wfAuto.wfInst.id,
        cycleNumber: 1,
        issuedById: null,
        approvalMode: "AUTO_APPROVED",
        issuedAt: new Date("2026-12-30T13:00:05.000Z"),
      }),
    ),
    prisma.$transaction((tx) =>
      issueApprovalCertificateInTx({
        tx,
        organizationId: org.id,
        domain: "FUEL_REQUEST",
        requestId: fuelAuto.id,
        workflowInstanceId: wfAuto.wfInst.id,
        cycleNumber: 1,
        issuedById: null,
        approvalMode: "AUTO_APPROVED",
        issuedAt: new Date("2026-12-30T13:00:06.000Z"),
      }),
    ),
    prisma.$transaction((tx) =>
      issueApprovalCertificateInTx({
        tx,
        organizationId: org.id,
        domain: "FUEL_REQUEST",
        requestId: fuelAuto.id,
        workflowInstanceId: wfAuto.wfInst.id,
        cycleNumber: 1,
        issuedById: null,
        approvalMode: "AUTO_APPROVED",
        issuedAt: new Date("2026-12-30T13:00:07.000Z"),
      }),
    ),
  ]);
  assert.equal(dup1.id, autoCert.id);
  assert.equal(dup2.id, autoCert.id);
  assert.equal(dup3.id, autoCert.id);
  const countForCycle = await prisma.approvalCertificate.count({
    where: { organizationId: org.id, workflowCycleId: autoCycle.id },
  });
  assert.equal(countForCycle, 1);

  // Scenario 4: OPTIONAL_STAGE_SKIPPED preserves truthful approver & skipper attribution
  const fuelSkip = await prisma.fuelRequest.create({
    data: {
      organizationId: org.id,
      vehicleId: vehicle.id,
      requestType: "DAILY_OPERATION",
      fuelType: "DIESEL",
      estimatedLiters: new Prisma.Decimal("35"),
      estimatedUnitPrice: new Prisma.Decimal("100"),
      estimatedTotalCost: new Prisma.Decimal("3500"),
      purpose: "Optional stage skipped test",
      requestedDate: new Date(),
      status: "APPROVED",
      lifecycleStage: "READY_FOR_EXECUTION",
      requestedById: requester.id,
    },
  });

  const wfSkip = await createWorkflowFixture({
    organizationId: org.id,
    workflowType: "FUEL_REQUEST",
    entityType: "FUEL_REQUEST",
    entityId: fuelSkip.id,
    requesterId: requester.id,
    reuse: { wf: wfAuto.wf, wfVer: wfAuto.wfVer, stage: wfAuto.stage },
  });

  await createCycleWithOptionalDecision({
    organizationId: org.id,
    instanceId: wfSkip.wfInst.id,
    workflowVersionId: wfSkip.wfVer.id,
    stageId: wfSkip.stage.id,
    cycleNumber: 1,
    startedById: requester.id,
    requestSnapshot: { purpose: "Optional stage skipped test", estimatedLiters: "35" },
    decision: {
      approverId: approver.id,
      matchedRoleId: approverRole.id,
      approverNameSnapshot: "Alice Approver",
      matchedRoleNameSnapshot: approverRole.name,
    },
  });

  const skipCert = await prisma.$transaction((tx) =>
    issueApprovalCertificateInTx({
      tx,
      organizationId: org.id,
      domain: "FUEL_REQUEST",
      requestId: fuelSkip.id,
      workflowInstanceId: wfSkip.wfInst.id,
      cycleNumber: 1,
      issuedById: approver.id,
      approvalMode: "OPTIONAL_STAGE_SKIPPED",
      issuedAt: new Date("2026-12-30T13:15:00.000Z"),
      issuerNote: `Optional stage skipped by ${skipper.firstName} ${skipper.lastName}`,
    }),
  );

  assert.equal(skipCert.approvalMode, "OPTIONAL_STAGE_SKIPPED");
  assert.equal(skipCert.issuedById, approver.id);
  const parsedSkip = parseApprovalCertificateSnapshot(skipCert.certificateSnapshot);
  assert.ok(parsedSkip.snapshot);
  assert.equal(parsedSkip.snapshot.issuedBy.name, "Alice Approver");
  assert.equal(
    parsedSkip.snapshot.issuedBy.note,
    `Optional stage skipped by ${skipper.firstName} ${skipper.lastName}`,
  );

  // Scenario 10: Domain/target CHECK constraint rejects invalid combinations
  const fakeMaint = await prisma.maintenanceRequest.create({
    data: {
      organizationId: org.id,
      vehicleId: vehicle.id,
      title: "Constraint check fixture",
      description: "Used to test CHECK constraints",
      maintenanceType: "CORRECTIVE",
      urgency: "LOW",
      estimatedCost: new Prisma.Decimal("500"),
      requestedDate: new Date(),
      status: "APPROVED",
      lifecycleStage: "READY_FOR_EXECUTION",
      requestedById: requester.id,
    },
  });
  const wfBad = await createWorkflowFixture({
    organizationId: org.id,
    workflowType: "FUEL_REQUEST",
    entityType: "FUEL_REQUEST",
    entityId: randomUUID(),
    requesterId: requester.id,
    reuse: { wf: wfAuto.wf, wfVer: wfAuto.wfVer, stage: wfAuto.stage },
  });
  const badCycle = await createCycleWithOptionalDecision({
    organizationId: org.id,
    instanceId: wfBad.wfInst.id,
    workflowVersionId: wfBad.wfVer.id,
    stageId: wfBad.stage.id,
    cycleNumber: 1,
    startedById: requester.id,
    requestSnapshot: {},
  });

  // Both fuel_request_id and maintenance_request_id populated -> must fail CHECK
  await assert.rejects(
    () =>
      prisma.$executeRawUnsafe(
        `INSERT INTO approval_certificates (
          id, organization_id, domain, fuel_request_id, maintenance_request_id,
          workflow_instance_id, workflow_cycle_id, cycle_number, version_number,
          certificate_number, approval_mode, certificate_snapshot, issued_by_id
        ) VALUES (
          $1::uuid, $2::uuid, 'FUEL_REQUEST'::"ApprovalCertificateDomain",
          $3::uuid, $4::uuid, $5::uuid, $6::uuid, 1, 1,
          $7, 'AUTO_APPROVED'::"ApprovalCertificateMode", '{}'::jsonb, NULL
        )`,
        randomUUID(),
        org.id,
        fuelAuto.id,
        fakeMaint.id,
        wfBad.wfInst.id,
        badCycle.id,
        `ACF-BAD-BOTH-${Date.now()}`,
      ),
    /approval_certs_domain_target_chk|check constraint/i,
  );

  // FUEL_REQUEST domain with maintenance_request_id instead of fuel_request_id -> must fail CHECK
  await assert.rejects(
    () =>
      prisma.$executeRawUnsafe(
        `INSERT INTO approval_certificates (
          id, organization_id, domain, fuel_request_id, maintenance_request_id,
          workflow_instance_id, workflow_cycle_id, cycle_number, version_number,
          certificate_number, approval_mode, certificate_snapshot, issued_by_id
        ) VALUES (
          $1::uuid, $2::uuid, 'FUEL_REQUEST'::"ApprovalCertificateDomain",
          NULL, $3::uuid, $4::uuid, $5::uuid, 1, 1,
          $6, 'AUTO_APPROVED'::"ApprovalCertificateMode", '{}'::jsonb, NULL
        )`,
        randomUUID(),
        org.id,
        fakeMaint.id,
        wfBad.wfInst.id,
        badCycle.id,
        `ACF-BAD-MISMATCH-${Date.now()}`,
      ),
    /approval_certs_domain_target_chk|check constraint/i,
  );

  // Scenario 11: HUMAN_APPROVAL with NULL issued_by_id -> must fail approval_certs_human_issuer_chk
  await assert.rejects(
    () =>
      prisma.$executeRawUnsafe(
        `INSERT INTO approval_certificates (
          id, organization_id, domain, fuel_request_id, maintenance_request_id,
          workflow_instance_id, workflow_cycle_id, cycle_number, version_number,
          certificate_number, approval_mode, certificate_snapshot, issued_by_id
        ) VALUES (
          $1::uuid, $2::uuid, 'FUEL_REQUEST'::"ApprovalCertificateDomain",
          $3::uuid, NULL, $4::uuid, $5::uuid, 1, 1,
          $6, 'HUMAN_APPROVAL'::"ApprovalCertificateMode", '{}'::jsonb, NULL
        )`,
        randomUUID(),
        org.id,
        fuelAuto.id,
        wfBad.wfInst.id,
        badCycle.id,
        `ACF-BAD-NULL-ISSUER-${Date.now()}`,
      ),
    /approval_certs_human_issuer_chk|check constraint/i,
  );
});
