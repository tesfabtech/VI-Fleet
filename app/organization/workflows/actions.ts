"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { StageApprovalPolicy } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import {
  ForbiddenError,
  PERMISSIONS,
  requirePermission,
  UnauthorizedError,
} from "@/lib/rbac";
import {
  activateWorkflow,
  addStageToDraft,
  createDraftFromVersion,
  createWorkflowDraft,
  deactivateWorkflow,
  duplicateWorkflowToCategory,
  hardDeleteStageFromTrash,
  hardDeleteWorkflowFromTrash,
  isValidTransportationRequestCategory,
  parseTransportationRequestCategory,
  publishWorkflowVersion,
  reorderDraftStages,
  restoreStageFromTrash,
  restoreWorkflowFromTrash,
  setDraftFinalResponsibleRole,
  setDraftInitiatingRoles,
  softDeleteDraftStage,
  softDeleteWorkflow,
  updateDraftStage,
  updateWorkflowDescription,
  WorkflowConflictError,
  WorkflowDependencyBlockedError,
  WorkflowError,
  WorkflowImmutableError,
  WorkflowNotFoundError,
  WorkflowProtectedError,
  WorkflowValidationError,
} from "@/lib/workflow";
import type { StageApproverInput } from "@/lib/workflow";

const WORKFLOWS_PATH = "/organization/workflows";
const TRASH_PATH = "/organization/workflows/trash";

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function isRedirectError(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const e = err as { message?: string; digest?: string };
  return (
    e.message === "NEXT_REDIRECT" ||
    (typeof e.digest === "string" && e.digest.includes("NEXT_REDIRECT"))
  );
}

function readText(formData: FormData, key: string): string {
  const value = formData.get(key);
  return typeof value === "string" ? value.trim() : "";
}

function redirectWithError(basePath: string, error: string): never {
  const separator = basePath.includes("?") ? "&" : "?";
  redirect(`${basePath}${separator}error=${encodeURIComponent(error)}`);
}

function redirectWithSuccess(basePath: string, success: string): never {
  const separator = basePath.includes("?") ? "&" : "?";
  redirect(`${basePath}${separator}success=${encodeURIComponent(success)}`);
}

function revalidateWorkflowViews(workflowId?: string) {
  try {
    revalidatePath(WORKFLOWS_PATH);
    revalidatePath(TRASH_PATH);
    if (workflowId) {
      revalidatePath(`${WORKFLOWS_PATH}/${workflowId}`);
    }
    revalidatePath("/organization");
    revalidatePath("/department/requests/new");
    revalidatePath("/approvals");
  } catch {
    // Ignore outside request context
  }
}

async function requireWorkflowManager(fallbackPath: string) {
  let authContext;
  let authErrorType: "unauthorized" | "forbidden" | null = null;
  try {
    authContext = await requirePermission(PERMISSIONS.ORG_ROLES_MANAGE);
  } catch (err) {
    if (isRedirectError(err)) throw err;
    if (err instanceof UnauthorizedError) {
      authErrorType = "unauthorized";
    } else if (err instanceof ForbiddenError) {
      authErrorType = "forbidden";
    } else {
      throw err;
    }
  }

  if (authErrorType === "unauthorized") {
    redirect("/login");
  }
  if (authErrorType === "forbidden") {
    redirectWithError(fallbackPath, "unauthorized");
  }
  if (!authContext?.organizationId) {
    redirectWithError(fallbackPath, "organization-inactive");
  }

  return {
    organizationId: authContext.organizationId,
    userId: authContext.userId,
  };
}

function formatWorkflowActionError(err: unknown, fallback: string): string {
  if (
    err instanceof WorkflowProtectedError ||
    err instanceof WorkflowDependencyBlockedError ||
    err instanceof WorkflowConflictError ||
    err instanceof WorkflowValidationError ||
    err instanceof WorkflowNotFoundError ||
    err instanceof WorkflowImmutableError ||
    err instanceof WorkflowError
  ) {
    return err.message;
  }
  return fallback;
}

