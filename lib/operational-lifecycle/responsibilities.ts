import "server-only";

import type {
  OperationalResponsibilityType,
  Prisma,
} from "@prisma/client";
import { prisma } from "@/lib/prisma";
import {
  PERMISSIONS,
  resolveAuthorizationContextForUser,
} from "@/lib/rbac";
import { evaluateEvidenceVerificationSeparation } from "./evidence-ownership";
import {
  OperationalLifecycleError,
  type ResponsibilityCheckResult,
} from "./types";

export type EvidenceVerificationDomain = "FUEL" | "MAINTENANCE";

export function getRequiredVerificationPermission(
  domain: EvidenceVerificationDomain,
): string {
  return domain === "FUEL"
    ? PERMISSIONS.FUEL_PURCHASE_REPORT_VERIFY
    : PERMISSIONS.MAINTENANCE_COST_REPORT_VERIFY;
}

/**
 * Validates that a role exists in the same organization, is ACTIVE, and not soft-deleted.
 */
async function loadActiveOrgRole(params: {
  organizationId: string;
  roleId: string;
  tx: Prisma.TransactionClient;
}) {
  const { organizationId, roleId, tx } = params;
  const trimmed = roleId.trim();
  if (!trimmed) return null;

  return tx.organizationRole.findFirst({
    where: {
      id: trimmed,
      organizationId,
      status: "ACTIVE",
      deletedAt: null,
    },
    select: {
      id: true,
      name: true,
      slug: true,
      status: true,
    },
  });
}

/**
 * Validates that a user belongs to the active organization, is ACTIVE,
 * not soft-deleted, and not a SYSTEM_ADMINISTRATOR.
 */
async function loadEligibleOrgUser(params: {
  organizationId: string;
  userId: string;
  tx: Prisma.TransactionClient;
}) {
  const { organizationId, userId, tx } = params;
  return tx.user.findFirst({
    where: {
      id: userId,
      organizationId,
      status: "ACTIVE",
      deletedAt: null,
      role: { not: "SYSTEM_ADMINISTRATOR" },
      organization: {
        status: "ACTIVE",
        deletedAt: null,
      },
    },
    select: {
      id: true,
      role: true,
      status: true,
      organizationId: true,
    },
  });
}

async function userHoldsActiveRoleInScope(params: {
  organizationId: string;
  userId: string;
  roleId: string;
  departmentId?: string | null;
  tx: Prisma.TransactionClient;
}): Promise<boolean> {
  const { organizationId, userId, roleId, departmentId, tx } = params;

  const assignments = await tx.userRoleAssignment.findMany({
    where: {
      organizationId,
      userId,
      roleId,
      status: "ACTIVE",
      role: {
        status: "ACTIVE",
        deletedAt: null,
      },
    },
    include: {
      department: {
        select: {
          status: true,
          deletedAt: true,
        },
      },
    },
  });

  return assignments.some((a) => {
    if (a.departmentId === null) return true;
    return Boolean(
      departmentId &&
        a.departmentId === departmentId &&
        a.department &&
        a.department.status === "ACTIVE" &&
        a.department.deletedAt === null,
    );
  });
}

/**
 * Resolves the authoritative role configured for EVIDENCE_VERIFICATION.
 * Precedence:
 * 1. In-flight workflow instance snapshot (`evidenceVerificationRoleId`)
 * 2. Workflow version override (`evidenceVerificationRoleId`)
 * 3. Issue #83 final responsible role default (`finalResponsibleRoleId`)
 * 4. Active org-level OperationalResponsibilityConfig (`EVIDENCE_VERIFICATION`)
 *
 * Fails closed when no valid active role in the organization is configured.
 */
