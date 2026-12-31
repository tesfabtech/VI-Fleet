import "server-only";

import type { Prisma, TransportationRequestCategory } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { isPlatformOnlyPermission } from "@/lib/rbac";
import {
  recordWorkflowConfigAuditEvent,
  resolveWorkflowActorLabel,
} from "./audit";
import {
  getCanonicalWorkflowNameForCategory,
  isFinalResponsibilityEligibleCategory,
  parseTransportationRequestCategory,
} from "./categories";
import {
  validateFinalResponsibleRoleForConfig,
  validateInitiatingRoleUsersForPublish,
  validateStageRoleUsersForPublish,
} from "./eligibility";
import {
  WorkflowConflictError,
  WorkflowDependencyBlockedError,
  WorkflowImmutableError,
  WorkflowNotFoundError,
  WorkflowProtectedError,
  WorkflowValidationError,
} from "./errors";
import { ensureSystemDefaultWorkflow } from "./resolution";
import type {
  AddStageInput,
  CreateDraftFromVersionInput,
  CreateWorkflowDraftInput,
  DuplicateWorkflowInput,
  PublishVersionInput,
  ReorderStagesInput,
  SetFinalResponsibleRoleInput,
  SetInitiatingRolesInput,
  StageApproverInput,
  StageTrashInput,
  UpdateStageInput,
  WorkflowLifecycleInput,
  WorkflowValidationResult,
} from "./types";

const MAX_ROLES_PER_STAGE = 3;