/**
 * Role-based-only approver parser (Issue #58 Section 9).
 * Rejects direct USER approvers and enforces 1..3 unique roles.
 */
function parseRoleOnlyApprovers(formData: FormData): StageApproverInput[] {
  const approversJson = readText(formData, "approversJson");
  const roleIds: string[] = [];

  if (approversJson) {
    let parsed: unknown;
    try {
      parsed = JSON.parse(approversJson);
    } catch {
      throw new WorkflowValidationError("Invalid approver data format.");
    }
    if (!Array.isArray(parsed)) {
      throw new WorkflowValidationError("Invalid approver selection.");
    }
    for (const item of parsed) {
      if (!item || typeof item !== "object") continue;
      const rec = item as { approverType?: string; roleId?: string };
      if (rec.approverType === "USER") {
        throw new WorkflowValidationError(
          "Direct user assignment is not allowed. Assign 1 to 3 roles instead.",
        );
      }
      if (rec.approverType === "ROLE" && typeof rec.roleId === "string") {
        const rid = rec.roleId.trim();
        if (UUID_PATTERN.test(rid)) roleIds.push(rid);
      }
    }
  } else {
    const rawRoleIds = formData.getAll("roleId");
    for (const item of rawRoleIds) {
      if (typeof item === "string" && UUID_PATTERN.test(item.trim())) {
        roleIds.push(item.trim());
      }
    }
  }

  const uniqueRoleIds = Array.from(new Set(roleIds));
  if (uniqueRoleIds.length === 0) {
    throw new WorkflowValidationError("Select at least 1 active role for this stage.");
  }
  if (uniqueRoleIds.length > 3) {
    throw new WorkflowValidationError(
      "A single approval stage may assign at most 3 roles.",
    );
  }

  return uniqueRoleIds.map((roleId) => ({
    approverType: "ROLE" as const,
    roleId,
  }));
}

/**
 * 1. Creates a new category workflow draft (or clones from System Default).
 */
export async function createWorkflowAction(formData: FormData) {
  const { organizationId, userId } = await requireWorkflowManager(WORKFLOWS_PATH);

  const rawCategory = readText(formData, "category");
  const category = parseTransportationRequestCategory(rawCategory);
  if (!category || !isValidTransportationRequestCategory(category)) {
    redirectWithError(
      `${WORKFLOWS_PATH}/new`,
      "Please select a valid operational request category.",
    );
  }
  const description = readText(formData, "description");
  const sourceSystemDefaultId = readText(formData, "sourceSystemDefaultId");
  const useTemplate = readText(formData, "useTemplate") === "true";

  if (description.length > 1000) {
    redirectWithError(
      `${WORKFLOWS_PATH}/new`,
      "Description must be 1,000 characters or fewer.",
    );
  }

  let createdWorkflowId: string | null = null;
  let creationError: string | null = null;

  try {
    if (useTemplate && sourceSystemDefaultId && UUID_PATTERN.test(sourceSystemDefaultId)) {
      const duplicated = await duplicateWorkflowToCategory({
        organizationId,
        sourceWorkflowId: sourceSystemDefaultId,
        targetCategory: category,
        actorId: userId,
        description: description || null,
      });
      createdWorkflowId = duplicated.workflow.id;
    } else {
      const result = await createWorkflowDraft({
        organizationId,
        category,
        description: description || null,
        createdById: userId,
      });
      createdWorkflowId = result.workflow.id;
    }
    revalidateWorkflowViews(createdWorkflowId);
  } catch (err) {
    if (isRedirectError(err)) throw err;
    creationError = formatWorkflowActionError(
      err,
      "Could not create approval workflow. Please try again.",
    );
  }

  if (creationError || !createdWorkflowId) {
    redirectWithError(
      `${WORKFLOWS_PATH}/new?category=${encodeURIComponent(category)}`,
      creationError || "creation-failed",
    );
  }

  redirectWithSuccess(
    `${WORKFLOWS_PATH}/${createdWorkflowId}`,
    useTemplate ? "duplicated" : "created",
  );
}

