"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { ArchiveError, softDeleteArchiveEntity } from "@/lib/archive";
import {
  activateAssignment,
  assignRolesToUser,
  deactivateAssignment,
  ForbiddenError,
  getAuthorizationContext,
  InvitationError,
  inviteOrganizationUserWithRole,
  LockoutProtectionError,
  PERMISSIONS,
  requirePermission,
  resendOrganizationUserInvitation,
  revokeAssignment,
  RoleAssignmentInput,
  UnauthorizedError,
} from "@/lib/rbac";

const ASSIGNMENTS_PATH = "/organization/assignments";
const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function readText(formData: FormData, key: string): string {
  const value = formData.get(key);
  return typeof value === "string" ? value.trim() : "";
}

function redirectWithError(basePath: string, error: string): never {
  const separator = basePath.includes("?") ? "&" : "?";
  redirect(`${basePath}${separator}error=${encodeURIComponent(error)}`);
}

function redirectWithSuccess(basePath: string, success: string): never {
  const separator = basePath.includes("?") ? "&" : "?";
  redirect(`${basePath}${separator}success=${encodeURIComponent(success)}`);
}

function revalidateAssignmentViews(userId?: string) {
  revalidatePath(ASSIGNMENTS_PATH);
  if (userId) {
    revalidatePath(`${ASSIGNMENTS_PATH}/${userId}`);
  }
  revalidatePath("/organization/roles");
  revalidatePath("/organization");
}

/**
 * Assigns one or multiple roles to an organization user.
 */
export async function assignRolesAction(formData: FormData) {
  let organizationId: string;
  let adminUserId: string;

  const returnTo = readText(formData, "returnTo");
  const userId = readText(formData, "userId");
  const fallbackPath = userId
    ? `${ASSIGNMENTS_PATH}/${userId}`
    : ASSIGNMENTS_PATH;
  const targetBasePath = returnTo || fallbackPath;

  try {
    const authContext = await requirePermission(PERMISSIONS.ORG_ROLES_ASSIGN);
    if (!authContext.organizationId) {
      redirectWithError(targetBasePath, "organization-inactive");
    }
    organizationId = authContext.organizationId;
    adminUserId = authContext.userId;
  } catch (err) {
    if (err instanceof UnauthorizedError) {
      redirect("/login");
    }
    if (err instanceof ForbiddenError) {
      redirectWithError(targetBasePath, "unauthorized");
    }
    throw err;
  }

  if (!userId || !UUID_PATTERN.test(userId)) {
    redirectWithError(targetBasePath, "user-not-found");
  }

  // Parse assignments from FormData
  // Can be JSON payload in 'roleAssignmentsJson' or individual fields
  const roleAssignmentsJson = readText(formData, "roleAssignmentsJson");
  const assignments: RoleAssignmentInput[] = [];

  if (roleAssignmentsJson) {
    try {
      const parsed = JSON.parse(roleAssignmentsJson);
      if (Array.isArray(parsed)) {
        for (const item of parsed) {
          if (item && typeof item === "object" && typeof item.roleId === "string") {
            assignments.push({
              roleId: item.roleId,
              scope: item.scope === "DEPARTMENT" ? "DEPARTMENT" : "ORGANIZATION",
              departmentId: item.departmentId || null,
            });
          }
        }
      }
    } catch {
      redirectWithError(targetBasePath, "assignment-failed");
    }
  } else {
    // Single or multi form field inputs
    const roleIds = formData
      .getAll("roleId")
      .filter((r): r is string => typeof r === "string" && UUID_PATTERN.test(r.trim()))
      .map((r) => r.trim());

    for (const rId of roleIds) {
      const scopeField = readText(formData, `scope_${rId}`) || readText(formData, "scope");
      const scope = scopeField === "DEPARTMENT" ? "DEPARTMENT" : "ORGANIZATION";
      const deptField =
        readText(formData, `departmentId_${rId}`) ||
        readText(formData, "departmentId");
      const departmentId =
        scope === "DEPARTMENT" && UUID_PATTERN.test(deptField)
          ? deptField
          : null;

      assignments.push({
        roleId: rId,
        scope,
        departmentId,
      });
    }
  }

  if (assignments.length === 0) {
    redirectWithError(targetBasePath, "role-required");
  }

  try {
    await assignRolesToUser(organizationId, adminUserId, {
      userId,
      assignments,
    });

    revalidateAssignmentViews(userId);
  } catch (err) {
    const msg = err instanceof Error ? err.message : "";

    if (err instanceof ForbiddenError) {
      redirectWithError(targetBasePath, "unauthorized");
    }
    if (msg.includes("Cannot assign roles to a suspended user")) {
      redirectWithError(targetBasePath, "user-suspended");
    }
    if (msg.includes("Target user not found")) {
      redirectWithError(targetBasePath, "user-not-found");
    }
    if (
      msg.includes("already has an active assignment") ||
      msg.includes("already has a pending verification assignment") ||
      msg.includes("already has an inactive assignment")
    ) {
      redirectWithError(targetBasePath, "duplicate-assignment");
    }
    if (msg.includes("Active Driver role assignment requires an active driver profile")) {
      redirectWithError(targetBasePath, "driver-profile-missing");
    }
    if (msg.includes("requires a specific department scope") || msg.includes("requires selecting a valid department")) {
      redirectWithError(targetBasePath, "department-required");
    }
    if (msg.includes("is organization-only and cannot be assigned to a department")) {
      redirectWithError(targetBasePath, "org-only-scope");
    }
    if (msg.includes("inactive and cannot be assigned")) {
      redirectWithError(targetBasePath, "role-inactive");
    }
    if (msg.includes("department is inactive")) {
      redirectWithError(targetBasePath, "dept-inactive");
    }
    if (msg.includes("department was not found")) {
      redirectWithError(targetBasePath, "invalid-department");
    }
    redirectWithError(targetBasePath, "assignment-failed");
  }

  redirectWithSuccess(targetBasePath, "assigned");
}

