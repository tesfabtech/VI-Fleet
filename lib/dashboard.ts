import type { UserRole } from "@prisma/client";
import type { AuthorizationContext } from "@/lib/rbac/types";
import { PERMISSIONS, BUILT_IN_ROLES } from "@/lib/rbac/permissions";

const BUILT_IN_SLUG_SET = new Set<string>(Object.values(BUILT_IN_ROLES));

/**
 * Determines whether an organization user should be routed to the unified
 * permission-driven custom-role dashboard (/workspace).
 *
 * Rules:
 * - Platform System Administrators are always separate (/admin).
 * - Organization users with at least one active CUSTOM role assignment -> true.
 * - Organization users with both built-in and custom role assignments -> true.
 * - Organization users whose legacyRole is CUSTOM -> true.
 * - Built-in-only organization users and Driver-only users -> false.
 */
export function isCustomRoleDashboardUser(
  context: AuthorizationContext | null,
): boolean {
  if (!context || context.isSystemAdministrator) {
    return false;
  }

  if (context.legacyRole === "CUSTOM") {
    return true;
  }

  return context.assignments.some(
    (a) =>
      a.roleType === "CUSTOM" ||
      (a.roleType === undefined && !BUILT_IN_SLUG_SET.has(a.roleSlug)),
  );
}

/**
 * Resolves the appropriate destination dashboard URL for an authenticated user
 * based on their database-authoritative effective permissions and assignments.
 *
 * Priority Order:
 * 1. Platform Administrator -> /admin
 * 2. Custom-role or mixed built-in/custom organization user -> /workspace
 * 3. Organization Administration (built-in org-admin / vice-org-admin) -> /organization
 * 4. Transport Operations (explicit built-in transport-manager / vice-transport-manager) -> /transport
 * 5. Explicit Driver identity (built-in driver assignment or legacy DRIVER role) -> /driver
 * 6. Transport Operations permissions (non-Driver users) -> /transport
 * 7. Department User permissions -> /department
 * 8. Driver Execution permission fallback (non-Driver users without transport/department access) -> /driver
 * 9. Organization Overview fallback -> /organization
 * 10. Fallback to legacy User.role mapping if no matching assignments.
 */
export function resolveUserDashboardPath(
  context: AuthorizationContext | null,
): string {
  if (!context) {
    return "/login";
  }

  // 1. Platform Administrator
  if (context.isSystemAdministrator) {
    return "/admin";
  }

  // 2. Unified permission-driven dashboard for custom-role and mixed-role users
  if (isCustomRoleDashboardUser(context)) {
    return "/workspace";
  }

  const hasOrgAdminPerm =
    context.hasPermission(PERMISSIONS.ORG_UPDATE) ||
    context.hasPermission(PERMISSIONS.ORG_ROLES_MANAGE) ||
    context.hasPermission(PERMISSIONS.ORG_ROLES_ASSIGN) ||
    context.hasPermission(PERMISSIONS.ORG_USERS_MANAGE) ||
    context.hasPermission(PERMISSIONS.ORG_DEPARTMENTS_MANAGE);

  const hasOrgAdminAssignment = context.assignments.some(
    (a) =>
      a.roleSlug === BUILT_IN_ROLES.ORG_ADMIN ||
      a.roleSlug === BUILT_IN_ROLES.VICE_ORG_ADMIN,
  );

  const hasTransportManagerAssignment = context.assignments.some(
    (a) =>
      a.roleSlug === BUILT_IN_ROLES.TRANSPORT_MANAGER ||
      a.roleSlug === BUILT_IN_ROLES.VICE_TRANSPORT_MANAGER,
  );

  const hasDriverAssignment = context.assignments.some(
    (a) =>
      a.roleSlug === BUILT_IN_ROLES.DRIVER &&
      (a.roleType === undefined || a.roleType === "BUILT_IN"),
  );

  const hasExplicitDriverIdentity =
    hasDriverAssignment || context.legacyRole === "DRIVER";

  const hasTransportPerm =
    context.hasPermission(PERMISSIONS.TRIPS_DISPATCH) ||
    context.hasPermission(PERMISSIONS.TRIPS_VIEW) ||
    context.hasPermission(PERMISSIONS.VEHICLES_VIEW) ||
    context.hasPermission(PERMISSIONS.DRIVERS_VIEW) ||
    context.hasPermission(PERMISSIONS.MAINTENANCE_VIEW) ||
    context.hasPermission(PERMISSIONS.FUEL_MANAGE);

  // 3. Organization Administration
  if (
    hasOrgAdminPerm ||
    hasOrgAdminAssignment ||
    (context.hasPermission(PERMISSIONS.ORG_VIEW) && !hasTransportPerm) ||
    context.legacyRole === "ORGANIZATION_ADMINISTRATOR" ||
    context.legacyRole === "VICE_ORGANIZATION_ADMINISTRATOR"
  ) {
    return "/organization";
  }

  // 4. Transport Operations (explicit Transport Manager / Vice Transport Manager)
  if (
    hasTransportManagerAssignment ||
    context.legacyRole === "TRANSPORT_MANAGER" ||
    context.legacyRole === "VICE_TRANSPORT_MANAGER"
  ) {
    return "/transport";
  }

  // 5. Explicit Driver identity (takes precedence over transport-view permissions)
  if (hasExplicitDriverIdentity) {
    return "/dashboard";
  }

  // 6. Transport Operations permissions (for non-Driver users)
  if (hasTransportPerm) {
    return "/transport";
  }

  // 7. Department Requests
  if (
    context.hasPermission(PERMISSIONS.REQUESTS_CREATE) ||
    context.hasPermission(PERMISSIONS.REQUESTS_VIEW) ||
    context.hasPermission(PERMISSIONS.REQUESTS_CANCEL) ||
    context.legacyRole === "DEPARTMENT_USER"
  ) {
    return "/department";
  }

  // 8. Driver Execution permission fallback
  if (context.hasPermission(PERMISSIONS.TRIPS_EXECUTE)) {
    return "/dashboard";
  }

  // 9. Organization Overview fallback
  if (context.hasPermission(PERMISSIONS.ORG_VIEW)) {
    return "/organization";
  }

  // 10. Fallback based on legacy role
  return getDashboardPath(context.legacyRole);
}

/**
 * Legacy role-based dashboard path resolver retained for backward compatibility.
 */
export function getDashboardPath(role: UserRole): string {
  switch (role) {
    case "SYSTEM_ADMINISTRATOR":
      return "/admin";

    case "ORGANIZATION_ADMINISTRATOR":
    case "VICE_ORGANIZATION_ADMINISTRATOR":
      return "/organization";

    case "TRANSPORT_MANAGER":
    case "VICE_TRANSPORT_MANAGER":
      return "/transport";

    case "DEPARTMENT_USER":
      return "/department";

    case "DRIVER":
      return "/dashboard";

    case "CUSTOM":
      return "/workspace";

    default: {
      const exhaustiveCheck: never = role;
      return exhaustiveCheck;
    }
  }
}