/**
 * 2. Duplicates an existing workflow (typically Protected System Default) into an org category draft.
 */
export async function duplicateWorkflowAction(formData: FormData) {
  const sourceWorkflowId = readText(formData, "sourceWorkflowId");
  const returnTo = readText(formData, "returnTo") || WORKFLOWS_PATH;
  const { organizationId, userId } = await requireWorkflowManager(returnTo);

  if (!sourceWorkflowId || !UUID_PATTERN.test(sourceWorkflowId)) {
    redirectWithError(returnTo, "Source workflow not found.");
  }

  const rawCategory = readText(formData, "targetCategory");
  const targetCategory = parseTransportationRequestCategory(rawCategory);
  if (!targetCategory) {
    redirectWithError(returnTo, "Please choose a valid target category.");
  }
  const description = readText(formData, "description");

  let newWorkflowId: string | null = null;
  let dupError: string | null = null;

  try {
    const res = await duplicateWorkflowToCategory({
      organizationId,
      sourceWorkflowId,
      targetCategory,
      actorId: userId,
      description: description || null,
    });
    newWorkflowId = res.workflow.id;
    revalidateWorkflowViews(newWorkflowId);
  } catch (err) {
    if (isRedirectError(err)) throw err;
    dupError = formatWorkflowActionError(
      err,
      "Could not duplicate workflow into target category.",
    );
  }

  if (dupError || !newWorkflowId) {
    redirectWithError(returnTo, dupError || "duplication-failed");
  }

  redirectWithSuccess(`${WORKFLOWS_PATH}/${newWorkflowId}`, "duplicated");
}

/**
 * 3. Updates workflow description only (category names are system-generated & immutable).
 */
export async function updateWorkflowDescriptionAction(formData: FormData) {
  const workflowId = readText(formData, "workflowId");
  const fallbackPath = workflowId
    ? `${WORKFLOWS_PATH}/${workflowId}`
    : WORKFLOWS_PATH;
  const { organizationId } = await requireWorkflowManager(fallbackPath);

  if (!workflowId || !UUID_PATTERN.test(workflowId)) {
    redirectWithError(WORKFLOWS_PATH, "workflow-not-found");
  }

  const description = readText(formData, "description");
  if (description.length > 1000) {
    redirectWithError(
      fallbackPath,
      "Description must be 1,000 characters or fewer.",
    );
  }

  let updateError: string | null = null;
  try {
    await updateWorkflowDescription({
      organizationId,
      workflowId,
      description: description || null,
    });
    revalidateWorkflowViews(workflowId);
  } catch (err) {
    if (isRedirectError(err)) throw err;
    updateError = formatWorkflowActionError(err, "update-failed");
  }

  if (updateError) {
    redirectWithError(fallbackPath, updateError);
  }

  redirectWithSuccess(fallbackPath, "metadata-updated");
}

export async function updateWorkflowMetadataAction(formData: FormData) {
  return updateWorkflowDescriptionAction(formData);
}

/**
 * 4. Sets initiating roles on a DRAFT workflow version.
 */
