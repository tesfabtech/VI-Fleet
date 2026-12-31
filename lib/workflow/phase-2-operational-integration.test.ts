import assert from "node:assert/strict";
import test from "node:test";
import { prisma } from "@/lib/prisma";
import {
  addStageToDraft,
  createWorkflowDraft,
  notifyOperationalWorkflowApproved,
  notifyStageEntered,
  notifyWorkflowRejected,
  publishWorkflowVersion,
  recordApprovalDecision,
  resolveDedicatedCategoryWorkflow,
  resolveWorkflowForTransportationRequestSubmission,
  startWorkflowInstance,
} from "./index";
import { WorkflowValidationError } from "./errors";
import {
  resubmitCorrectiveMaintenanceRequestInTx,
  startCorrectiveMaintenanceWorkflowInTx,
} from "@/lib/maintenance/request-service";
import { resubmitFuelRequestInTx } from "@/lib/fuel/request-service";
import { skipOptionalStage } from "./engine";
import {
  ConflictError,
  ForbiddenError,
  NotFoundError,
  ValidationError,
} from "@/lib/driver-trip/types";

function uniqueSuffix() {
  return `${Date.now()}-${Math.floor(Math.random() * 100000)}`;
}

async function createTestOrg(label: string) {
  const s = uniqueSuffix();
  const org = await prisma.organization.create({
    data: {
      name: `${label} ${s}`,
      code: `P2-${s}`.slice(0, 20),
      status: "ACTIVE",
    },
  });
  await prisma.$executeRawUnsafe(
    `SELECT provision_organization_built_in_roles('${org.id}'::uuid);`,
  );
  return org;
}

async function createTestDept(organizationId: string, name = "Ops") {
  return prisma.department.create({
    data: {
      organizationId,
      name: `${name}-${uniqueSuffix()}`,
      status: "ACTIVE",
    },
  });
}

async function createTestUser(params: {
  organizationId: string;
  departmentId?: string | null;
  roleSlug?: "org-admin" | "transport-manager" | "department-user";
}) {
  const s = uniqueSuffix();
  const legacyRoleMap = {
    "org-admin": "ORGANIZATION_ADMINISTRATOR",
    "transport-manager": "TRANSPORT_MANAGER",
    "department-user": "DEPARTMENT_USER",
  } as const;
  const slug = params.roleSlug ?? "org-admin";
  const user = await prisma.user.create({
    data: {
      organizationId: params.organizationId,
      departmentId: slug === "department-user" ? (params.departmentId ?? null) : null,
      firstName: "Test",
      lastName: "User",
      email: `p2-${s}@example.com`,
      passwordHash: "hashed-pw",
      role: legacyRoleMap[slug],
      status: "ACTIVE",
    },
  });

  const role = await prisma.organizationRole.findFirst({
    where: { organizationId: params.organizationId, slug },
  });
  if (role) {
    await prisma.userRoleAssignment.create({
      data: {
        organizationId: params.organizationId,
        userId: user.id,
        roleId: role.id,
        departmentId: slug === "department-user" ? (params.departmentId ?? null) : null,
        status: "ACTIVE",
      },
    });
  }

  return user;
}

async function createTestApproverRole(organizationId: string, userIds: string[], label: string) {
  const slug = `p2-role-${uniqueSuffix()}`;
  const role = await prisma.organizationRole.create({
    data: {
      organizationId,
      name: `${label} ${slug.slice(-6)}`,
      slug,
      roleType: "CUSTOM",
      scopeAllowed: "ORGANIZATION_OR_DEPARTMENT",
      status: "ACTIVE",
    },
  });
  for (const userId of userIds) {
    await prisma.userRoleAssignment.create({
      data: {
        organizationId,
        userId,
        roleId: role.id,
        status: "ACTIVE",
      },
    });
  }
  return role;
}

async function createTestVehicle(organizationId: string) {
  return prisma.vehicle.create({
    data: {
      organizationId,
      registrationNumber: `REG-${uniqueSuffix()}`.slice(0, 20),
      make: "Toyota",
      model: "Hilux",
      year: 2024,
      fuelType: "DIESEL",
      powertrainType: "DIESEL",
    },
  });
}

async function publishCategoryWorkflow(params: {
  organizationId: string;
  adminId: string;
  category: "NORMAL" | "FUEL_REQUEST" | "MAINTENANCE_REQUEST";
  approverUserIds: string[];
}) {
  const role = await createTestApproverRole(
    params.organizationId,
    params.approverUserIds,
    `${params.category}Approver`,
  );
  const { workflow, version } = await createWorkflowDraft({
    organizationId: params.organizationId,
    category: params.category,
    workflowType: "TRANSPORTATION_REQUEST",
    createdById: params.adminId,
    restrictToInitiatingRoles: false,
    ...(params.category === "FUEL_REQUEST" ||
    params.category === "MAINTENANCE_REQUEST"
      ? { finalResponsibleRoleId: role.id }
      : {}),
  });
  await addStageToDraft({
    organizationId: params.organizationId,
    versionId: version.id,
    name: `${params.category} Stage 1`,
    stageOrder: 1,
    approvalPolicy: "ANY_ONE",
    approvers: [{ approverType: "ROLE", roleId: role.id }],
  });
  await publishWorkflowVersion({
    organizationId: params.organizationId,
    versionId: version.id,
    publishedById: params.adminId,
  });
  return { workflow, version, role };
}

test("P2-1: Mandatory routing rejects FUEL_REQUEST and MAINTENANCE_REQUEST without dedicated active workflow (never falls back to NORMAL)", async () => {
  const org = await createTestOrg("StrictRouting");
  const dept = await createTestDept(org.id);
  const admin = await createTestUser({ organizationId: org.id, roleSlug: "org-admin" });
  const approver = await createTestUser({ organizationId: org.id, roleSlug: "org-admin" });
  const requester = await createTestUser({
    organizationId: org.id,
    departmentId: dept.id,
    roleSlug: "department-user",
  });

  // Only NORMAL workflow is active.
  await publishCategoryWorkflow({
    organizationId: org.id,
    adminId: admin.id,
    category: "NORMAL",
    approverUserIds: [approver.id],
  });

  // Direct resolver rejects both dedicated categories.
  await assert.rejects(
    () =>
      resolveDedicatedCategoryWorkflow({
        organizationId: org.id,
        category: "FUEL_REQUEST",
      }),
    WorkflowValidationError,
  );
  await assert.rejects(
    () =>
      resolveDedicatedCategoryWorkflow({
        organizationId: org.id,
        category: "MAINTENANCE_REQUEST",
      }),
    WorkflowValidationError,
  );

  // Submission resolver also rejects dedicated categories instead of falling back.
  await assert.rejects(
    () =>
      resolveWorkflowForTransportationRequestSubmission({
        organizationId: org.id,
        rawCategory: "FUEL_REQUEST",
        userId: requester.id,
        departmentId: dept.id,
      }),
    WorkflowValidationError,
  );
  await assert.rejects(
    () =>
      resolveWorkflowForTransportationRequestSubmission({
        organizationId: org.id,
        rawCategory: "MAINTENANCE_REQUEST",
        userId: requester.id,
        departmentId: dept.id,
      }),
    WorkflowValidationError,
  );

  // Engine startWorkflowInstance also refuses to fall back to NORMAL.
  await assert.rejects(
    () =>
      startWorkflowInstance({
        organizationId: org.id,
        workflowType: "TRANSPORTATION_REQUEST",
        category: "FUEL_REQUEST",
        entityType: "FUEL_REQUEST",
        entityId: "00000000-0000-0000-0000-000000000001",
        requesterId: requester.id,
      }),
    WorkflowValidationError,
  );

  // Ordinary transportation category (EMERGENCY) still falls back to NORMAL as before.
  const emergencyResolved = await resolveWorkflowForTransportationRequestSubmission({
    organizationId: org.id,
    rawCategory: "EMERGENCY",
    userId: requester.id,
    departmentId: dept.id,
  });
  assert.equal(emergencyResolved.usedFallbackToNormal, true);
  assert.equal(emergencyResolved.category, "NORMAL");
});

