import "server-only";

import type { Prisma, TransportationRequestCategory } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import {
  ADDITIONAL_CATEGORIES,
  getCategoryDefinition,
  isFinalResponsibilityEligibleCategory,
  parseTransportationRequestCategory,
  TRANSPORTATION_REQUEST_CATEGORY_VALUES,
} from "./categories";
import { evaluateInitiatorEligibility } from "./eligibility";
import {
  InitiatorNotEligibleError,
  WorkflowNotFoundError,
  WorkflowValidationError,
} from "./errors";
import type {
  ApprovalWorkflowWithVersion,
  ResolvedCategoryAvailability,
} from "./types";

const WORKFLOW_WITH_CURRENT_VERSION_INCLUDE = {
  currentVersion: {
    include: {
      initiatingRoles: {
        include: {
          role: true,
        },
      },
      stages: {
        where: { deletedAt: null },
        include: {
          approvers: {
            include: {
              role: true,
            },
          },
        },
        orderBy: { stageOrder: "asc" as const },
      },
    },
  },
} satisfies Prisma.ApprovalWorkflowInclude;

/**
 * Ensures the organization's protected VI-Fleet System Default workflow exists.
 * Calls the trusted SECURITY DEFINER PostgreSQL provisioning function idempotently.
 */
export async function ensureSystemDefaultWorkflow(
  organizationId: string,
  tx: Prisma.TransactionClient = prisma,
) {
  await tx.$executeRaw`SELECT provision_organization_system_default_workflow(${organizationId}::uuid)`;
}

/**
 * Loads the protected VI-Fleet System Default workflow for an organization.
 */
export async function getSystemDefaultWorkflow(
  organizationId: string,
  tx: Prisma.TransactionClient = prisma,
): Promise<ApprovalWorkflowWithVersion | null> {
  const wf = await tx.approvalWorkflow.findFirst({
    where: {
      organizationId,
      workflowType: "TRANSPORTATION_REQUEST",
      ownershipType: "SYSTEM_DEFAULT",
      isSystemDefault: true,
      deletedAt: null,
    },
    include: WORKFLOW_WITH_CURRENT_VERSION_INCLUDE,
  });

  if (wf) return wf;

  await ensureSystemDefaultWorkflow(organizationId, tx);

  return tx.approvalWorkflow.findFirst({
    where: {
      organizationId,
      workflowType: "TRANSPORTATION_REQUEST",
      ownershipType: "SYSTEM_DEFAULT",
      isSystemDefault: true,
      deletedAt: null,
    },
    include: WORKFLOW_WITH_CURRENT_VERSION_INCLUDE,
  });
}

/**
 * Loads all active customized organization workflows for TRANSPORTATION_REQUEST.
 */
export async function getActiveCustomizedWorkflowsByCategory(
  organizationId: string,
  tx: Prisma.TransactionClient = prisma,
): Promise<Map<TransportationRequestCategory, ApprovalWorkflowWithVersion>> {
  const workflows = await tx.approvalWorkflow.findMany({
    where: {
      organizationId,
      workflowType: "TRANSPORTATION_REQUEST",
      ownershipType: "ORGANIZATION",
      isSystemDefault: false,
      status: "ACTIVE",
      deletedAt: null,
      category: { not: null },
    },
    include: WORKFLOW_WITH_CURRENT_VERSION_INCLUDE,
  });

  const map = new Map<TransportationRequestCategory, ApprovalWorkflowWithVersion>();
  for (const wf of workflows) {
    if (wf.category) {
      map.set(wf.category, wf);
    }
  }
  return map;
}

function validatePublishedWorkflowReady(wf: ApprovalWorkflowWithVersion) {
  if (!wf.currentVersionId || !wf.currentVersion) {
    throw new WorkflowValidationError(
      `Approval workflow "${wf.name}" has no published version.`,
    );
  }
  if (wf.currentVersion.status !== "PUBLISHED") {
    throw new WorkflowValidationError(
      `Approval workflow "${wf.name}" current version (v${wf.currentVersion.versionNumber}) is not published.`,
    );
  }
  const isFinalRespCategory = isFinalResponsibilityEligibleCategory(wf.category);
  if (isFinalRespCategory && !wf.currentVersion.finalResponsibleRoleId) {
    throw new WorkflowValidationError(
      `Approval workflow "${wf.name}" published version (v${wf.currentVersion.versionNumber}) is missing a required final responsible role.`,
    );
  }
  if (wf.currentVersion.stages.length === 0 && !isFinalRespCategory) {
    throw new WorkflowValidationError(
      `Approval workflow "${wf.name}" published version (v${wf.currentVersion.versionNumber}) has no active stages.`,
    );
  }
}