export async function setInitiatingRolesAction(formData: FormData) {
  const workflowId = readText(formData, "workflowId");
  const versionId = readText(formData, "versionId");
  const targetBasePath = `${WORKFLOWS_PATH}/${workflowId}?v=${versionId}`;
  const { organizationId } = await requireWorkflowManager(targetBasePath);

  if (!versionId || !UUID_PATTERN.test(versionId)) {
    redirectWithError(targetBasePath, "version-not-found");
  }

  const restrictToInitiatingRoles =
    readText(formData, "restrictToInitiatingRoles") === "true";
  const rawRoleIds = formData.getAll("initiatingRoleId");
  const roleIds = Array.from(
    new Set(
      rawRoleIds.filter(
        (id): id is string => typeof id === "string" && UUID_PATTERN.test(id.trim()),
      ),
    ),
  );

  let saveError: string | null = null;
  try {
    await setDraftInitiatingRoles({
      organizationId,
      versionId,
      restrictToInitiatingRoles,
      roleIds,
    });
    revalidateWorkflowViews(workflowId);
  } catch (err) {
    if (isRedirectError(err)) throw err;
    saveError = formatWorkflowActionError(
      err,
      "Could not save initiating role settings.",
    );
  }

  if (saveError) {
    redirectWithError(targetBasePath, saveError);
  }

  redirectWithSuccess(targetBasePath, "initiating-roles-updated");
}

/**
 * 4b. Sets the final responsible role on a DRAFT Fuel or Maintenance workflow version.
 */
export async function setFinalResponsibleRoleAction(formData: FormData) {
  const workflowId = readText(formData, "workflowId");
  const versionId = readText(formData, "versionId");
  const targetBasePath = `${WORKFLOWS_PATH}/${workflowId}?v=${versionId}`;
  const { organizationId, userId } = await requireWorkflowManager(targetBasePath);

  if (!versionId || !UUID_PATTERN.test(versionId)) {
    redirectWithError(targetBasePath, "version-not-found");
  }

  const rawRoleId = readText(formData, "finalResponsibleRoleId");
  const finalResponsibleRoleId = rawRoleId ? rawRoleId : null;
  if (finalResponsibleRoleId && !UUID_PATTERN.test(finalResponsibleRoleId)) {
    redirectWithError(targetBasePath, "Invalid final responsible role selected.");
  }

  let saveError: string | null = null;
  try {
    await setDraftFinalResponsibleRole({
      organizationId,
      versionId,
      finalResponsibleRoleId,
      actorId: userId,
    });
    revalidateWorkflowViews(workflowId);
  } catch (err) {
    if (isRedirectError(err)) throw err;
    saveError = formatWorkflowActionError(
      err,
      "Could not save final responsible role settings.",
    );
  }

  if (saveError) {
    redirectWithError(targetBasePath, saveError);
  }

  redirectWithSuccess(targetBasePath, "final-responsible-role-updated");
}

/**
 * 5. Adds a role-based approval stage to a draft workflow version.
 */
export async function addStageAction(formData: FormData) {
  const workflowId = readText(formData, "workflowId");
  const versionId = readText(formData, "versionId");
  const targetBasePath = `${WORKFLOWS_PATH}/${workflowId}?v=${versionId}`;
  const { organizationId } = await requireWorkflowManager(targetBasePath);

  if (!workflowId || !UUID_PATTERN.test(workflowId)) {
    redirectWithError(WORKFLOWS_PATH, "workflow-not-found");
  }
  if (!versionId || !UUID_PATTERN.test(versionId)) {
    redirectWithError(`${WORKFLOWS_PATH}/${workflowId}`, "version-not-found");
  }

  const name = readText(formData, "name");
  const description = readText(formData, "description");
  const isOptional = readText(formData, "isOptional") === "true";
  const approvalPolicy: StageApprovalPolicy =
    readText(formData, "approvalPolicy") === "ALL" ? "ALL" : "ANY_ONE";

  if (!name) {
    redirectWithError(targetBasePath, "stage-name-required");
  }
  if (name.length > 150) {
    redirectWithError(targetBasePath, "stage-name-too-long");
  }

  let addError: string | null = null;
  try {
    const approvers = parseRoleOnlyApprovers(formData);
    await addStageToDraft({
      organizationId,
      versionId,
      name,
      description: description || null,
      isOptional,
      approvalPolicy,
      approvers,
    });
    revalidateWorkflowViews(workflowId);
  } catch (err) {
    if (isRedirectError(err)) throw err;
    addError = formatWorkflowActionError(err, "stage-add-failed");
  }

  if (addError) {
    redirectWithError(targetBasePath, addError);
  }

  redirectWithSuccess(targetBasePath, "stage-added");
}

