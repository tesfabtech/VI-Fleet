
import assert from "node:assert/strict";
import test from "node:test";
import { prisma } from "@/lib/prisma";
import {
  assignRolesToUser,
  createCustomRole,
  PERMISSIONS,
} from "@/lib/rbac";
import {
  addStageToDraft,
  createWorkflowDraft,
  duplicateWorkflowToCategory,
  publishWorkflowVersion,
  recordApprovalDecision,
  recordFinalResponsibilityDecision,
  setDraftFinalResponsibleRole,
  startWorkflowInstance,
} from "./index";
import {
  ApproverEligibilityError,
  DuplicateDecisionError,
  SelfApprovalProhibitedError,
  WorkflowValidationError,
} from "./errors";

/**
 * Real PostgreSQL-backed integration tests for Issue #83 Phase 1.
 *
 * NOTE: Requires migrations 20261228163000_issue_83_final_responsibility_enums
 * and 20261228163100_issue_83_final_responsibility_schema to be applied to
 * the target disposable test database (e.g. vi_fleet_phase5_test).
 */

function uniqueEmail(prefix = "i83") {
  return `${prefix}-${Date.now()}-${Math.floor(Math.random() * 100000)}@example.com`;
}

async function createTestOrg(name: string) {
  const code = `I83-${Date.now()}-${Math.floor(Math.random() * 1000)}`.slice(0, 20);

  const org = await prisma.organization.create({
    data: {
      name,
      code,
      status: "ACTIVE",
    },
  });

  await prisma.$executeRawUnsafe(
    `SELECT provision_organization_built_in_roles('${org.id}'::uuid);`,
  );

  const department = await prisma.department.create({
    data: {
      organizationId: org.id,
      name: "Issue 83 Test Department",
      status: "ACTIVE",
    },
  });

  return {
    ...org,
    departmentId: department.id,
  };
}

async function createTestUser(params: {
  organizationId: string;
  departmentId?: string;
  roleSlug: string;
  userRole?:
    | "ORGANIZATION_ADMINISTRATOR"
    | "DEPARTMENT_USER"
    | "SYSTEM_ADMINISTRATOR";
}) {
  const role = await prisma.organizationRole.findFirstOrThrow({
    where: {
      organizationId: params.organizationId,
      slug: params.roleSlug,
    },
  });

  const userRole = params.userRole ?? "DEPARTMENT_USER";

  if (userRole === "DEPARTMENT_USER" && !params.departmentId) {
    throw new Error(
      "DEPARTMENT_USER test fixtures require a departmentId.",
    );
  }

  const user = await prisma.user.create({
    data: {
      organizationId: params.organizationId,
      departmentId:
        userRole === "DEPARTMENT_USER"
          ? params.departmentId
          : null,
      email: uniqueEmail(params.roleSlug),
      passwordHash: "test-hash",
      firstName: "Test",
      lastName: params.roleSlug,
      role: userRole,
      status: "ACTIVE",
    },
  });

  await prisma.userRoleAssignment.create({
    data: {
      organizationId: params.organizationId,
      userId: user.id,
      roleId: role.id,
      departmentId:
        role.slug === "department-user"
          ? params.departmentId ?? null
          : null,
      status: "ACTIVE",
    },
  });

  return user;
}

async function publishNormalWorkflow(
  organizationId: string,
  adminId: string,
  approverRoleId: string,
) {
  const { version } = await createWorkflowDraft({
    organizationId,
    category: "NORMAL",
    createdById: adminId,
    restrictToInitiatingRoles: false,
  });

  await addStageToDraft({
    organizationId,
    versionId: version.id,
    name: "Normal Stage 1",
    approvalPolicy: "ANY_ONE",
    approvers: [
      {
        approverType: "ROLE",
        roleId: approverRoleId,
      },
    ],
  });

  return publishWorkflowVersion({
    organizationId,
    versionId: version.id,
    publishedById: adminId,
  });
}