test("P2-2: FUEL_REQUEST workflow creation, approval, rejection, and independent purchase lifecycle", async () => {
  const org = await createTestOrg("FuelWF");
  const admin = await createTestUser({ organizationId: org.id, roleSlug: "org-admin" });
  const approver = await createTestUser({ organizationId: org.id, roleSlug: "org-admin" });
  const requester = await createTestUser({ organizationId: org.id, roleSlug: "transport-manager" });
  const vehicle = await createTestVehicle(org.id);

  await publishCategoryWorkflow({
    organizationId: org.id,
    adminId: admin.id,
    category: "NORMAL",
    approverUserIds: [approver.id],
  });
  const { workflow } = await publishCategoryWorkflow({
    organizationId: org.id,
    adminId: admin.id,
    category: "FUEL_REQUEST",
    approverUserIds: [approver.id],
  });

  // 1) Approve flow
  const fuelReq1 = await prisma.$transaction(async (tx) => {
    const created = await tx.fuelRequest.create({
      data: {
        organizationId: org.id,
        vehicleId: vehicle.id,
        requestType: "DAILY_OPERATION",
        fuelType: "DIESEL",
        estimatedLiters: 40,
        estimatedTotalCost: 3200,
        purpose: "Daily patrol fuel",
        requestedDate: new Date(),
        status: "PENDING",
        requestedById: requester.id,
      },
    });
    const wf = await resolveDedicatedCategoryWorkflow({
      organizationId: org.id,
      category: "FUEL_REQUEST",
      tx,
    });
    const started = await startWorkflowInstance({
      organizationId: org.id,
      workflowType: "TRANSPORTATION_REQUEST",
      category: "FUEL_REQUEST",
      entityType: "FUEL_REQUEST",
      entityId: created.id,
      requesterId: requester.id,
      tx,
      resolvedWorkflow: wf,
    });
    assert.ok(started.stageInstance && started.firstStage);
    await notifyStageEntered({
      tx,
      organizationId: org.id,
      instanceId: started.instance.id,
      stageInstanceId: started.stageInstance.id,
      stageId: started.firstStage.id,
      stageName: started.firstStage.name,
      stageOrder: started.firstStage.stageOrder,
      cycleNumber: 1,
      requesterId: requester.id,
      departmentId: null,
      requestPurpose: created.purpose,
      requestEntityId: created.id,
      entityType: "FUEL_REQUEST",
    });
    // Repeat notification call to confirm idempotency
    await notifyStageEntered({
      tx,
      organizationId: org.id,
      instanceId: started.instance.id,
      stageInstanceId: started.stageInstance.id,
      stageId: started.firstStage.id,
      stageName: started.firstStage.name,
      stageOrder: started.firstStage.stageOrder,
      cycleNumber: 1,
      requesterId: requester.id,
      departmentId: null,
      requestPurpose: created.purpose,
      requestEntityId: created.id,
      entityType: "FUEL_REQUEST",
    });
    return { created, instance: started.instance };
  });

  assert.equal(fuelReq1.instance.workflowId, workflow.id);
  assert.equal(fuelReq1.instance.entityType, "FUEL_REQUEST");
  assert.equal(fuelReq1.instance.category, "FUEL_REQUEST");

  const enterAlerts = await prisma.alert.findMany({
    where: {
      organizationId: org.id,
      entityType: "FUEL_REQUEST",
      entityId: fuelReq1.created.id,
      recipientUserId: approver.id,
      alertType: "WORKFLOW_STAGE_ENTERED",
    },
  });
  assert.equal(enterAlerts.length, 1, "Stage-entered alert must be idempotent");

  // Approve through workflow engine and sync FuelRequest status
  await prisma.$transaction(async (tx) => {
    const decision = await recordApprovalDecision({
      organizationId: org.id,
      instanceId: fuelReq1.instance.id,
      approverId: approver.id,
      decisionType: "APPROVE",
      tx,
    });
    assert.equal(decision.outcome, "WORKFLOW_APPROVED");

    await tx.fuelRequest.update({
      where: { id: fuelReq1.created.id },
      data: {
        status: "APPROVED",
        approvedById: approver.id,
        approvedAt: new Date(),
        rejectionReason: null,
      },
    });
    await notifyOperationalWorkflowApproved({
      tx,
      organizationId: org.id,
      instanceId: fuelReq1.instance.id,
      cycleNumber: 1,
      actorName: "Approver",
      requesterId: requester.id,
      entityType: "FUEL_REQUEST",
      requestEntityId: fuelReq1.created.id,
      requestTitle: fuelReq1.created.purpose,
      actionUrl: `/transport/fuel/requests/${fuelReq1.created.id}`,
    });
  });

  const approvedFuel = await prisma.fuelRequest.findUniqueOrThrow({
    where: { id: fuelReq1.created.id },
  });
  assert.equal(approvedFuel.status, "APPROVED");
  assert.equal(approvedFuel.approvedById, approver.id);
  assert.equal(approvedFuel.purchaseActionAt, null, "Approval must not mark fuel as purchased");

  // 2) Reject flow
  const fuelReq2 = await prisma.$transaction(async (tx) => {
    const created = await tx.fuelRequest.create({
      data: {
        organizationId: org.id,
        vehicleId: vehicle.id,
        requestType: "DAILY_OPERATION",
        fuelType: "DIESEL",
        estimatedLiters: 25,
        estimatedTotalCost: 2000,
        purpose: "Unbudgeted fuel request",
        requestedDate: new Date(),
        status: "PENDING",
        requestedById: requester.id,
      },
    });
    const wf = await resolveDedicatedCategoryWorkflow({
      organizationId: org.id,
      category: "FUEL_REQUEST",
      tx,
    });
    const started = await startWorkflowInstance({
      organizationId: org.id,
      workflowType: "TRANSPORTATION_REQUEST",
      category: "FUEL_REQUEST",
      entityType: "FUEL_REQUEST",
      entityId: created.id,
      requesterId: requester.id,
      tx,
      resolvedWorkflow: wf,
    });
    return { created, instance: started.instance };
  });

  await prisma.$transaction(async (tx) => {
    const decision = await recordApprovalDecision({
      organizationId: org.id,
      instanceId: fuelReq2.instance.id,
      approverId: approver.id,
      decisionType: "REJECT",
      comment: "Exceeds monthly fuel allocation.",
      tx,
    });
    assert.equal(decision.outcome, "REJECTED");
    await tx.fuelRequest.update({
      where: { id: fuelReq2.created.id },
      data: {
        status: "REJECTED",
        approvedById: approver.id,
        approvedAt: new Date(),
        rejectionReason: "Exceeds monthly fuel allocation.",
      },
    });
    await notifyWorkflowRejected({
      tx,
      organizationId: org.id,
      instanceId: fuelReq2.instance.id,
      stageInstanceId: decision.stageInstance.id,
      stageName: decision.stage.name,
      cycleNumber: 1,
      actorId: approver.id,
      actorName: "Approver",
      requesterId: requester.id,
      requestPurpose: fuelReq2.created.purpose,
      requestEntityId: fuelReq2.created.id,
      reason: "Exceeds monthly fuel allocation.",
      entityType: "FUEL_REQUEST",
      requesterActionUrl: `/transport/fuel/requests/${fuelReq2.created.id}`,
    });
  });

  const rejectedFuel = await prisma.fuelRequest.findUniqueOrThrow({
    where: { id: fuelReq2.created.id },
  });
  assert.equal(rejectedFuel.status, "REJECTED");
  assert.equal(rejectedFuel.rejectionReason, "Exceeds monthly fuel allocation.");
});

