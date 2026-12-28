import "server-only";

import { createHash, randomBytes } from "node:crypto";
import { Prisma, UserRole } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import {
  getAppUrl,
  sendOrganizationUserInvitationEmail,
} from "@/lib/gmail-email";
import { getAuthorizationContext } from "./authorization";
import { BUILT_IN_ROLES, isPlatformOnlyPermission, PERMISSIONS } from "./permissions";
import { createPendingRoleAssignment } from "./assignment";
import { assertCanManageViceOrgAdminRole } from "./security-guards";
import {
  AuthorizationContext,
  ForbiddenError,
  UnauthorizedError,
} from "./types";

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const INVITATION_EXPIRY_MS = 48 * 60 * 60 * 1000;

export type InvitationErrorCode =
  | "INVALID_INPUT"
  | "ORGANIZATION_INACTIVE"
  | "ROLE_NOT_FOUND"
  | "ROLE_CROSS_ORGANIZATION"
  | "ROLE_INACTIVE"
  | "ROLE_NOT_ASSIGNABLE"
  | "PLATFORM_ROLE_FORBIDDEN"
  | "DEPARTMENT_REQUIRED"
  | "SCOPE_MISMATCH"
  | "DEPARTMENT_NOT_FOUND"
  | "DEPARTMENT_CROSS_ORGANIZATION"
  | "DEPARTMENT_INACTIVE"
  | "EMAIL_ALREADY_REGISTERED"
  | "EMAIL_PENDING_INVITATION"
  | "USER_NOT_ELIGIBLE";

export class InvitationError extends Error {
  readonly code: InvitationErrorCode;

  constructor(code: InvitationErrorCode, message: string) {
    super(message);
    this.name = "InvitationError";
    this.code = code;
  }
}

export interface InviteOrganizationUserInput {
  organizationId: string;
  firstName: string;
  middleName: string;
  lastName: string;
  email: string;
  phone?: string | null;
  roleId: string;
  departmentId?: string | null;
}

export interface InvitationEmailPayload {
  to: string;
  organizationName: string;
  roleName: string;
  departmentName?: string | null;
  invitationUrl: string;
  expiresInHours: number;
}

export interface InviteOrganizationUserOptions {
  actorContext?: AuthorizationContext | null;
  sendEmail?: (payload: InvitationEmailPayload) => Promise<void>;
  appUrlBuilder?: (path: string) => string;
}

export interface InviteOrganizationUserResult {
  userId: string;
  invitationId: string;
  assignmentId: string;
  roleId: string;
  roleName: string;
  departmentId: string | null;
  departmentName: string | null;
  legacyRole: UserRole;
  email: string;
  emailSent: boolean;
  emailError?: string;
}

export interface ResendOrganizationInvitationInput {
  organizationId: string;
  userId: string;
}

export interface ResendOrganizationInvitationOptions {
  actorContext?: AuthorizationContext | null;
  sendEmail?: (payload: InvitationEmailPayload) => Promise<void>;
  appUrlBuilder?: (path: string) => string;
  cooldownMs?: number;
}

export interface ResendOrganizationInvitationResult {
  userId: string;
  invitationId: string;
  email: string;
  roleName: string;
  departmentName: string | null;
  emailSent: boolean;
  emailError?: string;
}

function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

function normalizeEmail(value: string): string {
  return value.trim().toLowerCase();
}

function resolveLegacyUserRoleFromOrganizationRole(role: {
  roleType: "BUILT_IN" | "CUSTOM";
  slug: string;
}): UserRole {
  if (role.roleType === "CUSTOM") {
    return "CUSTOM";
  }

  switch (role.slug) {
    case BUILT_IN_ROLES.ORG_ADMIN:
      return "ORGANIZATION_ADMINISTRATOR";
    case BUILT_IN_ROLES.VICE_ORG_ADMIN:
      return "VICE_ORGANIZATION_ADMINISTRATOR";
    case BUILT_IN_ROLES.TRANSPORT_MANAGER:
      return "TRANSPORT_MANAGER";
    case BUILT_IN_ROLES.VICE_TRANSPORT_MANAGER:
      return "VICE_TRANSPORT_MANAGER";
    case BUILT_IN_ROLES.DEPARTMENT_USER:
      return "DEPARTMENT_USER";
    default:
      throw new InvitationError(
        "ROLE_NOT_ASSIGNABLE",
        "This role cannot be invited through the generic user invitation workflow.",
      );
  }
}