test(
  "I83-DB-1: Fuel and Maintenance require finalResponsibleRoleId at publish; Transportation forbids it",
  async () => {
    const org = await createTestOrg("I83Publish");

    const admin = await createTestUser({
      organizationId: org.id,
      roleSlug: "org-admin",
      userRole: "ORGANIZATION_ADMINISTRATOR",
    });

    const approverRole = await prisma.organizationRole.findFirstOrThrow({
      where: {
        organizationId: org.id,
        slug: "org-admin",
      },
    });

    await publishNormalWorkflow(
      org.id,
      admin.id,
      approverRole.id,
    );

    // Fuel without final role -> rejected.
    const fuelDraft = await createWorkflowDraft({
      organizationId: org.id,
      category: "FUEL_REQUEST",
      createdById: admin.id,
      restrictToInitiatingRoles: false,
    });

    await addStageToDraft({
      organizationId: org.id,
      versionId: fuelDraft.version.id,
      name: "Fuel Stage 1",
      approvalPolicy: "ANY_ONE",
      approvers: [
        {
          approverType: "ROLE",
          roleId: approverRole.id,
        },
      ],
    });

    await assert.rejects(
      () =>
        publishWorkflowVersion({
          organizationId: org.id,
          versionId: fuelDraft.version.id,
          publishedById: admin.id,
        }),
      WorkflowValidationError,
    );

    // Transportation draft rejects final role.
    const execDraft = await createWorkflowDraft({
      organizationId: org.id,
      category: "EXECUTIVE",
      createdById: admin.id,
      restrictToInitiatingRoles: false,
    });

    await assert.rejects(
      () =>
        setDraftFinalResponsibleRole({
          organizationId: org.id,
          versionId: execDraft.version.id,
          finalResponsibleRoleId: approverRole.id,
          actorId: admin.id,
        }),
      WorkflowValidationError,
    );

    // Fuel with valid final role -> publishes cleanly.
    await setDraftFinalResponsibleRole({
      organizationId: org.id,
      versionId: fuelDraft.version.id,
      finalResponsibleRoleId: approverRole.id,
      actorId: admin.id,
    });

    const published = await publishWorkflowVersion({
      organizationId: org.id,
      versionId: fuelDraft.version.id,
      publishedById: admin.id,
    });

    assert.equal(
      published.finalResponsibleRoleId,
      approverRole.id,
    );

    // Duplicating Fuel -> Maintenance preserves finalResponsibleRoleId.
    const duplicated = await duplicateWorkflowToCategory({
      organizationId: org.id,
      sourceWorkflowId: fuelDraft.workflow.id,
      targetCategory: "MAINTENANCE_REQUEST",
      actorId: admin.id,
    });

    assert.equal(
      duplicated.version.finalResponsibleRoleId,
      approverRole.id,
    );
  },
);

