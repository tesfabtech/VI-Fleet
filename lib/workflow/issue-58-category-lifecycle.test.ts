import assert from "node:assert/strict";
import test from "node:test";
import { prisma } from "@/lib/prisma";
import { canDirectUpdateTransportationRequest } from "@/lib/department-auth";
import {
  assignRolesToUser,
  createCustomRole,
  PERMISSIONS,
  revokeAssignment,
} from "@/lib/rbac";
import {
  activateWorkflow,
  addStageToDraft,
  createDraftFromVersion,
  createWorkflowDraft,
  deactivateWorkflow,
  duplicateWorkflowToCategory,
  getSystemDefaultWorkflow,
  hardDeleteStageFromTrash,
  hardDeleteWorkflowFromTrash,
  notifyApprovalCompletedAndTransportHandover,
  notifyChangesRequested,
  notifyStageEntered,
  notifyWorkflowRejected,
  publishWorkflowVersion,
  recordApprovalDecision,
  resolveAvailableCategoriesForRequester,
  resolveWorkflowForTransportationRequestSubmission,
  restoreStageFromTrash,
  restoreWorkflowFromTrash,
  resubmitWorkflowInstance,
  setDraftInitiatingRoles,
  softDeleteDraftStage,
  softDeleteWorkflow,
  startWorkflowInstance,
  updateWorkflowDescription,
  validateWorkflowDraft,
} from "./index";
import {
  InitiatorNotEligibleError,
  WorkflowConflictError,
  WorkflowDependencyBlockedError,
  WorkflowProtectedError,
  WorkflowValidationError,
} from "./errors";

function uniqueEmail(prefix = "i58") {
  return `${prefix}-${Date.now()}-${Math.floor(Math.random() * 100000)}@example.com`;
}

async function createOrg(name: string) {
  const code = `I58-${Date.now()}-${Math.floor(Math.random() * 1000)}`.slice(0, 20);
  const org = await prisma.organization.create({
    data: { name, code, status: "ACTIVE" },
  });
  await prisma.$executeRawUnsafe(
    `SELECT provision_organization_built_in_roles('${org.id}'::uuid);`,
  );
  return org;
}