async function resolveActorContext(
  provided?: AuthorizationContext | null,
): Promise<AuthorizationContext> {
  const actorContext =
    provided !== undefined ? provided : await getAuthorizationContext();

  if (!actorContext || !actorContext.userId) {
    throw new UnauthorizedError();
  }

  if (actorContext.isSystemAdministrator || !actorContext.organizationId) {
    throw new ForbiddenError(
      "Operation requires an active organization membership.",
    );
  }

  return actorContext;
}

function assertActorCanInvite(
  actorContext: AuthorizationContext,
  requestedOrganizationId: string,
  departmentId: string | null,
): string {
  if (
    !requestedOrganizationId ||
    !UUID_PATTERN.test(requestedOrganizationId) ||
    requestedOrganizationId !== actorContext.organizationId
  ) {
    throw new ForbiddenError(
      "Cross-organization invitations are not permitted.",
    );
  }

  const resourceCtx = {
    organizationId: actorContext.organizationId,
    departmentId,
  };

  // Both ORG_USERS_MANAGE and ORG_ROLES_ASSIGN are mandatory for inviting a user with a role.
  actorContext.requirePermission(PERMISSIONS.ORG_USERS_MANAGE, resourceCtx);
  actorContext.requirePermission(PERMISSIONS.ORG_ROLES_ASSIGN, resourceCtx);

  return actorContext.organizationId;
}

/**
 * Invites a new organization user with a specific built-in or custom organization role.
 *
 * Security & Concurrency Guarantees:
 * - Enforces active organization membership plus BOTH ORG_USERS_MANAGE and ORG_ROLES_ASSIGN.
 * - Never trusts client-supplied organization, role, or department ownership.
 * - Serializes concurrent invitations for the same email using a PostgreSQL advisory lock
 *   backed by case-insensitive unique database indexes on email and pending_email.
 * - Stores the invited address in User.pendingEmail (keeping User.email null until verified).
 * - Creates User, OrganizationInvitation, and PENDING_VERIFICATION UserRoleAssignment atomically.
 * - Sends the invitation email after transaction commit; if delivery fails, preserves the
 *   recoverable pending invitation without creating duplicate users.
 */