export async function resolveEvidenceVerificationRole(params: {
  organizationId: string;
  workflowInstanceId?: string | null;
  workflowVersionId?: string | null;
  tx?: Prisma.TransactionClient;
}): Promise<ResponsibilityCheckResult> {
  const {
    organizationId,
    workflowInstanceId,
    workflowVersionId,
    tx = prisma,
  } = params;

  let candidateRoleId: string | null = null;
  let source: ResponsibilityCheckResult["source"] = undefined;

  if (workflowInstanceId) {
    const instance = await tx.approvalWorkflowInstance.findFirst({
      where: {
        id: workflowInstanceId,
        organizationId,
      },
      select: {
        workflowVersionId: true,
        evidenceVerificationRoleId: true,
        finalResponsibleRoleId: true,
        workflowVersion: {
          select: {
            evidenceVerificationRoleId: true,
            finalResponsibleRoleId: true,
          },
        },
      },
    });

    if (!instance) {
      return {
        allowed: false,
        reason: "Workflow instance not found in this organization.",
      };
    }

    if (workflowVersionId && instance.workflowVersionId !== workflowVersionId) {
      return {
        allowed: false,
        reason:
          "Workflow instance does not match the specified workflow version.",
      };
    }

    if (instance.evidenceVerificationRoleId) {
      candidateRoleId = instance.evidenceVerificationRoleId;
      source = "WORKFLOW_INSTANCE_SNAPSHOT";
    } else if (instance.workflowVersion.evidenceVerificationRoleId) {
      candidateRoleId = instance.workflowVersion.evidenceVerificationRoleId;
      source = "WORKFLOW_VERSION_OVERRIDE";
    } else if (instance.finalResponsibleRoleId) {
      candidateRoleId = instance.finalResponsibleRoleId;
      source = "FINAL_RESPONSIBLE_ROLE_DEFAULT";
    } else if (instance.workflowVersion.finalResponsibleRoleId) {
      candidateRoleId = instance.workflowVersion.finalResponsibleRoleId;
      source = "FINAL_RESPONSIBLE_ROLE_DEFAULT";
    }
  } else if (workflowVersionId) {
    const version = await tx.approvalWorkflowVersion.findFirst({
      where: {
        id: workflowVersionId,
        organizationId,
      },
      select: {
        evidenceVerificationRoleId: true,
        finalResponsibleRoleId: true,
      },
    });

    if (!version) {
      return {
        allowed: false,
        reason: "Workflow version not found in this organization.",
      };
    }

    if (version.evidenceVerificationRoleId) {
      candidateRoleId = version.evidenceVerificationRoleId;
      source = "WORKFLOW_VERSION_OVERRIDE";
    } else if (version.finalResponsibleRoleId) {
      candidateRoleId = version.finalResponsibleRoleId;
      source = "FINAL_RESPONSIBLE_ROLE_DEFAULT";
    }
  }

  if (!candidateRoleId) {
    const orgConfig = await tx.operationalResponsibilityConfig.findFirst({
      where: {
        organizationId,
        responsibilityType: "EVIDENCE_VERIFICATION",
        isActive: true,
      },
      select: {
        roleId: true,
      },
    });
    if (orgConfig?.roleId) {
      candidateRoleId = orgConfig.roleId;
      source = "ORG_OPERATIONAL_CONFIG";
    }
  }

  if (!candidateRoleId) {
    return {
      allowed: false,
      reason:
        "Evidence verification responsibility is not configured for this organization or workflow.",
    };
  }

  const role = await loadActiveOrgRole({
    organizationId,
    roleId: candidateRoleId,
    tx,
  });

  if (!role) {
    return {
      allowed: false,
      reason:
        "Configured evidence verification role is inactive, deleted, or does not belong to this organization.",
    };
  }

  return {
    allowed: true,
    roleId: role.id,
    roleName: role.name,
    source,
  };
}

/**
 * Evaluates whether a user may verify submitted Fuel or Maintenance evidence.
 *
 * Enforces independently:
 * 1. Self-verification prohibition (submitter & original requester excluded).
 * 2. Active user in active organization; SYSTEM_ADMINISTRATOR excluded.
 * 3. Valid active configured role (never fails open).
 * 4. User holds active role assignment within scope.
 * 5. User independently holds required RBAC verification permission.
 *    Holding the configured role alone never grants verification permission.
 */
