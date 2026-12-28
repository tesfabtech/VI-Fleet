"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { RoleScopeAllowed, RoleStatus } from "@prisma/client";
import { ArchiveError, softDeleteArchiveEntity } from "@/lib/archive";
import {
  createCustomRole,
  ForbiddenError,
  grantBuiltInRolePermission,
  LockoutProtectionError,
  PERMISSIONS,
  requirePermission,
  restoreBuiltInRoleDefaults,
  revokeBuiltInRolePermission,
  setCustomRoleStatus,
  UnauthorizedError,
  updateCustomRole,
} from "@/lib/rbac";

const ROLES_PATH = "/organization/roles";

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function parseScopeAllowed(raw: string): RoleScopeAllowed | null {
  switch (raw) {
    case "ORGANIZATION_ONLY":
      return RoleScopeAllowed.ORGANIZATION_ONLY;
    case "DEPARTMENT_ONLY":
      return RoleScopeAllowed.DEPARTMENT_ONLY;
    case "ORGANIZATION_OR_DEPARTMENT":
    case "BOTH":
      return RoleScopeAllowed.ORGANIZATION_OR_DEPARTMENT;
    default:
      return null;
  }
}

function readText(formData: FormData, key: string): string {
  const value = formData.get(key);
  return typeof value === "string" ? value.trim() : "";
}

function redirectWithError(basePath: string, error: string): never {
  redirect(`${basePath}?error=${encodeURIComponent(error)}`);
}

function redirectWithSuccess(basePath: string, success: string): never {
  redirect(`${basePath}?success=${encodeURIComponent(success)}`);
}

function revalidateRoleViews(roleId?: string) {
  revalidatePath(ROLES_PATH);
  if (roleId) {
    revalidatePath(`${ROLES_PATH}/${roleId}`);
    revalidatePath(`${ROLES_PATH}/${roleId}/edit`);
  }
  revalidatePath("/organization");
}

/**
 * Creates a new custom organization role with associated permissions.
 */
export async function createRole(formData: FormData) {
  let organizationId: string;
  let userId: string;

  try {
    const authContext = await requirePermission(PERMISSIONS.ORG_ROLES_MANAGE);
    if (!authContext.organizationId) {
      redirectWithError(ROLES_PATH, "organization-inactive");
    }
    if (
      !authContext.isSystemAdministrator &&
      !authContext.hasPermission(PERMISSIONS.ORG_ROLES_MANAGE, {
        organizationId: authContext.organizationId,
      })
    ) {
      redirectWithError(ROLES_PATH, "unauthorized");
    }
    organizationId = authContext.organizationId;
    userId = authContext.userId;
  } catch (err) {
    if (err instanceof UnauthorizedError) {
      redirect("/login");
    }
    if (err instanceof ForbiddenError) {
      redirectWithError(ROLES_PATH, "unauthorized");
    }
    throw err;
  }

  const name = readText(formData, "name");
  const description = readText(formData, "description");
  const rawScope = readText(formData, "scopeAllowed") || "ORGANIZATION_ONLY";
  const scopeAllowed = parseScopeAllowed(rawScope);
  const rawPermissions = formData.getAll("permissions");
  const permissionCodes = rawPermissions
    .filter((p): p is string => typeof p === "string" && p.trim().length > 0)
    .map((p) => p.trim());

  if (!scopeAllowed) {
    redirectWithError(`${ROLES_PATH}/new`, "invalid-scope");
  }

  if (!name) {
    redirectWithError(`${ROLES_PATH}/new`, "name-required");
  }

  if (name.length > 150) {
    redirectWithError(`${ROLES_PATH}/new`, "name-too-long");
  }

  if (description.length > 1000) {
    redirectWithError(`${ROLES_PATH}/new`, "description-too-long");
  }

  try {
    const newRole = await createCustomRole(organizationId, userId, {
      name,
      description: description || null,
      permissionCodes,
      scopeAllowed,
    });

    revalidateRoleViews(newRole.id);
  } catch (err) {
    if (err instanceof ForbiddenError) {
      redirectWithError(`${ROLES_PATH}/new`, "unauthorized");
    }
    const message = err instanceof Error ? err.message : "";
    if (message.includes("already exists")) {
      redirectWithError(`${ROLES_PATH}/new`, "duplicate-name");
    }
    if (message.includes("reserved for system built-in roles")) {
      redirectWithError(`${ROLES_PATH}/new`, "reserved-name");
    }
    if (message.includes("platform-only permission")) {
      redirectWithError(`${ROLES_PATH}/new`, "platform-permission-rejected");
    }
    if (message.includes("permission codes")) {
      redirectWithError(`${ROLES_PATH}/new`, "invalid-permissions");
    }
    if (message.includes("Invalid role scope")) {
      redirectWithError(`${ROLES_PATH}/new`, "invalid-scope");
    }
    redirectWithError(`${ROLES_PATH}/new`, "creation-failed");
  }

  redirectWithSuccess(ROLES_PATH, "created");
}

