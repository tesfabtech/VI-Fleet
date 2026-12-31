import assert from "node:assert/strict";
import test from "node:test";
import { prisma } from "@/lib/prisma";
import {
  addStageToDraft,
  createWorkflowDraft,
  publishWorkflowVersion,
  restoreWorkflowFromTrash,
  softDeleteWorkflow,
  TRANSPORTATION_REQUEST_CATEGORIES,
  TRANSPORTATION_REQUEST_CATEGORY_VALUES,
} from "./index";
import { WorkflowConflictError, WorkflowValidationError } from "./errors";

function uniqueSuffix() {
  return `${Date.now()}-${Math.floor(Math.random() * 100000)}`;
}

async function createTestOrg(label: string) {
  const s = uniqueSuffix();
  const org = await prisma.organization.create({
    data: {
      name: `${label} ${s}`,
      code: `P3-${s}`.slice(0, 20),
      status: "ACTIVE",
    },
  });
  await prisma.$executeRawUnsafe(
    `SELECT provision_organization_built_in_roles('${org.id}'::uuid);`,
  );
  return org;
}

async function createTestAdmin(organizationId: string) {
  const s = uniqueSuffix();
  const user = await prisma.user.create({
    data: {
      organizationId,
      firstName: "Admin",
      lastName: "User",
      email: `p3-${s}@example.com`,
      passwordHash: "hashed-pw",
      role: "ORGANIZATION_ADMINISTRATOR",
      status: "ACTIVE",
    },
  });
  const role = await prisma.organizationRole.findFirst({
    where: { organizationId, slug: "org-admin" },
  });
  if (role) {
    await prisma.userRoleAssignment.create({
      data: {
        organizationId,
        userId: user.id,
        roleId: role.id,
        status: "ACTIVE",
      },
    });
  }
  return user;
}

async function publishNormalWorkflow(organizationId: string, adminId: string) {
  const slug = `p3-role-${uniqueSuffix()}`;
  const role = await prisma.organizationRole.create({
    data: {
      organizationId,
      name: `P3 Approver ${slug.slice(-6)}`,
      slug,
      roleType: "CUSTOM",
      scopeAllowed: "ORGANIZATION_OR_DEPARTMENT",
      status: "ACTIVE",
    },
  });
  await prisma.userRoleAssignment.create({
    data: {
      organizationId,
      userId: adminId,
      roleId: role.id,
      status: "ACTIVE",
    },
  });
  const { workflow, version } = await createWorkflowDraft({
    organizationId,
    category: "NORMAL",
    workflowType: "TRANSPORTATION_REQUEST",
    createdById: adminId,
    restrictToInitiatingRoles: false,
  });
  await addStageToDraft({
    organizationId,
    versionId: version.id,
    name: "Normal Stage 1",
    stageOrder: 1,
    approvalPolicy: "ANY_ONE",
    approvers: [{ approverType: "ROLE", roleId: role.id }],
  });
  await publishWorkflowVersion({
    organizationId,
    versionId: version.id,
    publishedById: adminId,
  });
  return workflow;
}

test("P3-1: Exactly seven predefined operational request categories exist with consistent labels", () => {
  assert.equal(TRANSPORTATION_REQUEST_CATEGORY_VALUES.length, 7);
  assert.deepEqual([...TRANSPORTATION_REQUEST_CATEGORY_VALUES], [
    "NORMAL",
    "EMERGENCY",
    "EXECUTIVE",
    "FIELD_OPERATION",
    "LOGISTICS",
    "FUEL_REQUEST",
    "MAINTENANCE_REQUEST",
  ]);
  assert.equal(
    TRANSPORTATION_REQUEST_CATEGORIES.MAINTENANCE_REQUEST.label,
    "Corrective Maintenance Request",
  );
  assert.equal(
    TRANSPORTATION_REQUEST_CATEGORIES.FUEL_REQUEST.label,
    "Fuel Request",
  );
});