test("P2-3: Corrective maintenance workflow rolls back atomically when workflow missing, integrates when active, and leaves preventive untouched", async () => {
  const org = await createTestOrg("MaintWF");
  const admin = await createTestUser({ organizationId: org.id, roleSlug: "org-admin" });
  const approver = await createTestUser({ organizationId: org.id, roleSlug: "org-admin" });
  const requester = await createTestUser({ organizationId: org.id, roleSlug: "transport-manager" });
  const vehicle = await createTestVehicle(org.id);

  // Missing workflow -> atomic rollback (no orphan MaintenanceRequest)
  let failedReqId: string | null = null;
  await assert.rejects(
    async () => {
      await prisma.$transaction(async (tx) => {
        const created = await tx.maintenanceRequest.create({
          data: {
            organizationId: org.id,
            vehicleId: vehicle.id,
            maintenanceType: "CORRECTIVE",
            title: "Broken alternator",
            requestedDate: new Date(),
            status: "PENDING",
            requestedById: requester.id,
          },
        });
        failedReqId = created.id;
        await startCorrectiveMaintenanceWorkflowInTx({
          tx,
          organizationId: org.id,
          requesterId: requester.id,
          requestId: created.id,
          title: created.title,
          vehicleId: vehicle.id,
          vehicleRegistration: vehicle.registrationNumber,
          requestedDate: created.requestedDate,
        });
      });
    },
    WorkflowValidationError,
  );
  assert.ok(failedReqId);
  const rolledBack = await prisma.maintenanceRequest.findUnique({
    where: { id: failedReqId },
  });
  assert.equal(rolledBack, null, "Transaction rollback must leave no partial maintenance request");

  // Publish mandatory NORMAL first, then dedicated MAINTENANCE_REQUEST workflow
  await publishCategoryWorkflow({
    organizationId: org.id,
    adminId: admin.id,
    category: "NORMAL",
    approverUserIds: [approver.id],
  });
  await publishCategoryWorkflow({
    organizationId: org.id,
    adminId: admin.id,
    category: "MAINTENANCE_REQUEST",
    approverUserIds: [approver.id],
  });

  // Corrective request starts workflow and approves cleanly
  const maint = await prisma.$transaction(async (tx) => {
    const created = await tx.maintenanceRequest.create({
      data: {
        organizationId: org.id,
        vehicleId: vehicle.id,
        maintenanceType: "CORRECTIVE",
        title: "Brake pad replacement",
        urgency: "HIGH",
        requestedDate: new Date(),
        status: "PENDING",
        requestedById: requester.id,
      },
    });
    const wfResult = await startCorrectiveMaintenanceWorkflowInTx({
      tx,
      organizationId: org.id,
      requesterId: requester.id,
      requestId: created.id,
      title: created.title,
      vehicleId: vehicle.id,
      vehicleRegistration: vehicle.registrationNumber,
      urgency: "HIGH",
      requestedDate: created.requestedDate,
    });
    return { created, wfInstance: wfResult.workflowInstance };
  });

  assert.equal(maint.wfInstance.entityType, "MAINTENANCE_REQUEST");
  assert.equal(maint.wfInstance.category, "MAINTENANCE_REQUEST");

  // Cross-org isolation check
  const otherOrg = await createTestOrg("OtherOrg");
  const crossOrgLookup = await prisma.approvalWorkflowInstance.findFirst({
    where: { id: maint.wfInstance.id, organizationId: otherOrg.id },
  });
  assert.equal(crossOrgLookup, null, "Cross-organization lookup must return null");

  // Approve corrective request through workflow engine
  await prisma.$transaction(async (tx) => {
    const decision = await recordApprovalDecision({
      organizationId: org.id,
      instanceId: maint.wfInstance.id,
      approverId: approver.id,
      decisionType: "APPROVE",
      tx,
    });
    assert.equal(decision.outcome, "WORKFLOW_APPROVED");
    await tx.maintenanceRequest.update({
      where: { id: maint.created.id },
      data: {
        status: "APPROVED",
        approvedById: approver.id,
        approvedAt: new Date(),
      },
    });
  });
  const approvedMaint = await prisma.maintenanceRequest.findUniqueOrThrow({
    where: { id: maint.created.id },
  });
  assert.equal(approvedMaint.status, "APPROVED");

  // Preventive maintenance request does NOT enter MAINTENANCE_REQUEST workflow
  const preventive = await prisma.maintenanceRequest.create({
    data: {
      organizationId: org.id,
      vehicleId: vehicle.id,
      maintenanceType: "PREVENTIVE",
      title: "Scheduled oil change",
      requestedDate: new Date(),
      status: "PENDING",
      requestedById: requester.id,
    },
  });
  const preventiveWfCount = await prisma.approvalWorkflowInstance.count({
    where: {
      organizationId: org.id,
      entityType: "MAINTENANCE_REQUEST",
      entityId: preventive.id,
    },
  });
  assert.equal(preventiveWfCount, 0);
});

test("P2-4: All-stages-auto-skipped fuel request approves without fabricating a human approver", async () => {
  const org = await createTestOrg("FuelAutoSkip");
  const admin = await createTestUser({ organizationId: org.id, roleSlug: "org-admin" });
  const requester = await createTestUser({ organizationId: org.id, roleSlug: "transport-manager" });
  const vehicle = await createTestVehicle(org.id);

  // Only approver on the dedicated workflow is the requester themselves.
  await publishCategoryWorkflow({
    organizationId: org.id,
    adminId: admin.id,
    category: "NORMAL",
    approverUserIds: [requester.id],
  });
  await publishCategoryWorkflow({
    organizationId: org.id,
    adminId: admin.id,
    category: "FUEL_REQUEST",
    approverUserIds: [requester.id],
  });

  const result = await prisma.$transaction(async (tx) => {
    const created = await tx.fuelRequest.create({
      data: {
        organizationId: org.id,
        vehicleId: vehicle.id,
        requestType: "DAILY_OPERATION",
        fuelType: "DIESEL",
        estimatedLiters: 15,
        estimatedTotalCost: 1200,
        purpose: "Emergency fuel self-skip test",
        requestedDate: new Date(),
        status: "PENDING",
        requestedById: requester.id,
      },
    });
    const wf = await resolveDedicatedCategoryWorkflow({
      organizationId: org.id,
      category: "FUEL_REQUEST",
      tx,
    });
    const started = await startWorkflowInstance({
      organizationId: org.id,
      workflowType: "TRANSPORTATION_REQUEST",
      category: "FUEL_REQUEST",
      entityType: "FUEL_REQUEST",
      entityId: created.id,
      requesterId: requester.id,
      tx,
      resolvedWorkflow: wf,
    });
    assert.equal(started.outcome, "WORKFLOW_APPROVED");
    assert.equal(started.stageInstance, null);
    const updated = await tx.fuelRequest.update({
      where: { id: created.id },
      data: {
        status: "APPROVED",
        approvedById: null,
        approvedAt: started.instance.completedAt ?? new Date(),
      },
    });
    return { updated, instance: started.instance };
  });

  assert.equal(result.updated.status, "APPROVED");
  assert.equal(result.updated.approvedById, null, "Must not record requester as human approver");
  assert.equal(result.updated.purchaseActionAt, null);
  const decisionCount = await prisma.approvalDecision.count({
    where: { instanceId: result.instance.id },
  });
  assert.equal(decisionCount, 0);
});