export async function evaluateEvidenceVerifierEligibility(params: {
  organizationId: string;
  userId: string;
  userOrganizationId: string | null;
  domain: EvidenceVerificationDomain;
  submittedById: string;
  originalRequesterId?: string | null;
  workflowInstanceId?: string | null;
  workflowVersionId?: string | null;
  departmentId?: string | null;
  tx?: Prisma.TransactionClient;
}): Promise<ResponsibilityCheckResult> {
  const {
    organizationId,
    userId,
    userOrganizationId,
    domain,
    submittedById,
    originalRequesterId,
    workflowInstanceId,
    workflowVersionId,
    departmentId,
    tx = prisma,
  } = params;

  const separation = evaluateEvidenceVerificationSeparation({
    verifierUserId: userId,
    verifierOrganizationId: userOrganizationId,
    targetOrganizationId: organizationId,
    submittedById,
    originalRequesterId,
  });

  if (!separation.allowed) {
    const reason =
      separation.reason === "SELF_VERIFICATION_PROHIBITED"
        ? "Self-verification is prohibited. Evidence must be verified by an authorized person other than the submitter."
        : separation.reason === "FORBIDDEN_ORG"
          ? "Verifier does not belong to the target organization."
          : "Invalid verifier identity.";
    return { allowed: false, reason };
  }

  const roleResult = await resolveEvidenceVerificationRole({
    organizationId,
    workflowInstanceId,
    workflowVersionId,
    tx,
  });
  if (!roleResult.allowed || !roleResult.roleId) {
    return roleResult;
  }

  const user = await loadEligibleOrgUser({ organizationId, userId, tx });
  if (!user) {
    return {
      allowed: false,
      reason: "User is inactive, deleted, or not eligible in this organization.",
    };
  }

  const hasRole = await userHoldsActiveRoleInScope({
    organizationId,
    userId,
    roleId: roleResult.roleId,
    departmentId,
    tx,
  });
  if (!hasRole) {
    return {
      allowed: false,
      reason: `User does not hold an active "${roleResult.roleName}" role assignment required for evidence verification.`,
    };
  }

  const requiredPermission = getRequiredVerificationPermission(domain);
  const authContext = await resolveAuthorizationContextForUser(userId, tx);
  if (
    !authContext ||
    authContext.organizationId !== organizationId ||
    !authContext.hasPermission(requiredPermission, {
      organizationId,
      departmentId: departmentId ?? null,
    })
  ) {
    return {
      allowed: false,
      reason: `User lacks required independent permission "${requiredPermission}".`,
    };
  }

  return roleResult;
}

/**
 * Resolves the configured role for PREVENTIVE_AUTHORIZATION (Transport Manager responsibility).
 * Completely separate from generic approval workflows. Fails closed when missing/inactive.
 */
export async function resolvePreventiveAuthorizationRole(params: {
  organizationId: string;
  tx?: Prisma.TransactionClient;
}): Promise<ResponsibilityCheckResult> {
  const { organizationId, tx = prisma } = params;

  const config = await tx.operationalResponsibilityConfig.findFirst({
    where: {
      organizationId,
      responsibilityType: "PREVENTIVE_AUTHORIZATION",
      isActive: true,
    },
    select: {
      roleId: true,
    },
  });

  if (!config?.roleId) {
    return {
      allowed: false,
      reason:
        "Preventive maintenance operational authorization responsibility is not configured for this organization.",
    };
  }

  const role = await loadActiveOrgRole({
    organizationId,
    roleId: config.roleId,
    tx,
  });

  if (!role) {
    return {
      allowed: false,
      reason:
        "Configured preventive authorization role is inactive, deleted, or does not belong to this organization.",
    };
  }

  return {
    allowed: true,
    roleId: role.id,
    roleName: role.name,
    source: "ORG_OPERATIONAL_CONFIG",
  };
}

/**
 * Evaluates whether a user may operationally authorize a due preventive maintenance occurrence.
 * Requires both the configured PREVENTIVE_AUTHORIZATION role AND independent `maintenance:update` permission.
 */
export async function evaluatePreventiveAuthorizerEligibility(params: {
  organizationId: string;
  userId: string;
  departmentId?: string | null;
  tx?: Prisma.TransactionClient;
}): Promise<ResponsibilityCheckResult> {
  const { organizationId, userId, departmentId, tx = prisma } = params;

  const roleResult = await resolvePreventiveAuthorizationRole({
    organizationId,
    tx,
  });
  if (!roleResult.allowed || !roleResult.roleId) {
    return roleResult;
  }

  const user = await loadEligibleOrgUser({ organizationId, userId, tx });
  if (!user) {
    return {
      allowed: false,
      reason: "User is inactive, deleted, or not eligible in this organization.",
    };
  }

  const hasRole = await userHoldsActiveRoleInScope({
    organizationId,
    userId,
    roleId: roleResult.roleId,
    departmentId,
    tx,
  });
  if (!hasRole) {
    return {
      allowed: false,
      reason: `User does not hold an active "${roleResult.roleName}" role assignment required for preventive authorization.`,
    };
  }

  const authContext = await resolveAuthorizationContextForUser(userId, tx);
  if (
    !authContext ||
    authContext.organizationId !== organizationId ||
    !authContext.hasPermission(PERMISSIONS.MAINTENANCE_UPDATE, {
      organizationId,
      departmentId: departmentId ?? null,
    })
  ) {
    return {
      allowed: false,
      reason: `User lacks required independent permission "${PERMISSIONS.MAINTENANCE_UPDATE}".`,
    };
  }

  return roleResult;
}

