import {
  getAuthorizedDispatchDepartmentScope,
  hasTransportDispatchAuthority,
} from "@/lib/rbac/permission-eval";
import { PERMISSIONS, type AuthorizationContext } from "@/lib/rbac";

export {
  getAuthorizedDispatchDepartmentScope,
  hasTransportDispatchAuthority,
};

const EMPTY_UUID_SENTINEL = "00000000-0000-0000-0000-000000000000";

/**
 * Resolves the combined department visibility/action scope across one or more
 * trip-related permissions (e.g. `TRIPS_VIEW` + `TRIPS_DISPATCH`).
 */
export function getAuthorizedTripDepartmentScope(
  authContext: AuthorizationContext,
  permissions: readonly string[],
): "ALL" | string[] {
  if (authContext.isSystemAdministrator) {
    return "ALL";
  }

  const departmentIds = new Set<string>();
  for (const permission of permissions) {
    const scope = authContext.getAuthorizedDepartmentIds(permission);
    if (scope === "ALL") {
      return "ALL";
    }
    for (const departmentId of scope) {
      departmentIds.add(departmentId);
    }
  }

  return Array.from(departmentIds);
}

/**
 * Checks whether the actor holds at least one of `permissions` for a trip or
 * transportation request belonging to `(organizationId, departmentId)`.
 */
export function hasScopedTripPermission(
  authContext: AuthorizationContext,
  permissions: string | readonly string[],
  organizationId: string,
  departmentId: string | null | undefined,
): boolean {
  if (authContext.isSystemAdministrator) {
    return authContext.organizationId === organizationId;
  }

  const permList = Array.isArray(permissions) ? permissions : [permissions];
  return permList.some((permission) =>
    permission === PERMISSIONS.TRIPS_DISPATCH
      ? hasTransportDispatchAuthority(authContext, {
          organizationId,
          departmentId: departmentId ?? undefined,
        })
      : authContext.hasPermission(permission, {
          organizationId,
          departmentId: departmentId ?? undefined,
        }),
  );
}

/**
 * Builds a Prisma `where` filter for `TransportationRequest` respecting
 * organization tenant isolation and department-scoped trip permissions.
 */
export function buildTripRequestScopeFilter(
  organizationId: string,
  scope: "ALL" | readonly string[],
): Record<string, unknown> {
  if (scope === "ALL") {
    return { organizationId };
  }

  if (scope.length > 0) {
    return {
      organizationId,
      departmentId: { in: [...scope] },
    };
  }

  return {
    organizationId,
    id: EMPTY_UUID_SENTINEL,
  };
}

/**
 * Builds a Prisma `where` filter for `Trip` (or report models referencing
 * `trip.transportationRequest`) respecting organization and department scope.
 */
export function buildTripDepartmentScopeFilter(
  organizationId: string,
  scope: "ALL" | readonly string[],
  relationPrefix: "direct" | "viaTrip" = "direct",
): Record<string, unknown> {
  if (scope === "ALL") {
    return { organizationId };
  }

  if (scope.length === 0) {
    return {
      organizationId,
      id: EMPTY_UUID_SENTINEL,
    };
  }

  const departmentFilter = { departmentId: { in: [...scope] } };
  if (relationPrefix === "viaTrip") {
    return {
      organizationId,
      trip: {
        is: {
          transportationRequest: departmentFilter,
        },
      },
    };
  }

  return {
    organizationId,
    transportationRequest: departmentFilter,
  };
}