export async function inviteOrganizationUserWithRole(
  input: InviteOrganizationUserInput,
  options?: InviteOrganizationUserOptions,
): Promise<InviteOrganizationUserResult> {
  const firstName = input.firstName?.trim() ?? "";
  const middleName = input.middleName?.trim() ?? "";
  const lastName = input.lastName?.trim() ?? "";
  const email = normalizeEmail(input.email ?? "");
  const phone = input.phone?.trim() || null;
  const roleId = input.roleId?.trim() ?? "";
  const departmentId = input.departmentId?.trim() || null;

  const actorContext = await resolveActorContext(options?.actorContext);
  const organizationId = assertActorCanInvite(
    actorContext,
    input.organizationId?.trim() ?? "",
    departmentId,
  );

  if (
    !firstName ||
    !middleName ||
    !lastName ||
    !email ||
    firstName.length > 150 ||
    middleName.length > 150 ||
    lastName.length > 150 ||
    email.length > 255 ||
    (phone !== null && phone.length > 30) ||
    !EMAIL_PATTERN.test(email)
  ) {
    throw new InvitationError(
      "INVALID_INPUT",
      "Check the required name, email, and phone fields and try again.",
    );
  }

  if (!UUID_PATTERN.test(roleId)) {
    throw new InvitationError("ROLE_NOT_FOUND", "Selected role was not found.");
  }

  if (departmentId !== null && !UUID_PATTERN.test(departmentId)) {
    throw new InvitationError(
      "DEPARTMENT_NOT_FOUND",
      "Selected department was not found.",
    );
  }

  const rawToken = randomBytes(32).toString("hex");
  const tokenHash = hashToken(rawToken);
  const now = new Date();
  const expiresAt = new Date(now.getTime() + INVITATION_EXPIRY_MS);

  let txResult: {
    userId: string;
    invitationId: string;
    assignmentId: string;
    organizationName: string;
    roleId: string;
    roleName: string;
    departmentId: string | null;
    departmentName: string | null;
    legacyRole: UserRole;
  };

  try {
    txResult = await prisma.$transaction(
      async (tx) => {
        // Serialize concurrent invitations targeting the same email address.
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`invite:${email}`}))`;

        // 1. Validate target organization is active and not deleted.
        const organization = await tx.organization.findFirst({
          where: {
            id: organizationId,
            status: "ACTIVE",
            deletedAt: null,
          },
          select: {
            id: true,
            name: true,
          },
        });

        if (!organization) {
          throw new InvitationError(
            "ORGANIZATION_INACTIVE",
            "Your organization is currently inactive. User invitations are unavailable.",
          );
        }

        // 2. Validate selected role exists, belongs to this org, is active, and is assignable.
        const role = await tx.organizationRole.findFirst({
          where: {
            id: roleId,
            deletedAt: null,
          },
          select: {
            id: true,
            organizationId: true,
            name: true,
            slug: true,
            roleType: true,
            status: true,
            scopeAllowed: true,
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
        });

        if (!role) {
          throw new InvitationError(
            "ROLE_NOT_FOUND",
            "The selected role could not be found.",
          );
        }

        if (role.organizationId !== organizationId) {
          throw new InvitationError(
            "ROLE_CROSS_ORGANIZATION",
            "The selected role does not belong to your organization.",
          );
        }

        if (role.status !== "ACTIVE") {
          throw new InvitationError(
            "ROLE_INACTIVE",
            `The role "${role.name}" is inactive and cannot be assigned to new users.`,
          );
        }

        if (
          role.rolePermissions.some(
            (rp) =>
              rp.permission.isPlatformOnly ||
              isPlatformOnlyPermission(rp.permission.code),
          )
        ) {
          throw new InvitationError(
            "PLATFORM_ROLE_FORBIDDEN",
            "Platform-only roles cannot be assigned to organization users.",
          );
        }

        if (
          role.roleType === "BUILT_IN" &&
          role.slug === BUILT_IN_ROLES.DRIVER
        ) {
          throw new InvitationError(
            "ROLE_NOT_ASSIGNABLE",
            "Driver accounts require license details and must be created from Driver Management.",
          );
        }

        // Phase 1B: Only an active Organization Administrator may invite Vice Organization Admin
        await assertCanManageViceOrgAdminRole(tx, {
          organizationId,
          actorUserId: actorContext.userId,
          targetRoleSlug: role.slug,
          targetRoleType: role.roleType,
        });

        const legacyRole = resolveLegacyUserRoleFromOrganizationRole({
          roleType: role.roleType,
          slug: role.slug,
        });

        // 3. Validate role scope & department compatibility.
        if (role.scopeAllowed === "ORGANIZATION_ONLY" && departmentId !== null) {
          throw new InvitationError(
            "SCOPE_MISMATCH",
            `Role "${role.name}" only permits organization-wide scope and cannot be scoped to a department.`,
          );
        }

        if (
          (role.scopeAllowed === "DEPARTMENT_ONLY" ||
            role.slug === BUILT_IN_ROLES.DEPARTMENT_USER) &&
          departmentId === null
        ) {
          throw new InvitationError(
            "DEPARTMENT_REQUIRED",
            `Role "${role.name}" requires selecting a department.`,
          );
        }

        let resolvedDepartmentName: string | null = null;
        if (departmentId !== null) {
          const department = await tx.department.findFirst({
            where: {
              id: departmentId,
              deletedAt: null,
            },
            select: {
              id: true,
              organizationId: true,
              name: true,
              status: true,
            },
          });

          if (!department) {
            throw new InvitationError(
              "DEPARTMENT_NOT_FOUND",
              "The selected department could not be found.",
            );
          }

          if (department.organizationId !== organizationId) {
            throw new InvitationError(
              "DEPARTMENT_CROSS_ORGANIZATION",
              "The selected department does not belong to your organization.",
            );
          }

          if (department.status !== "ACTIVE") {
            throw new InvitationError(
              "DEPARTMENT_INACTIVE",
              "The selected department is inactive and cannot receive new invitations.",
            );
          }

          resolvedDepartmentName = department.name;
        }

        // 4. Duplicate email protection across both User.email and User.pendingEmail (including soft-deleted email uniqueness).
        const existingUser = await tx.user.findFirst({
          where: {
            OR: [
              { email: { equals: email, mode: "insensitive" } },
              { pendingEmail: { equals: email, mode: "insensitive" } },
            ],
          },
          select: {
            id: true,
            email: true,
            pendingEmail: true,
          },
        });

        if (existingUser) {
          if (existingUser.email?.toLowerCase() === email) {
            throw new InvitationError(
              "EMAIL_ALREADY_REGISTERED",
              "That email address is already registered to an account.",
            );
          }
          throw new InvitationError(
            "EMAIL_PENDING_INVITATION",
            "That email address already has a pending invitation.",
          );
        }

        // 5. Create pending user with User.email = null and User.pendingEmail = email.
        const userDepartmentId =
          legacyRole === "CUSTOM" || legacyRole === "DEPARTMENT_USER"
            ? departmentId
            : null;

        const user = await tx.user.create({
          data: {
            organizationId,
            departmentId: userDepartmentId,
            firstName,
            middleName,
            lastName,
            email: null,
            pendingEmail: email,
            phone,
            passwordHash: null,
            role: legacyRole,
            status: "INACTIVE",
          },
          select: { id: true },
        });

        // 6. Create single-use invitation token record (hashed only).
        const invitation = await tx.organizationInvitation.create({
          data: {
            userId: user.id,
            createdById: actorContext.userId,
            tokenHash,
            expiresAt,
          },
          select: { id: true },
        });

        // 7. Create PENDING_VERIFICATION UserRoleAssignment record.
        const assignment = await createPendingRoleAssignment(tx, {
          organizationId,
          userId: user.id,
          roleId: role.id,
          departmentId,
          assignedById: actorContext.userId,
        });

        return {
          userId: user.id,
          invitationId: invitation.id,
          assignmentId: assignment.id,
          organizationName: organization.name,
          roleId: role.id,
          roleName: role.name,
          departmentId,
          departmentName: resolvedDepartmentName,
          legacyRole,
        };
      },
      { timeout: 20000 },
    );
  } catch (error) {
    if (error instanceof InvitationError || error instanceof ForbiddenError || error instanceof UnauthorizedError) {
      throw error;
    }

    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2002"
    ) {
      const target = String(error.meta?.target ?? "");
      if (target.includes("pending_email")) {
        throw new InvitationError(
          "EMAIL_PENDING_INVITATION",
          "That email address already has a pending invitation.",
        );
      }
      throw new InvitationError(
        "EMAIL_ALREADY_REGISTERED",
        "That email address is already associated with an account.",
      );
    }

    throw error;
  }

  // Send generic invitation email outside transaction so email outages preserve a recoverable pending invitation.
  const sendEmailFn = options?.sendEmail ?? sendOrganizationUserInvitationEmail;
  const buildUrlFn = options?.appUrlBuilder ?? getAppUrl;

  try {
    const invitationUrl = buildUrlFn(
      `/setup-password?token=${encodeURIComponent(rawToken)}`,
    );

    await sendEmailFn({
      to: email,
      organizationName: txResult.organizationName,
      roleName: txResult.roleName,
      departmentName: txResult.departmentName,
      invitationUrl,
      expiresInHours: 48,
    });

    return {
      userId: txResult.userId,
      invitationId: txResult.invitationId,
      assignmentId: txResult.assignmentId,
      roleId: txResult.roleId,
      roleName: txResult.roleName,
      departmentId: txResult.departmentId,
      departmentName: txResult.departmentName,
      legacyRole: txResult.legacyRole,
      email,
      emailSent: true,
    };
  } catch (emailError) {
    console.error("Organization user invitation email delivery failed:", emailError);
    return {
      userId: txResult.userId,
      invitationId: txResult.invitationId,
      assignmentId: txResult.assignmentId,
      roleId: txResult.roleId,
      roleName: txResult.roleName,
      departmentId: txResult.departmentId,
      departmentName: txResult.departmentName,
      legacyRole: txResult.legacyRole,
      email,
      emailSent: false,
      emailError:
        "The invitation was created, but email delivery failed. You can resend the invitation from the assignments directory.",
    };
  }
}

/**
 * Resends an organization user's invitation without creating duplicate users or role assignments.
 */
export async function resendOrganizationUserInvitation(
  input: ResendOrganizationInvitationInput,
  options?: ResendOrganizationInvitationOptions,
): Promise<ResendOrganizationInvitationResult> {
  const userId = input.userId?.trim() ?? "";
  if (!UUID_PATTERN.test(userId)) {
    throw new InvitationError("INVALID_INPUT", "Invalid user identifier.");
  }

  const actorContext = await resolveActorContext(options?.actorContext);
  const organizationId = assertActorCanInvite(
    actorContext,
    input.organizationId?.trim() ?? "",
    null,
  );

  const rawToken = randomBytes(32).toString("hex");
  const tokenHash = hashToken(rawToken);
  const now = new Date();
  const expiresAt = new Date(now.getTime() + INVITATION_EXPIRY_MS);
  const cooldownMs = options?.cooldownMs ?? 0;

  const txResult = await prisma.$transaction(
    async (tx) => {
      const organization = await tx.organization.findFirst({
        where: {
          id: organizationId,
          status: "ACTIVE",
          deletedAt: null,
        },
        select: { name: true },
      });

      if (!organization) {
        throw new InvitationError(
          "ORGANIZATION_INACTIVE",
          "Your organization is inactive. Resending invitations is unavailable.",
        );
      }

      const targetUser = await tx.user.findFirst({
        where: {
          id: userId,
          organizationId,
          status: "INACTIVE",
          deletedAt: null,
          passwordHash: null,
          role: { not: "SYSTEM_ADMINISTRATOR" },
        },
        select: {
          id: true,
          email: true,
          pendingEmail: true,
          role: true,
          receivedInvitations: {
            orderBy: { createdAt: "desc" },
            take: 1,
            select: { createdAt: true },
          },
          roleAssignments: {
            where: {
              organizationId,
              status: "PENDING_VERIFICATION",
              role: {
                status: "ACTIVE",
                deletedAt: null,
              },
            },
            orderBy: { createdAt: "desc" },
            select: {
              id: true,
              departmentId: true,
              role: {
                select: {
                  id: true,
                  name: true,
                  slug: true,
                  roleType: true,
                },
              },
              department: {
                select: {
                  id: true,
                  name: true,
                  status: true,
                  deletedAt: true,
                },
              },
            },
          },
        },
      });

      const invitedEmail = (
        targetUser?.pendingEmail ??
        targetUser?.email ??
        ""
      )
        .trim()
        .toLowerCase();

      if (!targetUser || !invitedEmail) {
        throw new InvitationError(
          "USER_NOT_ELIGIBLE",
          "This user is no longer eligible for an initial setup invitation.",
        );
      }

      const pendingAssignment = targetUser.roleAssignments.find(
        (a) =>
          a.departmentId === null ||
          (a.department &&
            a.department.status === "ACTIVE" &&
            a.department.deletedAt === null),
      );

      if (!pendingAssignment) {
        throw new InvitationError(
          "USER_NOT_ELIGIBLE",
          "No active pending role assignment was found for this invitation.",
        );
      }

      // Phase 1B: Only an active Organization Administrator may resend Vice Organization Admin invitations
      await assertCanManageViceOrgAdminRole(tx, {
        organizationId,
        actorUserId: actorContext.userId,
        targetRoleSlug: pendingAssignment.role.slug,
        targetRoleType: pendingAssignment.role.roleType,
      });

      if (cooldownMs > 0) {
        const lastSent = targetUser.receivedInvitations[0]?.createdAt;
        if (lastSent && now.getTime() - lastSent.getTime() < cooldownMs) {
          throw new InvitationError(
            "INVALID_INPUT",
            "Please wait before resending another invitation to this user.",
          );
        }
      }

      // Revoke all previously issued unused invitations for this account.
      await tx.organizationInvitation.updateMany({
        where: {
          userId: targetUser.id,
          consumedAt: null,
          revokedAt: null,
        },
        data: {
          revokedAt: now,
        },
      });

      const invitation = await tx.organizationInvitation.create({
        data: {
          userId: targetUser.id,
          createdById: actorContext.userId,
          tokenHash,
          expiresAt,
        },
        select: { id: true },
      });

      return {
        userId: targetUser.id,
        invitationId: invitation.id,
        email: invitedEmail,
        organizationName: organization.name,
        roleName: pendingAssignment.role.name,
        departmentName: pendingAssignment.department?.name ?? null,
      };
    },
    { timeout: 20000 },
  );

  const sendEmailFn = options?.sendEmail ?? sendOrganizationUserInvitationEmail;
  const buildUrlFn = options?.appUrlBuilder ?? getAppUrl;

  try {
    const invitationUrl = buildUrlFn(
      `/setup-password?token=${encodeURIComponent(rawToken)}`,
    );

    await sendEmailFn({
      to: txResult.email,
      organizationName: txResult.organizationName,
      roleName: txResult.roleName,
      departmentName: txResult.departmentName,
      invitationUrl,
      expiresInHours: 48,
    });

    return {
      userId: txResult.userId,
      invitationId: txResult.invitationId,
      email: txResult.email,
      roleName: txResult.roleName,
      departmentName: txResult.departmentName,
      emailSent: true,
    };
  } catch (emailError) {
    console.error("Resend organization user invitation failed:", emailError);
    return {
      userId: txResult.userId,
      invitationId: txResult.invitationId,
      email: txResult.email,
      roleName: txResult.roleName,
      departmentName: txResult.departmentName,
      emailSent: false,
      emailError:
        "A new invitation token was issued, but email delivery failed. Please check mail configuration and try again.",
    };
  }
}
