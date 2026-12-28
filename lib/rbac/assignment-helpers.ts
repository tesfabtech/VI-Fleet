import type { RoleAssignmentStatus, RoleScopeAllowed } from "@prisma/client";

/**
 * Assignment statuses that block assigning the same (role, scope/department) pair again
 * through "Add Another Role". REVOKED is excluded because revoked rows are terminal
 * historical records; reassigning a previously revoked role+scope creates a new row.
 */
export const NON_REASSIGNABLE_ASSIGNMENT_STATUSES: ReadonlySet<RoleAssignmentStatus> =
  new Set<RoleAssignmentStatus>([
    "ACTIVE",
    "PENDING_VERIFICATION",
    "INACTIVE",
  ]);

/**
 * Dynamically filters assignable roles for an existing user using assignment identity
 * `(roleId, departmentId)`:
 * - ORGANIZATION_ONLY roles are excluded if the user already holds an ACTIVE,
 *   PENDING_VERIFICATION, or INACTIVE assignment for that role.
 * - Department-scoped roles (DEPARTMENT_ONLY / ORGANIZATION_OR_DEPARTMENT) remain
 *   available so the user can be assigned the same role in a different department
 *   (excluded only when every active department — and org-wide scope if allowed —
 *   is already occupied by a non-revoked assignment).
 */
export function filterAssignableRolesForUser<
  TRole extends { id: string; scopeAllowed?: RoleScopeAllowed },
>(
  availableRoles: readonly TRole[],
  existingAssignments: readonly {
    roleId: string;
    departmentId?: string | null;
    status: RoleAssignmentStatus;
  }[],
  availableDepartmentIds?: readonly string[],
): TRole[] {
  const blockedOrgWideRoleIds = new Set<string>();
  const blockedDeptsByRoleId = new Map<string, Set<string>>();

  for (const assignment of existingAssignments) {
    if (!NON_REASSIGNABLE_ASSIGNMENT_STATUSES.has(assignment.status)) {
      continue;
    }
    if (assignment.departmentId == null) {
      blockedOrgWideRoleIds.add(assignment.roleId);
    } else {
      let set = blockedDeptsByRoleId.get(assignment.roleId);
      if (!set) {
        set = new Set<string>();
        blockedDeptsByRoleId.set(assignment.roleId, set);
      }
      set.add(assignment.departmentId);
    }
  }

  return availableRoles.filter((role) => {
    const scope = role.scopeAllowed ?? "ORGANIZATION_ONLY";
    const orgBlocked = blockedOrgWideRoleIds.has(role.id);
    const blockedDepts = blockedDeptsByRoleId.get(role.id);

    if (scope === "ORGANIZATION_ONLY") {
      return !orgBlocked;
    }

    if (!availableDepartmentIds) {
      return true;
    }

    const hasAvailableDept = availableDepartmentIds.some(
      (deptId) => !blockedDepts?.has(deptId),
    );

    if (scope === "DEPARTMENT_ONLY") {
      return hasAvailableDept;
    }

    // ORGANIZATION_OR_DEPARTMENT
    return !orgBlocked || hasAvailableDept;
  });
}
