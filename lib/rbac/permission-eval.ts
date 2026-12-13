import { PERMISSIONS } from "./permissions";
import type {
  ActiveAssignment,
  AuthorizationContext,
  ResourceContext,
} from "./types";

/**
 * Built-in administrative role slugs that hold `trips:dispatch` in the baseline
 * matrix for organizational completeness, but must NOT schedule/assign trips or
 * receive Transport Manager dispatch handover notifications unless the user also
 * holds an operational Transport Manager / custom dispatch role.
 */
const NON_DISPATCH_ORG_ADMIN_SLUGS = new Set(["org-admin", "vice-org-admin"]);

export type OperationalGpsPermission =
  | typeof PERMISSIONS.GPS_VIEW
  | typeof PERMISSIONS.GPS_MANAGE
  | typeof PERMISSIONS.GPS_OVERRIDE;

/**
 * Evaluates whether a single eligible assignment independently grants the permission
 * within the required resource scope.
 *
 * Rules:
 * 1. The assignment must grant the exact permission code.
 * 2. If no resource context is specified, the assignment satisfies the check.
 * 3. If resource specifies organizationId, it must match user's organizationId.
 * 4. If assignment is ORGANIZATION-wide, it covers all resources in the organization.
 * 5. If assignment is DEPARTMENT-scoped:
 *    - Resource MUST belong to the assignment's department.
 *    - Resources with unknown, null, or undefined departmentId are DENIED.
 *    - Resources in another department are DENIED.
 */
export function evaluateAssignmentPermission(
  assignment: ActiveAssignment,
  permissionCode: string,
  resourceContext?: ResourceContext | null,
  userOrganizationId?: string | null,
): boolean {
  // 1. Must grant the permission
  if (!assignment.permissions.has(permissionCode)) {
    return false;
  }

  // 2. If no resource context is supplied, the permission is granted
  if (!resourceContext) {
    return true;
  }

  // 3. Organization tenant isolation check
  if (
    resourceContext.organizationId &&
    userOrganizationId &&
    resourceContext.organizationId !== userOrganizationId
  ) {
    return false;
  }

  // 4. Scope evaluation
  if (assignment.scope.type === "ORGANIZATION") {
    return true;
  }

  if (assignment.scope.type === "DEPARTMENT") {
    const resourceDeptId = resourceContext.departmentId;
    // Department-scoped assignments can authorize ONLY resources belonging to their assigned department.
    // A resource with unknown or unresolvable department ownership must be denied to department-scoped assignments.
    if (!resourceDeptId || typeof resourceDeptId !== "string") {
      return false;
    }

    return resourceDeptId === assignment.scope.departmentId;
  }

  return false;
}

/**
 * Checks whether an assignment explicitly grants transport dispatch authority
 * (Transport Manager, Vice Transport Manager, or a custom dispatch role).
 * Pure Organization Administrator / Vice Organization Administrator assignments
 * are excluded from operational trip scheduling and dispatch.
 */
export function hasTransportDispatchAuthority(
  authContext: AuthorizationContext | null | undefined,
  resourceContext?: ResourceContext | null,
): boolean {
  if (!authContext) {
    return false;
  }

  if (authContext.isSystemAdministrator) {
    return true;
  }

  return authContext.assignments.some(
    (assignment) =>
      !NON_DISPATCH_ORG_ADMIN_SLUGS.has(assignment.roleSlug) &&
      evaluateAssignmentPermission(
        assignment,
        PERMISSIONS.TRIPS_DISPATCH,
        resourceContext,
        authContext.organizationId,
      ),
  );
}

/**
 * Resolves department scope strictly across operational dispatch assignments
 * (excluding pure `org-admin` / `vice-org-admin` role assignments).
 */
export function getAuthorizedDispatchDepartmentScope(
  authContext: AuthorizationContext,
): "ALL" | string[] {
  if (authContext.isSystemAdministrator) {
    return "ALL";
  }

  const departmentIds = new Set<string>();
  for (const assignment of authContext.assignments) {
    if (NON_DISPATCH_ORG_ADMIN_SLUGS.has(assignment.roleSlug)) {
      continue;
    }
    if (!assignment.permissions.has(PERMISSIONS.TRIPS_DISPATCH)) {
      continue;
    }
    if (assignment.scope.type === "ORGANIZATION") {
      return "ALL";
    }
    if (assignment.scope.type === "DEPARTMENT") {
      departmentIds.add(assignment.scope.departmentId);
    }
  }

  return Array.from(departmentIds);
}

/**
 * Checks whether an assignment grants operational GPS tracking authority
 * (`gps:view`, `gps:manage`, `gps:override`).
 * Built-in `org-admin` and `vice-org-admin` roles are strictly restricted to
 * reports-only access unless the user also holds an operational transport role
 * or custom role granting the permission.
 * Note: Vehicles are organization-wide (not department-scoped), so department-scoped
 * custom roles cannot grant fleet-wide operational GPS access unless organization-wide.
 */
export function hasOperationalGpsAuthority(
  authContext: AuthorizationContext | null | undefined,
  permissionCode: OperationalGpsPermission = PERMISSIONS.GPS_VIEW,
  resourceContext?: ResourceContext | null,
): boolean {
  if (!authContext || authContext.isSystemAdministrator || !authContext.organizationId) {
    return false;
  }

  return authContext.assignments.some(
    (assignment) =>
      !NON_DISPATCH_ORG_ADMIN_SLUGS.has(assignment.roleSlug) &&
      assignment.scope.type === "ORGANIZATION" &&
      evaluateAssignmentPermission(
        assignment,
        permissionCode,
        resourceContext,
        authContext.organizationId,
      ),
  );
}

/**
 * Checks whether the user may view read-only GPS tracking summary reports.
 * Organization Administrators, Vice Organization Administrators, Transport Managers,
 * Vice Transport Managers, and authorized custom roles with organization scope may access reports.
 */
export function hasGpsReportsAuthority(
  authContext: AuthorizationContext | null | undefined,
  resourceContext?: ResourceContext | null,
): boolean {
  if (!authContext || authContext.isSystemAdministrator || !authContext.organizationId) {
    return false;
  }

  return authContext.assignments.some(
    (assignment) =>
      assignment.scope.type === "ORGANIZATION" &&
      evaluateAssignmentPermission(
        assignment,
        PERMISSIONS.GPS_REPORTS_VIEW,
        resourceContext,
        authContext.organizationId,
      ),
  );
}