test("P2-5: Fuel CHANGES_REQUESTED syncs status, requester edits & resubmits on same instance/version, preserves Cycle 1 history, and blocks unauthorized/invalid resubmission", async () => {
  const org = await createTestOrg("FuelResubmit");
  const admin = await createTestUser({ organizationId: org.id, roleSlug: "org-admin" });
  const approver = await createTestUser({ organizationId: org.id, roleSlug: "org-admin" });
  const requester = await createTestUser({ organizationId: org.id, roleSlug: "transport-manager" });
  const stranger = await createTestUser({ organizationId: org.id, roleSlug: "transport-manager" });
  const vehicle = await createTestVehicle(org.id);

  await publishCategoryWorkflow({
    organizationId: org.id,
    adminId: admin.id,
    category: "NORMAL",
    approverUserIds: [approver.id],
  });
  const { workflow } = await publishCategoryWorkflow({
    organizationId: org.id,
    adminId: admin.id,
    category: "FUEL_REQUEST",
    approverUserIds: [approver.id],
  });

  const { created, wfInstance } = await prisma.$transaction(async (tx) => {
    const req = await tx.fuelRequest.create({
      data: {
        organizationId: org.id,
        vehicleId: vehicle.id,
        requestType: "DAILY_OPERATION",
        fuelType: "DIESEL",
        estimatedLiters: 30,
        estimatedTotalCost: 2400,
        purpose: "Original fuel request",
        requestedDate: new Date(),
        status: "PENDING",
        requestedById: requester.id,
      },
    });
    const wf = await resolveDedicatedCategoryWorkflow({
      organizationId: org.id,
      category: "FUEL_REQUEST",
      tx,
    });
    const started = await startWorkflowInstance({
      organizationId: org.id,
      workflowType: "TRANSPORTATION_REQUEST",
      category: "FUEL_REQUEST",
      entityType: "FUEL_REQUEST",
      entityId: req.id,
      requesterId: requester.id,
      tx,
      resolvedWorkflow: wf,
    });
    return { created: req, wfInstance: started.instance };
  });

  // Approver requests changes
  await prisma.$transaction(async (tx) => {
    const decision = await recordApprovalDecision({
      organizationId: org.id,
      instanceId: wfInstance.id,
      approverId: approver.id,
      decisionType: "REQUEST_CHANGES",
      comment: "Please clarify liters needed.",
      tx,
    });
    assert.equal(decision.outcome, "CHANGES_REQUESTED");
    await tx.fuelRequest.update({
      where: { id: created.id },
      data: { status: "CHANGES_REQUESTED" },
    });
  });

  const afterChanges = await prisma.fuelRequest.findUniqueOrThrow({
    where: { id: created.id },
  });
  assert.equal(afterChanges.status, "CHANGES_REQUESTED");

  // Unauthorized stranger cannot resubmit
  await assert.rejects(
    () =>
      prisma.$transaction((tx) =>
        resubmitFuelRequestInTx({
          tx,
          organizationId: org.id,
          actor: { userId: stranger.id, actorLabel: "Stranger" },
          input: { requestId: created.id, estimatedLiters: 20 },
        }),
      ),
    ForbiddenError,
  );

  // Requester resubmits with updated quantity and purpose
  const resub = await prisma.$transaction((tx) =>
    resubmitFuelRequestInTx({
      tx,
      organizationId: org.id,
      actor: { userId: requester.id, actorLabel: "Requester" },
      input: {
        requestId: created.id,
        purpose: "Updated fuel request",
        estimatedLiters: 20,
        estimatedTotalCost: 1600,
        comment: "Reduced to 20 liters.",
      },
    }),
  );

  assert.equal(resub.request.status, "PENDING");
  assert.equal(resub.request.purpose, "Updated fuel request");
  assert.equal(resub.workflowInstance.id, wfInstance.id, "Must reuse same workflow instance");
  assert.equal(resub.workflowInstance.workflowId, workflow.id);
  assert.equal(
    resub.workflowInstance.workflowVersionId,
    wfInstance.workflowVersionId,
    "Must stay pinned to original published version",
  );
  assert.equal(resub.cycle.cycleNumber, 2);

  // Only one workflow instance exists for this request
  const instanceCount = await prisma.approvalWorkflowInstance.count({
    where: { organizationId: org.id, entityType: "FUEL_REQUEST", entityId: created.id },
  });
  assert.equal(instanceCount, 1);

  // Cycle 1 decision history is preserved intact
  const cycle1Decisions = await prisma.approvalDecision.findMany({
    where: { instanceId: wfInstance.id, cycleNumber: 1 },
  });
  assert.equal(cycle1Decisions.length, 1);
  assert.equal(cycle1Decisions[0].decisionType, "REQUEST_CHANGES");

  // Approve Cycle 2
  await prisma.$transaction(async (tx) => {
    const decision = await recordApprovalDecision({
      organizationId: org.id,
      instanceId: wfInstance.id,
      approverId: approver.id,
      decisionType: "APPROVE",
      tx,
    });
    assert.equal(decision.outcome, "WORKFLOW_APPROVED");
    await tx.fuelRequest.update({
      where: { id: created.id },
      data: { status: "APPROVED", approvedById: approver.id, approvedAt: new Date() },
    });
  });

  // Cannot resubmit after approval
  await assert.rejects(
    () =>
      prisma.$transaction((tx) =>
        resubmitFuelRequestInTx({
          tx,
          organizationId: org.id,
          actor: { userId: requester.id, actorLabel: "Requester" },
          input: { requestId: created.id, purpose: "Should fail" },
        }),
      ),
    ConflictError,
  );
});