/**
 * Updates an existing custom organization role's metadata and permissions.
 */
export async function updateRole(formData: FormData) {
  let organizationId: string;

  try {
    const authContext = await requirePermission(PERMISSIONS.ORG_ROLES_MANAGE);
    if (!authContext.organizationId) {
      redirectWithError(ROLES_PATH, "organization-inactive");
    }
    if (
      !authContext.isSystemAdministrator &&
      !authContext.hasPermission(PERMISSIONS.ORG_ROLES_MANAGE, {
        organizationId: authContext.organizationId,
      })
    ) {
      redirectWithError(ROLES_PATH, "unauthorized");
    }
    organizationId = authContext.organizationId;
  } catch (err) {
    if (err instanceof UnauthorizedError) {
      redirect("/login");
    }
    if (err instanceof ForbiddenError) {
      redirectWithError(ROLES_PATH, "unauthorized");
    }
    throw err;
  }

  const roleId = readText(formData, "roleId");
  if (!roleId || !UUID_PATTERN.test(roleId)) {
    redirectWithError(ROLES_PATH, "role-not-found");
  }

  const editPath = `${ROLES_PATH}/${roleId}/edit`;
  const name = readText(formData, "name");
  const description = readText(formData, "description");
  const rawScope = readText(formData, "scopeAllowed");
  const scopeAllowed = rawScope ? parseScopeAllowed(rawScope) : undefined;
  const rawPermissions = formData.getAll("permissions");
  const permissionCodes = rawPermissions
    .filter((p): p is string => typeof p === "string" && p.trim().length > 0)
    .map((p) => p.trim());

  if (rawScope && !scopeAllowed) {
    redirectWithError(editPath, "invalid-scope");
  }

  if (!name) {
    redirectWithError(editPath, "name-required");
  }

  if (name.length > 150) {
    redirectWithError(editPath, "name-too-long");
  }

  if (description.length > 1000) {
    redirectWithError(editPath, "description-too-long");
  }

  try {
    await updateCustomRole(organizationId, roleId, {
      name,
      description: description || null,
      permissionCodes,
      ...(scopeAllowed ? { scopeAllowed } : {}),
    });

    revalidateRoleViews(roleId);
  } catch (err) {
    if (err instanceof ForbiddenError) {
      const msg = err.message || "";
      if (msg.includes("Built-in roles")) {
        redirectWithError(`${ROLES_PATH}/${roleId}`, "builtin-protected");
      }
      redirectWithError(editPath, "unauthorized");
    }
    const message = err instanceof Error ? err.message : "";
    if (message.includes("already exists")) {
      redirectWithError(editPath, "duplicate-name");
    }
    if (message.includes("reserved for system built-in roles")) {
      redirectWithError(editPath, "reserved-name");
    }
    if (message.includes("platform-only permission")) {
      redirectWithError(editPath, "platform-permission-rejected");
    }
    if (message.includes("permission codes")) {
      redirectWithError(editPath, "invalid-permissions");
    }
    if (message.includes("Cannot change scope")) {
      redirectWithError(editPath, "incompatible-scope");
    }
    if (message.includes("Invalid role scope")) {
      redirectWithError(editPath, "invalid-scope");
    }
    if (message.includes("Role not found")) {
      redirectWithError(ROLES_PATH, "role-not-found");
    }
    redirectWithError(editPath, "update-failed");
  }

  redirectWithSuccess(`${ROLES_PATH}/${roleId}`, "updated");
}

/**
 * Activates or deactivates a custom role.
 */