/**
 * Computes requester category selector visibility and eligible categories for the UI & server checks.
 *
 * Rules (Issue #58 Sections 6 & 7):
 * - System default only (no active NORMAL): no category selector; all requests use system default.
 * - Active NORMAL only (no active additional categories): no category selector; all requests use NORMAL.
 * - Active NORMAL + >= 1 active additional category: show selector; NORMAL is default;
 *   only published, active, user-eligible categories appear; uncustomized categories never appear.
 */
export async function resolveAvailableCategoriesForRequester(params: {
  organizationId: string;
  userId: string;
  departmentId: string;
  tx?: Prisma.TransactionClient;
}): Promise<{
  mode: "SYSTEM_DEFAULT_ONLY" | "NORMAL_ONLY" | "CATEGORY_SELECTOR";
  showCategorySelector: boolean;
  defaultCategory: TransportationRequestCategory;
  availableCategories: ResolvedCategoryAvailability[];
  canSubmitAny: boolean;
}> {
  const { organizationId, userId, departmentId, tx = prisma } = params;

  const activeMap = await getActiveCustomizedWorkflowsByCategory(organizationId, tx);
  const normalWf = activeMap.get("NORMAL") ?? null;

  if (!normalWf) {
    const sysDefault = await getSystemDefaultWorkflow(organizationId, tx);
    if (!sysDefault) {
      throw new WorkflowNotFoundError(
        "Protected VI-Fleet system default workflow is missing for this organization.",
      );
    }
    validatePublishedWorkflowReady(sysDefault);
    const sysVersion = sysDefault.currentVersion!;
    const initCheck = await evaluateInitiatorEligibility({
      organizationId,
      userId,
      departmentId,
      restrictToInitiatingRoles: sysVersion.restrictToInitiatingRoles,
      initiatingRoleIds: sysVersion.initiatingRoles.map((r) => r.roleId),
      tx,
    });

    const item: ResolvedCategoryAvailability = {
      category: "NORMAL",
      label: getCategoryDefinition("NORMAL").label,
      workflowId: sysDefault.id,
      workflowName: sysDefault.name,
      versionId: sysVersion.id,
      versionNumber: sysVersion.versionNumber,
      ownershipType: "SYSTEM_DEFAULT",
      isFallbackToNormal: false,
      isFallbackToSystemDefault: true,
      eligible: initCheck.eligible,
      matchedRoleId: initCheck.matchedRoleId ?? null,
      reason: initCheck.reason,
    };

    return {
      mode: "SYSTEM_DEFAULT_ONLY",
      showCategorySelector: false,
      defaultCategory: "NORMAL",
      availableCategories: initCheck.eligible ? [item] : [],
      canSubmitAny: initCheck.eligible,
    };
  }

  validatePublishedWorkflowReady(normalWf);
  const activeAdditional = ADDITIONAL_CATEGORIES.filter((cat) => activeMap.has(cat));

  const normalVer = normalWf.currentVersion!;
  const normalEligibility = await evaluateInitiatorEligibility({
    organizationId,
    userId,
    departmentId,
    restrictToInitiatingRoles: normalVer.restrictToInitiatingRoles,
    initiatingRoleIds: normalVer.initiatingRoles.map((r) => r.roleId),
    tx,
  });

  const normalItem: ResolvedCategoryAvailability = {
    category: "NORMAL",
    label: getCategoryDefinition("NORMAL").label,
    workflowId: normalWf.id,
    workflowName: normalWf.name,
    versionId: normalVer.id,
    versionNumber: normalVer.versionNumber,
    ownershipType: "ORGANIZATION",
    isFallbackToNormal: false,
    isFallbackToSystemDefault: false,
    eligible: normalEligibility.eligible,
    matchedRoleId: normalEligibility.matchedRoleId ?? null,
    reason: normalEligibility.reason,
  };

  if (activeAdditional.length === 0) {
    return {
      mode: "NORMAL_ONLY",
      showCategorySelector: false,
      defaultCategory: "NORMAL",
      availableCategories: normalEligibility.eligible ? [normalItem] : [],
      canSubmitAny: normalEligibility.eligible,
    };
  }

  const availableCategories: ResolvedCategoryAvailability[] = [];
  if (normalItem.eligible) {
    availableCategories.push(normalItem);
  }

  for (const cat of TRANSPORTATION_REQUEST_CATEGORY_VALUES) {
    if (cat === "NORMAL") continue;
    const wf = activeMap.get(cat);
    if (!wf) continue;
    validatePublishedWorkflowReady(wf);
    const ver = wf.currentVersion!;
    const check = await evaluateInitiatorEligibility({
      organizationId,
      userId,
      departmentId,
      restrictToInitiatingRoles: ver.restrictToInitiatingRoles,
      initiatingRoleIds: ver.initiatingRoles.map((r) => r.roleId),
      tx,
    });
    if (check.eligible) {
      availableCategories.push({
        category: cat,
        label: getCategoryDefinition(cat).label,
        workflowId: wf.id,
        workflowName: wf.name,
        versionId: ver.id,
        versionNumber: ver.versionNumber,
        ownershipType: "ORGANIZATION",
        isFallbackToNormal: false,
        isFallbackToSystemDefault: false,
        eligible: true,
        matchedRoleId: check.matchedRoleId ?? null,
      });
    }
  }

  return {
    mode: "CATEGORY_SELECTOR",
    showCategorySelector: true,
    defaultCategory: availableCategories[0]?.category ?? "NORMAL",
    availableCategories,
    canSubmitAny: availableCategories.length > 0,
  };
}