test("P2-6: Corrective maintenance CHANGES_REQUESTED, edit & resubmit reuses instance/version, preserves Cycle 1, and auto-skips requester stage", async () => {
  const org = await createTestOrg("MaintResubmit");
  const admin = await createTestUser({ organizationId: org.id, roleSlug: "org-admin" });
  const requester = await createTestUser({ organizationId: org.id, roleSlug: "transport-manager" });
  const approver2 = await createTestUser({ organizationId: org.id, roleSlug: "org-admin" });
  const vehicle = await createTestVehicle(org.id);

  await publishCategoryWorkflow({
    organizationId: org.id,
    adminId: admin.id,
    category: "NORMAL",
    approverUserIds: [approver2.id],
  });

  // 2-stage MAINTENANCE_REQUEST workflow: Stage 1 has requester (auto-skipped), Stage 2 has approver2
  const role1 = await createTestApproverRole(org.id, [requester.id], "MaintS1Req");
  const role2 = await createTestApproverRole(org.id, [approver2.id], "MaintS2App");
  const { version } = await createWorkflowDraft({
    organizationId: org.id,
    category: "MAINTENANCE_REQUEST",
    workflowType: "TRANSPORTATION_REQUEST",
    createdById: admin.id,
    restrictToInitiatingRoles: false,
  });
  const s1 = await addStageToDraft({
    organizationId: org.id,
    versionId: version.id,
    name: "Stage 1 Requester Role",
    stageOrder: 1,
    approvers: [{ approverType: "ROLE", roleId: role1.id }],
  });
  const s2 = await addStageToDraft({
    organizationId: org.id,
    versionId: version.id,
    name: "Stage 2 Reviewer",
    stageOrder: 2,
    approvers: [{ approverType: "ROLE", roleId: role2.id }],
  });
  await publishWorkflowVersion({
    organizationId: org.id,
    versionId: version.id,
    publishedById: admin.id,
  });

  const { created, wfInstance } = await prisma.$transaction(async (tx) => {
    const req = await tx.maintenanceRequest.create({
      data: {
        organizationId: org.id,
        vehicleId: vehicle.id,
        maintenanceType: "CORRECTIVE",
        title: "Suspension noise",
        urgency: "MEDIUM",
        requestedDate: new Date(),
        status: "PENDING",
        requestedById: requester.id,
      },
    });
    const wfResult = await startCorrectiveMaintenanceWorkflowInTx({
      tx,
      organizationId: org.id,
      requesterId: requester.id,
      requestId: req.id,
      title: req.title,
      vehicleId: vehicle.id,
      vehicleRegistration: vehicle.registrationNumber,
      urgency: "MEDIUM",
      requestedDate: req.requestedDate,
    });
    return { created: req, wfInstance: wfResult.workflowInstance };
  });

  // Approver2 requests changes on Stage 2
  await prisma.$transaction(async (tx) => {
    const decision = await recordApprovalDecision({
      organizationId: org.id,
      instanceId: wfInstance.id,
      approverId: approver2.id,
      decisionType: "REQUEST_CHANGES",
      comment: "Add urgency details.",
      tx,
    });
    assert.equal(decision.outcome, "CHANGES_REQUESTED");
    await tx.maintenanceRequest.update({
      where: { id: created.id },
      data: { status: "CHANGES_REQUESTED" },
    });
  });

  // Requester resubmits -> Cycle 2 auto-skips Stage 1 and activates Stage 2
  const resub = await prisma.$transaction((tx) =>
    resubmitCorrectiveMaintenanceRequestInTx({
      tx,
      organizationId: org.id,
      requesterId: requester.id,
      input: {
        requestId: created.id,
        title: "Front suspension replacement",
        urgency: "HIGH",
        comment: "Updated urgency and title.",
      },
    }),
  );

  assert.equal(resub.request.status, "PENDING");
  assert.equal(resub.request.title, "Front suspension replacement");
  assert.equal(resub.workflowInstance.id, wfInstance.id);
  assert.equal(resub.workflowInstance.workflowVersionId, wfInstance.workflowVersionId);
  assert.equal(resub.cycle.cycleNumber, 2);
  assert.equal(resub.workflowInstance.currentStageId, s2.id);

  // Verify Cycle 2 Stage 1 was automatically skipped (no fake human decision)
  const c2s1 = await prisma.approvalStageInstance.findFirst({
    where: { instanceId: wfInstance.id, cycleNumber: 2, stageId: s1.id },
    include: { decisions: true },
  });
  assert.equal(c2s1?.status, "SKIPPED");
  assert.equal(c2s1?.decisions.length, 0);

  // Verify Cycle 1 decision history preserved
  const c1Decisions = await prisma.approvalDecision.findMany({
    where: { instanceId: wfInstance.id, cycleNumber: 1 },
  });
  assert.equal(c1Decisions.length, 1);
  assert.equal(c1Decisions[0].decisionType, "REQUEST_CHANGES");
});

test("P2-7: Optional-stage skip completion preserves null human-approver attribution when no APPROVE decision exists", async () => {
  const org = await createTestOrg("OptSkipAttribution");
  const admin = await createTestUser({ organizationId: org.id, roleSlug: "org-admin" });
  const skipper = await createTestUser({ organizationId: org.id, roleSlug: "org-admin" });
  const requester = await createTestUser({ organizationId: org.id, roleSlug: "transport-manager" });
  const vehicle = await createTestVehicle(org.id);

  await publishCategoryWorkflow({
    organizationId: org.id,
    adminId: admin.id,
    category: "NORMAL",
    approverUserIds: [skipper.id],
  });

  const role = await createTestApproverRole(org.id, [skipper.id], "OptSkipRole");
  const { version } = await createWorkflowDraft({
    organizationId: org.id,
    category: "FUEL_REQUEST",
    workflowType: "TRANSPORTATION_REQUEST",
    createdById: admin.id,
    restrictToInitiatingRoles: false,
  });
  await addStageToDraft({
    organizationId: org.id,
    versionId: version.id,
    name: "Optional Review",
    stageOrder: 1,
    isOptional: true,
    approvers: [{ approverType: "ROLE", roleId: role.id }],
  });
  await publishWorkflowVersion({
    organizationId: org.id,
    versionId: version.id,
    publishedById: admin.id,
  });

  const { created, wfInstance } = await prisma.$transaction(async (tx) => {
    const req = await tx.fuelRequest.create({
      data: {
        organizationId: org.id,
        vehicleId: vehicle.id,
        requestType: "DAILY_OPERATION",
        fuelType: "DIESEL",
        estimatedLiters: 10,
        estimatedTotalCost: 800,
        purpose: "Optional skip test",
        requestedDate: new Date(),
        status: "PENDING",
        requestedById: requester.id,
      },
    });
    const wf = await resolveDedicatedCategoryWorkflow({
      organizationId: org.id,
      category: "FUEL_REQUEST",
      tx,
    });
    const started = await startWorkflowInstance({
      organizationId: org.id,
      workflowType: "TRANSPORTATION_REQUEST",
      category: "FUEL_REQUEST",
      entityType: "FUEL_REQUEST",
      entityId: req.id,
      requesterId: requester.id,
      tx,
      resolvedWorkflow: wf,
    });
    return { created: req, wfInstance: started.instance };
  });

  const lastApprove = await prisma.$transaction(async (tx) => {
    const skipRes = await skipOptionalStage({
      organizationId: org.id,
      instanceId: wfInstance.id,
      actorId: skipper.id,
      reason: "Waived for low value request.",
      tx,
    });
    assert.equal(skipRes.outcome, "WORKFLOW_APPROVED");
    const last = await tx.approvalDecision.findFirst({
      where: {
        organizationId: org.id,
        instanceId: wfInstance.id,
        cycleNumber: 1,
        decisionType: "APPROVE",
      },
      orderBy: { decidedAt: "desc" },
      select: { approverId: true },
    });
    await tx.fuelRequest.update({
      where: { id: created.id },
      data: {
        status: "APPROVED",
        approvedById: last?.approverId ?? null,
        approvedAt: new Date(),
      },
    });
    return last;
  });

  assert.equal(lastApprove, null);
  const updatedFuel = await prisma.fuelRequest.findUniqueOrThrow({ where: { id: created.id } });
  assert.equal(updatedFuel.status, "APPROVED");
  assert.equal(updatedFuel.approvedById, null, "Optional-stage skipper must not be recorded as human approver");
});