/**
 * Activates an inactive or pending role assignment.
 */
export async function activateAssignmentAction(formData: FormData) {
  let organizationId: string;
  let adminUserId: string;

  const returnTo = readText(formData, "returnTo");
  const userId = readText(formData, "userId");
  const assignmentId = readText(formData, "assignmentId");
  const fallbackPath = userId
    ? `${ASSIGNMENTS_PATH}/${userId}`
    : ASSIGNMENTS_PATH;
  const targetBasePath = returnTo || fallbackPath;

  try {
    const authContext = await requirePermission(PERMISSIONS.ORG_ROLES_ASSIGN);
    if (!authContext.organizationId) {
      redirectWithError(targetBasePath, "organization-inactive");
    }
    organizationId = authContext.organizationId;
    adminUserId = authContext.userId;
  } catch (err) {
    if (err instanceof UnauthorizedError) {
      redirect("/login");
    }
    if (err instanceof ForbiddenError) {
      redirectWithError(targetBasePath, "unauthorized");
    }
    throw err;
  }

  if (!assignmentId || !UUID_PATTERN.test(assignmentId)) {
    redirectWithError(targetBasePath, "assignment-not-found");
  }

  try {
    await activateAssignment(organizationId, adminUserId, assignmentId);
    revalidateAssignmentViews(userId);
  } catch (err) {
    if (err instanceof ForbiddenError) {
      redirectWithError(targetBasePath, "unauthorized");
    }
    const msg = err instanceof Error ? err.message : "";

    if (msg.includes("permanently revoked")) {
      redirectWithError(targetBasePath, "revoked-terminal");
    }
    if (msg.includes("active driver profile")) {
      redirectWithError(targetBasePath, "driver-profile-missing");
    }
    if (
      msg.includes("already has an active assignment") ||
      msg.includes("already has a pending verification assignment") ||
      msg.includes("already has an inactive assignment")
    ) {
      redirectWithError(targetBasePath, "duplicate-assignment");
    }
    if (msg.includes("inactive or deleted user")) {
      redirectWithError(targetBasePath, "user-inactive");
    }
    if (msg.includes("inactive or deleted role")) {
      redirectWithError(targetBasePath, "role-inactive");
    }
    if (msg.includes("inactive or deleted department")) {
      redirectWithError(targetBasePath, "dept-inactive");
    }
    redirectWithError(targetBasePath, "activation-failed");
  }

  redirectWithSuccess(targetBasePath, "activated");
}

/**
 * Deactivates an active role assignment.
 */
