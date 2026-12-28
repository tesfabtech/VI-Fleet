import "server-only";

import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import {
  isPlatformOnlyPermission,
  PERMISSIONS,
  resolveAuthorizationContextForUser,
} from "@/lib/rbac";
import type {
  ApproverEligibilityResult,
  EvaluateEligibilityParams,
  FinalResponsibleEligibilityResult,
  InitiatorEligibilityResult,
} from "./types";

/**
 * Exact bipartite matching: determines whether each required role ID in `requiredRoleIds`
 * can be represented by a distinct approver from `approverRoleSets` (one person = one approval).
 */
export function canCoverAllRolesWithDistinctApprovers(
  requiredRoleIds: string[],
  approverEligibleRoleSets: Array<{ userId: string; roleIds: string[] }>,
): { complete: boolean; coveredRoleIds: string[]; uncoveredRoleIds: string[]; matchedAssignments: Map<string, string> } {
  const uniqueRequired = Array.from(new Set(requiredRoleIds));
  const matchedAssignments = new Map<string, string>(); // roleId -> userId
  const usedUsers = new Set<string>();

  function backtrack(roleIndex: number): boolean {
    if (roleIndex >= uniqueRequired.length) {
      return true;
    }
    const roleId = uniqueRequired[roleIndex];
    for (const candidate of approverEligibleRoleSets) {
      if (usedUsers.has(candidate.userId)) continue;
      if (!candidate.roleIds.includes(roleId)) continue;

      usedUsers.add(candidate.userId);
      matchedAssignments.set(roleId, candidate.userId);
      if (backtrack(roleIndex + 1)) {
        return true;
      }
      matchedAssignments.delete(roleId);
      usedUsers.delete(roleId);
    }
    return false;
  }

  const complete = uniqueRequired.length > 0 && backtrack(0);

  if (complete) {
    return {
      complete: true,
      coveredRoleIds: uniqueRequired,
      uncoveredRoleIds: [],
      matchedAssignments,
    };
  }

  // Compute greedy maximal partial coverage for informative UI/status feedback
  const greedyMatched = new Map<string, string>();
  const greedyUsedUsers = new Set<string>();
  const sortedRoles = [...uniqueRequired].sort((a, b) => {
    const countA = approverEligibleRoleSets.filter((c) => c.roleIds.includes(a)).length;
    const countB = approverEligibleRoleSets.filter((c) => c.roleIds.includes(b)).length;
    return countA - countB;
  });
  for (const roleId of sortedRoles) {
    const cand = approverEligibleRoleSets.find(
      (c) => !greedyUsedUsers.has(c.userId) && c.roleIds.includes(roleId),
    );
    if (cand) {
      greedyUsedUsers.add(cand.userId);
      greedyMatched.set(roleId, cand.userId);
    }
  }

  const coveredRoleIds = Array.from(greedyMatched.keys());
  const uncoveredRoleIds = uniqueRequired.filter((r) => !greedyMatched.has(r));

  return {
    complete: false,
    coveredRoleIds,
    uncoveredRoleIds,
    matchedAssignments: greedyMatched,
  };
}

/**
 * Internal helper that evaluates role-based stage eligibility for a user WITHOUT
 * applying the self-approval prohibition. Reused by both normal approver eligibility
 * and requester self-approval-skip evaluation so both paths stay strictly identical.
 */