export async function setRoleStatus(formData: FormData) {
  let organizationId: string;

  try {
    const authContext = await requirePermission(PERMISSIONS.ORG_ROLES_MANAGE);
    if (!authContext.organizationId) {
      redirectWithError(ROLES_PATH, "organization-inactive");
    }
    if (
      !authContext.isSystemAdministrator &&
      !authContext.hasPermission(PERMISSIONS.ORG_ROLES_MANAGE, {
        organizationId: authContext.organizationId,
      })
    ) {
      redirectWithError(ROLES_PATH, "unauthorized");
    }
    organizationId = authContext.organizationId;
  } catch (err) {
    if (err instanceof UnauthorizedError) {
      redirect("/login");
    }
    if (err instanceof ForbiddenError) {
      redirectWithError(ROLES_PATH, "unauthorized");
    }
    throw err;
  }

  const roleId = readText(formData, "roleId");
  const rawStatus = readText(formData, "status");
  const returnTo = readText(formData, "returnTo");
  const fallbackPath = roleId ? `${ROLES_PATH}/${roleId}` : ROLES_PATH;
  const targetPath = returnTo.startsWith(ROLES_PATH) ? returnTo : fallbackPath;

  if (!roleId || !UUID_PATTERN.test(roleId)) {
    redirectWithError(ROLES_PATH, "role-not-found");
  }

  if (rawStatus !== "ACTIVE" && rawStatus !== "INACTIVE") {
    redirectWithError(targetPath, "invalid-status");
  }

  const newStatus = rawStatus as RoleStatus;

  try {
    await setCustomRoleStatus(organizationId, roleId, newStatus);
    revalidateRoleViews(roleId);
  } catch (err) {
    if (err instanceof ForbiddenError) {
      const msg = err.message || "";
      if (msg.includes("Built-in roles")) {
        redirectWithError(targetPath, "builtin-protected");
      }
      redirectWithError(targetPath, "unauthorized");
    }
    const message = err instanceof Error ? err.message : "";
    if (message.includes("not found")) {
      redirectWithError(ROLES_PATH, "role-not-found");
    }
    redirectWithError(targetPath, "status-update-failed");
  }

  const successKey = newStatus === "ACTIVE" ? "reactivated" : "deactivated";
  redirectWithSuccess(targetPath, successKey);
}

/**
 * Soft-deletes (archives) an unassigned custom role into the centralized Archive.
 */
export async function archiveRoleAction(formData: FormData) {
  const roleId = readText(formData, "roleId");
  const reason = readText(formData, "reason") || null;
  const rawReturnTo = readText(formData, "returnTo");
  const targetPath = rawReturnTo.startsWith(ROLES_PATH)
    ? rawReturnTo
    : roleId
      ? `${ROLES_PATH}/${roleId}`
      : ROLES_PATH;

  let authContext;
  try {
    authContext = await requirePermission(PERMISSIONS.ORG_ROLES_MANAGE);
  } catch (err) {
    if (err instanceof UnauthorizedError) {
      redirect("/login");
    }
    redirectWithError(ROLES_PATH, "unauthorized");
  }

  if (!roleId || !UUID_PATTERN.test(roleId)) {
    redirectWithError(ROLES_PATH, "role-not-found");
  }

  try {
    await softDeleteArchiveEntity("CUSTOM_ROLE", roleId, {
      actorContext: authContext,
      reason,
    });
  } catch (err) {
    if (err instanceof ArchiveError) {
      if (err.code === "PROTECTED_ENTITY") {
        redirectWithError(targetPath, "builtin-protected");
      }
      if (err.code === "NOT_FOUND") {
        redirectWithError(ROLES_PATH, "role-not-found");
      }
      if (err.code === "ORGANIZATION_INACTIVE") {
        redirectWithError(targetPath, "organization-inactive");
      }
      const affectedSummary =
        err.affectedItems && err.affectedItems.length > 0
          ? ` (${err.affectedItems.slice(0, 5).join(", ")}${
              err.affectedItems.length > 5
                ? ` and ${err.affectedItems.length - 5} more`
                : ""
            })`
          : "";
      redirect(
        `${targetPath}?error=archive-blocked&detail=${encodeURIComponent(
          `${err.message}${affectedSummary}`,
        )}`,
      );
    }
    if (err instanceof UnauthorizedError) {
      redirect("/login");
    }
    if (err instanceof ForbiddenError) {
      redirectWithError(targetPath, "unauthorized");
    }
    redirectWithError(targetPath, "archive-blocked");
  }

  revalidateRoleViews(roleId);
  revalidatePath("/organization/archive");
  redirectWithSuccess(ROLES_PATH, "role-archived");
}

function handleCustomizationError(
  err: unknown,
  rolePath: string,
): never {
  if (err instanceof UnauthorizedError) {
    redirect("/login");
  }
  if (err instanceof LockoutProtectionError) {
    redirectWithError(
      rolePath,
      err.guard === "ADMIN_LOCKOUT"
        ? "last-admin-protected"
        : "last-dispatcher-protected",
    );
  }
  if (err instanceof ForbiddenError) {
    redirect(
      `${rolePath}?error=permission-restricted&detail=${encodeURIComponent(
        err.message || "This permission cannot be modified for this built-in role.",
      )}`,
    );
  }
  const message = err instanceof Error ? err.message : "";
  if (message.includes("not found")) {
    redirectWithError(ROLES_PATH, "role-not-found");
  }
  redirectWithError(rolePath, "customization-failed");
}