export async function deactivateAssignmentAction(formData: FormData) {
  let organizationId: string;
  let adminUserId: string;

  const returnTo = readText(formData, "returnTo");
  const userId = readText(formData, "userId");
  const assignmentId = readText(formData, "assignmentId");
  const fallbackPath = userId
    ? `${ASSIGNMENTS_PATH}/${userId}`
    : ASSIGNMENTS_PATH;
  const targetBasePath = returnTo || fallbackPath;

  try {
    const authContext = await requirePermission(PERMISSIONS.ORG_ROLES_ASSIGN);
    if (!authContext.organizationId) {
      redirectWithError(targetBasePath, "organization-inactive");
    }
    organizationId = authContext.organizationId;
    adminUserId = authContext.userId;
  } catch (err) {
    if (err instanceof UnauthorizedError) {
      redirect("/login");
    }
    if (err instanceof ForbiddenError) {
      redirectWithError(targetBasePath, "unauthorized");
    }
    throw err;
  }

  if (!assignmentId || !UUID_PATTERN.test(assignmentId)) {
    redirectWithError(targetBasePath, "assignment-not-found");
  }

  try {
    await deactivateAssignment(organizationId, adminUserId, assignmentId);
    revalidateAssignmentViews(userId);
  } catch (err) {
    if (err instanceof ForbiddenError) {
      redirectWithError(targetBasePath, "unauthorized");
    }
    if (err instanceof LockoutProtectionError) {
      redirectWithError(
        targetBasePath,
        err.guard === "ADMIN_LOCKOUT" ? "last-admin-protected" : "last-dispatcher-protected",
      );
    }
    const msg = err instanceof Error ? err.message : "";

    if (msg.includes("permanently revoked")) {
      redirectWithError(targetBasePath, "revoked-terminal");
    }
    redirectWithError(targetBasePath, "deactivation-failed");
  }

  redirectWithSuccess(targetBasePath, "deactivated");
}

/**
 * Permanently revokes a role assignment with an audit reason.
 */
export async function revokeAssignmentAction(formData: FormData) {
  let organizationId: string;
  let adminUserId: string;

  const returnTo = readText(formData, "returnTo");
  const userId = readText(formData, "userId");
  const assignmentId = readText(formData, "assignmentId");
  const reason = readText(formData, "reason");
  const fallbackPath = userId
    ? `${ASSIGNMENTS_PATH}/${userId}`
    : ASSIGNMENTS_PATH;
  const targetBasePath = returnTo || fallbackPath;

  try {
    const authContext = await requirePermission(PERMISSIONS.ORG_ROLES_ASSIGN);
    if (!authContext.organizationId) {
      redirectWithError(targetBasePath, "organization-inactive");
    }
    organizationId = authContext.organizationId;
    adminUserId = authContext.userId;
  } catch (err) {
    if (err instanceof UnauthorizedError) {
      redirect("/login");
    }
    if (err instanceof ForbiddenError) {
      redirectWithError(targetBasePath, "unauthorized");
    }
    throw err;
  }

  if (!assignmentId || !UUID_PATTERN.test(assignmentId)) {
    redirectWithError(targetBasePath, "assignment-not-found");
  }

  if (!reason || reason.trim().length < 3) {
    redirectWithError(targetBasePath, "reason-required");
  }

  if (reason.length > 1000) {
    redirectWithError(targetBasePath, "reason-too-long");
  }

  try {
    await revokeAssignment(organizationId, adminUserId, assignmentId, reason);
    revalidateAssignmentViews(userId);
  } catch (err) {
    if (err instanceof ForbiddenError) {
      redirectWithError(targetBasePath, "unauthorized");
    }
    if (err instanceof LockoutProtectionError) {
      redirectWithError(
        targetBasePath,
        err.guard === "ADMIN_LOCKOUT" ? "last-admin-protected" : "last-dispatcher-protected",
      );
    }
    const msg = err instanceof Error ? err.message : "";

    if (msg.includes("already been permanently revoked")) {
      redirectWithError(targetBasePath, "revoked-terminal");
    }
    redirectWithError(targetBasePath, "revocation-failed");
  }

  redirectWithSuccess(targetBasePath, "revoked");
}

export type InviteRoleUserActionState = {
  ok: boolean;
  message: string;
  emailSent?: boolean;
};