async function evaluateStageRoleEligibility(params: {
  organizationId: string;
  stageId: string;
  userId: string;
  departmentId?: string | null;
  tx: Prisma.TransactionClient;
}): Promise<ApproverEligibilityResult> {
  const { organizationId, stageId, userId, departmentId, tx } = params;

  // Fetch User and verify tenant ownership and active status
  const user = await tx.user.findFirst({
    where: {
      id: userId,
      organizationId,
      deletedAt: null,
    },
    select: {
      id: true,
      role: true,
      status: true,
      organizationId: true,
      departmentId: true,
      organization: {
        select: {
          status: true,
          deletedAt: true,
        },
      },
    },
  });

  if (!user || !user.organization || user.organization.deletedAt !== null || user.organization.status !== "ACTIVE") {
    return {
      eligible: false,
      reason: "User not found or does not belong to an active organization.",
    };
  }

  if (user.status !== "ACTIVE") {
    return {
      eligible: false,
      reason: "User account is not active.",
    };
  }

  // System Administrator separation
  if (user.role === "SYSTEM_ADMINISTRATOR") {
    return {
      eligible: false,
      reason: "System administrators cannot act as organization approvers.",
    };
  }

  // Fetch active Stage and its configured ROLE approvers
  const stage = await tx.approvalWorkflowStage.findFirst({
    where: {
      id: stageId,
      organizationId,
      deletedAt: null,
    },
    include: {
      approvers: {
        include: {
          role: {
            select: {
              id: true,
              name: true,
              slug: true,
              status: true,
              deletedAt: true,
            },
          },
        },
      },
    },
  });

  if (!stage) {
    return {
      eligible: false,
      reason: "Approval stage not found in this organization.",
    };
  }

  // Stage required permission check (if configured)
  if (stage.requiredPermissionCode) {
    if (isPlatformOnlyPermission(stage.requiredPermissionCode)) {
      return {
        eligible: false,
        reason: "Stage requires a platform-only permission which cannot be used for organization workflows.",
      };
    }

    const authContext = await resolveAuthorizationContextForUser(userId, tx);
    if (!authContext) {
      return {
        eligible: false,
        reason: "Unable to resolve user authorization context.",
      };
    }

    const hasPermission = authContext.hasPermission(
      stage.requiredPermissionCode,
      {
        organizationId,
        departmentId: departmentId ?? null,
      },
    );

    if (!hasPermission) {
      return {
        eligible: false,
        reason: `User lacks required permission "${stage.requiredPermissionCode}" for this scope.`,
      };
    }
  }

  // Role-based only check (direct USER approvers are disabled under Issue #58)
  const roleApprovers = stage.approvers.filter(
    (a) =>
      a.approverType === "ROLE" &&
      a.roleId !== null &&
      a.role &&
      a.role.status === "ACTIVE" &&
      a.role.deletedAt === null,
  );

  if (roleApprovers.length === 0) {
    return {
      eligible: false,
      reason: "No active approval roles are configured on this stage.",
    };
  }

  const roleIds = roleApprovers.map((a) => a.roleId!);

  const userAssignments = await tx.userRoleAssignment.findMany({
    where: {
      organizationId,
      userId,
      roleId: { in: roleIds },
      status: "ACTIVE",
      role: {
        status: "ACTIVE",
        deletedAt: null,
      },
    },
    include: {
      department: {
        select: {
          id: true,
          status: true,
          deletedAt: true,
        },
      },
    },
  });

  const matchedRoleIds: string[] = [];

  for (const assignment of userAssignments) {
    if (assignment.departmentId === null) {
      if (!matchedRoleIds.includes(assignment.roleId)) {
        matchedRoleIds.push(assignment.roleId);
      }
      continue;
    }

    if (
      assignment.department &&
      assignment.department.status === "ACTIVE" &&
      assignment.department.deletedAt === null &&
      departmentId &&
      assignment.departmentId === departmentId
    ) {
      if (!matchedRoleIds.includes(assignment.roleId)) {
        matchedRoleIds.push(assignment.roleId);
      }
    }
  }

  if (matchedRoleIds.length > 0) {
    return {
      eligible: true,
      matchedBy: "ROLE",
      matchedRoleId: matchedRoleIds[0],
      matchedRoleIds,
    };
  }

  return {
    eligible: false,
    reason: "User does not hold an active assigned approval role for this stage and scope.",
  };
}

/**
 * Evaluates whether the workflow requester would otherwise qualify to approve a stage,
 * ignoring self-approval prohibition. Uses the exact same role, scope, status, and
 * permission rules as normal approver eligibility.
 */
export async function evaluateRequesterStageEligibility(params: {
  organizationId: string;
  stageId: string;
  requesterId: string;
  departmentId?: string | null;
  tx?: Prisma.TransactionClient;
}): Promise<ApproverEligibilityResult> {
  const { organizationId, stageId, requesterId, departmentId, tx = prisma } =
    params;

  return evaluateStageRoleEligibility({
    organizationId,
    stageId,
    userId: requesterId,
    departmentId,
    tx,
  });
}