test("P2-8: Fuel resubmission rejects cross-org access, purchase-recorded requests, and rolls back on failure", async () => {
  const org = await createTestOrg("FuelResubGuards");
  const otherOrg = await createTestOrg("FuelResubOtherOrg");
  const admin = await createTestUser({ organizationId: org.id, roleSlug: "org-admin" });
  const approver = await createTestUser({ organizationId: org.id, roleSlug: "org-admin" });
  const requester = await createTestUser({ organizationId: org.id, roleSlug: "transport-manager" });
  const vehicle = await createTestVehicle(org.id);

  await publishCategoryWorkflow({
    organizationId: org.id,
    adminId: admin.id,
    category: "NORMAL",
    approverUserIds: [approver.id],
  });
  await publishCategoryWorkflow({
    organizationId: org.id,
    adminId: admin.id,
    category: "FUEL_REQUEST",
    approverUserIds: [approver.id],
  });

  const { created, wfInstance } = await prisma.$transaction(async (tx) => {
    const req = await tx.fuelRequest.create({
      data: {
        organizationId: org.id,
        vehicleId: vehicle.id,
        requestType: "DAILY_OPERATION",
        fuelType: "DIESEL",
        estimatedLiters: 40,
        estimatedTotalCost: 3200,
        purpose: "Guard test original purpose",
        requestedDate: new Date(),
        status: "PENDING",
        requestedById: requester.id,
      },
    });
    const wf = await resolveDedicatedCategoryWorkflow({
      organizationId: org.id,
      category: "FUEL_REQUEST",
      tx,
    });
    const started = await startWorkflowInstance({
      organizationId: org.id,
      workflowType: "TRANSPORTATION_REQUEST",
      category: "FUEL_REQUEST",
      entityType: "FUEL_REQUEST",
      entityId: req.id,
      requesterId: requester.id,
      tx,
      resolvedWorkflow: wf,
    });
    return { created: req, wfInstance: started.instance };
  });

  // Put into CHANGES_REQUESTED
  await prisma.$transaction(async (tx) => {
    await recordApprovalDecision({
      organizationId: org.id,
      instanceId: wfInstance.id,
      approverId: approver.id,
      decisionType: "REQUEST_CHANGES",
      comment: "Need justification.",
      tx,
    });
    await tx.fuelRequest.update({
      where: { id: created.id },
      data: { status: "CHANGES_REQUESTED" },
    });
  });

  // Cross-org resubmission rejected
  await assert.rejects(
    () =>
      prisma.$transaction((tx) =>
        resubmitFuelRequestInTx({
          tx,
          organizationId: otherOrg.id,
          actor: { userId: requester.id, actorLabel: "Requester" },
          input: { requestId: created.id, purpose: "Cross-org hijack" },
        }),
      ),
    NotFoundError,
  );

  // Purchase-recorded request cannot be resubmitted
  await prisma.fuelRequest.update({
    where: { id: created.id },
    data: { purchaseActionAt: new Date() },
  });
  await assert.rejects(
    () =>
      prisma.$transaction((tx) =>
        resubmitFuelRequestInTx({
          tx,
          organizationId: org.id,
          actor: { userId: requester.id, actorLabel: "Requester" },
          input: { requestId: created.id, purpose: "After purchase" },
        }),
      ),
    ConflictError,
  );

  // Verify original fields stayed intact after failed attempts
  const intact = await prisma.fuelRequest.findUniqueOrThrow({ where: { id: created.id } });
  assert.equal(intact.purpose, "Guard test original purpose");
  assert.equal(intact.status, "CHANGES_REQUESTED");
});

test("P2-9: Fuel resubmission with Phase 1 all-stage auto-skip approves without fake human approver", async () => {
  const org = await createTestOrg("FuelResubAutoSkip");
  const admin = await createTestUser({ organizationId: org.id, roleSlug: "org-admin" });
  const requester = await createTestUser({ organizationId: org.id, roleSlug: "transport-manager" });
  const approver2 = await createTestUser({ organizationId: org.id, roleSlug: "org-admin" });
  const vehicle = await createTestVehicle(org.id);

  await publishCategoryWorkflow({
    organizationId: org.id,
    adminId: admin.id,
    category: "NORMAL",
    approverUserIds: [approver2.id],
  });

  // 2-stage FUEL_REQUEST workflow: Stage 1 has requester, Stage 2 has approver2
  const role1 = await createTestApproverRole(org.id, [requester.id], "FuelS1Req");
  const role2 = await createTestApproverRole(org.id, [approver2.id], "FuelS2App");
  const { version } = await createWorkflowDraft({
    organizationId: org.id,
    category: "FUEL_REQUEST",
    workflowType: "TRANSPORTATION_REQUEST",
    createdById: admin.id,
    restrictToInitiatingRoles: false,
  });
  const s1 = await addStageToDraft({
    organizationId: org.id,
    versionId: version.id,
    name: "Stage 1 Requester",
    stageOrder: 1,
    approvers: [{ approverType: "ROLE", roleId: role1.id }],
  });
  const s2 = await addStageToDraft({
    organizationId: org.id,
    versionId: version.id,
    name: "Stage 2 Finance",
    stageOrder: 2,
    approvers: [{ approverType: "ROLE", roleId: role2.id }],
  });
  await publishWorkflowVersion({
    organizationId: org.id,
    versionId: version.id,
    publishedById: admin.id,
  });

  const { created, wfInstance } = await prisma.$transaction(async (tx) => {
    const req = await tx.fuelRequest.create({
      data: {
        organizationId: org.id,
        vehicleId: vehicle.id,
        requestType: "DAILY_OPERATION",
        fuelType: "DIESEL",
        estimatedLiters: 20,
        estimatedTotalCost: 1600,
        purpose: "Resub auto-skip test",
        requestedDate: new Date(),
        status: "PENDING",
        requestedById: requester.id,
      },
    });
    const wf = await resolveDedicatedCategoryWorkflow({
      organizationId: org.id,
      category: "FUEL_REQUEST",
      tx,
    });
    const started = await startWorkflowInstance({
      organizationId: org.id,
      workflowType: "TRANSPORTATION_REQUEST",
      category: "FUEL_REQUEST",
      entityType: "FUEL_REQUEST",
      entityId: req.id,
      requesterId: requester.id,
      tx,
      resolvedWorkflow: wf,
    });
    return { created: req, wfInstance: started.instance };
  });

  // Approver2 requests changes on Stage 2
  await prisma.$transaction(async (tx) => {
    await recordApprovalDecision({
      organizationId: org.id,
      instanceId: wfInstance.id,
      approverId: approver2.id,
      decisionType: "REQUEST_CHANGES",
      comment: "Clarify destination.",
      tx,
    });
    await tx.fuelRequest.update({
      where: { id: created.id },
      data: { status: "CHANGES_REQUESTED" },
    });
  });

  // Requester resubmits -> Cycle 2 auto-skips Stage 1 and activates Stage 2
  const resub = await prisma.$transaction((tx) =>
    resubmitFuelRequestInTx({
      tx,
      organizationId: org.id,
      actor: { userId: requester.id, actorLabel: "Requester" },
      input: { requestId: created.id, purpose: "Updated destination fuel", estimatedLiters: 22 },
    }),
  );

  assert.equal(resub.request.status, "PENDING");
  assert.equal(resub.cycle.cycleNumber, 2);
  assert.equal(resub.workflowInstance.currentStageId, s2.id);

  const c2s1 = await prisma.approvalStageInstance.findFirst({
    where: { instanceId: wfInstance.id, cycleNumber: 2, stageId: s1.id },
    include: { decisions: true },
  });
  assert.equal(c2s1?.status, "SKIPPED");
  assert.equal(c2s1?.decisions.length, 0);
});