/**
 * 6. Updates an existing stage in a draft workflow version.
 */
export async function updateStageAction(formData: FormData) {
  const workflowId = readText(formData, "workflowId");
  const versionId = readText(formData, "versionId");
  const stageId = readText(formData, "stageId");
  const targetBasePath = `${WORKFLOWS_PATH}/${workflowId}?v=${versionId}`;
  const { organizationId } = await requireWorkflowManager(targetBasePath);

  if (!stageId || !UUID_PATTERN.test(stageId)) {
    redirectWithError(targetBasePath, "stage-not-found");
  }

  const name = readText(formData, "name");
  const description = readText(formData, "description");
  const isOptional = readText(formData, "isOptional") === "true";
  const approvalPolicy: StageApprovalPolicy =
    readText(formData, "approvalPolicy") === "ALL" ? "ALL" : "ANY_ONE";

  if (!name) {
    redirectWithError(targetBasePath, "stage-name-required");
  }
  if (name.length > 150) {
    redirectWithError(targetBasePath, "stage-name-too-long");
  }

  let updateError: string | null = null;
  try {
    const approvers = parseRoleOnlyApprovers(formData);
    await updateDraftStage({
      organizationId,
      stageId,
      name,
      description: description || null,
      isOptional,
      approvalPolicy,
      approvers,
    });
    revalidateWorkflowViews(workflowId);
  } catch (err) {
    if (isRedirectError(err)) throw err;
    updateError = formatWorkflowActionError(err, "stage-update-failed");
  }

  if (updateError) {
    redirectWithError(targetBasePath, updateError);
  }

  redirectWithSuccess(targetBasePath, "stage-updated");
}

/**
 * 7. Moves a draft stage to Trash (soft-delete) and re-sequences remaining active draft stages.
 */
export async function removeStageAction(formData: FormData) {
  const workflowId = readText(formData, "workflowId");
  const versionId = readText(formData, "versionId");
  const stageId = readText(formData, "stageId");
  const targetBasePath = `${WORKFLOWS_PATH}/${workflowId}?v=${versionId}`;
  const { organizationId, userId } = await requireWorkflowManager(targetBasePath);

  if (!stageId || !UUID_PATTERN.test(stageId)) {
    redirectWithError(targetBasePath, "stage-not-found");
  }

  let removeError: string | null = null;
  try {
    await softDeleteDraftStage({
      organizationId,
      stageId,
      actorId: userId,
      reason: "Moved stage to Trash from workflow editor.",
    });
    revalidateWorkflowViews(workflowId);
  } catch (err) {
    if (isRedirectError(err)) throw err;
    removeError = formatWorkflowActionError(err, "stage-remove-failed");
  }

  if (removeError) {
    redirectWithError(targetBasePath, removeError);
  }

  redirectWithSuccess(targetBasePath, "stage-trashed");
}

/**
 * 8. Swaps a stage up or down within consecutive 1..N order.
 */