/**
 * Server-side evaluation of role-based approver eligibility for an approval stage.
 *
 * Enforces:
 * 1. Self-approval prevention: Requesters cannot approve their own requests.
 * 2. Organization tenant boundary: Approvers must belong to the workflow organization.
 * 3. User status: Approvers must be ACTIVE and not soft-deleted.
 * 4. System Administrator separation: Platform admins cannot act as organization approvers.
 * 5. Stage required permission: Evaluated using centralized RBAC AuthorizationContext.
 * 6. Role-based only: Direct individual-user approvers are disabled; user must hold an ACTIVE
 *    role assignment for one of the stage's configured active roles within scope.
 *    - Organization-scoped role assignments qualify organization-wide.
 *    - Department-scoped role assignments qualify ONLY if the instance matches that department.
 */
export async function evaluateApproverEligibility(
  params: EvaluateEligibilityParams,
): Promise<ApproverEligibilityResult> {
  const {
    organizationId,
    stageId,
    userId,
    requesterId,
    departmentId,
    tx = prisma,
  } = params;

  // 1. Self-approval prevention
  if (requesterId && userId === requesterId) {
    return {
      eligible: false,
      reason: "Self-approval is prohibited. Requesters cannot approve their own requests.",
    };
  }

  return evaluateStageRoleEligibility({
    organizationId,
    stageId,
    userId,
    departmentId,
    tx,
  });
}

/**
 * Resolves the complete set of distinct eligible approver user IDs for a stage instance
 * along with the assigned stage roles each user qualifies under.
 */
export async function getEligibleApproversWithRolesForStage(params: {
  organizationId: string;
  stageId: string;
  requesterId?: string;
  departmentId?: string | null;
  tx?: Prisma.TransactionClient;
}): Promise<{
  stageRoleIds: string[];
  approvers: Array<{ userId: string; roleIds: string[] }>;
}> {
  const {
    organizationId,
    stageId,
    requesterId,
    departmentId,
    tx = prisma,
  } = params;

  const stage = await tx.approvalWorkflowStage.findFirst({
    where: {
      id: stageId,
      organizationId,
      deletedAt: null,
    },
    include: {
      approvers: {
        include: {
          role: {
            select: {
              id: true,
              status: true,
              deletedAt: true,
            },
          },
        },
      },
    },
  });

  if (!stage) {
    return { stageRoleIds: [], approvers: [] };
  }

  const stageRoleIds = Array.from(
    new Set(
      stage.approvers
        .filter(
          (a) =>
            a.approverType === "ROLE" &&
            a.roleId !== null &&
            a.role &&
            a.role.status === "ACTIVE" &&
            a.role.deletedAt === null,
        )
        .map((a) => a.roleId!),
    ),
  );

  if (stageRoleIds.length === 0) {
    return { stageRoleIds: [], approvers: [] };
  }

  const roleAssignments = await tx.userRoleAssignment.findMany({
    where: {
      organizationId,
      roleId: { in: stageRoleIds },
      status: "ACTIVE",
      role: {
        status: "ACTIVE",
        deletedAt: null,
      },
      user: {
        status: "ACTIVE",
        deletedAt: null,
        role: { not: "SYSTEM_ADMINISTRATOR" },
      },
    },
    select: {
      userId: true,
      roleId: true,
      departmentId: true,
      department: {
        select: {
          status: true,
          deletedAt: true,
        },
      },
    },
  });

  const candidateUserIds = new Set<string>();
  for (const asgn of roleAssignments) {
    if (requesterId && asgn.userId === requesterId) continue;
    if (asgn.departmentId === null) {
      candidateUserIds.add(asgn.userId);
    } else if (
      departmentId &&
      asgn.departmentId === departmentId &&
      asgn.department &&
      asgn.department.status === "ACTIVE" &&
      asgn.department.deletedAt === null
    ) {
      candidateUserIds.add(asgn.userId);
    }
  }

  const verified: Array<{ userId: string; roleIds: string[] }> = [];
  for (const candidateId of candidateUserIds) {
    const check = await evaluateApproverEligibility({
      organizationId,
      stageId,
      userId: candidateId,
      requesterId,
      departmentId,
      tx,
    });
    if (check.eligible && check.matchedRoleIds && check.matchedRoleIds.length > 0) {
      verified.push({
        userId: candidateId,
        roleIds: check.matchedRoleIds,
      });
    }
  }

  return { stageRoleIds, approvers: verified };
}