/**
 * Invites a new organization user directly from a preselected, locked role.
 * Enforces both ORG_USERS_MANAGE and ORG_ROLES_ASSIGN server-side.
 */
export async function inviteRoleUserAction(
  _prevState: InviteRoleUserActionState,
  formData: FormData,
): Promise<InviteRoleUserActionState> {
  const authContext = await getAuthorizationContext();

  if (!authContext?.userId) {
    return {
      ok: false,
      message: "Your session has expired. Please sign in again.",
    };
  }

  if (authContext.isSystemAdministrator || !authContext.organizationId) {
    return {
      ok: false,
      message: "Operation requires an active organization membership.",
    };
  }

  const firstName = readText(formData, "firstName");
  const middleName = readText(formData, "middleName");
  const lastName = readText(formData, "lastName");
  const email = readText(formData, "email").toLowerCase();
  const phone = readText(formData, "phone");
  const roleId = readText(formData, "roleId");
  const scope = readText(formData, "scope");
  const rawDepartmentId = readText(formData, "departmentId");

  if (!firstName || !middleName || !lastName || !email) {
    return {
      ok: false,
      message: "First name, father's name, grandfather's name, and email are required.",
    };
  }

  if (
    firstName.length > 150 ||
    middleName.length > 150 ||
    lastName.length > 150
  ) {
    return {
      ok: false,
      message: "Each name field must be 150 characters or fewer.",
    };
  }

  if (email.length > 255 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return {
      ok: false,
      message: "Enter a valid email address (255 characters max).",
    };
  }

  if (phone.length > 30) {
    return {
      ok: false,
      message: "Phone number must be 30 characters or fewer.",
    };
  }

  if (!roleId || !UUID_PATTERN.test(roleId)) {
    return {
      ok: false,
      message: "The selected role is invalid.",
    };
  }

  const departmentId =
    scope === "DEPARTMENT" && rawDepartmentId
      ? rawDepartmentId
      : scope === "ORGANIZATION"
        ? null
        : rawDepartmentId || null;

  if (departmentId !== null && !UUID_PATTERN.test(departmentId)) {
    return {
      ok: false,
      message: "Select a valid active department.",
    };
  }

  try {
    const result = await inviteOrganizationUserWithRole(
      {
        organizationId: authContext.organizationId,
        firstName,
        middleName,
        lastName,
        email,
        phone: phone || null,
        roleId,
        departmentId,
      },
      { actorContext: authContext },
    );

    revalidateAssignmentViews(result.userId);

    if (!result.emailSent) {
      return {
        ok: true,
        emailSent: false,
        message:
          result.emailError ??
          "The pending user account was created, but email delivery failed. Use Resend Invitation in the directory.",
      };
    }

    return {
      ok: true,
      emailSent: true,
      message: `Invitation sent to ${result.email} for "${result.roleName}".`,
    };
  } catch (err) {
    if (err instanceof UnauthorizedError) {
      return {
        ok: false,
        message: "Your session has expired. Please sign in again.",
      };
    }
    if (err instanceof ForbiddenError) {
      return {
        ok: false,
        message:
          "You need both User Management and Role Assignment permissions to invite new users.",
      };
    }
    if (err instanceof InvitationError) {
      return {
        ok: false,
        message: err.message,
      };
    }

    console.error("Failed to invite organization user with role:", err);
    return {
      ok: false,
      message: "Could not send the invitation. Please verify the inputs and try again.",
    };
  }
}

/**
 * Resends a pending setup invitation email for an organization user.
 */
