import type { UserRole } from "@prisma/client";
import type { AuthorizationContext } from "@/lib/rbac/types";
import { PERMISSIONS, BUILT_IN_ROLES } from "@/lib/rbac/permissions";

/**
 * Resolves the appropriate destination dashboard URL for an authenticated user
 * based on their database-authoritative effective permissions and assignments.
 *
 * Priority Order:
 * 1. Platform Administrator -> /admin
 * 2. Organization Administration (org-admin role, administrative permissions, or org:view without transport operations) -> /organization
 * 3. Transport Operations (trips:dispatch, trips:view, vehicles:view, drivers:view, maintenance:view) -> /transport
 * 4. Department User permissions (requests:create, requests:view, requests:cancel) -> /department
 * 5. Driver Execution permission (trips:execute) -> /driver
 * 6. Fallback to legacy User.role mapping if no matching assignments.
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

  const hasTransportPerm =
    context.hasPermission(PERMISSIONS.TRIPS_DISPATCH) ||
    context.hasPermission(PERMISSIONS.TRIPS_VIEW) ||
    context.hasPermission(PERMISSIONS.VEHICLES_VIEW) ||
    context.hasPermission(PERMISSIONS.DRIVERS_VIEW) ||
    context.hasPermission(PERMISSIONS.MAINTENANCE_VIEW) ||
    context.hasPermission(PERMISSIONS.FUEL_MANAGE);

  // 2. Organization Administration
  if (
    hasOrgAdminPerm ||
    hasOrgAdminAssignment ||
    (context.hasPermission(PERMISSIONS.ORG_VIEW) && !hasTransportPerm) ||
    context.legacyRole === "ORGANIZATION_ADMINISTRATOR" ||
    context.legacyRole === "VICE_ORGANIZATION_ADMINISTRATOR"
  ) {
    return "/organization";
  }

  // 3. Transport Operations
  if (
    hasTransportPerm ||
    context.legacyRole === "TRANSPORT_MANAGER" ||
    context.legacyRole === "VICE_TRANSPORT_MANAGER"
  ) {
    return "/transport";
  }

  // 4. Department Requests
  if (
    context.hasPermission(PERMISSIONS.REQUESTS_CREATE) ||
    context.hasPermission(PERMISSIONS.REQUESTS_VIEW) ||
    context.hasPermission(PERMISSIONS.REQUESTS_CANCEL) ||
    context.legacyRole === "DEPARTMENT_USER"
  ) {
    return "/department";
  }

  // 5. Driver Execution
  if (
    context.hasPermission(PERMISSIONS.TRIPS_EXECUTE) ||
    context.legacyRole === "DRIVER"
  ) {
    return "/driver";
  }

  // 6. Organization Overview fallback
  if (context.hasPermission(PERMISSIONS.ORG_VIEW)) {
    return "/organization";
  }

  // 7. Fallback based on legacy role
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
      return "/driver";

    default: {
      const exhaustiveCheck: never = role;
      return exhaustiveCheck;
    }
  }
}