/**
 * Resolves the complete set of distinct eligible approver user IDs for a stage.
 */
export async function getEligibleApproverIdsForStage(params: {
  organizationId: string;
  stageId: string;
  requesterId?: string;
  departmentId?: string | null;
  tx?: EvaluateEligibilityParams["tx"];
}): Promise<string[]> {
  const { approvers } = await getEligibleApproversWithRolesForStage(params);
  return approvers.map((a) => a.userId);
}

/**
 * Evaluates whether a user is authorized to initiate a request under a workflow version.
 */
export async function evaluateInitiatorEligibility(params: {
  organizationId: string;
  userId: string;
  departmentId: string;
  restrictToInitiatingRoles: boolean;
  initiatingRoleIds: string[];
  tx?: Prisma.TransactionClient;
}): Promise<InitiatorEligibilityResult> {
  const {
    organizationId,
    userId,
    departmentId,
    restrictToInitiatingRoles,
    initiatingRoleIds,
    tx = prisma,
  } = params;

  const authContext = await resolveAuthorizationContextForUser(userId, tx);
  if (!authContext || authContext.isSystemAdministrator || authContext.organizationId !== organizationId) {
    return {
      eligible: false,
      reason: "User is not an active member of this organization.",
    };
  }

  const department = await tx.department.findFirst({
    where: {
      id: departmentId,
      organizationId,
      status: "ACTIVE",
      deletedAt: null,
    },
    select: { id: true },
  });

  if (!department) {
    return {
      eligible: false,
      reason: "Target department is inactive or does not belong to this organization.",
    };
  }

  const hasCreatePerm = authContext.hasPermission(PERMISSIONS.REQUESTS_CREATE, {
    organizationId,
    departmentId,
  });

  if (!hasCreatePerm) {
    return {
      eligible: false,
      reason: "User lacks permission to submit transportation requests for this department.",
    };
  }

  if (!restrictToInitiatingRoles) {
    const createAssignment = authContext.assignments.find(
      (a) =>
        a.permissions.has(PERMISSIONS.REQUESTS_CREATE) &&
        (a.scope.type === "ORGANIZATION" ||
          (a.scope.type === "DEPARTMENT" && a.scope.departmentId === departmentId)),
    );
    return {
      eligible: true,
      matchedRoleId: createAssignment?.roleId ?? null,
      matchedRoleIds: createAssignment ? [createAssignment.roleId] : [],
    };
  }

  if (initiatingRoleIds.length === 0) {
    return {
      eligible: false,
      reason: "Workflow has no configured initiating roles.",
    };
  }

  const allowedRoleSet = new Set(initiatingRoleIds);
  const matchedAssignments = authContext.assignments.filter((a) => {
    if (!allowedRoleSet.has(a.roleId)) return false;
    if (a.scope.type === "ORGANIZATION") return true;
    return a.scope.type === "DEPARTMENT" && a.scope.departmentId === departmentId;
  });

  if (matchedAssignments.length === 0) {
    return {
      eligible: false,
      reason: "Your assigned roles are not authorized to initiate requests in this workflow category for this department.",
    };
  }

  return {
    eligible: true,
    matchedRoleId: matchedAssignments[0].roleId,
    matchedRoleIds: Array.from(new Set(matchedAssignments.map((a) => a.roleId))),
  };
}

/**
 * Publish-time check: verifies every configured stage role has at least 1 active eligible user
 * in the organization, and for ALL stages with k roles, at least k distinct eligible users
 * can cover the roles.
 */