export async function moveStageAction(formData: FormData) {
  const workflowId = readText(formData, "workflowId");
  const versionId = readText(formData, "versionId");
  const stageId = readText(formData, "stageId");
  const direction = readText(formData, "direction");
  const targetBasePath = `${WORKFLOWS_PATH}/${workflowId}?v=${versionId}`;
  const { organizationId } = await requireWorkflowManager(targetBasePath);

  if (!stageId || !UUID_PATTERN.test(stageId) || !versionId || !UUID_PATTERN.test(versionId)) {
    redirectWithError(targetBasePath, "stage-not-found");
  }
  if (direction !== "up" && direction !== "down") {
    redirectWithError(targetBasePath, "reorder-failed");
  }

  let reorderError: string | null = null;
  try {
    const stages = await prisma.approvalWorkflowStage.findMany({
      where: { versionId, organizationId, deletedAt: null },
      orderBy: { stageOrder: "asc" },
      select: { id: true, stageOrder: true },
    });

    const currentIndex = stages.findIndex((s) => s.id === stageId);
    if (currentIndex === -1) {
      redirectWithError(targetBasePath, "stage-not-found");
    }

    const swapIndex = direction === "up" ? currentIndex - 1 : currentIndex + 1;
    if (swapIndex < 0 || swapIndex >= stages.length) {
      redirectWithError(targetBasePath, "reorder-failed");
    }

    const reordered = [...stages];
    const [moved] = reordered.splice(currentIndex, 1);
    reordered.splice(swapIndex, 0, moved);

    await reorderDraftStages({
      organizationId,
      versionId,
      stageOrders: reordered.map((s, idx) => ({
        stageId: s.id,
        stageOrder: idx + 1,
      })),
    });

    revalidateWorkflowViews(workflowId);
  } catch (err) {
    if (isRedirectError(err)) throw err;
    reorderError = formatWorkflowActionError(err, "reorder-failed");
  }

  if (reorderError) {
    redirectWithError(targetBasePath, reorderError);
  }

  redirectWithSuccess(targetBasePath, "stage-moved");
}

/**
 * 9. Publishes a validated draft workflow version.
 */
export async function publishWorkflowAction(formData: FormData) {
  const workflowId = readText(formData, "workflowId");
  const versionId = readText(formData, "versionId");
  const targetBasePath = `${WORKFLOWS_PATH}/${workflowId}?v=${versionId}`;
  const { organizationId, userId } = await requireWorkflowManager(targetBasePath);

  if (!versionId || !UUID_PATTERN.test(versionId)) {
    redirectWithError(`${WORKFLOWS_PATH}/${workflowId}`, "version-not-found");
  }

  const activateParam = readText(formData, "activate");
  const activate = activateParam === "" ? true : activateParam === "true";

  let publishError: string | null = null;
  try {
    await publishWorkflowVersion({
      organizationId,
      versionId,
      publishedById: userId,
      activate,
    });
    revalidateWorkflowViews(workflowId);
  } catch (err) {
    if (isRedirectError(err)) throw err;
    publishError = formatWorkflowActionError(err, "publish-failed");
  }

  if (publishError) {
    redirectWithError(targetBasePath, publishError);
  }

  redirectWithSuccess(targetBasePath, "published");
}

/**
 * 10. Creates a new DRAFT version cloned from an existing PUBLISHED or ARCHIVED version.
 */
export async function createDraftFromVersionAction(formData: FormData) {
  const workflowId = readText(formData, "workflowId");
  const fromVersionId = readText(formData, "fromVersionId");
  const targetBasePath = `${WORKFLOWS_PATH}/${workflowId}`;
  const { organizationId, userId } = await requireWorkflowManager(targetBasePath);

  if (!workflowId || !UUID_PATTERN.test(workflowId)) {
    redirectWithError(WORKFLOWS_PATH, "workflow-not-found");
  }

  let newDraftVersionId: string | null = null;
  let draftError: string | null = null;

  try {
    const newDraft = await createDraftFromVersion({
      organizationId,
      workflowId,
      fromVersionId:
        fromVersionId && UUID_PATTERN.test(fromVersionId)
          ? fromVersionId
          : undefined,
      createdById: userId,
    });
    newDraftVersionId = newDraft.id;
    revalidateWorkflowViews(workflowId);
  } catch (err) {
    if (isRedirectError(err)) throw err;
    draftError = formatWorkflowActionError(err, "draft-creation-failed");
  }

  if (draftError || !newDraftVersionId) {
    redirectWithError(targetBasePath, draftError || "draft-creation-failed");
  }

  redirectWithSuccess(
    `${WORKFLOWS_PATH}/${workflowId}?v=${newDraftVersionId}`,
    "draft-created",
  );
}