test("P3-2: Organization can configure all 7 categories, duplicate category is rejected, and other orgs are isolated", async () => {
  const orgA = await createTestOrg("P3OrgA");
  const orgB = await createTestOrg("P3OrgB");
  const adminA = await createTestAdmin(orgA.id);
  const adminB = await createTestAdmin(orgB.id);

  // Activate NORMAL first (mandatory precondition)
  await publishNormalWorkflow(orgA.id, adminA.id);

  // Create the remaining 6 categories (7 total)
  const additional = TRANSPORTATION_REQUEST_CATEGORY_VALUES.filter(
    (c) => c !== "NORMAL",
  );
  for (const cat of additional) {
    const { workflow } = await createWorkflowDraft({
      organizationId: orgA.id,
      category: cat,
      workflowType: "TRANSPORTATION_REQUEST",
      createdById: adminA.id,
      restrictToInitiatingRoles: false,
    });
    assert.equal(workflow.category, cat);
  }

  const orgACount = await prisma.approvalWorkflow.count({
    where: {
      organizationId: orgA.id,
      workflowType: "TRANSPORTATION_REQUEST",
      ownershipType: "ORGANIZATION",
      deletedAt: null,
    },
  });
  assert.equal(orgACount, 7);

  // Duplicate category rejected with WorkflowConflictError
  await assert.rejects(
    () =>
      createWorkflowDraft({
        organizationId: orgA.id,
        category: "FUEL_REQUEST",
        workflowType: "TRANSPORTATION_REQUEST",
        createdById: adminA.id,
        restrictToInitiatingRoles: false,
      }),
    WorkflowConflictError,
  );

  // Invalid category rejected with WorkflowValidationError referencing operational request category
  await assert.rejects(
    () =>
      createWorkflowDraft({
        organizationId: orgA.id,
        category: "UNKNOWN_CATEGORY" as never,
        workflowType: "TRANSPORTATION_REQUEST",
        createdById: adminA.id,
      }),
    (err: unknown) =>
      err instanceof WorkflowValidationError &&
      err.message.includes("operational request category") &&
      err.message.includes("FUEL_REQUEST") &&
      err.message.includes("MAINTENANCE_REQUEST"),
  );

  // Other organization can independently create all categories
  await publishNormalWorkflow(orgB.id, adminB.id);
  const { workflow: orgBFuel } = await createWorkflowDraft({
    organizationId: orgB.id,
    category: "FUEL_REQUEST",
    workflowType: "TRANSPORTATION_REQUEST",
    createdById: adminB.id,
    restrictToInitiatingRoles: false,
  });
  assert.equal(orgBFuel.organizationId, orgB.id);
  assert.equal(orgBFuel.category, "FUEL_REQUEST");
});

test("P3-3: Concurrent creation for the same category allows only one workflow", async () => {
  const org = await createTestOrg("P3Concur");
  const admin = await createTestAdmin(org.id);
  await publishNormalWorkflow(org.id, admin.id);

  const results = await Promise.allSettled([
    createWorkflowDraft({
      organizationId: org.id,
      category: "MAINTENANCE_REQUEST",
      workflowType: "TRANSPORTATION_REQUEST",
      createdById: admin.id,
      restrictToInitiatingRoles: false,
    }),
    createWorkflowDraft({
      organizationId: org.id,
      category: "MAINTENANCE_REQUEST",
      workflowType: "TRANSPORTATION_REQUEST",
      createdById: admin.id,
      restrictToInitiatingRoles: false,
    }),
  ]);

  const fulfilled = results.filter((r) => r.status === "fulfilled");
  const rejected = results.filter((r) => r.status === "rejected");
  assert.equal(fulfilled.length, 1);
  assert.equal(rejected.length, 1);
  assert.ok(
    rejected[0].status === "rejected" &&
      rejected[0].reason instanceof WorkflowConflictError,
  );
});

test("P3-4: Trashed workflow frees category slot for replacement and blocks restoring original", async () => {
  const org = await createTestOrg("P3TrashRestore");
  const admin = await createTestAdmin(org.id);
  await publishNormalWorkflow(org.id, admin.id);

  // Create original draft for FUEL_REQUEST
  const { workflow: original } = await createWorkflowDraft({
    organizationId: org.id,
    category: "FUEL_REQUEST",
    workflowType: "TRANSPORTATION_REQUEST",
    createdById: admin.id,
    restrictToInitiatingRoles: false,
  });

  // Move original draft to Trash
  const trashed = await softDeleteWorkflow({
    organizationId: org.id,
    workflowId: original.id,
    actorId: admin.id,
    reason: "Replacing with updated fuel workflow draft",
  });
  assert.ok(trashed.deletedAt !== null);

  // Create replacement draft for the same category
  const { workflow: replacement } = await createWorkflowDraft({
    organizationId: org.id,
    category: "FUEL_REQUEST",
    workflowType: "TRANSPORTATION_REQUEST",
    createdById: admin.id,
    restrictToInitiatingRoles: false,
  });
  assert.notEqual(replacement.id, original.id);
  assert.equal(replacement.category, "FUEL_REQUEST");
  assert.equal(replacement.deletedAt, null);

  // Attempt to restore original trashed workflow -> must fail with WorkflowConflictError
  await assert.rejects(
    () =>
      restoreWorkflowFromTrash({
        organizationId: org.id,
        workflowId: original.id,
        actorId: admin.id,
        reason: "Attempt restore while replacement exists",
      }),
    WorkflowConflictError,
  );

  // Verify replacement remains intact and original remains trashed
  const persistedOriginal = await prisma.approvalWorkflow.findUniqueOrThrow({
    where: { id: original.id },
  });
  const persistedReplacement = await prisma.approvalWorkflow.findUniqueOrThrow({
    where: { id: replacement.id },
  });
  assert.ok(persistedOriginal.deletedAt !== null);
  assert.equal(persistedReplacement.deletedAt, null);
  assert.equal(persistedReplacement.category, "FUEL_REQUEST");
});