export async function validateStageRoleUsersForPublish(params: {
  organizationId: string;
  stageName: string;
  roleIds: string[];
  approvalPolicy: "ANY_ONE" | "ALL";
  requiredPermissionCode: string | null;
  tx: Prisma.TransactionClient;
}): Promise<string[]> {
  const {
    organizationId,
    stageName,
    roleIds,
    approvalPolicy,
    requiredPermissionCode,
    tx,
  } = params;

  const errors: string[] = [];
  const uniqueRoleIds = Array.from(new Set(roleIds));

  const roles = await tx.organizationRole.findMany({
    where: {
      organizationId,
      id: { in: uniqueRoleIds },
    },
    select: {
      id: true,
      name: true,
      status: true,
      deletedAt: true,
      scopeAllowed: true,
    },
  });
  const roleMap = new Map(roles.map((r) => [r.id, r]));

  const assignments = await tx.userRoleAssignment.findMany({
    where: {
      organizationId,
      roleId: { in: uniqueRoleIds },
      status: "ACTIVE",
      role: { status: "ACTIVE", deletedAt: null },
      user: {
        status: "ACTIVE",
        deletedAt: null,
        role: { not: "SYSTEM_ADMINISTRATOR" },
      },
    },
    select: {
      userId: true,
      roleId: true,
      departmentId: true,
      department: {
        select: { status: true, deletedAt: true },
      },
    },
  });

  // Cache user permission checks if requiredPermissionCode is configured
  const userPermMap = new Map<string, Map<string, boolean>>(); // userId -> (scopeKey -> ok)

  async function userHasRequiredPermission(
    userId: string,
    departmentId: string | null,
  ): Promise<boolean> {
    if (!requiredPermissionCode) return true;
    let scopeMap = userPermMap.get(userId);
    if (!scopeMap) {
      scopeMap = new Map();
      userPermMap.set(userId, scopeMap);
    }
    const key = departmentId ?? "__ORG__";
    if (scopeMap.has(key)) return scopeMap.get(key)!;

    const ctx = await resolveAuthorizationContextForUser(userId, tx);
    const allowed = Boolean(
      ctx &&
        ctx.hasPermission(requiredPermissionCode, {
          organizationId,
          departmentId,
        }),
    );
    scopeMap.set(key, allowed);
    return allowed;
  }

  const perRoleEligibleUsers = new Map<string, Set<string>>();
  const userEligibleRoles = new Map<string, Set<string>>();

  for (const roleId of uniqueRoleIds) {
    perRoleEligibleUsers.set(roleId, new Set());
  }

  for (const asgn of assignments) {
    if (asgn.departmentId !== null) {
      if (!asgn.department || asgn.department.status !== "ACTIVE" || asgn.department.deletedAt !== null) {
        continue;
      }
    }
    const permOk = await userHasRequiredPermission(asgn.userId, asgn.departmentId);
    if (!permOk) continue;

    perRoleEligibleUsers.get(asgn.roleId)?.add(asgn.userId);
    let rSet = userEligibleRoles.get(asgn.userId);
    if (!rSet) {
      rSet = new Set();
      userEligibleRoles.set(asgn.userId, rSet);
    }
    rSet.add(asgn.roleId);
  }

  for (const roleId of uniqueRoleIds) {
    const role = roleMap.get(roleId);
    const roleLabel = role?.name ?? roleId;
    if (!role || role.status !== "ACTIVE" || role.deletedAt !== null) {
      errors.push(`Stage "${stageName}" references an inactive, deleted, or missing role (${roleLabel}).`);
      continue;
    }
    const eligibleCount = perRoleEligibleUsers.get(roleId)?.size ?? 0;
    if (eligibleCount === 0) {
      errors.push(
        `Stage "${stageName}" assigns role "${roleLabel}", which currently has no active eligible users${requiredPermissionCode ? ` holding "${requiredPermissionCode}"` : ""}.`,
      );
    }
  }

  if (errors.length === 0 && approvalPolicy === "ALL" && uniqueRoleIds.length > 1) {
    const candidates = Array.from(userEligibleRoles.entries()).map(
      ([userId, rSet]) => ({
        userId,
        roleIds: Array.from(rSet),
      }),
    );
    const coverage = canCoverAllRolesWithDistinctApprovers(uniqueRoleIds, candidates);
    if (!coverage.complete) {
      errors.push(
        `Stage "${stageName}" uses the ALL policy across ${uniqueRoleIds.length} roles, which requires ${uniqueRoleIds.length} distinct eligible users (one person holding multiple roles counts as one approval).`,
      );
    }
  }

  return errors;
}

/**
 * Publish-time check: verifies every configured initiating role is active and has
 * at least 1 active eligible user who can submit transportation requests.
 */
