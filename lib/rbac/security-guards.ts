import "server-only";

import type { Prisma } from "@prisma/client";
import { BUILT_IN_ROLES, isPlatformOnlyPermission, PERMISSIONS } from "./permissions";
import { AuthorizationError, ForbiddenError } from "./types";

/**
 * Built-in administrative role slugs excluded from operational transport dispatch authority.
 * Mirrors NON_DISPATCH_ORG_ADMIN_SLUGS in ./permission-eval.ts.
 */
const NON_DISPATCH_ORG_ADMIN_SLUGS: ReadonlySet<string> = new Set([
  BUILT_IN_ROLES.ORG_ADMIN,
  BUILT_IN_ROLES.VICE_ORG_ADMIN,
]);

/**
 * Permissions required together (across an active user's org-wide effective union)
 * to qualify as a recoverable Organization Administrator.
 */
export const REQUIRED_ADMIN_RECOVERY_PERMISSIONS: readonly string[] = [
  PERMISSIONS.ORG_VIEW,
  PERMISSIONS.ORG_ROLES_MANAGE,
  PERMISSIONS.ORG_ROLES_ASSIGN,
  PERMISSIONS.ORG_USERS_MANAGE,
] as const;

/**
 * Thrown when a mutation would leave an organization without an active
 * organization-wide administrator or without an active dispatch authority.
 */
export class LockoutProtectionError extends AuthorizationError {
  readonly guard: "ADMIN_LOCKOUT" | "DISPATCH_LOCKOUT";

  constructor(guard: "ADMIN_LOCKOUT" | "DISPATCH_LOCKOUT", message: string) {
    super(message, 409, guard);
    this.name = "LockoutProtectionError";
    this.guard = guard;
  }
}

/**
 * Acquires a deterministic, organization-scoped PostgreSQL transaction-level
 * advisory lock to serialize concurrent RBAC authority removals.
 *
 * Namespace `rbac-lockout:<organizationId>` is distinct from `invite:`,
 * `wf-org:`, `archive:`, and `sys_default_wf:` locks.
 */