/**
 * 11. Activates a published workflow.
 */
export async function activateWorkflowAction(formData: FormData) {
  const workflowId = readText(formData, "workflowId");
  const returnTo = readText(formData, "returnTo") || `${WORKFLOWS_PATH}/${workflowId}`;
  const { organizationId, userId } = await requireWorkflowManager(returnTo);

  if (!workflowId || !UUID_PATTERN.test(workflowId)) {
    redirectWithError(returnTo, "workflow-not-found");
  }

  let actError: string | null = null;
  try {
    await activateWorkflow({
      organizationId,
      workflowId,
      actorId: userId,
    });
    revalidateWorkflowViews(workflowId);
  } catch (err) {
    if (isRedirectError(err)) throw err;
    actError = formatWorkflowActionError(err, "Could not activate workflow.");
  }

  if (actError) {
    redirectWithError(returnTo, actError);
  }

  redirectWithSuccess(returnTo, "activated");
}

/**
 * 12. Deactivates an active workflow (enforces mandatory NORMAL guard).
 */
export async function deactivateWorkflowAction(formData: FormData) {
  const workflowId = readText(formData, "workflowId");
  const returnTo = readText(formData, "returnTo") || `${WORKFLOWS_PATH}/${workflowId}`;
  const { organizationId, userId } = await requireWorkflowManager(returnTo);

  if (!workflowId || !UUID_PATTERN.test(workflowId)) {
    redirectWithError(returnTo, "workflow-not-found");
  }

  let deactError: string | null = null;
  try {
    await deactivateWorkflow({
      organizationId,
      workflowId,
      actorId: userId,
    });
    revalidateWorkflowViews(workflowId);
  } catch (err) {
    if (isRedirectError(err)) throw err;
    deactError = formatWorkflowActionError(err, "Could not deactivate workflow.");
  }

  if (deactError) {
    redirectWithError(returnTo, deactError);
  }

  redirectWithSuccess(returnTo, "deactivated");
}

/**
 * 13. Moves an organization workflow to Trash (soft-delete).
 */
export async function softDeleteWorkflowAction(formData: FormData) {
  const workflowId = readText(formData, "workflowId");
  const reason = readText(formData, "reason");
  const returnTo = readText(formData, "returnTo") || WORKFLOWS_PATH;
  const { organizationId, userId } = await requireWorkflowManager(returnTo);

  if (!workflowId || !UUID_PATTERN.test(workflowId)) {
    redirectWithError(returnTo, "workflow-not-found");
  }

  let trashError: string | null = null;
  try {
    await softDeleteWorkflow({
      organizationId,
      workflowId,
      actorId: userId,
      reason: reason || null,
    });
    revalidateWorkflowViews(workflowId);
  } catch (err) {
    if (isRedirectError(err)) throw err;
    trashError = formatWorkflowActionError(
      err,
      "Could not move workflow to Trash.",
    );
  }

  if (trashError) {
    redirectWithError(returnTo, trashError);
  }

  redirectWithSuccess(WORKFLOWS_PATH, "workflow-trashed");
}

/**
 * 14. Restores a workflow from Trash (returns as INACTIVE or DRAFT).
 */
export async function restoreWorkflowAction(formData: FormData) {
  const workflowId = readText(formData, "workflowId");
  const { organizationId, userId } = await requireWorkflowManager(TRASH_PATH);

  if (!workflowId || !UUID_PATTERN.test(workflowId)) {
    redirectWithError(TRASH_PATH, "workflow-not-found");
  }

  let restoreError: string | null = null;
  try {
    await restoreWorkflowFromTrash({
      organizationId,
      workflowId,
      actorId: userId,
    });
    revalidateWorkflowViews(workflowId);
  } catch (err) {
    if (isRedirectError(err)) throw err;
    restoreError = formatWorkflowActionError(
      err,
      "Could not restore workflow from Trash.",
    );
  }

  if (restoreError) {
    redirectWithError(TRASH_PATH, restoreError);
  }

  redirectWithSuccess(`${WORKFLOWS_PATH}/${workflowId}`, "workflow-restored");
}