/**
 * Dynamically resolves active eligible user IDs for a configured operational responsibility role,
 * verifying independent RBAC permission and excluding excluded user IDs (e.g. submitter).
 */
export async function getEligibleUsersForRoleAndPermission(params: {
  organizationId: string;
  roleId: string;
  requiredPermission: string;
  excludeUserIds?: string[];
  departmentId?: string | null;
  tx?: Prisma.TransactionClient;
}): Promise<string[]> {
  const {
    organizationId,
    roleId,
    requiredPermission,
    excludeUserIds = [],
    departmentId,
    tx = prisma,
  } = params;

  const role = await loadActiveOrgRole({ organizationId, roleId, tx });
  if (!role) return [];

  const excluded = new Set(excludeUserIds);

  const assignments = await tx.userRoleAssignment.findMany({
    where: {
      organizationId,
      roleId,
      status: "ACTIVE",
      role: { status: "ACTIVE", deletedAt: null },
      user: {
        organizationId,
        status: "ACTIVE",
        deletedAt: null,
        role: { not: "SYSTEM_ADMINISTRATOR" },
        organization: {
          status: "ACTIVE",
          deletedAt: null,
        },
      },
    },
    select: {
      userId: true,
      departmentId: true,
      department: { select: { status: true, deletedAt: true } },
    },
  });

  const candidateIds = new Set<string>();
  for (const a of assignments) {
    if (excluded.has(a.userId)) continue;
    if (a.departmentId === null) {
      candidateIds.add(a.userId);
    } else if (
      departmentId &&
      a.departmentId === departmentId &&
      a.department &&
      a.department.status === "ACTIVE" &&
      a.department.deletedAt === null
    ) {
      candidateIds.add(a.userId);
    }
  }

  const eligibleIds: string[] = [];
  for (const userId of candidateIds) {
    const ctx = await resolveAuthorizationContextForUser(userId, tx);
    if (
      ctx &&
      ctx.organizationId === organizationId &&
      ctx.hasPermission(requiredPermission, {
        organizationId,
        departmentId: departmentId ?? null,
      })
    ) {
      eligibleIds.push(userId);
    }
  }

  return eligibleIds;
}

/**
 * Domain helper to configure an organization-level operational responsibility
 * (`EVIDENCE_VERIFICATION` or `PREVENTIVE_AUTHORIZATION`).
 *
 * SECURITY BOUNDARY NOTE:
 * This function is a pure domain helper, NOT an authorization boundary.
 * It does not call `requireAuthorizationContext()` or check caller RBAC permissions.
 * Any future server action, API route, or service exposing this helper MUST enforce
 * the appropriate organization-scoped RBAC permission before calling it.
 *
 * Final approval responsibility MUST remain exclusively on Issue #83's
 * `ApprovalWorkflowVersion.finalResponsibleRoleId`.
 */
export async function upsertOperationalResponsibilityConfig(params: {
  organizationId: string;
  responsibilityType: OperationalResponsibilityType;
  roleId: string;
  isActive?: boolean;
  updatedById?: string | null;
  notes?: string | null;
  tx?: Prisma.TransactionClient;
}) {
  const {
    organizationId,
    responsibilityType,
    roleId,
    isActive = true,
    updatedById = null,
    notes = null,
    tx = prisma,
  } = params;

  const role = await loadActiveOrgRole({ organizationId, roleId, tx });
  if (!role) {
    throw new OperationalLifecycleError(
      "Selected role is inactive, deleted, or does not belong to this organization.",
      "INVALID_RESPONSIBILITY_ROLE",
      422,
    );
  }

  return tx.operationalResponsibilityConfig.upsert({
    where: {
      organizationId_responsibilityType: {
        organizationId,
        responsibilityType,
      },
    },
    create: {
      organizationId,
      responsibilityType,
      roleId: role.id,
      isActive,
      updatedById,
      notes,
    },
    update: {
      roleId: role.id,
      isActive,
      updatedById,
      notes,
    },
  });
}
