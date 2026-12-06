import {
  ForbiddenError,
  type AuthContext,
  type AuthenticatedDriverProfile,
} from "./types";
import { PERMISSIONS } from "@/lib/rbac/permissions";
import { hasTransportDispatchAuthority } from "@/lib/rbac/permission-eval";

export function requireDriverRole(ctx: AuthContext): AuthenticatedDriverProfile {
  if (!ctx.driver) {
    throw new ForbiddenError("Only assigned drivers can perform this operation.");
  }
  return ctx.driver;
}

export function requireTransportManagerRole(
  ctx: AuthContext,
  capability: "view" | "dispatch" = "dispatch",
  departmentId?: string | null,
): void {
  if (!ctx.rbacContext) {
    throw new ForbiddenError(
      "Only authorized Transport Managers can perform this operation.",
    );
  }

  const resourceContext =
    departmentId !== undefined
      ? {
          organizationId: ctx.organizationId,
          departmentId: departmentId ?? undefined,
        }
      : undefined;

  const canDispatch = hasTransportDispatchAuthority(
    ctx.rbacContext,
    resourceContext,
  );

  const allowed =
    capability === "dispatch"
      ? canDispatch
      : canDispatch ||
        ctx.rbacContext.isSystemAdministrator ||
        ctx.rbacContext.hasPermission(PERMISSIONS.TRIPS_VIEW, resourceContext);

  if (!allowed) {
    throw new ForbiddenError(
      "Only authorized Transport Managers can perform this operation.",
    );
  }
}