export async function validateInitiatingRoleUsersForPublish(params: {
  organizationId: string;
  roleIds: string[];
  tx: Prisma.TransactionClient;
}): Promise<string[]> {
  const { organizationId, roleIds, tx } = params;
  const errors: string[] = [];
  const uniqueRoleIds = Array.from(new Set(roleIds));

  const roles = await tx.organizationRole.findMany({
    where: { organizationId, id: { in: uniqueRoleIds } },
    select: { id: true, name: true, status: true, deletedAt: true },
  });
  const roleMap = new Map(roles.map((r) => [r.id, r]));

  const assignments = await tx.userRoleAssignment.findMany({
    where: {
      organizationId,
      roleId: { in: uniqueRoleIds },
      status: "ACTIVE",
      role: { status: "ACTIVE", deletedAt: null },
      user: {
        status: "ACTIVE",
        deletedAt: null,
        role: { not: "SYSTEM_ADMINISTRATOR" },
      },
    },
    select: {
      userId: true,
      roleId: true,
      departmentId: true,
      department: { select: { status: true, deletedAt: true } },
    },
  });

  const eligibleUsersByRole = new Map<string, Set<string>>();
  for (const roleId of uniqueRoleIds) eligibleUsersByRole.set(roleId, new Set());

  for (const asgn of assignments) {
    if (asgn.departmentId !== null) {
      if (!asgn.department || asgn.department.status !== "ACTIVE" || asgn.department.deletedAt !== null) {
        continue;
      }
    }
    const ctx = await resolveAuthorizationContextForUser(asgn.userId, tx);
    if (!ctx) continue;

    // For org-wide assignments, check org-wide or any active department; for dept-scoped, check that department
    const canSubmit =
      asgn.departmentId !== null
        ? ctx.hasPermission(PERMISSIONS.REQUESTS_CREATE, {
            organizationId,
            departmentId: asgn.departmentId,
          })
        : ctx.hasPermission(PERMISSIONS.REQUESTS_CREATE);

    if (canSubmit) {
      eligibleUsersByRole.get(asgn.roleId)?.add(asgn.userId);
    }
  }

  for (const roleId of uniqueRoleIds) {
    const role = roleMap.get(roleId);
    const label = role?.name ?? roleId;
    if (!role || role.status !== "ACTIVE" || role.deletedAt !== null) {
      errors.push(`Initiating role "${label}" is inactive, deleted, or missing.`);
      continue;
    }
    if ((eligibleUsersByRole.get(roleId)?.size ?? 0) === 0) {
      errors.push(
        `Initiating role "${label}" has no active eligible users with permission to submit transportation requests (${PERMISSIONS.REQUESTS_CREATE}).`,
      );
    }
  }

  return errors;
}

/**
 * Validates that a role ID is eligible to be configured as the final responsible
 * role for a Fuel or Maintenance workflow version (same org, exists, active, not deleted).
 */
export async function validateFinalResponsibleRoleForConfig(params: {
  organizationId: string;
  roleId: string;
  tx?: Prisma.TransactionClient;
}): Promise<{ valid: boolean; error?: string; role?: { id: string; name: string; status: string } }> {
  const { organizationId, roleId, tx = prisma } = params;

  const trimmed = roleId.trim();
  if (!trimmed) {
    return { valid: false, error: "Final responsible role ID is required." };
  }

  const role = await tx.organizationRole.findFirst({
    where: {
      id: trimmed,
      organizationId,
      deletedAt: null,
    },
    select: {
      id: true,
      name: true,
      status: true,
    },
  });

  if (!role) {
    return {
      valid: false,
      error: `Final responsible role "${trimmed}" was not found in this organization.`,
    };
  }

  if (role.status !== "ACTIVE") {
    return {
      valid: false,
      error: `Final responsible role "${role.name}" is inactive and cannot be selected.`,
    };
  }

  return { valid: true, role };
}

/**
 * Server-side eligibility check for a user attempting to make the final
 * responsibility decision on a Fuel or Maintenance workflow instance.
 *
 * Enforces:
 * 1. Self-approval prohibition (requester cannot decide their own request).
 * 2. Organization tenant boundary and active organization.
 * 3. Active non-deleted user account; System Administrators excluded.
 * 4. Configured role exists in the same organization, is ACTIVE, and not deleted.
 * 5. User currently holds an ACTIVE role assignment for that exact roleId within scope.
 *    Unrelated permissions never grant final responsibility authority.
 */