test(
  "I83-DB-2: Runtime transition, self-approval block, dynamic role check, and concurrent APPROVE vs REJECT",
  async () => {
    const org = await createTestOrg("I83Runtime");

    const admin = await createTestUser({
      organizationId: org.id,
      roleSlug: "org-admin",
      userRole: "ORGANIZATION_ADMINISTRATOR",
    });

    const requester = await createTestUser({
      organizationId: org.id,
      departmentId: org.departmentId,
      roleSlug: "department-user",
    });

    const stageApprover = await createTestUser({
      organizationId: org.id,
      departmentId: org.departmentId,
      roleSlug: "org-admin",
    });

    const finalUserA = await createTestUser({
      organizationId: org.id,
      departmentId: org.departmentId,
      roleSlug: "department-user",
    });

    const finalUserB = await createTestUser({
      organizationId: org.id,
      departmentId: org.departmentId,
      roleSlug: "department-user",
    });

    const stageRole = await prisma.organizationRole.findFirstOrThrow({
      where: {
        organizationId: org.id,
        slug: "org-admin",
      },
    });

    const finalRole = await createCustomRole(
      org.id,
      admin.id,
      {
        name: "Fuel Final Approver",
        description: "Final decision role",
        scopeAllowed: "ORGANIZATION_ONLY",
        permissionCodes: [PERMISSIONS.ORG_VIEW],
      },
    );

    // Final role is organization-scoped.
    await assignRolesToUser(org.id, admin.id, {
      userId: finalUserA.id,
      assignments: [
        {
          roleId: finalRole.id,
          scope: "ORGANIZATION",
        },
      ],
    });

    await assignRolesToUser(org.id, admin.id, {
      userId: finalUserB.id,
      assignments: [
        {
          roleId: finalRole.id,
          scope: "ORGANIZATION",
        },
      ],
    });

    await publishNormalWorkflow(
      org.id,
      admin.id,
      stageRole.id,
    );

    const fuelDraft = await createWorkflowDraft({
      organizationId: org.id,
      category: "FUEL_REQUEST",
      createdById: admin.id,
      restrictToInitiatingRoles: false,
      finalResponsibleRoleId: finalRole.id,
    });

    await addStageToDraft({
      organizationId: org.id,
      versionId: fuelDraft.version.id,
      name: "Intermediate Stage 1",
      approvalPolicy: "ANY_ONE",
      approvers: [
        {
          approverType: "ROLE",
          roleId: stageRole.id,
        },
      ],
    });

    await publishWorkflowVersion({
      organizationId: org.id,
      versionId: fuelDraft.version.id,
      publishedById: admin.id,
    });

    const started = await startWorkflowInstance({
      organizationId: org.id,
      workflowType: "TRANSPORTATION_REQUEST",
      category: "FUEL_REQUEST",
      entityType: "FUEL_REQUEST",
      entityId: "00000000-0000-0000-0000-000000000099",
      requesterId: requester.id,
    });

    const stageResult = await recordApprovalDecision({
      organizationId: org.id,
      instanceId: started.instance.id,
      approverId: stageApprover.id,
      decisionType: "APPROVE",
    });

    assert.equal(
      stageResult.outcome,
      "FINAL_RESPONSIBILITY_PENDING",
    );

    assert.equal(
      stageResult.instance.status,
      "FINAL_RESPONSIBILITY_PENDING",
    );

    // Requester self-approval blocked.
    await assert.rejects(
      () =>
        recordFinalResponsibilityDecision({
          organizationId: org.id,
          instanceId: started.instance.id,
          approverId: requester.id,
          decisionType: "APPROVE",
        }),
      SelfApprovalProhibitedError,
    );

    // User without exact role blocked.
    await assert.rejects(
      () =>
        recordFinalResponsibilityDecision({
          organizationId: org.id,
          instanceId: started.instance.id,
          approverId: stageApprover.id,
          decisionType: "APPROVE",
        }),
      ApproverEligibilityError,
    );

    // Concurrent APPROVE vs REJECT -> exactly one wins.
    const results = await Promise.allSettled([
      recordFinalResponsibilityDecision({
        organizationId: org.id,
        instanceId: started.instance.id,
        approverId: finalUserA.id,
        decisionType: "APPROVE",
        comment: "Approved by A",
      }),

      recordFinalResponsibilityDecision({
        organizationId: org.id,
        instanceId: started.instance.id,
        approverId: finalUserB.id,
        decisionType: "REJECT",
        comment: "Rejected by B",
      }),
    ]);

    const fulfilled = results.filter(
      (result) => result.status === "fulfilled",
    );

    const rejected = results.filter(
      (result) => result.status === "rejected",
    );

    assert.equal(fulfilled.length, 1);
    assert.equal(rejected.length, 1);

    // Duplicate attempt fails.
    await assert.rejects(
      () =>
        recordFinalResponsibilityDecision({
          organizationId: org.id,
          instanceId: started.instance.id,
          approverId: finalUserA.id,
          decisionType: "APPROVE",
        }),
      DuplicateDecisionError,
    );
  },
);