async function acquireOrgWorkflowLock(
  tx: Prisma.TransactionClient,
  organizationId: string,
) {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`wf-org:${organizationId}`}))`;
}

function assertOrganizationOwnedWorkflow(workflow: {
  ownershipType: string;
  isSystemDefault: boolean;
  deletedAt: Date | null;
}) {
  if (workflow.ownershipType === "SYSTEM_DEFAULT" || workflow.isSystemDefault) {
    throw new WorkflowProtectedError();
  }
  if (workflow.deletedAt !== null) {
    throw new WorkflowNotFoundError(
      "Workflow is in Trash and cannot be modified until restored.",
    );
  }
}

async function validateAndNormalizeRoleApprovers(
  tx: Prisma.TransactionClient,
  organizationId: string,
  approvers: StageApproverInput[],
): Promise<string[]> {
  if (!approvers || approvers.length === 0) {
    throw new WorkflowValidationError(
      "At least one organization role must be assigned to each approval stage.",
    );
  }

  if (approvers.length > MAX_ROLES_PER_STAGE) {
    throw new WorkflowValidationError(
      `An approval stage can have at most ${MAX_ROLES_PER_STAGE} assigned roles.`,
    );
  }

  const seenRoleIds = new Set<string>();
  const normalizedRoleIds: string[] = [];

  for (const approver of approvers) {
    if (approver.approverType !== "ROLE") {
      throw new WorkflowValidationError(
        "Approval stages must be role-based only. Direct individual-user approvers are prohibited.",
      );
    }

    const roleId = approver.roleId?.trim();
    if (!roleId) {
      throw new WorkflowValidationError(
        "Each stage approver must specify a valid organization roleId.",
      );
    }

    if (seenRoleIds.has(roleId)) {
      throw new WorkflowValidationError(
        "Duplicate role assignments are not allowed within the same approval stage.",
      );
    }
    seenRoleIds.add(roleId);

    const role = await tx.organizationRole.findFirst({
      where: { id: roleId, organizationId, deletedAt: null },
      select: { id: true, name: true, status: true },
    });

    if (!role) {
      throw new WorkflowValidationError(
        `Approver role "${roleId}" was not found in this organization.`,
      );
    }
    if (role.status !== "ACTIVE") {
      throw new WorkflowValidationError(
        `Approver role "${role.name}" is inactive and cannot be assigned.`,
      );
    }

    normalizedRoleIds.push(role.id);
  }

  return normalizedRoleIds;
}

async function validateAndNormalizeInitiatingRoles(
  tx: Prisma.TransactionClient,
  organizationId: string,
  roleIds: string[],
): Promise<string[]> {
  const uniqueIds = Array.from(
    new Set(roleIds.map((r) => r.trim()).filter(Boolean)),
  );

  for (const roleId of uniqueIds) {
    const role = await tx.organizationRole.findFirst({
      where: { id: roleId, organizationId, deletedAt: null },
      select: { id: true, name: true, status: true },
    });
    if (!role) {
      throw new WorkflowValidationError(
        `Initiating role "${roleId}" was not found in this organization.`,
      );
    }
    if (role.status !== "ACTIVE") {
      throw new WorkflowValidationError(
        `Initiating role "${role.name}" is inactive and cannot be assigned.`,
      );
    }
  }

  return uniqueIds;
}

async function assertMandatoryNormalActiveForAdditionalCategory(
  tx: Prisma.TransactionClient,
  organizationId: string,
  category: TransportationRequestCategory,
) {
  if (category === "NORMAL") return;

  const activeNormal = await tx.approvalWorkflow.findFirst({
    where: {
      organizationId,
      workflowType: "TRANSPORTATION_REQUEST",
      ownershipType: "ORGANIZATION",
      category: "NORMAL",
      status: "ACTIVE",
      deletedAt: null,
      currentVersionId: { not: null },
    },
    include: {
      currentVersion: { select: { status: true } },
    },
  });

  if (!activeNormal || activeNormal.currentVersion?.status !== "PUBLISHED") {
    throw new WorkflowValidationError(
      `Your organization must publish and activate the NORMAL workflow before configuring or activating "${category}".`,
    );
  }
}

/**
 * Creates a new organization-owned ApprovalWorkflow along with its initial DRAFT version (v1).
 * For TRANSPORTATION_REQUEST:
 * - Enforces one customized workflow per predefined category (max 7).
 * - Automatically generates the canonical workflow name from the category.
 * - Requires NORMAL to be published & active before creating additional category workflows.
 * - Starts in DRAFT status (never ACTIVE before publication).
 */
export async function createWorkflowDraft(input: CreateWorkflowDraftInput) {
  const {
    organizationId,
    description,
    workflowType = "TRANSPORTATION_REQUEST",
    createdById,
    restrictToInitiatingRoles = true,
    initiatingRoleIds = [],
    finalResponsibleRoleId = null,
  } = input;

  const trimmedType = workflowType.trim() || "TRANSPORTATION_REQUEST";
  const isTransportWorkflow = trimmedType === "TRANSPORTATION_REQUEST";

  let resolvedCategory: TransportationRequestCategory | null = null;
  let resolvedName: string;

  if (isTransportWorkflow) {
    resolvedCategory = parseTransportationRequestCategory(input.category);
    if (!resolvedCategory) {
      throw new WorkflowValidationError(
        "A valid operational request category (NORMAL, EMERGENCY, EXECUTIVE, FIELD_OPERATION, LOGISTICS, FUEL_REQUEST, or MAINTENANCE_REQUEST) is required.",
      );
    }
    resolvedName = getCanonicalWorkflowNameForCategory(resolvedCategory);
  } else {
    if (!input.name || input.name.trim().length === 0) {
      throw new WorkflowValidationError("Workflow name is required.");
    }
    resolvedName = input.name.trim();
  }

  return prisma.$transaction(async (tx) => {
    await acquireOrgWorkflowLock(tx, organizationId);
    await ensureSystemDefaultWorkflow(organizationId, tx);

    if (createdById) {
      const creator = await tx.user.findFirst({
        where: { id: createdById, organizationId, deletedAt: null },
      });
      if (!creator) {
        throw new WorkflowNotFoundError("Creator user not found in organization.");
      }
    }

    if (isTransportWorkflow && resolvedCategory) {
      await assertMandatoryNormalActiveForAdditionalCategory(
        tx,
        organizationId,
        resolvedCategory,
      );

      const existingCategoryWf = await tx.approvalWorkflow.findFirst({
        where: {
          organizationId,
          workflowType: "TRANSPORTATION_REQUEST",
          ownershipType: "ORGANIZATION",
          category: resolvedCategory,
          deletedAt: null,
        },
        select: { id: true, name: true, status: true },
      });

      if (existingCategoryWf) {
        throw new WorkflowConflictError(
          `A customized workflow for "${resolvedCategory}" (${existingCategoryWf.name}) already exists in your organization.`,
        );
      }

      const existingCount = await tx.approvalWorkflow.count({
        where: {
          organizationId,
          workflowType: "TRANSPORTATION_REQUEST",
          ownershipType: "ORGANIZATION",
          deletedAt: null,
        },
      });
      if (existingCount >= 7) {
        throw new WorkflowConflictError(
          "Maximum limit reached: an organization can have a maximum of 7 non-trashed operational workflows (one per category).",
        );
      }
    }

    const normalizedInitiatingRoleIds = await validateAndNormalizeInitiatingRoles(
      tx,
      organizationId,
      initiatingRoleIds,
    );

    const trimmedFinalRoleId = finalResponsibleRoleId?.trim() || null;
    if (trimmedFinalRoleId) {
      if (!isFinalResponsibilityEligibleCategory(resolvedCategory)) {
        throw new WorkflowValidationError(
          "Configurable final responsibility is only supported for FUEL_REQUEST and MAINTENANCE_REQUEST workflows. Transportation retains its fixed Transport Manager handover.",
        );
      }
      const roleCheck = await validateFinalResponsibleRoleForConfig({
        organizationId,
        roleId: trimmedFinalRoleId,
        tx,
      });
      if (!roleCheck.valid) {
        throw new WorkflowValidationError(roleCheck.error ?? "Invalid final responsible role.");
      }
    }

    const workflow = await tx.approvalWorkflow.create({
      data: {
        organizationId,
        name: resolvedName,
        description: description?.trim() ?? null,
        workflowType: trimmedType,
        ownershipType: "ORGANIZATION",
        isSystemDefault: false,
        category: resolvedCategory,
        status: "DRAFT",
        createdById: createdById ?? null,
      },
    });

    const version = await tx.approvalWorkflowVersion.create({
      data: {
        organizationId,
        workflowId: workflow.id,
        versionNumber: 1,
        status: "DRAFT",
        restrictToInitiatingRoles: isTransportWorkflow
          ? restrictToInitiatingRoles
          : false,
        finalResponsibleRoleId: isFinalResponsibilityEligibleCategory(resolvedCategory)
          ? trimmedFinalRoleId
          : null,
      },
    });

    for (const roleId of normalizedInitiatingRoleIds) {
      await tx.approvalWorkflowInitiatingRole.create({
        data: {
          organizationId,
          versionId: version.id,
          roleId,
        },
      });
    }

    const actorLabel = await resolveWorkflowActorLabel(
      tx,
      organizationId,
      createdById,
    );
    await recordWorkflowConfigAuditEvent(tx, {
      organizationId,
      workflowId: workflow.id,
      versionId: version.id,
      action: "WORKFLOW_CREATED",
      actorId: createdById ?? null,
      actorLabel,
      entityLabel: workflow.name,
      metadata: {
        category: resolvedCategory,
        workflowType: trimmedType,
        versionNumber: 1,
      },
    });

    return { workflow, version };
  }, { timeout: 15000, maxWait: 10000 });
}

/**
 * Duplicates the protected system default (or another published/draft workflow)
 * into an independent organization-owned DRAFT workflow for a target category.
 */
export async function duplicateWorkflowToCategory(input: DuplicateWorkflowInput) {
  const { organizationId, sourceWorkflowId, targetCategory, actorId, description } = input;

  const parsedCategory = parseTransportationRequestCategory(targetCategory);
  if (!parsedCategory) {
    throw new WorkflowValidationError("Invalid target category.");
  }

  return prisma.$transaction(async (tx) => {
    await acquireOrgWorkflowLock(tx, organizationId);
    await ensureSystemDefaultWorkflow(organizationId, tx);

    const actor = await tx.user.findFirst({
      where: {
        id: actorId,
        organizationId,
        status: "ACTIVE",
        deletedAt: null,
        role: { not: "SYSTEM_ADMINISTRATOR" },
      },
    });
    if (!actor) {
      throw new WorkflowNotFoundError("Actor not found or inactive in organization.");
    }

    const source = await tx.approvalWorkflow.findFirst({
      where: {
        id: sourceWorkflowId,
        organizationId,
        deletedAt: null,
      },
      include: {
        currentVersion: {
          include: {
            initiatingRoles: true,
            stages: {
              where: { deletedAt: null },
              orderBy: { stageOrder: "asc" },
              include: { approvers: true },
            },
          },
        },
        versions: {
          orderBy: { versionNumber: "desc" },
          take: 1,
          include: {
            initiatingRoles: true,
            stages: {
              where: { deletedAt: null },
              orderBy: { stageOrder: "asc" },
              include: { approvers: true },
            },
          },
        },
      },
    });

    if (!source) {
      throw new WorkflowNotFoundError("Source workflow not found in organization.");
    }

    await assertMandatoryNormalActiveForAdditionalCategory(
      tx,
      organizationId,
      parsedCategory,
    );

    const existingCategoryWf = await tx.approvalWorkflow.findFirst({
      where: {
        organizationId,
        workflowType: "TRANSPORTATION_REQUEST",
        ownershipType: "ORGANIZATION",
        category: parsedCategory,
        deletedAt: null,
      },
      select: { id: true, name: true },
    });

    if (existingCategoryWf) {
      throw new WorkflowConflictError(
        `A customized workflow for "${parsedCategory}" already exists (${existingCategoryWf.name}).`,
      );
    }

    const sourceVersion = source.currentVersion ?? source.versions[0];
    if (!sourceVersion) {
      throw new WorkflowValidationError(
        "Source workflow has no version available to duplicate.",
      );
    }

    const canonicalName = getCanonicalWorkflowNameForCategory(parsedCategory);

    // Pre-select default department-user role as initial initiating role when duplicating system default
    let initialRoleIds = sourceVersion.initiatingRoles.map((r) => r.roleId);
    if (initialRoleIds.length === 0) {
      const deptUserRole = await tx.organizationRole.findFirst({
        where: {
          organizationId,
          slug: "department-user",
          status: "ACTIVE",
          deletedAt: null,
        },
        select: { id: true },
      });
      if (deptUserRole) {
        initialRoleIds = [deptUserRole.id];
      }
    }

    const newWorkflow = await tx.approvalWorkflow.create({
      data: {
        organizationId,
        name: canonicalName,
        description:
          description !== undefined
            ? description?.trim() || null
            : source.description,
        workflowType: "TRANSPORTATION_REQUEST",
        ownershipType: "ORGANIZATION",
        isSystemDefault: false,
        category: parsedCategory,
        status: "DRAFT",
        duplicatedFromWorkflowId: source.id,
        createdById: actorId,
      },
    });

    let copiedFinalResponsibleRoleId: string | null = null;
    if (
      isFinalResponsibilityEligibleCategory(parsedCategory) &&
      isFinalResponsibilityEligibleCategory(source.category) &&
      sourceVersion.finalResponsibleRoleId
    ) {
      const roleCheck = await validateFinalResponsibleRoleForConfig({
        organizationId,
        roleId: sourceVersion.finalResponsibleRoleId,
        tx,
      });
      if (!roleCheck.valid) {
        throw new WorkflowValidationError(
          `Cannot copy final responsible role from source workflow: ${roleCheck.error ?? "Role is inactive or unavailable."}`,
        );
      }
      copiedFinalResponsibleRoleId = sourceVersion.finalResponsibleRoleId;
    }

    const newVersion = await tx.approvalWorkflowVersion.create({
      data: {
        organizationId,
        workflowId: newWorkflow.id,
        versionNumber: 1,
        status: "DRAFT",
        restrictToInitiatingRoles: true,
        finalResponsibleRoleId: copiedFinalResponsibleRoleId,
      },
    });

    for (const roleId of initialRoleIds) {
      await tx.approvalWorkflowInitiatingRole.create({
        data: {
          organizationId,
          versionId: newVersion.id,
          roleId,
        },
      });
    }

    let nextOrder = 1;
    for (const srcStage of sourceVersion.stages) {
      const roleApprovers = srcStage.approvers.filter(
        (a) => a.approverType === "ROLE" && a.roleId !== null,
      );
      if (roleApprovers.length === 0) continue;

      const createdStage = await tx.approvalWorkflowStage.create({
        data: {
          organizationId,
          versionId: newVersion.id,
          name: srcStage.name,
          description: srcStage.description,
          stageOrder: nextOrder++,
          isOptional: srcStage.isOptional,
          approvalPolicy: srcStage.approvalPolicy,
          requiredPermissionCode: srcStage.requiredPermissionCode,
        },
      });

      for (const app of roleApprovers.slice(0, MAX_ROLES_PER_STAGE)) {
        await tx.approvalStageApprover.create({
          data: {
            organizationId,
            stageId: createdStage.id,
            approverType: "ROLE",
            userId: null,
            roleId: app.roleId!,
          },
        });
      }
    }

    const actorLabel = await resolveWorkflowActorLabel(tx, organizationId, actorId);
    await recordWorkflowConfigAuditEvent(tx, {
      organizationId,
      workflowId: newWorkflow.id,
      versionId: newVersion.id,
      action: "WORKFLOW_DUPLICATED",
      actorId,
      actorLabel,
      entityLabel: newWorkflow.name,
      metadata: {
        sourceWorkflowId: source.id,
        sourceWorkflowName: source.name,
        targetCategory: parsedCategory,
      },
    });

    const hydratedVersion = await tx.approvalWorkflowVersion.findUniqueOrThrow({
      where: { id: newVersion.id },
      include: {
        initiatingRoles: { include: { role: true } },
        stages: {
          where: { deletedAt: null },
          orderBy: { stageOrder: "asc" },
          include: { approvers: { include: { role: true } } },
        },
      },
    });

    return { workflow: newWorkflow, version: hydratedVersion };
  }, { timeout: 15000, maxWait: 10000 });
}

/**
 * Updates the configured final responsible role on a DRAFT Fuel or Maintenance workflow version.
 * Rejects Transportation categories, System Default workflows, published/archived versions,
 * and invalid/inactive/cross-organization roles.
 */
export async function setDraftFinalResponsibleRole(
  input: SetFinalResponsibleRoleInput,
) {
  const { organizationId, versionId, finalResponsibleRoleId, actorId } = input;

  return prisma.$transaction(async (tx) => {
    const version = await tx.approvalWorkflowVersion.findFirst({
      where: { id: versionId, organizationId },
      include: { workflow: true },
    });

    if (!version) {
      throw new WorkflowNotFoundError("Workflow version not found.");
    }

    assertOrganizationOwnedWorkflow(version.workflow);

    if (version.status !== "DRAFT") {
      throw new WorkflowImmutableError(
        `Cannot modify final responsible role on a ${version.status.toLowerCase()} workflow version.`,
      );
    }

    if (!isFinalResponsibilityEligibleCategory(version.workflow.category)) {
      throw new WorkflowValidationError(
        "Configurable final responsibility is only available for FUEL_REQUEST and MAINTENANCE_REQUEST workflows. Transportation retains its fixed Transport Manager handover.",
      );
    }

    const trimmedRoleId = finalResponsibleRoleId?.trim() || null;
    let roleName: string | null = null;
    if (trimmedRoleId) {
      const roleCheck = await validateFinalResponsibleRoleForConfig({
        organizationId,
        roleId: trimmedRoleId,
        tx,
      });
      if (!roleCheck.valid) {
        throw new WorkflowValidationError(
          roleCheck.error ?? "Invalid final responsible role.",
        );
      }
      roleName = roleCheck.role?.name ?? null;
    }

    const previousRoleId = version.finalResponsibleRoleId ?? null;

    const updated = await tx.approvalWorkflowVersion.update({
      where: { id: version.id },
      data: {
        finalResponsibleRoleId: trimmedRoleId,
      },
      include: {
        finalResponsibleRole: {
          select: { id: true, name: true, slug: true, status: true },
        },
      },
    });

    const actorLabel = await resolveWorkflowActorLabel(
      tx,
      organizationId,
      actorId,
    );
    await recordWorkflowConfigAuditEvent(tx, {
      organizationId,
      workflowId: version.workflowId,
      versionId: version.id,
      action: "FINAL_RESPONSIBLE_ROLE_UPDATED",
      actorId: actorId ?? null,
      actorLabel,
      entityLabel: `${version.workflow.name} (v${version.versionNumber})`,
      metadata: {
        category: version.workflow.category,
        versionNumber: version.versionNumber,
        previousFinalResponsibleRoleId: previousRoleId,
        finalResponsibleRoleId: trimmedRoleId,
        finalResponsibleRoleName: roleName,
      },
    });

    return updated;
  });
}

/**
 * Updates initiating-role configuration on a DRAFT workflow version.
 */
export async function setDraftInitiatingRoles(input: SetInitiatingRolesInput) {
  const { organizationId, versionId, restrictToInitiatingRoles, roleIds } = input;

  return prisma.$transaction(async (tx) => {
    const version = await tx.approvalWorkflowVersion.findFirst({
      where: { id: versionId, organizationId },
      include: { workflow: true },
    });

    if (!version) {
      throw new WorkflowNotFoundError("Workflow version not found.");
    }

    assertOrganizationOwnedWorkflow(version.workflow);

    if (version.status !== "DRAFT") {
      throw new WorkflowImmutableError(
        `Cannot modify initiating roles on a ${version.status.toLowerCase()} workflow version.`,
      );
    }

    const normalizedRoleIds = await validateAndNormalizeInitiatingRoles(
      tx,
      organizationId,
      roleIds,
    );

    await tx.approvalWorkflowVersion.update({
      where: { id: version.id },
      data: { restrictToInitiatingRoles },
    });

    await tx.approvalWorkflowInitiatingRole.deleteMany({
      where: { versionId: version.id, organizationId },
    });

    for (const roleId of normalizedRoleIds) {
      await tx.approvalWorkflowInitiatingRole.create({
        data: {
          organizationId,
          versionId: version.id,
          roleId,
        },
      });
    }

    return tx.approvalWorkflowVersion.findUniqueOrThrow({
      where: { id: version.id },
      include: {
        initiatingRoles: {
          include: {
            role: { select: { id: true, name: true, slug: true, scopeAllowed: true } },
          },
        },
      },
    });
  });
}

/**
 * Adds a role-based approval stage (1..3 roles) to a DRAFT workflow version.
 */
export async function addStageToDraft(input: AddStageInput) {
  const {
    organizationId,
    versionId,
    name,
    description,
    stageOrder,
    isOptional = false,
    approvalPolicy = "ANY_ONE",
    requiredPermissionCode,
    approvers,
  } = input;

  if (!name || name.trim().length === 0) {
    throw new WorkflowValidationError("Stage name is required.");
  }

  return prisma.$transaction(async (tx) => {
    const version = await tx.approvalWorkflowVersion.findFirst({
      where: { id: versionId, organizationId },
      include: {
        workflow: true,
        stages: { where: { deletedAt: null }, orderBy: { stageOrder: "asc" } },
      },
    });

    if (!version) {
      throw new WorkflowNotFoundError("Workflow version not found.");
    }

    assertOrganizationOwnedWorkflow(version.workflow);

    if (version.status !== "DRAFT") {
      throw new WorkflowImmutableError(
        `Cannot add stages to a ${version.status.toLowerCase()} workflow version.`,
      );
    }

    if (requiredPermissionCode) {
      if (isPlatformOnlyPermission(requiredPermissionCode)) {
        throw new WorkflowValidationError(
          `Permission "${requiredPermissionCode}" is platform-only and cannot be required for organization workflows.`,
        );
      }
      const perm = await tx.permission.findUnique({
        where: { code: requiredPermissionCode },
      });
      if (!perm || perm.isPlatformOnly) {
        throw new WorkflowValidationError(
          `Invalid permission code "${requiredPermissionCode}". Permission does not exist in the catalog.`,
        );
      }
    }

    const roleIds = await validateAndNormalizeRoleApprovers(
      tx,
      organizationId,
      approvers,
    );

    let computedOrder: number;
    if (typeof stageOrder === "number" && stageOrder > 0) {
      computedOrder = stageOrder;
    } else {
      const maxOrder = version.stages.reduce(
        (max, s) => (s.stageOrder > max ? s.stageOrder : max),
        0,
      );
      computedOrder = maxOrder + 1;
    }

    const stage = await tx.approvalWorkflowStage.create({
      data: {
        organizationId,
        versionId,
        name: name.trim(),
        description: description?.trim() ?? null,
        stageOrder: computedOrder,
        isOptional,
        approvalPolicy,
        requiredPermissionCode: requiredPermissionCode?.trim() ?? null,
      },
    });

    for (const roleId of roleIds) {
      await tx.approvalStageApprover.create({
        data: {
          organizationId,
          stageId: stage.id,
          approverType: "ROLE",
          userId: null,
          roleId,
        },
      });
    }

    return tx.approvalWorkflowStage.findUniqueOrThrow({
      where: { id: stage.id },
      include: {
        approvers: {
          include: {
            role: { select: { id: true, name: true, slug: true } },
          },
        },
      },
    });
  });
}

/**
 * Updates an existing non-deleted stage in a DRAFT workflow version.
 */
export async function updateDraftStage(input: UpdateStageInput) {
  const {
    organizationId,
    stageId,
    name,
    description,
    isOptional,
    approvalPolicy,
    requiredPermissionCode,
    approvers,
  } = input;

  return prisma.$transaction(async (tx) => {
    const stage = await tx.approvalWorkflowStage.findFirst({
      where: { id: stageId, organizationId, deletedAt: null },
      include: { version: { include: { workflow: true } } },
    });

    if (!stage) {
      throw new WorkflowNotFoundError("Stage not found.");
    }

    assertOrganizationOwnedWorkflow(stage.version.workflow);

    if (stage.version.status !== "DRAFT") {
      throw new WorkflowImmutableError(
        `Cannot update stage of a ${stage.version.status.toLowerCase()} workflow version.`,
      );
    }

    if (name !== undefined && name.trim().length === 0) {
      throw new WorkflowValidationError("Stage name cannot be empty.");
    }

    if (requiredPermissionCode) {
      if (isPlatformOnlyPermission(requiredPermissionCode)) {
        throw new WorkflowValidationError(
          `Permission "${requiredPermissionCode}" is platform-only and cannot be required for organization workflows.`,
        );
      }
      const perm = await tx.permission.findUnique({
        where: { code: requiredPermissionCode },
      });
      if (!perm || perm.isPlatformOnly) {
        throw new WorkflowValidationError(
          `Invalid permission code "${requiredPermissionCode}". Permission does not exist in the catalog.`,
        );
      }
    }

    let nextRoleIds: string[] | undefined;
    if (approvers !== undefined) {
      nextRoleIds = await validateAndNormalizeRoleApprovers(
        tx,
        organizationId,
        approvers,
      );
    }

    const updatedStage = await tx.approvalWorkflowStage.update({
      where: { id: stageId },
      data: {
        ...(name !== undefined ? { name: name.trim() } : {}),
        ...(description !== undefined
          ? { description: description?.trim() ?? null }
          : {}),
        ...(isOptional !== undefined ? { isOptional } : {}),
        ...(approvalPolicy !== undefined ? { approvalPolicy } : {}),
        ...(requiredPermissionCode !== undefined
          ? { requiredPermissionCode: requiredPermissionCode?.trim() ?? null }
          : {}),
      },
    });

    if (nextRoleIds !== undefined) {
      await tx.approvalStageApprover.deleteMany({
        where: { stageId },
      });

      for (const roleId of nextRoleIds) {
        await tx.approvalStageApprover.create({
          data: {
            organizationId,
            stageId: stage.id,
            approverType: "ROLE",
            userId: null,
            roleId,
          },
        });
      }
    }

    return tx.approvalWorkflowStage.findUniqueOrThrow({
      where: { id: updatedStage.id },
      include: {
        approvers: {
          include: {
            role: { select: { id: true, name: true, slug: true } },
          },
        },
      },
    });
  });
}

/**
 * Reorders active (non-deleted) stages of a DRAFT workflow version consecutively 1..N.
 */
export async function reorderDraftStages(input: ReorderStagesInput) {
  const { organizationId, versionId, stageOrders } = input;

  return prisma.$transaction(async (tx) => {
    const version = await tx.approvalWorkflowVersion.findFirst({
      where: { id: versionId, organizationId },
      include: {
        workflow: true,
        stages: { where: { deletedAt: null } },
      },
    });

    if (!version) {
      throw new WorkflowNotFoundError("Workflow version not found.");
    }

    assertOrganizationOwnedWorkflow(version.workflow);

    if (version.status !== "DRAFT") {
      throw new WorkflowImmutableError(
        `Cannot reorder stages of a ${version.status.toLowerCase()} workflow version.`,
      );
    }

    if (stageOrders.length !== version.stages.length) {
      throw new WorkflowValidationError(
        `All ${version.stages.length} active stages must be included in the reordering input.`,
      );
    }

    const activeIds = new Set(version.stages.map((s) => s.id));
    for (const item of stageOrders) {
      if (!activeIds.has(item.stageId)) {
        throw new WorkflowValidationError(
          "Reorder input contains an invalid or deleted stage ID.",
        );
      }
    }

    const orders = stageOrders.map((s) => s.stageOrder).sort((a, b) => a - b);
    for (let i = 0; i < orders.length; i++) {
      if (orders[i] !== i + 1) {
        throw new WorkflowValidationError(
          "Stage orders must form a consecutive sequence starting from 1 (e.g. 1, 2, 3).",
        );
      }
    }

    for (const item of stageOrders) {
      await tx.approvalWorkflowStage.update({
        where: { id: item.stageId },
        data: { stageOrder: item.stageOrder + 100000 },
      });
    }

    for (const item of stageOrders) {
      await tx.approvalWorkflowStage.update({
        where: { id: item.stageId },
        data: { stageOrder: item.stageOrder },
      });
    }

    return tx.approvalWorkflowStage.findMany({
      where: { versionId, organizationId, deletedAt: null },
      orderBy: { stageOrder: "asc" },
      include: { approvers: true },
    });
  });
}

/**
 * Permanently removes an unused stage directly from a DRAFT version and re-sequences remaining active stages.
 * (Soft-delete to Trash is exposed via `softDeleteDraftStage`.)
 */
export async function removeDraftStage(params: {
  organizationId: string;
  stageId: string;
}) {
  const { organizationId, stageId } = params;

  return prisma.$transaction(async (tx) => {
    const stage = await tx.approvalWorkflowStage.findFirst({
      where: { id: stageId, organizationId },
      include: { version: { include: { workflow: true } } },
    });

    if (!stage) {
      throw new WorkflowNotFoundError("Stage not found.");
    }

    assertOrganizationOwnedWorkflow(stage.version.workflow);

    if (stage.version.status !== "DRAFT") {
      throw new WorkflowImmutableError(
        `Cannot remove stage from a ${stage.version.status.toLowerCase()} workflow version.`,
      );
    }

    const versionId = stage.versionId;

    await tx.approvalWorkflowStage.delete({
      where: { id: stageId },
    });

    const remainingStages = await tx.approvalWorkflowStage.findMany({
      where: { versionId, organizationId, deletedAt: null },
      orderBy: { stageOrder: "asc" },
    });

    for (let i = 0; i < remainingStages.length; i++) {
      const newOrder = i + 1;
      if (remainingStages[i].stageOrder !== newOrder) {
        await tx.approvalWorkflowStage.update({
          where: { id: remainingStages[i].id },
          data: { stageOrder: newOrder },
        });
      }
    }

    return { removedStageId: stageId };
  });
}

/**
 * Comprehensive server-side validation for publishing or reactivating a workflow version.
 */
export async function validateWorkflowVersionInternal(params: {
  tx: Prisma.TransactionClient;
  organizationId: string;
  versionId: string;
  expectedVersionStatus: "DRAFT" | "PUBLISHED";
  ignoreMandatoryNormal?: boolean;
}): Promise<WorkflowValidationResult> {
  const {
    tx,
    organizationId,
    versionId,
    expectedVersionStatus,
    ignoreMandatoryNormal = false,
  } = params;

  const org = await tx.organization.findFirst({
    where: { id: organizationId, status: "ACTIVE", deletedAt: null },
    select: { id: true },
  });
  if (!org) {
    return { valid: false, errors: ["Organization is inactive or deleted."] };
  }

  const version = await tx.approvalWorkflowVersion.findFirst({
    where: { id: versionId, organizationId },
    include: {
      workflow: true,
      initiatingRoles: {
        include: { role: true },
      },
      stages: {
        where: { deletedAt: null },
        orderBy: { stageOrder: "asc" },
        include: {
          approvers: {
            include: {
              role: true,
              user: true,
            },
          },
        },
      },
    },
  });

  if (!version) {
    return { valid: false, errors: ["Workflow version not found."] };
  }

  const errors: string[] = [];
  const wf = version.workflow;

  if (wf.ownershipType === "SYSTEM_DEFAULT" || wf.isSystemDefault) {
    errors.push("Protected system default workflows cannot be published or modified.");
  }
  if (wf.deletedAt !== null) {
    errors.push("Soft-deleted workflows in Trash cannot be published or activated.");
  }

  if (version.status !== expectedVersionStatus) {
    errors.push(
      `Workflow version is ${version.status.toLowerCase()}, expected ${expectedVersionStatus.toLowerCase()}.`,
    );
  }

  const isTransportWorkflow = wf.workflowType === "TRANSPORTATION_REQUEST";
  if (isTransportWorkflow) {
    if (!wf.category || !parseTransportationRequestCategory(wf.category)) {
      errors.push("Workflow must be assigned to one of the seven valid operational request categories.");
    } else {
      // Category uniqueness check
      const duplicateCategoryWf = await tx.approvalWorkflow.findFirst({
        where: {
          organizationId,
          id: { not: wf.id },
          workflowType: "TRANSPORTATION_REQUEST",
          ownershipType: "ORGANIZATION",
          category: wf.category,
          deletedAt: null,
        },
        select: { id: true },
      });
      if (duplicateCategoryWf) {
        errors.push(`Another workflow already owns category "${wf.category}".`);
      }

      if (!ignoreMandatoryNormal && wf.category !== "NORMAL") {
        const activeNormal = await tx.approvalWorkflow.findFirst({
          where: {
            organizationId,
            workflowType: "TRANSPORTATION_REQUEST",
            ownershipType: "ORGANIZATION",
            category: "NORMAL",
            status: "ACTIVE",
            deletedAt: null,
            currentVersionId: { not: null },
          },
          include: { currentVersion: { select: { status: true } } },
        });
        if (!activeNormal || activeNormal.currentVersion?.status !== "PUBLISHED") {
          errors.push(
            `The NORMAL workflow must be published and active before publishing or activating "${wf.category}".`,
          );
        }
      }
    }

    // Initiating role checks
    if (version.restrictToInitiatingRoles) {
      if (version.initiatingRoles.length === 0) {
        errors.push(
          "At least one active initiating role must be configured for this workflow.",
        );
      } else {
        const initErrors = await validateInitiatingRoleUsersForPublish({
          organizationId,
          roleIds: version.initiatingRoles.map((r) => r.roleId),
          tx,
        });
        errors.push(...initErrors);
      }
    }
  }

  // Phase 2: Zero intermediate approval stages are permitted ONLY for FUEL_REQUEST
  // and MAINTENANCE_REQUEST (which still require a valid finalResponsibleRoleId below).
  // Transportation workflows must always contain at least one active approval stage.
  if (
    version.stages.length === 0 &&
    !isFinalResponsibilityEligibleCategory(wf.category)
  ) {
    errors.push("Workflow must contain at least one active approval stage.");
  }

  // Final responsibility validation (Phase 1: mandatory for Fuel & Maintenance; forbidden for Transportation)
  if (isFinalResponsibilityEligibleCategory(wf.category)) {
    if (!version.finalResponsibleRoleId) {
      errors.push(
        `A valid final responsible role must be configured before publishing or activating a ${wf.category} workflow.`,
      );
    } else {
      const roleCheck = await validateFinalResponsibleRoleForConfig({
        organizationId,
        roleId: version.finalResponsibleRoleId,
        tx,
      });
      if (!roleCheck.valid) {
        errors.push(roleCheck.error ?? "Invalid final responsible role.");
      }
    }
  } else if (version.finalResponsibleRoleId) {
    errors.push(
      "Configurable final responsibility is only allowed for FUEL_REQUEST and MAINTENANCE_REQUEST workflows. Transportation retains its fixed Transport Manager handover.",
    );
  }

  // Consecutive stage ordering 1..N
  const orders = version.stages.map((s) => s.stageOrder);
  for (let i = 0; i < orders.length; i++) {
    if (orders[i] !== i + 1) {
      errors.push(
        `Stage orders must be consecutive starting from 1. Found order ${orders[i]} at position ${i + 1}.`,
      );
      break;
    }
  }

  for (const stage of version.stages) {
    if (!stage.name || stage.name.trim().length === 0) {
      errors.push(`Stage at order ${stage.stageOrder} must have a name.`);
    }

    if (stage.requiredPermissionCode) {
      if (isPlatformOnlyPermission(stage.requiredPermissionCode)) {
        errors.push(
          `Stage "${stage.name}" specifies platform-only permission "${stage.requiredPermissionCode}".`,
        );
      } else {
        const perm = await tx.permission.findUnique({
          where: { code: stage.requiredPermissionCode },
        });
        if (!perm || perm.isPlatformOnly) {
          errors.push(
            `Stage "${stage.name}" specifies invalid permission "${stage.requiredPermissionCode}".`,
          );
        }
      }
    }

    const userApprovers = stage.approvers.filter((a) => a.approverType === "USER");
    if (userApprovers.length > 0) {
      errors.push(
        `Stage "${stage.name}" contains direct user approvers, which are prohibited. Assign organization roles only.`,
      );
    }

    const roleApprovers = stage.approvers.filter((a) => a.approverType === "ROLE");
    if (roleApprovers.length === 0) {
      errors.push(
        `Stage "${stage.name}" (order ${stage.stageOrder}) must have at least one role assigned.`,
      );
      continue;
    }

    if (roleApprovers.length > MAX_ROLES_PER_STAGE) {
      errors.push(
        `Stage "${stage.name}" assigns ${roleApprovers.length} roles; maximum allowed per stage is ${MAX_ROLES_PER_STAGE}.`,
      );
    }

    const roleIds = roleApprovers
      .map((a) => a.roleId)
      .filter((id): id is string => Boolean(id));
    if (new Set(roleIds).size !== roleIds.length) {
      errors.push(`Stage "${stage.name}" contains duplicate role assignments.`);
    }

    const roleUserErrors = await validateStageRoleUsersForPublish({
      organizationId,
      stageName: stage.name,
      roleIds,
      approvalPolicy: stage.approvalPolicy,
      requiredPermissionCode: stage.requiredPermissionCode,
      tx,
    });
    errors.push(...roleUserErrors);
  }

  return {
    valid: errors.length === 0,
    errors,
  };
}

/**
 * Validates a DRAFT workflow version prior to publication.
 */
export async function validateWorkflowDraft(params: {
  organizationId: string;
  versionId: string;
}): Promise<WorkflowValidationResult> {
  return prisma.$transaction((tx) =>
    validateWorkflowVersionInternal({
      tx,
      organizationId: params.organizationId,
      versionId: params.versionId,
      expectedVersionStatus: "DRAFT",
    }),
  );
}

/**
 * Atomically validates and publishes a DRAFT workflow version.
 * - Archives any previously published version.
 * - Sets status to ACTIVE when publishing initial DRAFT (or retains INACTIVE if workflow was deactivated,
 *   unless caller explicitly passes activate: true).
 */
export async function publishWorkflowVersion(
  input: PublishVersionInput & { activate?: boolean },
) {
  const { organizationId, versionId, publishedById, activate } = input;

  return prisma.$transaction(async (tx) => {
    await acquireOrgWorkflowLock(tx, organizationId);

    const publisher = await tx.user.findFirst({
      where: {
        id: publishedById,
        organizationId,
        status: "ACTIVE",
        deletedAt: null,
        role: { not: "SYSTEM_ADMINISTRATOR" },
      },
    });
    if (!publisher) {
      throw new WorkflowNotFoundError(
        "Publisher user not found or inactive in organization.",
      );
    }

    const version = await tx.approvalWorkflowVersion.findFirst({
      where: { id: versionId, organizationId },
      include: { workflow: true },
    });

    if (!version) {
      throw new WorkflowNotFoundError("Workflow version not found.");
    }

    assertOrganizationOwnedWorkflow(version.workflow);

    if (version.status !== "DRAFT") {
      throw new WorkflowImmutableError(
        `Workflow version is already ${version.status.toLowerCase()}. Only DRAFT versions can be published.`,
      );
    }

    const validation = await validateWorkflowVersionInternal({
      tx,
      organizationId,
      versionId,
      expectedVersionStatus: "DRAFT",
    });

    if (!validation.valid) {
      throw new WorkflowValidationError(
        `Cannot publish invalid workflow: ${validation.errors.join("; ")}`,
        validation.errors,
      );
    }

    const now = new Date();

    const existingPublished = await tx.approvalWorkflowVersion.findFirst({
      where: {
        organizationId,
        workflowId: version.workflowId,
        status: "PUBLISHED",
      },
    });

    if (existingPublished) {
      await tx.approvalWorkflowVersion.update({
        where: { id: existingPublished.id },
        data: {
          status: "ARCHIVED",
          archivedAt: now,
        },
      });
    }

    const publishedVersion = await tx.approvalWorkflowVersion.update({
      where: { id: versionId },
      data: {
        status: "PUBLISHED",
        publishedAt: now,
        publishedById,
      },
      include: {
        initiatingRoles: { include: { role: true } },
        stages: {
          where: { deletedAt: null },
          orderBy: { stageOrder: "asc" },
          include: { approvers: { include: { role: true } } },
        },
      },
    });

    const nextWorkflowStatus =
      activate === false
        ? "INACTIVE"
        : activate === true || version.workflow.status === "DRAFT"
          ? "ACTIVE"
          : version.workflow.status;

    await tx.approvalWorkflow.update({
      where: { id: version.workflowId },
      data: {
        currentVersionId: publishedVersion.id,
        status: nextWorkflowStatus,
      },
    });

    const actorLabel = await resolveWorkflowActorLabel(
      tx,
      organizationId,
      publishedById,
    );
    await recordWorkflowConfigAuditEvent(tx, {
      organizationId,
      workflowId: version.workflowId,
      versionId: publishedVersion.id,
      action: "VERSION_PUBLISHED",
      actorId: publishedById,
      actorLabel,
      entityLabel: `${version.workflow.name} (v${publishedVersion.versionNumber})`,
      metadata: {
        versionNumber: publishedVersion.versionNumber,
        resultingStatus: nextWorkflowStatus,
      },
    });

    return publishedVersion;
  }, { timeout: 15000, maxWait: 10000 });
}

/**
 * Creates a new DRAFT version by deep-copying an existing version's active stages,
 * role approvers, and initiating roles.
 */
export async function createDraftFromVersion(input: CreateDraftFromVersionInput) {
  const { organizationId, workflowId, fromVersionId, createdById } = input;

  return prisma.$transaction(async (tx) => {
    await acquireOrgWorkflowLock(tx, organizationId);

    const workflow = await tx.approvalWorkflow.findFirst({
      where: { id: workflowId, organizationId },
      include: { versions: { orderBy: { versionNumber: "desc" } } },
    });

    if (!workflow) {
      throw new WorkflowNotFoundError("Workflow not found in organization.");
    }

    assertOrganizationOwnedWorkflow(workflow);

    const existingDraft = workflow.versions.find((v) => v.status === "DRAFT");
    if (existingDraft) {
      throw new WorkflowValidationError(
        `A draft version (Version ${existingDraft.versionNumber}) already exists for this workflow. Publish or edit it first.`,
      );
    }

    const sourceVersionId =
      fromVersionId ?? workflow.currentVersionId ?? workflow.versions[0]?.id;
    if (!sourceVersionId) {
      throw new WorkflowNotFoundError("No source version available to clone.");
    }

    const sourceVersion = await tx.approvalWorkflowVersion.findFirst({
      where: { id: sourceVersionId, organizationId, workflowId },
      include: {
        initiatingRoles: true,
        stages: {
          where: { deletedAt: null },
          orderBy: { stageOrder: "asc" },
          include: { approvers: true },
        },
      },
    });

    if (!sourceVersion) {
      throw new WorkflowNotFoundError("Source workflow version not found.");
    }

    const maxVersionNumber = workflow.versions.reduce(
      (max, v) => (v.versionNumber > max ? v.versionNumber : max),
      0,
    );
    const nextVersionNumber = maxVersionNumber + 1;

    const newVersion = await tx.approvalWorkflowVersion.create({
      data: {
        organizationId,
        workflowId,
        versionNumber: nextVersionNumber,
        status: "DRAFT",
        restrictToInitiatingRoles: sourceVersion.restrictToInitiatingRoles,
        finalResponsibleRoleId: isFinalResponsibilityEligibleCategory(workflow.category)
          ? sourceVersion.finalResponsibleRoleId
          : null,
      },
    });

    for (const initRole of sourceVersion.initiatingRoles) {
      await tx.approvalWorkflowInitiatingRole.create({
        data: {
          organizationId,
          versionId: newVersion.id,
          roleId: initRole.roleId,
        },
      });
    }

    let orderCounter = 1;
    for (const sourceStage of sourceVersion.stages) {
      const newStage = await tx.approvalWorkflowStage.create({
        data: {
          organizationId,
          versionId: newVersion.id,
          name: sourceStage.name,
          description: sourceStage.description,
          stageOrder: orderCounter++,
          isOptional: sourceStage.isOptional,
          approvalPolicy: sourceStage.approvalPolicy,
          requiredPermissionCode: sourceStage.requiredPermissionCode,
        },
      });

      const roleApprovers = sourceStage.approvers.filter(
        (a) => a.approverType === "ROLE" && a.roleId !== null,
      );
      for (const approver of roleApprovers.slice(0, MAX_ROLES_PER_STAGE)) {
        await tx.approvalStageApprover.create({
          data: {
            organizationId,
            stageId: newStage.id,
            approverType: "ROLE",
            userId: null,
            roleId: approver.roleId!,
          },
        });
      }
    }

    const actorLabel = await resolveWorkflowActorLabel(
      tx,
      organizationId,
      createdById,
    );
    await recordWorkflowConfigAuditEvent(tx, {
      organizationId,
      workflowId,
      versionId: newVersion.id,
      action: "VERSION_CREATED",
      actorId: createdById ?? null,
      actorLabel,
      entityLabel: `${workflow.name} (v${nextVersionNumber})`,
      metadata: {
        fromVersionNumber: sourceVersion.versionNumber,
        newVersionNumber: nextVersionNumber,
      },
    });

    return tx.approvalWorkflowVersion.findUniqueOrThrow({
      where: { id: newVersion.id },
      include: {
        initiatingRoles: { include: { role: true } },
        stages: {
          where: { deletedAt: null },
          orderBy: { stageOrder: "asc" },
          include: { approvers: { include: { role: true } } },
        },
      },
    });
  }, { timeout: 15000, maxWait: 10000 });
}

/**
 * Updates workflow description only (workflow names are auto-generated from category and immutable).
 */
export async function updateWorkflowDescription(params: {
  organizationId: string;
  workflowId: string;
  description: string | null;
}) {
  const { organizationId, workflowId, description } = params;

  return prisma.$transaction(async (tx) => {
    const wf = await tx.approvalWorkflow.findFirst({
      where: { id: workflowId, organizationId },
    });
    if (!wf) {
      throw new WorkflowNotFoundError("Workflow not found.");
    }
    assertOrganizationOwnedWorkflow(wf);

    return tx.approvalWorkflow.update({
      where: { id: wf.id },
      data: { description: description?.trim() || null },
    });
  });
}

/**
 * Activates an INACTIVE published organization workflow after full re-validation.
 */
export async function activateWorkflow(input: WorkflowLifecycleInput) {
  const { organizationId, workflowId, actorId, reason } = input;

  return prisma.$transaction(async (tx) => {
    await acquireOrgWorkflowLock(tx, organizationId);

    const wf = await tx.approvalWorkflow.findFirst({
      where: { id: workflowId, organizationId },
      include: { currentVersion: true },
    });

    if (!wf) {
      throw new WorkflowNotFoundError("Workflow not found.");
    }
    assertOrganizationOwnedWorkflow(wf);

    if (!wf.currentVersionId || !wf.currentVersion || wf.currentVersion.status !== "PUBLISHED") {
      throw new WorkflowValidationError(
        "Workflow must have a published version before it can be activated.",
      );
    }

    if (wf.status === "ACTIVE") {
      return wf;
    }

    const validation = await validateWorkflowVersionInternal({
      tx,
      organizationId,
      versionId: wf.currentVersionId,
      expectedVersionStatus: "PUBLISHED",
    });

    if (!validation.valid) {
      throw new WorkflowValidationError(
        `Cannot activate workflow: ${validation.errors.join("; ")}`,
        validation.errors,
      );
    }

    const updated = await tx.approvalWorkflow.update({
      where: { id: wf.id },
      data: { status: "ACTIVE" },
    });

    const actorLabel = await resolveWorkflowActorLabel(tx, organizationId, actorId);
    await recordWorkflowConfigAuditEvent(tx, {
      organizationId,
      workflowId: wf.id,
      versionId: wf.currentVersionId,
      action: "WORKFLOW_ACTIVATED",
      actorId,
      actorLabel,
      entityLabel: wf.name,
      reason,
    });

    return updated;
  });
}

/**
 * Deactivates an ACTIVE organization workflow without deleting config or history.
 * Enforces mandatory NORMAL rule: NORMAL cannot be deactivated while any additional category workflow is active.
 */
export async function deactivateWorkflow(input: WorkflowLifecycleInput) {
  const { organizationId, workflowId, actorId, reason } = input;

  return prisma.$transaction(async (tx) => {
    await acquireOrgWorkflowLock(tx, organizationId);

    const wf = await tx.approvalWorkflow.findFirst({
      where: { id: workflowId, organizationId },
    });

    if (!wf) {
      throw new WorkflowNotFoundError("Workflow not found.");
    }
    assertOrganizationOwnedWorkflow(wf);

    if (wf.status === "DRAFT") {
      throw new WorkflowValidationError(
        "Draft workflows are not active and cannot be deactivated.",
      );
    }

    if (wf.status === "INACTIVE") {
      return wf;
    }

    if (wf.workflowType === "TRANSPORTATION_REQUEST" && wf.category === "NORMAL") {
      const activeAdditional = await tx.approvalWorkflow.findMany({
        where: {
          organizationId,
          workflowType: "TRANSPORTATION_REQUEST",
          ownershipType: "ORGANIZATION",
          category: { not: "NORMAL" },
          status: "ACTIVE",
          deletedAt: null,
        },
        select: { category: true, name: true },
      });

      if (activeAdditional.length > 0) {
        const list = activeAdditional.map((w) => w.category).join(", ");
        throw new WorkflowValidationError(
          `Cannot deactivate NORMAL while additional category workflows are active (${list}). Deactivate all active additional categories first.`,
        );
      }
    }

    const updated = await tx.approvalWorkflow.update({
      where: { id: wf.id },
      data: { status: "INACTIVE" },
    });

    const actorLabel = await resolveWorkflowActorLabel(tx, organizationId, actorId);
    await recordWorkflowConfigAuditEvent(tx, {
      organizationId,
      workflowId: wf.id,
      versionId: wf.currentVersionId,
      action: "WORKFLOW_DEACTIVATED",
      actorId,
      actorLabel,
      entityLabel: wf.name,
      reason,
    });

    return updated;
  });
}

/**
 * Soft-deletes an organization-owned workflow into Workflow Trash.
 * Enforces system-default protection and mandatory NORMAL deactivation rules.
 */
export async function softDeleteWorkflow(input: WorkflowLifecycleInput) {
  const { organizationId, workflowId, actorId, reason } = input;

  return prisma.$transaction(async (tx) => {
    await acquireOrgWorkflowLock(tx, organizationId);

    const wf = await tx.approvalWorkflow.findFirst({
      where: { id: workflowId, organizationId },
    });

    if (!wf) {
      throw new WorkflowNotFoundError("Workflow not found.");
    }
    if (wf.ownershipType === "SYSTEM_DEFAULT" || wf.isSystemDefault) {
      throw new WorkflowProtectedError();
    }
    if (wf.deletedAt !== null) {
      throw new WorkflowConflictError("Workflow is already in Trash.");
    }

    if (wf.workflowType === "TRANSPORTATION_REQUEST" && wf.category === "NORMAL" && wf.status === "ACTIVE") {
      const activeAdditional = await tx.approvalWorkflow.findMany({
        where: {
          organizationId,
          workflowType: "TRANSPORTATION_REQUEST",
          ownershipType: "ORGANIZATION",
          category: { not: "NORMAL" },
          status: "ACTIVE",
          deletedAt: null,
        },
        select: { category: true },
      });

      if (activeAdditional.length > 0) {
        const list = activeAdditional.map((w) => w.category).join(", ");
        throw new WorkflowValidationError(
          `Cannot delete the active NORMAL workflow while additional category workflows are active (${list}). Deactivate additional categories first.`,
        );
      }
    }

    const now = new Date();
    const updated = await tx.approvalWorkflow.update({
      where: { id: wf.id },
      data: {
        status: wf.currentVersionId ? "INACTIVE" : "DRAFT",
        deletedAt: now,
        deletedById: actorId,
      },
    });

    const actorLabel = await resolveWorkflowActorLabel(tx, organizationId, actorId);
    await recordWorkflowConfigAuditEvent(tx, {
      organizationId,
      workflowId: wf.id,
      action: "WORKFLOW_SOFT_DELETED",
      actorId,
      actorLabel,
      entityLabel: wf.name,
      reason,
      metadata: { category: wf.category },
    });

    return updated;
  });
}

/**
 * Restores a soft-deleted workflow from Trash as INACTIVE or DRAFT (never auto-activates).
 */
export async function restoreWorkflowFromTrash(input: WorkflowLifecycleInput) {
  const { organizationId, workflowId, actorId, reason } = input;

  return prisma.$transaction(async (tx) => {
    await acquireOrgWorkflowLock(tx, organizationId);

    const wf = await tx.approvalWorkflow.findFirst({
      where: { id: workflowId, organizationId },
    });

    if (!wf) {
      throw new WorkflowNotFoundError("Trashed workflow not found.");
    }
    if (wf.ownershipType === "SYSTEM_DEFAULT" || wf.isSystemDefault) {
      throw new WorkflowProtectedError();
    }
    if (wf.deletedAt === null) {
      throw new WorkflowConflictError("Workflow is not in Trash.");
    }

    if (wf.workflowType === "TRANSPORTATION_REQUEST" && wf.category) {
      const conflict = await tx.approvalWorkflow.findFirst({
        where: {
          organizationId,
          id: { not: wf.id },
          workflowType: "TRANSPORTATION_REQUEST",
          ownershipType: "ORGANIZATION",
          category: wf.category,
          deletedAt: null,
        },
        select: { id: true, name: true },
      });
      if (conflict) {
        throw new WorkflowConflictError(
          `Cannot restore "${wf.name}" because an active or draft workflow for category "${wf.category}" already exists.`,
        );
      }
    }

    const restoredStatus = wf.currentVersionId ? "INACTIVE" : "DRAFT";

    const restored = await tx.approvalWorkflow.update({
      where: { id: wf.id },
      data: {
        status: restoredStatus,
        deletedAt: null,
        deletedById: null,
      },
    });

    const actorLabel = await resolveWorkflowActorLabel(tx, organizationId, actorId);
    await recordWorkflowConfigAuditEvent(tx, {
      organizationId,
      workflowId: wf.id,
      action: "WORKFLOW_RESTORED",
      actorId,
      actorLabel,
      entityLabel: wf.name,
      reason,
      metadata: { restoredStatus, category: wf.category },
    });

    return restored;
  });
}

/**
 * Permanently deletes a soft-deleted workflow ONLY when zero workflow instances or historical
 * request references exist.
 */
export async function hardDeleteWorkflowFromTrash(
  input: WorkflowLifecycleInput & { confirmed: boolean },
) {
  const { organizationId, workflowId, actorId, confirmed, reason } = input;

  if (!confirmed) {
    throw new WorkflowValidationError(
      "Explicit confirmation is required before permanent deletion.",
    );
  }

  return prisma.$transaction(async (tx) => {
    await acquireOrgWorkflowLock(tx, organizationId);

    const wf = await tx.approvalWorkflow.findFirst({
      where: { id: workflowId, organizationId },
      include: {
        _count: {
          select: {
            instances: true,
            versions: true,
          },
        },
        versions: {
          select: {
            id: true,
            status: true,
            _count: {
              select: {
                instances: true,
                cycles: true,
              },
            },
          },
        },
      },
    });

    if (!wf) {
      throw new WorkflowNotFoundError("Trashed workflow not found.");
    }
    if (wf.ownershipType === "SYSTEM_DEFAULT" || wf.isSystemDefault) {
      throw new WorkflowProtectedError();
    }
    if (wf.deletedAt === null) {
      throw new WorkflowValidationError(
        "Workflow must be moved to Trash before permanent deletion.",
      );
    }

    const blockers: string[] = [];
    if (wf._count.instances > 0) {
      blockers.push(`${wf._count.instances} workflow instance(s)`);
    }
    const publishedCount = wf.versions.filter(
      (v) => v.status === "PUBLISHED" || v.status === "ARCHIVED",
    ).length;
    const cycleCount = wf.versions.reduce((sum, v) => sum + v._count.cycles, 0);
    if (cycleCount > 0) {
      blockers.push(`${cycleCount} approval cycle record(s)`);
    }
    if (publishedCount > 0 && wf._count.instances > 0) {
      blockers.push(`${publishedCount} published/archived version(s) with execution history`);
    }

    if (blockers.length > 0) {
      throw new WorkflowDependencyBlockedError(
        `Permanent deletion blocked to preserve approval history: ${blockers.join(", ")}. Keep this workflow in Trash instead.`,
        blockers,
      );
    }

    // Clear currentVersionId pointer before cascading delete of versions
    if (wf.currentVersionId) {
      await tx.approvalWorkflow.update({
        where: { id: wf.id },
        data: { currentVersionId: null },
      });
    }

    await tx.approvalWorkflow.delete({
      where: { id: wf.id },
    });

    const actorLabel = await resolveWorkflowActorLabel(tx, organizationId, actorId);
    await recordWorkflowConfigAuditEvent(tx, {
      organizationId,
      workflowId: null,
      action: "WORKFLOW_HARD_DELETED",
      actorId,
      actorLabel,
      entityLabel: wf.name,
      reason,
      metadata: {
        deletedWorkflowId: wf.id,
        category: wf.category,
      },
    });

    return { deletedWorkflowId: wf.id, name: wf.name };
  });
}

/**
 * Soft-deletes a stage from a DRAFT workflow version into Trash and re-sequences remaining active stages.
 */
export async function softDeleteDraftStage(input: StageTrashInput) {
  const { organizationId, stageId, actorId, reason } = input;

  return prisma.$transaction(async (tx) => {
    const stage = await tx.approvalWorkflowStage.findFirst({
      where: { id: stageId, organizationId },
      include: { version: { include: { workflow: true } } },
    });

    if (!stage) {
      throw new WorkflowNotFoundError("Stage not found.");
    }
    assertOrganizationOwnedWorkflow(stage.version.workflow);

    if (stage.version.status !== "DRAFT") {
      throw new WorkflowImmutableError(
        "Stages on published or archived versions are immutable. Create a new draft version to remove a stage.",
      );
    }
    if (stage.deletedAt !== null) {
      throw new WorkflowConflictError("Stage is already in Trash.");
    }

    const now = new Date();
    await tx.approvalWorkflowStage.update({
      where: { id: stage.id },
      data: {
        deletedAt: now,
        deletedById: actorId,
      },
    });

    const remaining = await tx.approvalWorkflowStage.findMany({
      where: { versionId: stage.versionId, organizationId, deletedAt: null },
      orderBy: { stageOrder: "asc" },
    });

    for (let i = 0; i < remaining.length; i++) {
      const order = i + 1;
      if (remaining[i].stageOrder !== order) {
        await tx.approvalWorkflowStage.update({
          where: { id: remaining[i].id },
          data: { stageOrder: order },
        });
      }
    }

    const actorLabel = await resolveWorkflowActorLabel(tx, organizationId, actorId);
    await recordWorkflowConfigAuditEvent(tx, {
      organizationId,
      workflowId: stage.version.workflowId,
      versionId: stage.versionId,
      stageId: stage.id,
      action: "STAGE_SOFT_DELETED",
      actorId,
      actorLabel,
      entityLabel: `${stage.version.workflow.name} — ${stage.name}`,
      reason,
    });

    return { stageId: stage.id };
  });
}

/**
 * Restores a soft-deleted stage from Trash back into the workflow's active DRAFT version
 * (without ever modifying published versions or historical instances).
 */
export async function restoreStageFromTrash(input: StageTrashInput) {
  const { organizationId, stageId, actorId, reason } = input;

  return prisma.$transaction(async (tx) => {
    const stage = await tx.approvalWorkflowStage.findFirst({
      where: { id: stageId, organizationId },
      include: {
        approvers: true,
        version: {
          include: {
            workflow: true,
          },
        },
      },
    });

    if (!stage) {
      throw new WorkflowNotFoundError("Trashed stage not found.");
    }
    if (stage.version.workflow.ownershipType === "SYSTEM_DEFAULT" || stage.version.workflow.isSystemDefault) {
      throw new WorkflowProtectedError();
    }
    if (stage.deletedAt === null) {
      throw new WorkflowConflictError("Stage is not in Trash.");
    }
    if (stage.version.workflow.deletedAt !== null) {
      throw new WorkflowValidationError(
        "Restore the parent workflow from Trash before restoring its stages.",
      );
    }

    if (stage.version.status === "DRAFT") {
      const activeStages = await tx.approvalWorkflowStage.findMany({
        where: { versionId: stage.versionId, organizationId, deletedAt: null },
        orderBy: { stageOrder: "asc" },
      });
      const nextOrder =
        activeStages.reduce(
          (max, s) => (s.stageOrder > max ? s.stageOrder : max),
          0,
        ) + 1;

      const restored = await tx.approvalWorkflowStage.update({
        where: { id: stage.id },
        data: {
          deletedAt: null,
          deletedById: null,
          stageOrder: nextOrder,
        },
      });

      const actorLabel = await resolveWorkflowActorLabel(tx, organizationId, actorId);
      await recordWorkflowConfigAuditEvent(tx, {
        organizationId,
        workflowId: stage.version.workflowId,
        versionId: stage.versionId,
        stageId: stage.id,
        action: "STAGE_RESTORED",
        actorId,
        actorLabel,
        entityLabel: `${stage.version.workflow.name} — ${stage.name}`,
        reason,
      });

      return restored;
    }

    // If the original draft was already published, restore a copy into a DRAFT version without rewriting published versions
    const targetDraft = await tx.approvalWorkflowVersion.findFirst({
      where: {
        workflowId: stage.version.workflowId,
        organizationId,
        status: "DRAFT",
      },
    });

    if (!targetDraft) {
      throw new WorkflowValidationError(
        "The version this stage belonged to is already published. Create a new Draft version on the workflow first, then restore this stage into that draft.",
      );
    }

    const activeStages = await tx.approvalWorkflowStage.findMany({
      where: { versionId: targetDraft.id, organizationId, deletedAt: null },
      orderBy: { stageOrder: "asc" },
    });
    const nextOrder =
      activeStages.reduce(
        (max, s) => (s.stageOrder > max ? s.stageOrder : max),
        0,
      ) + 1;

    const clonedStage = await tx.approvalWorkflowStage.create({
      data: {
        organizationId,
        versionId: targetDraft.id,
        name: stage.name,
        description: stage.description,
        stageOrder: nextOrder,
        isOptional: stage.isOptional,
        approvalPolicy: stage.approvalPolicy,
        requiredPermissionCode: stage.requiredPermissionCode,
      },
    });

    for (const app of stage.approvers) {
      if (app.approverType === "ROLE" && app.roleId) {
        await tx.approvalStageApprover.create({
          data: {
            organizationId,
            stageId: clonedStage.id,
            approverType: "ROLE",
            roleId: app.roleId,
          },
        });
      }
    }

    const actorLabel = await resolveWorkflowActorLabel(tx, organizationId, actorId);
    await recordWorkflowConfigAuditEvent(tx, {
      organizationId,
      workflowId: stage.version.workflowId,
      versionId: targetDraft.id,
      stageId: clonedStage.id,
      action: "STAGE_RESTORED",
      actorId,
      actorLabel,
      entityLabel: `${stage.version.workflow.name} — ${stage.name}`,
      reason,
      metadata: { clonedIntoDraftVersionId: targetDraft.id },
    });

    return clonedStage;
  });
}

/**
 * Permanently deletes a soft-deleted stage from Trash after verifying zero stageInstances exist.
 */
export async function hardDeleteStageFromTrash(
  input: StageTrashInput & { confirmed: boolean },
) {
  const { organizationId, stageId, actorId, confirmed, reason } = input;

  if (!confirmed) {
    throw new WorkflowValidationError(
      "Explicit confirmation is required before permanent deletion.",
    );
  }

  return prisma.$transaction(async (tx) => {
    const stage = await tx.approvalWorkflowStage.findFirst({
      where: { id: stageId, organizationId },
      include: {
        version: { include: { workflow: true } },
        _count: { select: { stageInstances: true } },
      },
    });

    if (!stage) {
      throw new WorkflowNotFoundError("Trashed stage not found.");
    }
    if (
      stage.version.workflow.ownershipType === "SYSTEM_DEFAULT" ||
      stage.version.workflow.isSystemDefault
    ) {
      throw new WorkflowProtectedError();
    }
    if (stage.deletedAt === null) {
      throw new WorkflowValidationError(
        "Stage must be moved to Trash before permanent deletion.",
      );
    }
    if (stage._count.stageInstances > 0) {
      throw new WorkflowDependencyBlockedError(
        `Permanent deletion blocked: stage "${stage.name}" is referenced by ${stage._count.stageInstances} workflow stage execution record(s).`,
        [`${stage._count.stageInstances} stage execution record(s)`],
      );
    }
    if (stage.version.status !== "DRAFT") {
      throw new WorkflowImmutableError(
        "Stage belongs to an immutable published or archived version and cannot be permanently deleted.",
      );
    }

    await tx.approvalWorkflowStage.delete({
      where: { id: stage.id },
    });

    const actorLabel = await resolveWorkflowActorLabel(tx, organizationId, actorId);
    await recordWorkflowConfigAuditEvent(tx, {
      organizationId,
      workflowId: stage.version.workflowId,
      versionId: stage.versionId,
      stageId: null,
      action: "STAGE_HARD_DELETED",
      actorId,
      actorLabel,
      entityLabel: `${stage.version.workflow.name} — ${stage.name}`,
      reason,
      metadata: { deletedStageId: stage.id },
    });

    return { deletedStageId: stage.id };
  });
}