export async function resendUserInvitationAction(formData: FormData) {
  const returnTo = readText(formData, "returnTo");
  const userId = readText(formData, "userId");
  const fallbackPath = userId
    ? `${ASSIGNMENTS_PATH}/${userId}`
    : ASSIGNMENTS_PATH;
  const targetBasePath = returnTo.startsWith(ASSIGNMENTS_PATH)
    ? returnTo
    : fallbackPath;

  const authContext = await getAuthorizationContext();
  if (!authContext?.userId) {
    redirect("/login");
  }

  if (
    authContext.isSystemAdministrator ||
    !authContext.organizationId ||
    !authContext.hasPermission(PERMISSIONS.ORG_USERS_MANAGE, {
      organizationId: authContext.organizationId,
    }) ||
    !authContext.hasPermission(PERMISSIONS.ORG_ROLES_ASSIGN, {
      organizationId: authContext.organizationId,
    })
  ) {
    redirectWithError(targetBasePath, "unauthorized");
  }

  if (!userId || !UUID_PATTERN.test(userId)) {
    redirectWithError(targetBasePath, "user-not-found");
  }

  let emailSent = true;
  try {
    const result = await resendOrganizationUserInvitation(
      {
        organizationId: authContext.organizationId,
        userId,
      },
      { actorContext: authContext },
    );
    emailSent = result.emailSent;
    revalidateAssignmentViews(userId);
  } catch (err) {
    if (err instanceof UnauthorizedError) {
      redirect("/login");
    }
    if (err instanceof ForbiddenError) {
      redirectWithError(targetBasePath, "unauthorized");
    }
    if (err instanceof InvitationError) {
      if (err.code === "ORGANIZATION_INACTIVE") {
        redirectWithError(targetBasePath, "organization-inactive");
      }
      if (err.code === "USER_NOT_ELIGIBLE") {
        redirectWithError(targetBasePath, "invitation-unavailable");
      }
    }
    redirectWithError(targetBasePath, "resend-failed");
  }

  if (!emailSent) {
    redirectWithError(targetBasePath, "resend-failed");
  }

  redirectWithSuccess(targetBasePath, "invitation-resent");
}

/**
 * Soft-deletes an organization user into the centralized Archive.
 */
export async function softDeleteUserAction(formData: FormData) {
  const userId = readText(formData, "userId");
  const reason = readText(formData, "reason") || null;
  const returnTo = readText(formData, "returnTo");

  const isTransportManagerRoute = returnTo.startsWith(
    "/organization/transport-managers",
  );
  const isDeptUsersRoute = returnTo.startsWith("/organization/department-users");

  const successRedirectPath = isTransportManagerRoute
    ? "/organization/transport-managers"
    : isDeptUsersRoute
      ? "/organization/department-users"
      : ASSIGNMENTS_PATH;

  const failureRedirectPath = isTransportManagerRoute
    ? "/organization/transport-managers"
    : isDeptUsersRoute
      ? returnTo
      : returnTo.startsWith(ASSIGNMENTS_PATH)
        ? returnTo
        : userId && UUID_PATTERN.test(userId)
          ? `${ASSIGNMENTS_PATH}/${userId}`
          : ASSIGNMENTS_PATH;

  const authContext = await getAuthorizationContext();
  if (!authContext?.userId) {
    redirect("/login");
  }

  if (
    authContext.isSystemAdministrator ||
    !authContext.organizationId ||
    !authContext.hasPermission(PERMISSIONS.ORG_USERS_MANAGE, {
      organizationId: authContext.organizationId,
    })
  ) {
    redirectWithError(failureRedirectPath, "unauthorized");
  }

  if (!userId || !UUID_PATTERN.test(userId)) {
    redirectWithError(failureRedirectPath, "user-not-found");
  }

  try {
    await softDeleteArchiveEntity("USER", userId, {
      actorContext: authContext,
      reason,
    });
  } catch (err) {
    if (err instanceof ArchiveError) {
      if (err.code === "NOT_FOUND") {
        redirectWithError(failureRedirectPath, "user-not-found");
      }
      if (err.code === "ORGANIZATION_INACTIVE") {
        redirectWithError(failureRedirectPath, "organization-inactive");
      }
      const sep = failureRedirectPath.includes("?") ? "&" : "?";
      redirect(
        `${failureRedirectPath}${sep}error=archive-blocked&detail=${encodeURIComponent(err.message)}`,
      );
    }
    if (err instanceof UnauthorizedError) {
      redirect("/login");
    }
    if (err instanceof ForbiddenError) {
      redirectWithError(failureRedirectPath, "unauthorized");
    }
    redirectWithError(failureRedirectPath, "archive-blocked");
  }

  revalidateAssignmentViews(userId);
  revalidatePath("/organization/department-users");
  revalidatePath("/organization/transport-managers");
  revalidatePath("/organization/archive");

  const sep = successRedirectPath.includes("?") ? "&" : "?";
  const key =
    isTransportManagerRoute || isDeptUsersRoute ? "message" : "success";
  redirect(`${successRedirectPath}${sep}${key}=user-archived`);
}