test(
  "I83-P2-1: Zero-stage Fuel & Maintenance publish with valid final role, reject missing final role, and Transportation rejects zero stages",
  async () => {
    const org = await createTestOrg("I83P2Publish");
    const admin = await createTestUser({
      organizationId: org.id,
      roleSlug: "org-admin",
      userRole: "ORGANIZATION_ADMINISTRATOR",
    });
    const finalRole = await createCustomRole(org.id, admin.id, {
      name: "Zero Stage Final Role",
      description: "Final decision role",
      scopeAllowed: "ORGANIZATION_ONLY",
      permissionCodes: [PERMISSIONS.ORG_VIEW],
    });
    const stageRole = await prisma.organizationRole.findFirstOrThrow({
      where: { organizationId: org.id, slug: "org-admin" },
    });

    await publishNormalWorkflow(org.id, admin.id, stageRole.id);

    // Zero-stage Transportation (EXECUTIVE) MUST still be rejected
    const execDraft = await createWorkflowDraft({
      organizationId: org.id,
      category: "EXECUTIVE",
      createdById: admin.id,
      restrictToInitiatingRoles: false,
    });
    await assert.rejects(
      () =>
        publishWorkflowVersion({
          organizationId: org.id,
          versionId: execDraft.version.id,
          publishedById: admin.id,
        }),
      WorkflowValidationError,
    );

    // Zero-stage Fuel WITHOUT final role MUST be rejected
    const fuelDraft = await createWorkflowDraft({
      organizationId: org.id,
      category: "FUEL_REQUEST",
      createdById: admin.id,
      restrictToInitiatingRoles: false,
    });
    await assert.rejects(
      () =>
        publishWorkflowVersion({
          organizationId: org.id,
          versionId: fuelDraft.version.id,
          publishedById: admin.id,
        }),
      WorkflowValidationError,
    );

    // Zero-stage Fuel WITH valid final role succeeds
    await setDraftFinalResponsibleRole({
      organizationId: org.id,
      versionId: fuelDraft.version.id,
      finalResponsibleRoleId: finalRole.id,
      actorId: admin.id,
    });
    const fuelPublished = await publishWorkflowVersion({
      organizationId: org.id,
      versionId: fuelDraft.version.id,
      publishedById: admin.id,
    });
    assert.equal(fuelPublished.status, "PUBLISHED");
    assert.equal(fuelPublished.stages.length, 0);
    assert.equal(fuelPublished.finalResponsibleRoleId, finalRole.id);

    // Zero-stage Maintenance WITH valid final role succeeds
    const maintDraft = await createWorkflowDraft({
      organizationId: org.id,
      category: "MAINTENANCE_REQUEST",
      createdById: admin.id,
      restrictToInitiatingRoles: false,
      finalResponsibleRoleId: finalRole.id,
    });
    const maintPublished = await publishWorkflowVersion({
      organizationId: org.id,
      versionId: maintDraft.version.id,
      publishedById: admin.id,
    });
    assert.equal(maintPublished.status, "PUBLISHED");
    assert.equal(maintPublished.stages.length, 0);
    assert.equal(maintPublished.finalResponsibleRoleId, finalRole.id);
  },
);