export async function acquireOrganizationRbacLock(
  tx: Prisma.TransactionClient,
  organizationId: string,
): Promise<void> {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`rbac-lockout:${organizationId}`}))`;
}

/**
 * Checks whether the acting user holds an active, non-deleted, organization-wide
 * built-in `org-admin` role assignment in the target organization.
 */
export async function isActiveOrganizationAdmin(
  tx: Prisma.TransactionClient,
  organizationId: string,
  actorUserId: string,
): Promise<boolean> {
  const assignment = await tx.userRoleAssignment.findFirst({
    where: {
      organizationId,
      userId: actorUserId,
      departmentId: null,
      status: "ACTIVE",
      user: {
        organizationId,
        status: "ACTIVE",
        deletedAt: null,
        role: { not: "SYSTEM_ADMINISTRATOR" },
      },
      role: {
        organizationId,
        slug: BUILT_IN_ROLES.ORG_ADMIN,
        roleType: "BUILT_IN",
        status: "ACTIVE",
        deletedAt: null,
      },
    },
    select: { id: true },
  });

  return assignment !== null;
}

/**
 * Phase 1B policy guard:
 * Only an active Organization Administrator (holding an active org-wide built-in
 * `org-admin` assignment) may create, invite, assign, activate, deactivate,
 * replace, or revoke a `vice-org-admin` role assignment.
 *
 * Merely holding `org:roles:assign` is insufficient.
 */
export async function assertCanManageViceOrgAdminRole(
  tx: Prisma.TransactionClient,
  params: {
    organizationId: string;
    actorUserId: string;
    targetRoleSlug: string;
    targetRoleType?: "BUILT_IN" | "CUSTOM";
  },
): Promise<void> {
  const { organizationId, actorUserId, targetRoleSlug, targetRoleType } = params;

  const isViceOrgAdminBuiltIn =
    targetRoleSlug.toLowerCase().trim() === BUILT_IN_ROLES.VICE_ORG_ADMIN &&
    (targetRoleType === undefined || targetRoleType === "BUILT_IN");

  if (!isViceOrgAdminBuiltIn) {
    return;
  }

  const allowed = await isActiveOrganizationAdmin(
    tx,
    organizationId,
    actorUserId,
  );

  if (!allowed) {
    throw new ForbiddenError(
      "Only an active Organization Administrator can manage the Vice Organization Administrator role assignment.",
    );
  }
}

export interface ContinuityEvaluationUser {
  id: string;
  assignments: Array<{
    roleSlug: string;
    departmentId: string | null;
    permissions: string[];
  }>;
}

export interface ContinuityEvaluationResult {
  hasEligibleAdmin: boolean;
  hasEligibleDispatcher: boolean;
  eligibleAdminUserIds: string[];
  eligibleDispatcherUserIds: string[];
}

/**
 * Pure evaluator for organization administrative recovery and dispatch continuity.
 * Shared by transactional guards and unit tests.
 */
export function evaluateOrganizationContinuity(
  users: readonly ContinuityEvaluationUser[],
): ContinuityEvaluationResult {
  const eligibleAdminUserIds: string[] = [];
  const eligibleDispatcherUserIds: string[] = [];

  for (const user of users) {
    const orgWideEffectivePermissions = new Set<string>();
    let userHasDispatchAuthority = false;

    for (const assignment of user.assignments) {
      // Only organization-wide assignments satisfy organization continuity safeguards.
      if (assignment.departmentId !== null) {
        continue;
      }

      const validPermissions = assignment.permissions.filter(
        (code) => !isPlatformOnlyPermission(code),
      );

      for (const code of validPermissions) {
        orgWideEffectivePermissions.add(code);
      }

      if (
        !NON_DISPATCH_ORG_ADMIN_SLUGS.has(assignment.roleSlug) &&
        validPermissions.includes(PERMISSIONS.TRIPS_DISPATCH)
      ) {
        userHasDispatchAuthority = true;
      }
    }

    if (
      REQUIRED_ADMIN_RECOVERY_PERMISSIONS.every((perm) =>
        orgWideEffectivePermissions.has(perm),
      )
    ) {
      eligibleAdminUserIds.push(user.id);
    }

    if (userHasDispatchAuthority) {
      eligibleDispatcherUserIds.push(user.id);
    }
  }

  return {
    hasEligibleAdmin: eligibleAdminUserIds.length > 0,
    hasEligibleDispatcher: eligibleDispatcherUserIds.length > 0,
    eligibleAdminUserIds,
    eligibleDispatcherUserIds,
  };
}

/**
 * Queries the current (post-mutation) effective authority state inside `tx`
 * and rejects the transaction if the organization would be left without:
 *  1. An active org-wide administrator covering all 4 recovery permissions.
 *  2. An active org-wide operational dispatch authority (excluding org-admin / vice-org-admin).
 *
 * Callers MUST acquire `acquireOrganizationRbacLock(tx, organizationId)` before
 * mutating state and invoking this check.
 */
export async function assertOrganizationContinuityAfterMutation(
  tx: Prisma.TransactionClient,
  organizationId: string,
  options?: {
    checkAdmin?: boolean;
    checkDispatch?: boolean;
  },
): Promise<ContinuityEvaluationResult> {
  const checkAdmin = options?.checkAdmin ?? true;
  const checkDispatch = options?.checkDispatch ?? true;

  const activeUsers = await tx.user.findMany({
    where: {
      organizationId,
      status: "ACTIVE",
      deletedAt: null,
      role: { not: "SYSTEM_ADMINISTRATOR" },
      roleAssignments: {
        some: {
          organizationId,
          status: "ACTIVE",
          departmentId: null,
          role: {
            status: "ACTIVE",
            deletedAt: null,
          },
        },
      },
    },
    select: {
      id: true,
      roleAssignments: {
        where: {
          organizationId,
          status: "ACTIVE",
          departmentId: null,
          role: {
            status: "ACTIVE",
            deletedAt: null,
          },
        },
        select: {
          departmentId: true,
          role: {
            select: {
              slug: true,
              rolePermissions: {
                select: {
                  permission: {
                    select: {
                      code: true,
                      isPlatformOnly: true,
                    },
                  },
                },
              },
            },
          },
        },
      },
    },
  });

  const normalized: ContinuityEvaluationUser[] = activeUsers.map((user) => ({
    id: user.id,
    assignments: user.roleAssignments.map((assignment) => ({
      roleSlug: assignment.role.slug,
      departmentId: assignment.departmentId,
      permissions: assignment.role.rolePermissions
        .filter((rp) => rp.permission && !rp.permission.isPlatformOnly)
        .map((rp) => rp.permission.code),
    })),
  }));

  const result = evaluateOrganizationContinuity(normalized);

  if (checkAdmin && !result.hasEligibleAdmin) {
    throw new LockoutProtectionError(
      "ADMIN_LOCKOUT",
      "Cannot complete this change: the organization must retain at least one active organization-wide administrator with role and user management permissions.",
    );
  }

  if (checkDispatch && !result.hasEligibleDispatcher) {
    throw new LockoutProtectionError(
      "DISPATCH_LOCKOUT",
      "Cannot complete this change: the organization must retain at least one active organization-wide dispatch authority.",
    );
  }

  return result;
}