export async function evaluateFinalResponsibleEligibility(params: {
  organizationId: string;
  roleId: string;
  userId: string;
  requesterId?: string;
  departmentId?: string | null;
  tx?: Prisma.TransactionClient;
}): Promise<FinalResponsibleEligibilityResult> {
  const {
    organizationId,
    roleId,
    userId,
    requesterId,
    departmentId,
    tx = prisma,
  } = params;

  if (requesterId && userId === requesterId) {
    return {
      eligible: false,
      reason: "Self-approval is prohibited. Requesters cannot make the final responsibility decision on their own requests.",
    };
  }

  const user = await tx.user.findFirst({
    where: {
      id: userId,
      organizationId,
      deletedAt: null,
    },
    select: {
      id: true,
      role: true,
      status: true,
      organization: {
        select: {
          status: true,
          deletedAt: true,
        },
      },
    },
  });

  if (
    !user ||
    !user.organization ||
    user.organization.deletedAt !== null ||
    user.organization.status !== "ACTIVE"
  ) {
    return {
      eligible: false,
      reason: "User not found or does not belong to an active organization.",
    };
  }

  if (user.status !== "ACTIVE") {
    return {
      eligible: false,
      reason: "User account is not active.",
    };
  }

  if (user.role === "SYSTEM_ADMINISTRATOR") {
    return {
      eligible: false,
      reason: "System administrators cannot make organization final responsibility decisions.",
    };
  }

  const role = await tx.organizationRole.findFirst({
    where: {
      id: roleId,
      organizationId,
      deletedAt: null,
    },
    select: {
      id: true,
      name: true,
      status: true,
    },
  });

  if (!role || role.status !== "ACTIVE") {
    return {
      eligible: false,
      reason: "Configured final responsible role is inactive, deleted, or missing from this organization.",
    };
  }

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
          id: true,
          status: true,
          deletedAt: true,
        },
      },
    },
  });

  const hasValidAssignment = assignments.some((assignment) => {
    if (assignment.departmentId === null) {
      return true;
    }
    return Boolean(
      departmentId &&
        assignment.departmentId === departmentId &&
        assignment.department &&
        assignment.department.status === "ACTIVE" &&
        assignment.department.deletedAt === null,
    );
  });

  if (!hasValidAssignment) {
    return {
      eligible: false,
      reason: `User does not hold an active "${role.name}" role assignment required for final responsibility.`,
    };
  }

  return {
    eligible: true,
    roleId: role.id,
    roleName: role.name,
  };
}

/**
 * Resolves all distinct eligible active user IDs holding the configured final
 * responsible role in the organization (excluding requester and System Admins).
 */
export async function getEligibleFinalResponsibleUserIds(params: {
  organizationId: string;
  roleId: string;
  requesterId?: string;
  departmentId?: string | null;
  tx?: Prisma.TransactionClient;
}): Promise<string[]> {
  const { organizationId, roleId, requesterId, departmentId, tx = prisma } = params;

  const role = await tx.organizationRole.findFirst({
    where: {
      id: roleId,
      organizationId,
      status: "ACTIVE",
      deletedAt: null,
    },
    select: { id: true },
  });

  if (!role) return [];

  const assignments = await tx.userRoleAssignment.findMany({
    where: {
      organizationId,
      roleId,
      status: "ACTIVE",
      role: {
        status: "ACTIVE",
        deletedAt: null,
      },
      user: {
        status: "ACTIVE",
        deletedAt: null,
        role: { not: "SYSTEM_ADMINISTRATOR" },
      },
    },
    select: {
      userId: true,
      departmentId: true,
      department: {
        select: {
          status: true,
          deletedAt: true,
        },
      },
    },
  });

  const eligibleIds = new Set<string>();
  for (const assignment of assignments) {
    if (requesterId && assignment.userId === requesterId) continue;
    if (assignment.departmentId === null) {
      eligibleIds.add(assignment.userId);
    } else if (
      departmentId &&
      assignment.departmentId === departmentId &&
      assignment.department &&
      assignment.department.status === "ACTIVE" &&
      assignment.department.deletedAt === null
    ) {
      eligibleIds.add(assignment.userId);
    }
  }

  return Array.from(eligibleIds);
}