test(
  "I83-P2-2: Zero-stage Fuel & Maintenance enter FINAL_RESPONSIBILITY_PENDING directly, handle missing eligible users, and support final approve/reject",
  async () => {
    const org = await createTestOrg("I83P2Runtime");
    const admin = await createTestUser({
      organizationId: org.id,
      roleSlug: "org-admin",
      userRole: "ORGANIZATION_ADMINISTRATOR",
    });
    const requester = await createTestUser({
      organizationId: org.id,
      departmentId: org.departmentId,
      roleSlug: "department-user",
    });
    const finalApprover = await createTestUser({
      organizationId: org.id,
      departmentId: org.departmentId,
      roleSlug: "department-user",
    });
    const stageRole = await prisma.organizationRole.findFirstOrThrow({
      where: { organizationId: org.id, slug: "org-admin" },
    });
    const finalRole = await createCustomRole(org.id, admin.id, {
      name: "Direct Handover Approver",
      description: "Zero-stage final responsible role",
      scopeAllowed: "ORGANIZATION_ONLY",
      permissionCodes: [PERMISSIONS.ORG_VIEW],
    });

    await publishNormalWorkflow(org.id, admin.id, stageRole.id);

    // Publish zero-stage Fuel and Maintenance with NO eligible users assigned yet
    const fuelDraft = await createWorkflowDraft({
      organizationId: org.id,
      category: "FUEL_REQUEST",
      createdById: admin.id,
      restrictToInitiatingRoles: false,
      finalResponsibleRoleId: finalRole.id,
    });
    await publishWorkflowVersion({
      organizationId: org.id,
      versionId: fuelDraft.version.id,
      publishedById: admin.id,
    });

    const maintDraft = await createWorkflowDraft({
      organizationId: org.id,
      category: "MAINTENANCE_REQUEST",
      createdById: admin.id,
      restrictToInitiatingRoles: false,
      finalResponsibleRoleId: finalRole.id,
    });
    await publishWorkflowVersion({
      organizationId: org.id,
      versionId: maintDraft.version.id,
      publishedById: admin.id,
    });

    // Start zero-stage Fuel with NO eligible users -> stays FINAL_RESPONSIBILITY_PENDING + blocked reason
    const fuelStart = await startWorkflowInstance({
      organizationId: org.id,
      workflowType: "TRANSPORTATION_REQUEST",
      category: "FUEL_REQUEST",
      entityType: "FUEL_REQUEST",
      entityId: "00000000-0000-0000-0000-000000000101",
      requesterId: requester.id,
    });
    assert.equal(fuelStart.outcome, "FINAL_RESPONSIBILITY_PENDING");
    assert.equal(fuelStart.instance.status, "FINAL_RESPONSIBILITY_PENDING");
    assert.equal(fuelStart.missingEligibleUsers, true);
    assert.ok(fuelStart.instance.finalResponsibilityBlockedReason);
    assert.equal(fuelStart.stageInstance, null);

    // Assign active user to finalRole -> approve succeeds
    await assignRolesToUser(org.id, admin.id, {
      userId: finalApprover.id,
      assignments: [{ roleId: finalRole.id }],
    });

    const fuelApproved = await recordFinalResponsibilityDecision({
      organizationId: org.id,
      instanceId: fuelStart.instance.id,
      approverId: finalApprover.id,
      decisionType: "APPROVE",
      comment: "Approved directly after validation",
    });
    assert.equal(fuelApproved.outcome, "WORKFLOW_APPROVED");
    assert.equal(fuelApproved.instance.status, "APPROVED");

    // Start zero-stage Maintenance -> enters FINAL_RESPONSIBILITY_PENDING directly -> reject works
    const maintStart = await startWorkflowInstance({
      organizationId: org.id,
      workflowType: "TRANSPORTATION_REQUEST",
      category: "MAINTENANCE_REQUEST",
      entityType: "MAINTENANCE_REQUEST",
      entityId: "00000000-0000-0000-0000-000000000102",
      requesterId: requester.id,
    });
    assert.equal(maintStart.outcome, "FINAL_RESPONSIBILITY_PENDING");
    assert.equal(maintStart.instance.status, "FINAL_RESPONSIBILITY_PENDING");
    assert.equal(maintStart.missingEligibleUsers, false);
    assert.equal(maintStart.stageInstance, null);

    const maintRejected = await recordFinalResponsibilityDecision({
      organizationId: org.id,
      instanceId: maintStart.instance.id,
      approverId: finalApprover.id,
      decisionType: "REJECT",
      comment: "Insufficient justification",
    });
    assert.equal(maintRejected.outcome, "REJECTED");
    assert.equal(maintRejected.instance.status, "REJECTED");
  },
);