/**
 * Grants an eligible customizable permission to a built-in role.
 */
export async function grantBuiltInPermissionAction(formData: FormData) {
  let authContext;
  try {
    authContext = await requirePermission(PERMISSIONS.ORG_ROLES_MANAGE);
    if (!authContext.organizationId) {
      redirectWithError(ROLES_PATH, "organization-inactive");
    }
    if (
      !authContext.isSystemAdministrator &&
      !authContext.hasPermission(PERMISSIONS.ORG_ROLES_MANAGE, {
        organizationId: authContext.organizationId,
      })
    ) {
      redirectWithError(ROLES_PATH, "unauthorized");
    }
  } catch (err) {
    if (err instanceof UnauthorizedError) {
      redirect("/login");
    }
    redirectWithError(ROLES_PATH, "unauthorized");
  }

  const roleId = readText(formData, "roleId");
  const permissionCode = readText(formData, "permissionCode");
  if (!roleId || !UUID_PATTERN.test(roleId)) {
    redirectWithError(ROLES_PATH, "role-not-found");
  }
  const rolePath = `${ROLES_PATH}/${roleId}`;
  if (!permissionCode) {
    redirectWithError(rolePath, "invalid-permissions");
  }

  try {
    await grantBuiltInRolePermission(
      authContext.organizationId!,
      roleId,
      permissionCode,
      authContext,
    );
    revalidateRoleViews(roleId);
  } catch (err) {
    handleCustomizationError(err, rolePath);
  }

  redirectWithSuccess(rolePath, "permission-granted");
}

/**
 * Revokes an eligible customizable permission from a built-in role.
 */
export async function revokeBuiltInPermissionAction(formData: FormData) {
  let authContext;
  try {
    authContext = await requirePermission(PERMISSIONS.ORG_ROLES_MANAGE);
    if (!authContext.organizationId) {
      redirectWithError(ROLES_PATH, "organization-inactive");
    }
    if (
      !authContext.isSystemAdministrator &&
      !authContext.hasPermission(PERMISSIONS.ORG_ROLES_MANAGE, {
        organizationId: authContext.organizationId,
      })
    ) {
      redirectWithError(ROLES_PATH, "unauthorized");
    }
  } catch (err) {
    if (err instanceof UnauthorizedError) {
      redirect("/login");
    }
    redirectWithError(ROLES_PATH, "unauthorized");
  }

  const roleId = readText(formData, "roleId");
  const permissionCode = readText(formData, "permissionCode");
  if (!roleId || !UUID_PATTERN.test(roleId)) {
    redirectWithError(ROLES_PATH, "role-not-found");
  }
  const rolePath = `${ROLES_PATH}/${roleId}`;
  if (!permissionCode) {
    redirectWithError(rolePath, "invalid-permissions");
  }

  try {
    await revokeBuiltInRolePermission(
      authContext.organizationId!,
      roleId,
      permissionCode,
      authContext,
    );
    revalidateRoleViews(roleId);
  } catch (err) {
    handleCustomizationError(err, rolePath);
  }

  redirectWithSuccess(rolePath, "permission-revoked");
}

/**
 * Restores an individual built-in role to its canonical VI-Fleet default permissions.
 */
export async function restoreBuiltInRoleDefaultsAction(formData: FormData) {
  let authContext;
  try {
    authContext = await requirePermission(PERMISSIONS.ORG_ROLES_MANAGE);
    if (!authContext.organizationId) {
      redirectWithError(ROLES_PATH, "organization-inactive");
    }
    if (
      !authContext.isSystemAdministrator &&
      !authContext.hasPermission(PERMISSIONS.ORG_ROLES_MANAGE, {
        organizationId: authContext.organizationId,
      })
    ) {
      redirectWithError(ROLES_PATH, "unauthorized");
    }
  } catch (err) {
    if (err instanceof UnauthorizedError) {
      redirect("/login");
    }
    redirectWithError(ROLES_PATH, "unauthorized");
  }

  const roleId = readText(formData, "roleId");
  if (!roleId || !UUID_PATTERN.test(roleId)) {
    redirectWithError(ROLES_PATH, "role-not-found");
  }
  const rolePath = `${ROLES_PATH}/${roleId}`;

  try {
    await restoreBuiltInRoleDefaults(
      authContext.organizationId!,
      roleId,
      authContext,
    );
    revalidateRoleViews(roleId);
  } catch (err) {
    handleCustomizationError(err, rolePath);
  }

  redirectWithSuccess(rolePath, "defaults-restored");
}