async function createDept(organizationId: string, name: string) {
  return prisma.department.create({
    data: {
      organizationId,
      name: `${name}-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      status: "ACTIVE",
    },
  });
}

async function createUser(params: {
  organizationId: string;
  departmentId?: string | null;
  role?: "ORGANIZATION_ADMINISTRATOR" | "DEPARTMENT_USER" | "TRANSPORT_MANAGER";
}) {
  const role = params.role ?? "ORGANIZATION_ADMINISTRATOR";
  const user = await prisma.user.create({
    data: {
      organizationId: params.organizationId,
      departmentId: role === "DEPARTMENT_USER" ? params.departmentId ?? null : null,
      firstName: "Issue58",
      lastName: "User",
      email: uniqueEmail(),
      passwordHash: "hashed",
      role,
      status: "ACTIVE",
    },
  });

  const slugMap: Record<string, string> = {
    ORGANIZATION_ADMINISTRATOR: "org-admin",
    DEPARTMENT_USER: "department-user",
    TRANSPORT_MANAGER: "transport-manager",
  };
  const roleRow = await prisma.organizationRole.findFirstOrThrow({
    where: { organizationId: params.organizationId, slug: slugMap[role] },
  });
  await assignRolesToUser(params.organizationId, user.id, {
    userId: user.id,
    assignments: [
      {
        roleId: roleRow.id,
        scope: params.departmentId ? "DEPARTMENT" : "ORGANIZATION",
        departmentId: params.departmentId ?? null,
      },
    ],
  });
  return { user, roleRow };
}

test("1. Protected VI-Fleet System Default: automatically provisioned, read-only, DB-protected, and duplicatable independently", async () => {
  const org = await createOrg("SysDefault Protection Org");
  const dept = await createDept(org.id, "Operations");
  const { user: admin } = await createUser({ organizationId: org.id });
  const { user: tm } = await createUser({
    organizationId: org.id,
    role: "TRANSPORT_MANAGER",
  });

  const sysDefault = await getSystemDefaultWorkflow(org.id);
  assert.ok(sysDefault);
  assert.equal(sysDefault.ownershipType, "SYSTEM_DEFAULT");
  assert.equal(sysDefault.isSystemDefault, true);
  assert.equal(sysDefault.status, "ACTIVE");
  assert.ok(sysDefault.currentVersion);
  assert.ok(sysDefault.currentVersion.stages.length >= 1);

  // Service guards block edit / deactivate / delete / new draft
  await assert.rejects(
    () =>
      updateWorkflowDescription({
        organizationId: org.id,
        workflowId: sysDefault.id,
        description: "Tampered",
      }),
    WorkflowProtectedError,
  );
  await assert.rejects(
    () =>
      deactivateWorkflow({
        organizationId: org.id,
        workflowId: sysDefault.id,
        actorId: admin.id,
      }),
    WorkflowProtectedError,
  );
  await assert.rejects(
    () =>
      softDeleteWorkflow({
        organizationId: org.id,
        workflowId: sysDefault.id,
        actorId: admin.id,
      }),
    WorkflowProtectedError,
  );

  // DB trigger also protects system default against raw SQL mutation
  await assert.rejects(
    () =>
      prisma.approvalWorkflow.update({
        where: { id: sysDefault.id },
        data: { status: "INACTIVE" },
      }),
    /protected|immutable|23514/i,
  );

  // Duplicating into NORMAL creates an independent org DRAFT with copied stages
  const dup = await duplicateWorkflowToCategory({
    organizationId: org.id,
    sourceWorkflowId: sysDefault.id,
    targetCategory: "NORMAL",
    actorId: admin.id,
    description: "Custom copy from system default",
  });
  assert.equal(dup.workflow.ownershipType, "ORGANIZATION");
  assert.equal(dup.workflow.isSystemDefault, false);
  assert.equal(dup.workflow.category, "NORMAL");
  assert.equal(dup.workflow.name, "Normal Transportation Request Workflow");
  assert.equal(dup.workflow.status, "DRAFT");
  assert.ok(dup.version.stages.length >= 1);
  assert.notEqual(
    dup.version.stages[0].id,
    sysDefault.currentVersion!.stages[0].id,
  );
  void dept;
  void tm;
});

test("2. Mandatory NORMAL workflow lifecycle, max 1 per category, dynamic category selector, and fallback", async () => {
  const org = await createOrg("Mandatory Normal Lifecycle Org");
  const dept = await createDept(org.id, "Finance");
  const { user: admin } = await createUser({ organizationId: org.id });
  const { user: requester, roleRow: deptUserRole } = await createUser({
    organizationId: org.id,
    departmentId: dept.id,
    role: "DEPARTMENT_USER",
  });
  const { roleRow: tmRole } = await createUser({
    organizationId: org.id,
    role: "TRANSPORT_MANAGER",
  });

  // Step A: Initially no org workflows -> SYSTEM_DEFAULT_ONLY (no selector)
  const initialAvail = await resolveAvailableCategoriesForRequester({
    organizationId: org.id,
    userId: requester.id,
    departmentId: dept.id,
  });
  assert.equal(initialAvail.mode, "SYSTEM_DEFAULT_ONLY");
  assert.equal(initialAvail.showCategorySelector, false);
  assert.equal(initialAvail.canSubmitAny, true);

  const initialRes = await resolveWorkflowForTransportationRequestSubmission({
    organizationId: org.id,
    rawCategory: "EMERGENCY",
    userId: requester.id,
    departmentId: dept.id,
  });
  assert.equal(initialRes.workflow.ownershipType, "SYSTEM_DEFAULT");
  assert.equal(initialRes.category, "NORMAL");

  // Step B: Creating EMERGENCY before NORMAL is active is blocked
  await assert.rejects(
    () =>
      createWorkflowDraft({
        organizationId: org.id,
        category: "EMERGENCY",
        workflowType: "TRANSPORTATION_REQUEST",
        createdById: admin.id,
      }),
    WorkflowValidationError,
  );

  // Step C: Create, configure & publish NORMAL workflow
  const normalDraft = await createWorkflowDraft({
    organizationId: org.id,
    category: "NORMAL",
    workflowType: "TRANSPORTATION_REQUEST",
    createdById: admin.id,
    restrictToInitiatingRoles: true,
    initiatingRoleIds: [deptUserRole.id],
  });
  await addStageToDraft({
    organizationId: org.id,
    versionId: normalDraft.version.id,
    name: "TM Stage",
    approvers: [{ approverType: "ROLE", roleId: tmRole.id }],
  });
  await publishWorkflowVersion({
    organizationId: org.id,
    versionId: normalDraft.version.id,
    publishedById: admin.id,
    activate: true,
  });

  // Duplicate NORMAL rejected
  await assert.rejects(
    () =>
      createWorkflowDraft({
        organizationId: org.id,
        category: "NORMAL",
        workflowType: "TRANSPORTATION_REQUEST",
        createdById: admin.id,
      }),
    WorkflowConflictError,
  );

  // Step D: Active NORMAL only -> NORMAL_ONLY mode (no category selector yet)
  const normalOnlyAvail = await resolveAvailableCategoriesForRequester({
    organizationId: org.id,
    userId: requester.id,
    departmentId: dept.id,
  });
  assert.equal(normalOnlyAvail.mode, "NORMAL_ONLY");
  assert.equal(normalOnlyAvail.showCategorySelector, false);

  // Step E: Now create & publish EMERGENCY -> category selector appears!
  const emergDraft = await createWorkflowDraft({
    organizationId: org.id,
    category: "EMERGENCY",
    workflowType: "TRANSPORTATION_REQUEST",
    createdById: admin.id,
    restrictToInitiatingRoles: false,
  });
  await addStageToDraft({
    organizationId: org.id,
    versionId: emergDraft.version.id,
    name: "Emergency TM Stage",
    approvers: [{ approverType: "ROLE", roleId: tmRole.id }],
  });
  await publishWorkflowVersion({
    organizationId: org.id,
    versionId: emergDraft.version.id,
    publishedById: admin.id,
    activate: true,
  });

  const selectorAvail = await resolveAvailableCategoriesForRequester({
    organizationId: org.id,
    userId: requester.id,
    departmentId: dept.id,
  });
  assert.equal(selectorAvail.mode, "CATEGORY_SELECTOR");
  assert.equal(selectorAvail.showCategorySelector, true);
  assert.equal(selectorAvail.defaultCategory, "NORMAL");
  assert.deepEqual(
    selectorAvail.availableCategories.map((c) => c.category),
    ["NORMAL", "EMERGENCY"],
  );

  // Submitting inactive/uncustomized EXECUTIVE falls back safely to NORMAL
  const fallbackExec = await resolveWorkflowForTransportationRequestSubmission({
    organizationId: org.id,
    rawCategory: "EXECUTIVE",
    userId: requester.id,
    departmentId: dept.id,
  });
  assert.equal(fallbackExec.category, "NORMAL");
  assert.equal(fallbackExec.workflow.id, normalDraft.workflow.id);

  // Deactivating NORMAL while EMERGENCY is active is BLOCKED
  await assert.rejects(
    () =>
      deactivateWorkflow({
        organizationId: org.id,
        workflowId: normalDraft.workflow.id,
        actorId: admin.id,
      }),
    /NORMAL|additional category|deactivate/i,
  );

  // Deactivate EMERGENCY first, then NORMAL -> resumes SYSTEM_DEFAULT_ONLY
  await deactivateWorkflow({
    organizationId: org.id,
    workflowId: emergDraft.workflow.id,
    actorId: admin.id,
  });
  await deactivateWorkflow({
    organizationId: org.id,
    workflowId: normalDraft.workflow.id,
    actorId: admin.id,
  });

  const revertedAvail = await resolveAvailableCategoriesForRequester({
    organizationId: org.id,
    userId: requester.id,
    departmentId: dept.id,
  });
  assert.equal(revertedAvail.mode, "SYSTEM_DEFAULT_ONLY");
});

test("3. Department-scoped initiating roles and multi-role ALL stage distinct-user enforcement", async () => {
  const org = await createOrg("Multi-Role & Init Scope Org");
  const deptA = await createDept(org.id, "Dept A");
  const deptB = await createDept(org.id, "Dept B");

  const { user: admin } = await createUser({ organizationId: org.id });
  const { user: requesterA } = await createUser({
    organizationId: org.id,
    departmentId: deptA.id,
    role: "DEPARTMENT_USER",
  });
  const { user: requesterB } = await createUser({
    organizationId: org.id,
    departmentId: deptB.id,
    role: "DEPARTMENT_USER",
  });

  // Initiating custom role scoped strictly to Dept A
  const initRoleDeptA = await createCustomRole(org.id, admin.id, {
    name: "Dept A Initiator",
    scopeAllowed: "DEPARTMENT_ONLY",
    permissionCodes: [PERMISSIONS.REQUESTS_CREATE],
  });
  await assignRolesToUser(org.id, admin.id, {
    userId: requesterA.id,
    assignments: [{ roleId: initRoleDeptA.id, scope: "DEPARTMENT", departmentId: deptA.id }],
  });

  // Two distinct roles required on ALL stage
  const roleAlpha = await createCustomRole(org.id, admin.id, {
    name: "Role Alpha",
    permissionCodes: [PERMISSIONS.REQUESTS_APPROVE],
  });
  const roleBeta = await createCustomRole(org.id, admin.id, {
    name: "Role Beta",
    permissionCodes: [PERMISSIONS.REQUESTS_APPROVE],
  });

  // User 1 holds BOTH Role Alpha and Role Beta
  const { user: dualRoleUser } = await createUser({ organizationId: org.id });
  await assignRolesToUser(org.id, admin.id, {
    userId: dualRoleUser.id,
    assignments: [
      { roleId: roleAlpha.id, scope: "ORGANIZATION" },
      { roleId: roleBeta.id, scope: "ORGANIZATION" },
    ],
  });

  const draft = await createWorkflowDraft({
    organizationId: org.id,
    category: "NORMAL",
    workflowType: "TRANSPORTATION_REQUEST",
    createdById: admin.id,
    restrictToInitiatingRoles: true,
    initiatingRoleIds: [initRoleDeptA.id],
  });
  await addStageToDraft({
    organizationId: org.id,
    versionId: draft.version.id,
    name: "Two Role ALL Gate",
    approvalPolicy: "ALL",
    approvers: [
      { approverType: "ROLE", roleId: roleAlpha.id },
      { approverType: "ROLE", roleId: roleBeta.id },
    ],
  });

  // Publishing MUST fail when only 1 distinct user covers both Role Alpha & Role Beta!
  const invalidCheck = await validateWorkflowDraft({
    organizationId: org.id,
    versionId: draft.version.id,
  });
  assert.equal(invalidCheck.valid, false);
  assert.ok(
    invalidCheck.errors.some((e) => e.includes("distinct")),
  );

  // Add second distinct user to Role Beta -> now publish passes
  const { user: secondApprover } = await createUser({ organizationId: org.id });
  await assignRolesToUser(org.id, admin.id, {
    userId: secondApprover.id,
    assignments: [{ roleId: roleBeta.id, scope: "ORGANIZATION" }],
  });

  await publishWorkflowVersion({
    organizationId: org.id,
    versionId: draft.version.id,
    publishedById: admin.id,
    activate: true,
  });

  // Requester B is NOT eligible to submit NORMAL
  await assert.rejects(
    () =>
      resolveWorkflowForTransportationRequestSubmission({
        organizationId: org.id,
        rawCategory: "NORMAL",
        userId: requesterB.id,
        departmentId: deptB.id,
      }),
    InitiatorNotEligibleError,
  );

  // Requester A succeeds
  const resA = await resolveWorkflowForTransportationRequestSubmission({
    organizationId: org.id,
    rawCategory: "NORMAL",
    userId: requesterA.id,
    departmentId: deptA.id,
  });
  assert.equal(resA.matchedInitiatingRoleId, initRoleDeptA.id);

  const tr = await prisma.transportationRequest.create({
    data: {
      organizationId: org.id,
      departmentId: deptA.id,
      requestedById: requesterA.id,
      category: "NORMAL",
      purpose: "Multi-role ALL stage check",
      description: "Testing distinct approvers",
      origin: "A",
      destination: "B",
      passengerCount: 2,
      requestedStart: new Date(Date.now() + 3600_000),
      requestedEnd: new Date(Date.now() + 7200_000),
      status: "PENDING",
    },
  });

  const { instance } = await startWorkflowInstance({
    organizationId: org.id,
    workflowType: "TRANSPORTATION_REQUEST",
    category: "NORMAL",
    initiatingRoleId: resA.matchedInitiatingRoleId,
    entityType: "TRANSPORTATION_REQUEST",
    entityId: tr.id,
    requesterId: requesterA.id,
    departmentId: deptA.id,
    resolvedWorkflow: resA.workflow,
  });

  // Dual-role user approves -> counts as 1 person, does NOT complete ALL stage!
  const dec1 = await recordApprovalDecision({
    organizationId: org.id,
    instanceId: instance.id,
    approverId: dualRoleUser.id,
    decisionType: "APPROVE",
  });
  assert.equal(dec1.outcome, "DECISION_RECORDED");

  // Second distinct approver approves -> now both roles covered by distinct users -> completes!
  const dec2 = await recordApprovalDecision({
    organizationId: org.id,
    instanceId: instance.id,
    approverId: secondApprover.id,
    decisionType: "APPROVE",
  });
  assert.equal(dec2.outcome, "WORKFLOW_APPROVED");
});

test("4. Multi-stage Changes Requested -> Edit Lock -> Full Cycle 2 restart from Stage 1 + Idempotent Notifications", async () => {
  const org = await createOrg("Cycle Restart & Notifications Org");
  const dept = await createDept(org.id, "Engineering");
  const { user: admin } = await createUser({ organizationId: org.id });
  const { user: requester, roleRow: deptUserRole } = await createUser({
    organizationId: org.id,
    departmentId: dept.id,
    role: "DEPARTMENT_USER",
  });
  const { user: tm } = await createUser({
    organizationId: org.id,
    role: "TRANSPORT_MANAGER",
  });
  const role1 = await createCustomRole(org.id, admin.id, {
    name: "Stage 1 Reviewer",
    permissionCodes: [PERMISSIONS.REQUESTS_APPROVE],
  });
  const role2 = await createCustomRole(org.id, admin.id, {
    name: "Stage 2 Reviewer",
    permissionCodes: [PERMISSIONS.REQUESTS_APPROVE],
  });
  const { user: app1 } = await createUser({ organizationId: org.id });
  const { user: app2 } = await createUser({ organizationId: org.id });
  await assignRolesToUser(org.id, admin.id, {
    userId: app1.id,
    assignments: [{ roleId: role1.id, scope: "ORGANIZATION" }],
  });
  await assignRolesToUser(org.id, admin.id, {
    userId: app2.id,
    assignments: [{ roleId: role2.id, scope: "ORGANIZATION" }],
  });

  const draft = await createWorkflowDraft({
    organizationId: org.id,
    category: "NORMAL",
    workflowType: "TRANSPORTATION_REQUEST",
    createdById: admin.id,
    restrictToInitiatingRoles: true,
    initiatingRoleIds: [deptUserRole.id],
  });
  await addStageToDraft({
    organizationId: org.id,
    versionId: draft.version.id,
    name: "Gate 1",
    stageOrder: 1,
    approvers: [{ approverType: "ROLE", roleId: role1.id }],
  });
  await addStageToDraft({
    organizationId: org.id,
    versionId: draft.version.id,
    name: "Gate 2",
    stageOrder: 2,
    approvers: [{ approverType: "ROLE", roleId: role2.id }],
  });
  await publishWorkflowVersion({
    organizationId: org.id,
    versionId: draft.version.id,
    publishedById: admin.id,
    activate: true,
  });

  const tr = await prisma.transportationRequest.create({
    data: {
      organizationId: org.id,
      departmentId: dept.id,
      requestedById: requester.id,
      category: "NORMAL",
      purpose: "Field Test",
      description: "Initial plan",
      origin: "HQ",
      destination: "Site",
      passengerCount: 3,
      requestedStart: new Date(Date.now() + 3600_000),
      requestedEnd: new Date(Date.now() + 7200_000),
      status: "PENDING",
    },
  });

  // Edit lock while workflow instance exists & PENDING
  assert.equal(canDirectUpdateTransportationRequest("PENDING", null, false), true);
  const started = await startWorkflowInstance({
    organizationId: org.id,
    workflowType: "TRANSPORTATION_REQUEST",
    category: "NORMAL",
    entityType: "TRANSPORTATION_REQUEST",
    entityId: tr.id,
    requesterId: requester.id,
    departmentId: dept.id,
  });
  assert.equal(canDirectUpdateTransportationRequest("PENDING", null, true), false);

  // Trigger stage entered notification twice -> idempotent single alert
  assert.ok(started.stageInstance && started.firstStage);
  await prisma.$transaction(async (tx) => {
    const p = {
      tx,
      organizationId: org.id,
      instanceId: started.instance.id,
      stageInstanceId: started.stageInstance!.id,
      stageId: started.firstStage!.id,
      stageName: started.firstStage!.name,
      stageOrder: started.firstStage!.stageOrder,
      cycleNumber: 1,
      requesterId: requester.id,
      departmentId: dept.id,
      requestPurpose: tr.purpose,
      requestEntityId: tr.id,
    };
    await notifyStageEntered(p);
    await notifyStageEntered(p);
  });
  const stage1Alerts = await prisma.alert.findMany({
    where: {
      organizationId: org.id,
      recipientUserId: app1.id,
      entityId: tr.id,
    },
  });
  assert.equal(stage1Alerts.length, 1);

  // App1 approves Gate 1 -> advances to Gate 2
  const g1 = await recordApprovalDecision({
    organizationId: org.id,
    instanceId: started.instance.id,
    approverId: app1.id,
    decisionType: "APPROVE",
  });
  assert.equal(g1.outcome, "STAGE_ADVANCED");

  // App2 requests changes at Gate 2
  const g2 = await recordApprovalDecision({
    organizationId: org.id,
    instanceId: started.instance.id,
    approverId: app2.id,
    decisionType: "REQUEST_CHANGES",
    comment: "Clarify return time",
  });
  assert.equal(g2.outcome, "CHANGES_REQUESTED");

  await prisma.$transaction(async (tx) => {
    await notifyChangesRequested({
      tx,
      organizationId: org.id,
      instanceId: started.instance.id,
      stageInstanceId: g2.stageInstance.id,
      stageName: g2.stage.name,
      cycleNumber: 1,
      actorId: app2.id,
      actorName: "App2",
      requesterId: requester.id,
      requestPurpose: tr.purpose,
      requestEntityId: tr.id,
      comment: "Clarify return time",
    });
  });

  // Both requester AND previous approver app1 notified
  const changeAlerts = await prisma.alert.findMany({
    where: {
      organizationId: org.id,
      alertType: "WORKFLOW_CHANGES_REQUESTED",
      entityId: tr.id,
    },
  });
  assert.deepEqual(
    changeAlerts.map((a) => a.recipientUserId).sort(),
    [app1.id, requester.id].sort(),
  );

  // Resubmit -> Cycle 2 starts from Stage 1 (NOT Stage 2!)
  const resub = await resubmitWorkflowInstance({
    organizationId: org.id,
    instanceId: started.instance.id,
    requesterId: requester.id,
    comment: "Updated return time",
    requestSnapshot: { passengerCount: 3 },
  });
  assert.equal(resub.cycle.cycleNumber, 2);
  assert.ok(resub.stageInstance);
  assert.equal(resub.stageInstance.cycleNumber, 2);
  assert.equal(resub.stageInstance.stageOrder, 1);
  assert.equal(resub.instance.currentCycleNumber, 2);

  // App2 CANNOT approve Stage 2 yet because Cycle 2 restarted from Stage 1
  await assert.rejects(
    () =>
      recordApprovalDecision({
        organizationId: org.id,
        instanceId: started.instance.id,
        approverId: app2.id,
        decisionType: "APPROVE",
      }),
    Error,
  );

  // App1 approves Cycle 2 Gate 1, App2 approves Cycle 2 Gate 2 -> WORKFLOW_APPROVED
  const c2g1 = await recordApprovalDecision({
    organizationId: org.id,
    instanceId: started.instance.id,
    approverId: app1.id,
    decisionType: "APPROVE",
  });
  assert.equal(c2g1.outcome, "STAGE_ADVANCED");

  const c2g2 = await recordApprovalDecision({
    organizationId: org.id,
    instanceId: started.instance.id,
    approverId: app2.id,
    decisionType: "APPROVE",
  });
  assert.equal(c2g2.outcome, "WORKFLOW_APPROVED");

  // Cycle 1 decisions preserved intact (2 decisions in Cycle 1 + 1 REQUEST_CHANGES + Cycle 2 decisions)
  const cycles = await prisma.approvalWorkflowCycle.findMany({
    where: { instanceId: started.instance.id },
    orderBy: { cycleNumber: "asc" },
  });
  assert.equal(cycles.length, 2);
  assert.equal(cycles[0].status, "CHANGES_REQUESTED");
  assert.equal(cycles[1].status, "APPROVED");

  // Final handover & TM notification idempotency
  await prisma.$transaction(async (tx) => {
    await notifyApprovalCompletedAndTransportHandover({
      tx,
      organizationId: org.id,
      instanceId: started.instance.id,
      cycleNumber: 2,
      actorName: "App2",
      requesterId: requester.id,
      departmentId: dept.id,
      departmentName: dept.name,
      requestPurpose: tr.purpose,
      origin: tr.origin,
      destination: tr.destination,
      passengerCount: 3,
      requestEntityId: tr.id,
    });
  });

  const tmAlerts = await prisma.alert.findMany({
    where: {
      organizationId: org.id,
      recipientUserId: tm.id,
      alertType: "REQUEST_APPROVED_FOR_DISPATCH",
      entityId: tr.id,
    },
  });
  assert.equal(tmAlerts.length, 1);

  void notifyWorkflowRejected;
});

test("5. Workflow and Stage Trash lifecycle, restore, and dependency-aware hard delete", async () => {
  const org = await createOrg("Workflow Trash Org");
  const { user: admin } = await createUser({ organizationId: org.id });
  const { roleRow: tmRole } = await createUser({
    organizationId: org.id,
    role: "TRANSPORT_MANAGER",
  });

  const draftWf = await createWorkflowDraft({
    organizationId: org.id,
    category: "NORMAL",
    workflowType: "TRANSPORTATION_REQUEST",
    createdById: admin.id,
    restrictToInitiatingRoles: false,
  });

  const s1 = await addStageToDraft({
    organizationId: org.id,
    versionId: draftWf.version.id,
    name: "Keep Stage",
    approvers: [{ approverType: "ROLE", roleId: tmRole.id }],
  });
  const s2 = await addStageToDraft({
    organizationId: org.id,
    versionId: draftWf.version.id,
    name: "Trashable Stage",
    approvers: [{ approverType: "ROLE", roleId: tmRole.id }],
  });

  // Soft-delete stage 2 to Trash -> restore -> soft-delete -> hard-delete
  await softDeleteDraftStage({
    organizationId: org.id,
    stageId: s2.id,
    actorId: admin.id,
  });
  let trashedStage = await prisma.approvalWorkflowStage.findUniqueOrThrow({
    where: { id: s2.id },
  });
  assert.ok(trashedStage.deletedAt !== null);

  await restoreStageFromTrash({
    organizationId: org.id,
    stageId: s2.id,
    actorId: admin.id,
  });
  trashedStage = await prisma.approvalWorkflowStage.findUniqueOrThrow({
    where: { id: s2.id },
  });
  assert.equal(trashedStage.deletedAt, null);
  assert.equal(trashedStage.stageOrder, 2);

  await softDeleteDraftStage({
    organizationId: org.id,
    stageId: s2.id,
    actorId: admin.id,
  });
  await hardDeleteStageFromTrash({
    organizationId: org.id,
    stageId: s2.id,
    actorId: admin.id,
    confirmed: true,
  });
  const purgedStage = await prisma.approvalWorkflowStage.findUnique({
    where: { id: s2.id },
  });
  assert.equal(purgedStage, null);

  // Workflow Trash + Restore -> returns DRAFT/INACTIVE
  await setDraftInitiatingRoles({
    organizationId: org.id,
    versionId: draftWf.version.id,
    restrictToInitiatingRoles: false,
    roleIds: [],
  });
  await softDeleteWorkflow({
    organizationId: org.id,
    workflowId: draftWf.workflow.id,
    actorId: admin.id,
  });
  const restored = await restoreWorkflowFromTrash({
    organizationId: org.id,
    workflowId: draftWf.workflow.id,
    actorId: admin.id,
  });
  assert.equal(restored.deletedAt, null);
  assert.equal(restored.status, "DRAFT");

  // Publish & activate, start a workflow instance -> execution history blocks hard delete!
  await publishWorkflowVersion({
    organizationId: org.id,
    versionId: draftWf.version.id,
    publishedById: admin.id,
    activate: true,
  });
  await startWorkflowInstance({
    organizationId: org.id,
    workflowType: "TRANSPORTATION_REQUEST",
    category: "NORMAL",
    entityType: "TRANSPORTATION_REQUEST",
    entityId: "00000000-0000-4000-8000-000000000999",
    requesterId: admin.id,
  });
  await deactivateWorkflow({
    organizationId: org.id,
    workflowId: draftWf.workflow.id,
    actorId: admin.id,
  });
  await softDeleteWorkflow({
    organizationId: org.id,
    workflowId: draftWf.workflow.id,
    actorId: admin.id,
  });
  await assert.rejects(
    () =>
      hardDeleteWorkflowFromTrash({
        organizationId: org.id,
        workflowId: draftWf.workflow.id,
        actorId: admin.id,
        confirmed: true,
      }),
    WorkflowDependencyBlockedError,
  );

  // Empty unused draft workflow can be trashed and hard-deleted cleanly
  await restoreWorkflowFromTrash({
    organizationId: org.id,
    workflowId: draftWf.workflow.id,
    actorId: admin.id,
  });
  await activateWorkflow({
    organizationId: org.id,
    workflowId: draftWf.workflow.id,
    actorId: admin.id,
  });
  const emptyUnused = await createWorkflowDraft({
    organizationId: org.id,
    category: "LOGISTICS",
    workflowType: "TRANSPORTATION_REQUEST",
    createdById: admin.id,
    restrictToInitiatingRoles: false,
  });
  await softDeleteWorkflow({
    organizationId: org.id,
    workflowId: emptyUnused.workflow.id,
    actorId: admin.id,
  });
  await hardDeleteWorkflowFromTrash({
    organizationId: org.id,
    workflowId: emptyUnused.workflow.id,
    actorId: admin.id,
    confirmed: true,
  });
  const deletedCheck = await prisma.approvalWorkflow.findUnique({
    where: { id: emptyUnused.workflow.id },
  });
  assert.equal(deletedCheck, null);
  void s1;
});

test("6. Issue #62 regression: Custom Role (Department Head) EMERGENCY visibility reflects configured initiating roles and department scope", async () => {
  const org = await createOrg("Issue62 CustomRole Categories Org");
  const deptA = await createDept(org.id, "Marketing");
  const deptB = await createDept(org.id, "Finance");
  const { user: admin } = await createUser({ organizationId: org.id });
  const { user: tm, roleRow: tmRole } = await createUser({
    organizationId: org.id,
    role: "TRANSPORT_MANAGER",
  });
  const { user: deptUser, roleRow: deptUserRole } = await createUser({
    organizationId: org.id,
    departmentId: deptA.id,
    role: "DEPARTMENT_USER",
  });

  // Create Department Head custom role (dept-scoped to Marketing)
  const deptHeadRole = await createCustomRole(org.id, admin.id, {
    name: "Department Head",
    scopeAllowed: "DEPARTMENT_ONLY",
    permissionCodes: [
      PERMISSIONS.REQUESTS_VIEW,
      PERMISSIONS.REQUESTS_CREATE,
      PERMISSIONS.REQUESTS_CANCEL,
      PERMISSIONS.REQUESTS_APPROVE,
      PERMISSIONS.REQUESTS_REJECT,
    ],
  });
  const deptHeadUser = await prisma.user.create({
    data: {
      organizationId: org.id,
      departmentId: deptA.id,
      firstName: "Dept",
      lastName: "Head",
      email: uniqueEmail("depthead"),
      passwordHash: "hashed",
      role: "CUSTOM",
      status: "ACTIVE",
    },
  });
  await assignRolesToUser(org.id, admin.id, {
    userId: deptHeadUser.id,
    assignments: [
      {
        roleId: deptHeadRole.id,
        scope: "DEPARTMENT",
        departmentId: deptA.id,
      },
    ],
  });

  // Activate unrestricted NORMAL workflow
  const normalDraft = await createWorkflowDraft({
    organizationId: org.id,
    category: "NORMAL",
    workflowType: "TRANSPORTATION_REQUEST",
    createdById: admin.id,
    restrictToInitiatingRoles: false,
  });
  await addStageToDraft({
    organizationId: org.id,
    versionId: normalDraft.version.id,
    name: "TM Review",
    stageOrder: 1,
    approvers: [{ approverType: "ROLE", roleId: tmRole.id }],
  });
  await publishWorkflowVersion({
    organizationId: org.id,
    versionId: normalDraft.version.id,
    publishedById: admin.id,
  });

  // Activate EMERGENCY workflow restricted initially to ONLY built-in Department User
  const emergencyDraft = await createWorkflowDraft({
    organizationId: org.id,
    category: "EMERGENCY",
    workflowType: "TRANSPORTATION_REQUEST",
    createdById: admin.id,
    restrictToInitiatingRoles: true,
    initiatingRoleIds: [deptUserRole.id],
  });
  await addStageToDraft({
    organizationId: org.id,
    versionId: emergencyDraft.version.id,
    name: "Emergency Dispatch Review",
    stageOrder: 1,
    approvers: [{ approverType: "ROLE", roleId: tmRole.id }],
  });
  await publishWorkflowVersion({
    organizationId: org.id,
    versionId: emergencyDraft.version.id,
    publishedById: admin.id,
  });

  // Department User sees NORMAL + EMERGENCY
  const deptUserCats = await resolveAvailableCategoriesForRequester({
    organizationId: org.id,
    userId: deptUser.id,
    departmentId: deptA.id,
  });
  assert.deepEqual(
    deptUserCats.availableCategories.map((c) => c.category),
    ["NORMAL", "EMERGENCY"],
  );

  // Department Head (custom role) NOT yet added to EMERGENCY initiating roles sees ONLY NORMAL
  const headCatsBefore = await resolveAvailableCategoriesForRequester({
    organizationId: org.id,
    userId: deptHeadUser.id,
    departmentId: deptA.id,
  });
  assert.equal(headCatsBefore.showCategorySelector, true);
  assert.deepEqual(
    headCatsBefore.availableCategories.map((c) => c.category),
    ["NORMAL"],
  );
  await assert.rejects(
    () =>
      resolveWorkflowForTransportationRequestSubmission({
        organizationId: org.id,
        rawCategory: "EMERGENCY",
        userId: deptHeadUser.id,
        departmentId: deptA.id,
      }),
    InitiatorNotEligibleError,
  );

  // Configure Department Head as an eligible initiating role in EMERGENCY v2 and publish
  const v2 = await prisma.$transaction(async (tx) => {
    const version = await tx.approvalWorkflowVersion.create({
      data: {
        organizationId: org.id,
        workflowId: emergencyDraft.workflow.id,
        versionNumber: 2,
        status: "DRAFT",
        restrictToInitiatingRoles: true,
      },
    });
    return version;
  });
  await setDraftInitiatingRoles({
    organizationId: org.id,
    versionId: v2.id,
    restrictToInitiatingRoles: true,
    roleIds: [deptUserRole.id, deptHeadRole.id],
  });
  await addStageToDraft({
    organizationId: org.id,
    versionId: v2.id,
    name: "Emergency Dispatch Review v2",
    stageOrder: 1,
    approvers: [{ approverType: "ROLE", roleId: tmRole.id }],
  });
  await publishWorkflowVersion({
    organizationId: org.id,
    versionId: v2.id,
    publishedById: admin.id,
  });

  // Now Department Head sees NORMAL + EMERGENCY for Marketing (deptA) and can submit EMERGENCY
  const headCatsAfter = await resolveAvailableCategoriesForRequester({
    organizationId: org.id,
    userId: deptHeadUser.id,
    departmentId: deptA.id,
  });
  assert.deepEqual(
    headCatsAfter.availableCategories.map((c) => c.category),
    ["NORMAL", "EMERGENCY"],
  );
  const emergencyResolution = await resolveWorkflowForTransportationRequestSubmission({
    organizationId: org.id,
    rawCategory: "EMERGENCY",
    userId: deptHeadUser.id,
    departmentId: deptA.id,
  });
  assert.equal(emergencyResolution.category, "EMERGENCY");
  assert.equal(emergencyResolution.matchedInitiatingRoleId, deptHeadRole.id);

  // Department scope boundary: Department Head scoped to deptA remains ineligible for deptB
  const headCatsDeptB = await resolveAvailableCategoriesForRequester({
    organizationId: org.id,
    userId: deptHeadUser.id,
    departmentId: deptB.id,
  });
  assert.equal(headCatsDeptB.canSubmitAny, false);
  assert.deepEqual(headCatsDeptB.availableCategories, []);

  // Unrelated custom role NOT listed in EMERGENCY initiating roles cannot see or submit EMERGENCY
  const unrelatedRole = await createCustomRole(org.id, admin.id, {
    name: "Fleet Coordinator",
    scopeAllowed: "DEPARTMENT_ONLY",
    permissionCodes: [PERMISSIONS.REQUESTS_VIEW, PERMISSIONS.REQUESTS_CREATE],
  });
  const unrelatedUser = await prisma.user.create({
    data: {
      organizationId: org.id,
      departmentId: deptA.id,
      firstName: "Unrelated",
      lastName: "Custom",
      email: uniqueEmail("unrelated"),
      passwordHash: "hashed",
      role: "CUSTOM",
      status: "ACTIVE",
    },
  });
  await assignRolesToUser(org.id, admin.id, {
    userId: unrelatedUser.id,
    assignments: [{ roleId: unrelatedRole.id, scope: "DEPARTMENT", departmentId: deptA.id }],
  });

  const unrelatedCats = await resolveAvailableCategoriesForRequester({
    organizationId: org.id,
    userId: unrelatedUser.id,
    departmentId: deptA.id,
  });
  assert.deepEqual(
    unrelatedCats.availableCategories.map((c) => c.category),
    ["NORMAL"],
  );
  await assert.rejects(
    () =>
      resolveWorkflowForTransportationRequestSubmission({
        organizationId: org.id,
        rawCategory: "EMERGENCY",
        userId: unrelatedUser.id,
        departmentId: deptA.id,
      }),
    InitiatorNotEligibleError,
  );

  // Server-side forged unknown category string is rejected
  await assert.rejects(
    () =>
      resolveWorkflowForTransportationRequestSubmission({
        organizationId: org.id,
        rawCategory: "FORGED_CATEGORY",
        userId: deptHeadUser.id,
        departmentId: deptA.id,
      }),
    WorkflowValidationError,
  );

  // Draft v3 (unpublished) removing roles or adding unrelatedRole must NOT take effect until published
  const v3Draft = await createDraftFromVersion({
    organizationId: org.id,
    workflowId: emergencyDraft.workflow.id,
    createdById: admin.id,
  });
  await setDraftInitiatingRoles({
    organizationId: org.id,
    versionId: v3Draft.id,
    restrictToInitiatingRoles: true,
    roleIds: [deptUserRole.id, deptHeadRole.id, unrelatedRole.id],
  });
  const unrelatedWhileV3Draft = await resolveAvailableCategoriesForRequester({
    organizationId: org.id,
    userId: unrelatedUser.id,
    departmentId: deptA.id,
  });
  assert.deepEqual(
    unrelatedWhileV3Draft.availableCategories.map((c) => c.category),
    ["NORMAL"],
  );

  // Deactivating EMERGENCY workflow removes EMERGENCY from Department Head and prevents EMERGENCY workflow start
  await deactivateWorkflow({
    organizationId: org.id,
    workflowId: emergencyDraft.workflow.id,
    actorId: admin.id,
  });
  const headCatsAfterDeactivate = await resolveAvailableCategoriesForRequester({
    organizationId: org.id,
    userId: deptHeadUser.id,
    departmentId: deptA.id,
  });
  assert.equal(headCatsAfterDeactivate.showCategorySelector, false);
  assert.deepEqual(
    headCatsAfterDeactivate.availableCategories.map((c) => c.category),
    ["NORMAL"],
  );

  // Reactivate EMERGENCY, then revoke Department Head's role assignment -> no longer eligible
  await activateWorkflow({
    organizationId: org.id,
    workflowId: emergencyDraft.workflow.id,
    actorId: admin.id,
  });
  const deptHeadAssignment = await prisma.userRoleAssignment.findFirstOrThrow({
    where: {
      organizationId: org.id,
      userId: deptHeadUser.id,
      roleId: deptHeadRole.id,
      status: "ACTIVE",
    },
    select: { id: true },
  });
  await revokeAssignment(
    org.id,
    admin.id,
    deptHeadAssignment.id,
    "Testing revoked assignment eligibility",
  );
  const headCatsRevoked = await resolveAvailableCategoriesForRequester({
    organizationId: org.id,
    userId: deptHeadUser.id,
    departmentId: deptA.id,
  });
  assert.equal(headCatsRevoked.canSubmitAny, false);
  assert.deepEqual(headCatsRevoked.availableCategories, []);
  await assert.rejects(
    () =>
      resolveWorkflowForTransportationRequestSubmission({
        organizationId: org.id,
        rawCategory: "EMERGENCY",
        userId: deptHeadUser.id,
        departmentId: deptA.id,
      }),
    InitiatorNotEligibleError,
  );
  void tm;
});