/**
 * Authoritative server-side workflow resolution for dedicated operational categories
 * (FUEL_REQUEST, MAINTENANCE_REQUEST).
 *
 * Mandatory policy:
 * - Requires an active, published, organization-owned dedicated workflow for the category.
 * - Never falls back to NORMAL or the system default workflow.
 */
export async function resolveDedicatedCategoryWorkflow(params: {
  organizationId: string;
  category: "FUEL_REQUEST" | "MAINTENANCE_REQUEST";
  tx?: Prisma.TransactionClient;
}): Promise<ApprovalWorkflowWithVersion> {
  const { organizationId, category, tx = prisma } = params;

  const wf = await tx.approvalWorkflow.findFirst({
    where: {
      organizationId,
      workflowType: "TRANSPORTATION_REQUEST",
      ownershipType: "ORGANIZATION",
      isSystemDefault: false,
      category,
      status: "ACTIVE",
      deletedAt: null,
    },
    include: WORKFLOW_WITH_CURRENT_VERSION_INCLUDE,
  });

  if (!wf) {
    const label = getCategoryDefinition(category).label;
    throw new WorkflowValidationError(
      `No active dedicated approval workflow is configured for ${label} (${category}). An organization administrator must configure and activate a ${label} workflow before submitting this request.`,
    );
  }

  validatePublishedWorkflowReady(wf);
  return wf;
}

/**
 * Authoritative server-side workflow resolution for transportation request submission.
 * Never accepts workflow IDs or version IDs from the client.
 */