test("P2-10: Fuel resubmission validates invalid dates, negative total cost, and preserves calculationSnapshot", async () => {
  const org = await createTestOrg("FuelResubValidation");
  const admin = await createTestUser({ organizationId: org.id, roleSlug: "org-admin" });
  const approver = await createTestUser({ organizationId: org.id, roleSlug: "org-admin" });
  const requester = await createTestUser({ organizationId: org.id, roleSlug: "transport-manager" });
  const vehicle = await createTestVehicle(org.id);

  await publishCategoryWorkflow({
    organizationId: org.id,
    adminId: admin.id,
    category: "NORMAL",
    approverUserIds: [approver.id],
  });
  await publishCategoryWorkflow({
    organizationId: org.id,
    adminId: admin.id,
    category: "FUEL_REQUEST",
    approverUserIds: [approver.id],
  });

  const { created, wfInstance } = await prisma.$transaction(async (tx) => {
    const req = await tx.fuelRequest.create({
      data: {
        organizationId: org.id,
        vehicleId: vehicle.id,
        requestType: "DAILY_OPERATION",
        fuelType: "DIESEL",
        estimatedLiters: 20,
        estimatedTotalCost: 1600,
        calculationSnapshot: { source: "original-calc", note: "preserve-me" },
        purpose: "Validation test request",
        requestedDate: new Date(),
        status: "PENDING",
        requestedById: requester.id,
      },
    });
    const wf = await resolveDedicatedCategoryWorkflow({
      organizationId: org.id,
      category: "FUEL_REQUEST",
      tx,
    });
    const started = await startWorkflowInstance({
      organizationId: org.id,
      workflowType: "TRANSPORTATION_REQUEST",
      category: "FUEL_REQUEST",
      entityType: "FUEL_REQUEST",
      entityId: req.id,
      requesterId: requester.id,
      tx,
      resolvedWorkflow: wf,
    });
    return { created: req, wfInstance: started.instance };
  });

  await prisma.$transaction(async (tx) => {
    await recordApprovalDecision({
      organizationId: org.id,
      instanceId: wfInstance.id,
      approverId: approver.id,
      decisionType: "REQUEST_CHANGES",
      comment: "Fix values.",
      tx,
    });
    await tx.fuelRequest.update({
      where: { id: created.id },
      data: { status: "CHANGES_REQUESTED" },
    });
  });

  // Invalid requested date rejected
  await assert.rejects(
    () =>
      prisma.$transaction((tx) =>
        resubmitFuelRequestInTx({
          tx,
          organizationId: org.id,
          actor: { userId: requester.id, actorLabel: "Requester" },
          input: { requestId: created.id, requestedDate: "not-a-real-date" },
        }),
      ),
    ValidationError,
  );

  // Negative total cost rejected
  await assert.rejects(
    () =>
      prisma.$transaction((tx) =>
        resubmitFuelRequestInTx({
          tx,
          organizationId: org.id,
          actor: { userId: requester.id, actorLabel: "Requester" },
          input: { requestId: created.id, estimatedTotalCost: -50 },
        }),
      ),
    ValidationError,
  );

  // NaN / non-finite liters rejected
  await assert.rejects(
    () =>
      prisma.$transaction((tx) =>
        resubmitFuelRequestInTx({
          tx,
          organizationId: org.id,
          actor: { userId: requester.id, actorLabel: "Requester" },
          input: { requestId: created.id, estimatedLiters: "NaN" },
        }),
      ),
    ValidationError,
  );

  // Valid resubmit merges and preserves calculationSnapshot
  const ok = await prisma.$transaction((tx) =>
    resubmitFuelRequestInTx({
      tx,
      organizationId: org.id,
      actor: { userId: requester.id, actorLabel: "Requester" },
      input: { requestId: created.id, purpose: "Valid resubmitted purpose", estimatedLiters: 25, estimatedTotalCost: 2000 },
    }),
  );
  const snap = ok.request.calculationSnapshot as Record<string, unknown>;
  assert.equal(snap.source, "original-calc");
  assert.equal(snap.note, "preserve-me");
  assert.equal(snap.estimatedQuantity, "25");
});