/**
 * 15. Permanently deletes a workflow from Trash (only with explicit "DELETE" confirmation and zero dependencies).
 */
export async function hardDeleteWorkflowAction(formData: FormData) {
  const workflowId = readText(formData, "workflowId");
  const confirmText = readText(formData, "confirmText");
  const { organizationId, userId } = await requireWorkflowManager(TRASH_PATH);

  if (!workflowId || !UUID_PATTERN.test(workflowId)) {
    redirectWithError(TRASH_PATH, "workflow-not-found");
  }

  if (confirmText !== "DELETE") {
    redirectWithError(
      TRASH_PATH,
      'Type "DELETE" exactly to confirm permanent deletion.',
    );
  }

  let delError: string | null = null;
  try {
    await hardDeleteWorkflowFromTrash({
      organizationId,
      workflowId,
      actorId: userId,
      confirmed: true,
    });
    revalidateWorkflowViews(workflowId);
  } catch (err) {
    if (isRedirectError(err)) throw err;
    delError = formatWorkflowActionError(
      err,
      "Permanent deletion failed.",
    );
  }

  if (delError) {
    redirectWithError(TRASH_PATH, delError);
  }

  redirectWithSuccess(TRASH_PATH, "workflow-hard-deleted");
}

/**
 * 16. Restores a soft-deleted draft stage from Trash.
 */
export async function restoreStageAction(formData: FormData) {
  const stageId = readText(formData, "stageId");
  const { organizationId, userId } = await requireWorkflowManager(TRASH_PATH);

  if (!stageId || !UUID_PATTERN.test(stageId)) {
    redirectWithError(TRASH_PATH, "stage-not-found");
  }

  let restoredWorkflowId: string | undefined;
  let restoreError: string | null = null;
  try {
    const restored = await restoreStageFromTrash({
      organizationId,
      stageId,
      actorId: userId,
    });
    restoredWorkflowId = restored.versionId;
    revalidateWorkflowViews();
  } catch (err) {
    if (isRedirectError(err)) throw err;
    restoreError = formatWorkflowActionError(
      err,
      "Could not restore stage from Trash.",
    );
  }

  if (restoreError) {
    redirectWithError(TRASH_PATH, restoreError);
  }

  void restoredWorkflowId;
  redirectWithSuccess(TRASH_PATH, "stage-restored");
}

/**
 * 17. Permanently deletes a soft-deleted draft stage from Trash.
 */
export async function hardDeleteStageAction(formData: FormData) {
  const stageId = readText(formData, "stageId");
  const confirmText = readText(formData, "confirmText");
  const { organizationId, userId } = await requireWorkflowManager(TRASH_PATH);

  if (!stageId || !UUID_PATTERN.test(stageId)) {
    redirectWithError(TRASH_PATH, "stage-not-found");
  }

  if (confirmText !== "DELETE") {
    redirectWithError(
      TRASH_PATH,
      'Type "DELETE" exactly to confirm permanent stage deletion.',
    );
  }

  let delError: string | null = null;
  try {
    await hardDeleteStageFromTrash({
      organizationId,
      stageId,
      actorId: userId,
      confirmed: true,
    });
    revalidateWorkflowViews();
  } catch (err) {
    if (isRedirectError(err)) throw err;
    delError = formatWorkflowActionError(
      err,
      "Permanent stage deletion failed.",
    );
  }

  if (delError) {
    redirectWithError(TRASH_PATH, delError);
  }

  redirectWithSuccess(TRASH_PATH, "stage-hard-deleted");
}