export async function resolveWorkflowForTransportationRequestSubmission(params: {
  organizationId: string;
  rawCategory?: unknown;
  userId: string;
  departmentId: string;
  tx?: Prisma.TransactionClient;
}): Promise<{
  category: TransportationRequestCategory;
  workflow: ApprovalWorkflowWithVersion;
  matchedInitiatingRoleId: string | null;
  usedFallbackToNormal: boolean;
  usedSystemDefault: boolean;
}> {
  const { organizationId, rawCategory, userId, departmentId, tx = prisma } = params;

  let requestedCategory: TransportationRequestCategory = "NORMAL";
  if (rawCategory !== undefined && rawCategory !== null && String(rawCategory).trim() !== "") {
    const parsed = parseTransportationRequestCategory(rawCategory);
    if (!parsed) {
      throw new WorkflowValidationError(
        `Invalid operational request category "${String(rawCategory)}".`,
      );
    }
    requestedCategory = parsed;
  }

  // Dedicated operational categories never fall back to NORMAL or system default.
  if (
    requestedCategory === "FUEL_REQUEST" ||
    requestedCategory === "MAINTENANCE_REQUEST"
  ) {
    const dedicatedWf = await resolveDedicatedCategoryWorkflow({
      organizationId,
      category: requestedCategory,
      tx,
    });
    const ver = dedicatedWf.currentVersion!;
    const initCheck = await evaluateInitiatorEligibility({
      organizationId,
      userId,
      departmentId,
      restrictToInitiatingRoles: ver.restrictToInitiatingRoles,
      initiatingRoleIds: ver.initiatingRoles.map((r) => r.roleId),
      tx,
    });
    if (!initCheck.eligible) {
      throw new InitiatorNotEligibleError(initCheck.reason);
    }
    return {
      category: requestedCategory,
      workflow: dedicatedWf,
      matchedInitiatingRoleId: initCheck.matchedRoleId ?? null,
      usedFallbackToNormal: false,
      usedSystemDefault: false,
    };
  }

  const activeMap = await getActiveCustomizedWorkflowsByCategory(organizationId, tx);
  const normalWf = activeMap.get("NORMAL") ?? null;

  // 1. If organization has NO active customized NORMAL workflow -> system default mode
  if (!normalWf) {
    // Enforce that if org isn't in NORMAL-customized mode, additional categories are not active
    const sysDefault = await getSystemDefaultWorkflow(organizationId, tx);
    if (!sysDefault) {
      throw new WorkflowNotFoundError(
        "No protected system default workflow found for this organization.",
      );
    }
    validatePublishedWorkflowReady(sysDefault);

    const sysVersion = sysDefault.currentVersion!;
    const initCheck = await evaluateInitiatorEligibility({
      organizationId,
      userId,
      departmentId,
      restrictToInitiatingRoles: sysVersion.restrictToInitiatingRoles,
      initiatingRoleIds: sysVersion.initiatingRoles.map((r) => r.roleId),
      tx,
    });

    if (!initCheck.eligible) {
      throw new InitiatorNotEligibleError(initCheck.reason);
    }

    // In system-default-only mode, requests always classify as NORMAL unless explicitly valid;
    // since selector is hidden in system-default-only mode, normalize uncustomized categories to NORMAL.
    return {
      category: "NORMAL",
      workflow: sysDefault,
      matchedInitiatingRoleId: initCheck.matchedRoleId ?? null,
      usedFallbackToNormal: false,
      usedSystemDefault: true,
    };
  }

  validatePublishedWorkflowReady(normalWf);

  // 2. NORMAL active: check requested category
  if (requestedCategory === "NORMAL") {
    const ver = normalWf.currentVersion!;
    const initCheck = await evaluateInitiatorEligibility({
      organizationId,
      userId,
      departmentId,
      restrictToInitiatingRoles: ver.restrictToInitiatingRoles,
      initiatingRoleIds: ver.initiatingRoles.map((r) => r.roleId),
      tx,
    });
    if (!initCheck.eligible) {
      throw new InitiatorNotEligibleError(initCheck.reason);
    }
    return {
      category: "NORMAL",
      workflow: normalWf,
      matchedInitiatingRoleId: initCheck.matchedRoleId ?? null,
      usedFallbackToNormal: false,
      usedSystemDefault: false,
    };
  }

  // 3. Additional category requested: if active customized workflow exists, MUST validate against it
  const categoryWf = activeMap.get(requestedCategory) ?? null;
  if (categoryWf) {
    validatePublishedWorkflowReady(categoryWf);
    const ver = categoryWf.currentVersion!;
    const initCheck = await evaluateInitiatorEligibility({
      organizationId,
      userId,
      departmentId,
      restrictToInitiatingRoles: ver.restrictToInitiatingRoles,
      initiatingRoleIds: ver.initiatingRoles.map((r) => r.roleId),
      tx,
    });
    if (!initCheck.eligible) {
      throw new InitiatorNotEligibleError(initCheck.reason);
    }
    return {
      category: requestedCategory,
      workflow: categoryWf,
      matchedInitiatingRoleId: initCheck.matchedRoleId ?? null,
      usedFallbackToNormal: false,
      usedSystemDefault: false,
    };
  }

  // 4. Uncustomized or inactive additional category -> falls back to active NORMAL
  const normalVer = normalWf.currentVersion!;
  const fallbackCheck = await evaluateInitiatorEligibility({
    organizationId,
    userId,
    departmentId,
    restrictToInitiatingRoles: normalVer.restrictToInitiatingRoles,
    initiatingRoleIds: normalVer.initiatingRoles.map((r) => r.roleId),
    tx,
  });
  if (!fallbackCheck.eligible) {
    throw new InitiatorNotEligibleError(fallbackCheck.reason);
  }

  return {
    category: "NORMAL",
    workflow: normalWf,
    matchedInitiatingRoleId: fallbackCheck.matchedRoleId ?? null,
    usedFallbackToNormal: true,
    usedSystemDefault: false,
  };
}