test("P2-11: Corrective maintenance resubmission validates cost/odometer/date and stores full updated requestSnapshot", async () => {
  const org = await createTestOrg("MaintResubValidation");
  const admin = await createTestUser({ organizationId: org.id, roleSlug: "org-admin" });
  const requester = await createTestUser({ organizationId: org.id, roleSlug: "transport-manager" });
  const approver = await createTestUser({ organizationId: org.id, roleSlug: "org-admin" });
  const vehicle = await createTestVehicle(org.id);

  await publishCategoryWorkflow({
    organizationId: org.id,
    adminId: admin.id,
    category: "NORMAL",
    approverUserIds: [approver.id],
  });
  await publishCategoryWorkflow({
    organizationId: org.id,
    adminId: admin.id,
    category: "MAINTENANCE_REQUEST",
    approverUserIds: [approver.id],
  });

  const originalRequestedDate = new Date("2026-12-20T09:00:00.000Z");
  const { created, wfInstance } = await prisma.$transaction(async (tx) => {
    const req = await tx.maintenanceRequest.create({
      data: {
        organizationId: org.id,
        vehicleId: vehicle.id,
        maintenanceType: "CORRECTIVE",
        title: "Initial brake issue",
        description: "Initial description",
        issueCategory: "BRAKES",
        urgency: "MEDIUM",
        estimatedCost: 1500,
        odometer: 42000,
        requestedDate: originalRequestedDate,
        status: "PENDING",
        requestedById: requester.id,
      },
    });
    const wfResult = await startCorrectiveMaintenanceWorkflowInTx({
      tx,
      organizationId: org.id,
      requesterId: requester.id,
      requestId: req.id,
      title: req.title,
      vehicleId: vehicle.id,
      vehicleRegistration: vehicle.registrationNumber,
      issueCategory: req.issueCategory,
      urgency: req.urgency,
      estimatedCost: req.estimatedCost,
      requestedDate: req.requestedDate,
    });
    return { created: req, wfInstance: wfResult.workflowInstance };
  });

  await prisma.$transaction(async (tx) => {
    await recordApprovalDecision({
      organizationId: org.id,
      instanceId: wfInstance.id,
      approverId: approver.id,
      decisionType: "REQUEST_CHANGES",
      comment: "Provide updated cost and odometer.",
      tx,
    });
    await tx.maintenanceRequest.update({
      where: { id: created.id },
      data: { status: "CHANGES_REQUESTED" },
    });
  });

  // Negative & non-finite estimated cost rejected
  await assert.rejects(
    () =>
      prisma.$transaction((tx) =>
        resubmitCorrectiveMaintenanceRequestInTx({
          tx,
          organizationId: org.id,
          requesterId: requester.id,
          input: { requestId: created.id, estimatedCost: -100 },
        }),
      ),
    ValidationError,
  );
  await assert.rejects(
    () =>
      prisma.$transaction((tx) =>
        resubmitCorrectiveMaintenanceRequestInTx({
          tx,
          organizationId: org.id,
          requesterId: requester.id,
          input: { requestId: created.id, estimatedCost: "NaN" },
        }),
      ),
    ValidationError,
  );

  // Invalid & non-positive odometer rejected
  await assert.rejects(
    () =>
      prisma.$transaction((tx) =>
        resubmitCorrectiveMaintenanceRequestInTx({
          tx,
          organizationId: org.id,
          requesterId: requester.id,
          input: { requestId: created.id, odometer: 0 },
        }),
      ),
    ValidationError,
  );
  await assert.rejects(
    () =>
      prisma.$transaction((tx) =>
        resubmitCorrectiveMaintenanceRequestInTx({
          tx,
          organizationId: org.id,
          requesterId: requester.id,
          input: { requestId: created.id, odometer: "abc" },
        }),
      ),
    ValidationError,
  );

  // Invalid preferred service date rejected with ValidationError
  await assert.rejects(
    () =>
      prisma.$transaction((tx) =>
        resubmitCorrectiveMaintenanceRequestInTx({
          tx,
          organizationId: org.id,
          requesterId: requester.id,
          input: { requestId: created.id, preferredServiceDate: "invalid-date" },
        }),
      ),
    ValidationError,
  );

  // Valid resubmission persists updated fields and complete requestSnapshot
  const preferredDate = new Date("2026-12-30T08:00:00.000Z");
  const resub = await prisma.$transaction((tx) =>
    resubmitCorrectiveMaintenanceRequestInTx({
      tx,
      organizationId: org.id,
      requesterId: requester.id,
      input: {
        requestId: created.id,
        title: "Full front brake overhaul",
        description: "Pads and rotors need replacement",
        issueCategory: "BRAKE_SYSTEM",
        urgency: "HIGH",
        estimatedCost: 2750,
        odometer: 42550,
        preferredServiceDate: preferredDate,
        comment: "Updated with mechanic quote.",
      },
    }),
  );

  assert.equal(resub.request.status, "PENDING");
  assert.equal(resub.cycle.cycleNumber, 2);

  const snap = resub.cycle.requestSnapshot as Record<string, unknown>;
  assert.equal(snap.vehicleId, vehicle.id);
  assert.equal(snap.vehicleRegistration, vehicle.registrationNumber);
  assert.equal(snap.maintenanceType, "CORRECTIVE");
  assert.equal(snap.title, "Full front brake overhaul");
  assert.equal(snap.description, "Pads and rotors need replacement");
  assert.equal(snap.issueCategory, "BRAKE_SYSTEM");
  assert.equal(snap.urgency, "HIGH");
  assert.equal(snap.estimatedCost, "2750");
  assert.equal(snap.odometer, "42550");
  assert.equal(snap.preferredServiceDate, preferredDate.toISOString());
  assert.equal(snap.requestedDate, originalRequestedDate.toISOString());
});

test("P2-12: Fail-closed operational lookup rolls back workflow decision on missing/cross-org fuel or maintenance request", async () => {
  const org = await createTestOrg("FailClosedSync");
  const otherOrg = await createTestOrg("FailClosedOther");
  const admin = await createTestUser({ organizationId: org.id, roleSlug: "org-admin" });
  const approver = await createTestUser({ organizationId: org.id, roleSlug: "org-admin" });
  const requester = await createTestUser({ organizationId: org.id, roleSlug: "transport-manager" });

  await publishCategoryWorkflow({
    organizationId: org.id,
    adminId: admin.id,
    category: "NORMAL",
    approverUserIds: [approver.id],
  });
  await publishCategoryWorkflow({
    organizationId: org.id,
    adminId: admin.id,
    category: "FUEL_REQUEST",
    approverUserIds: [approver.id],
  });
  await publishCategoryWorkflow({
    organizationId: org.id,
    adminId: admin.id,
    category: "MAINTENANCE_REQUEST",
    approverUserIds: [approver.id],
  });

  // Fuel workflow pointing at a missing/non-existent entityId
  const missingFuelId = "00000000-0000-0000-0000-000000000091";
  const fuelWf = await startWorkflowInstance({
    organizationId: org.id,
    workflowType: "TRANSPORTATION_REQUEST",
    category: "FUEL_REQUEST",
    entityType: "FUEL_REQUEST",
    entityId: missingFuelId,
    requesterId: requester.id,
  });

  await assert.rejects(
    async () => {
      await prisma.$transaction(async (tx) => {
        await recordApprovalDecision({
          organizationId: org.id,
          instanceId: fuelWf.instance.id,
          approverId: approver.id,
          decisionType: "APPROVE",
          tx,
        });
        const fuelReq = await tx.fuelRequest.findFirst({
          where: { id: missingFuelId, organizationId: org.id, deletedAt: null },
        });
        if (!fuelReq) {
          throw new Error("Associated fuel request was not found in this organization or has been deleted.");
        }
      });
    },
    /Associated fuel request was not found/,
  );

  // Confirm workflow decision rolled back
  const fuelWfAfter = await prisma.approvalWorkflowInstance.findUniqueOrThrow({
    where: { id: fuelWf.instance.id },
  });
  assert.equal(fuelWfAfter.status, "IN_PROGRESS");
  assert.equal(
    await prisma.approvalDecision.count({ where: { instanceId: fuelWf.instance.id } }),
    0,
  );

  // Maintenance workflow pointing at a cross-org entity
  const otherVehicle = await createTestVehicle(otherOrg.id);
  const otherRequester = await createTestUser({
    organizationId: otherOrg.id,
    roleSlug: "transport-manager",
  });
  const otherMaint = await prisma.maintenanceRequest.create({
    data: {
      organizationId: otherOrg.id,
      vehicleId: otherVehicle.id,
      maintenanceType: "CORRECTIVE",
      title: "Other org maintenance",
      requestedDate: new Date(),
      status: "PENDING",
      requestedById: otherRequester.id,
    },
  });
  const maintWf = await startWorkflowInstance({
    organizationId: org.id,
    workflowType: "TRANSPORTATION_REQUEST",
    category: "MAINTENANCE_REQUEST",
    entityType: "MAINTENANCE_REQUEST",
    entityId: otherMaint.id,
    requesterId: requester.id,
  });

  await assert.rejects(
    async () => {
      await prisma.$transaction(async (tx) => {
        await recordApprovalDecision({
          organizationId: org.id,
          instanceId: maintWf.instance.id,
          approverId: approver.id,
          decisionType: "APPROVE",
          tx,
        });
        const maintReq = await tx.maintenanceRequest.findFirst({
          where: { id: otherMaint.id, organizationId: org.id, deletedAt: null },
        });
        if (!maintReq) {
          throw new Error("Associated maintenance request was not found in this organization or has been deleted.");
        }
      });
    },
    /Associated maintenance request was not found/,
  );

  const maintWfAfter = await prisma.approvalWorkflowInstance.findUniqueOrThrow({
    where: { id: maintWf.instance.id },
  });
  assert.equal(maintWfAfter.status, "IN_PROGRESS");
  assert.equal(
    await prisma.approvalDecision.count({ where: { instanceId: maintWf.instance.id } }),
    0,
  );
  const otherMaintAfter = await prisma.maintenanceRequest.findUniqueOrThrow({
    where: { id: otherMaint.id },
  });
  assert.equal(otherMaintAfter.status, "PENDING");
});
