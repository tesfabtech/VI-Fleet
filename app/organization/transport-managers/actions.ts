"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import {
  BUILT_IN_ROLES,
  ForbiddenError,
  getAuthorizationContext,
  InvitationError,
  inviteOrganizationUserWithRole,
  PERMISSIONS,
  resendOrganizationUserInvitation,
  UnauthorizedError,
} from "@/lib/rbac";

const pagePath = "/organization/transport-managers";

type TransportRole =
  | "TRANSPORT_MANAGER"
  | "VICE_TRANSPORT_MANAGER";

function isTransportRole(role: string): role is TransportRole {
  return (
    role === "TRANSPORT_MANAGER" ||
    role === "VICE_TRANSPORT_MANAGER"
  );
}

function getText(formData: FormData, key: string): string {
  const value = formData.get(key);
  return typeof value === "string" ? value.trim() : "";
}

function finishWithError(error: string): never {
  redirect(`${pagePath}?error=${encodeURIComponent(error)}`);
}

export async function createTransportManager(formData: FormData) {
  const authContext = await getAuthorizationContext();

  if (!authContext?.userId) {
    redirect("/login");
  }

  if (
    !authContext.organizationId ||
    authContext.isSystemAdministrator ||
    !authContext.hasPermission(PERMISSIONS.ORG_USERS_MANAGE) ||
    !authContext.hasPermission(PERMISSIONS.ORG_ROLES_ASSIGN)
  ) {
    redirect("/organization");
  }

  const firstName = getText(formData, "firstName");
  const middleName = getText(formData, "middleName");
  const lastName = getText(formData, "lastName");
  const email = getText(formData, "email").toLowerCase();
  const phone = getText(formData, "phone");
  const roleInput = getText(formData, "role");

  if (
    !firstName ||
    !middleName ||
    !lastName ||
    !email ||
    !isTransportRole(roleInput)
  ) {
    finishWithError("invalid");
  }

  if (
    firstName.length > 150 ||
    middleName.length > 150 ||
    lastName.length > 150 ||
    email.length > 255 ||
    phone.length > 30 ||
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
  ) {
    finishWithError("invalid");
  }

  const roleSlug =
    roleInput === "VICE_TRANSPORT_MANAGER"
      ? BUILT_IN_ROLES.VICE_TRANSPORT_MANAGER
      : BUILT_IN_ROLES.TRANSPORT_MANAGER;

  const targetRole = await prisma.organizationRole.findFirst({
    where: {
      organizationId: authContext.organizationId,
      slug: roleSlug,
      status: "ACTIVE",
      deletedAt: null,
    },
    select: { id: true },
  });

  if (!targetRole) {
    finishWithError("creation-failed");
  }

  let emailSent = true;

  try {
    const result = await inviteOrganizationUserWithRole(
      {
        organizationId: authContext.organizationId,
        firstName,
        middleName,
        lastName,
        email,
        phone: phone || null,
        roleId: targetRole.id,
        departmentId: null,
      },
      { actorContext: authContext },
    );
    emailSent = result.emailSent;
  } catch (error) {
    if (error instanceof UnauthorizedError) {
      redirect("/login");
    }
    if (error instanceof ForbiddenError) {
      redirect("/organization");
    }
    if (error instanceof InvitationError) {
      if (
        error.code === "EMAIL_ALREADY_REGISTERED" ||
        error.code === "EMAIL_PENDING_INVITATION"
      ) {
        finishWithError("email-used");
      }
      if (error.code === "ORGANIZATION_INACTIVE") {
        finishWithError("organization-inactive");
      }
      if (error.code === "INVALID_INPUT") {
        finishWithError("invalid");
      }
    }

    console.error("Transport Manager creation failed:", error);
    finishWithError("creation-failed");
  }

  revalidatePath(pagePath);
  revalidatePath("/organization/assignments");
  revalidatePath("/organization");

  if (!emailSent) {
    redirect(`${pagePath}?message=invitation-created-email-failed`);
  }

  redirect(`${pagePath}?message=invitation-sent`);
}

export async function resendTransportManagerInvitation(
  formData: FormData,
) {
  const authContext = await getAuthorizationContext();

  if (!authContext?.userId) {
    redirect("/login");
  }

  if (
    !authContext.organizationId ||
    authContext.isSystemAdministrator ||
    !authContext.hasPermission(PERMISSIONS.ORG_USERS_MANAGE) ||
    !authContext.hasPermission(PERMISSIONS.ORG_ROLES_ASSIGN)
  ) {
    redirect("/organization");
  }

  const userId = getText(formData, "userId");

  if (!userId) {
    finishWithError("invalid");
  }

  const targetUser = await prisma.user.findFirst({
    where: {
      id: userId,
      organizationId: authContext.organizationId,
      role: {
        in: ["TRANSPORT_MANAGER", "VICE_TRANSPORT_MANAGER"],
      },
      status: "INACTIVE",
      deletedAt: null,
      passwordHash: null,
    },
    select: { id: true },
  });

  if (!targetUser) {
    finishWithError("invitation-unavailable");
  }

  let emailSent = true;

  try {
    const result = await resendOrganizationUserInvitation(
      {
        organizationId: authContext.organizationId,
        userId: targetUser.id,
      },
      { actorContext: authContext },
    );
    emailSent = result.emailSent;
  } catch (error) {
    if (error instanceof UnauthorizedError) {
      redirect("/login");
    }
    if (error instanceof ForbiddenError) {
      redirect("/organization");
    }
    if (error instanceof InvitationError) {
      if (error.code === "ORGANIZATION_INACTIVE") {
        finishWithError("organization-inactive");
      }
      if (error.code === "USER_NOT_ELIGIBLE") {
        finishWithError("invitation-unavailable");
      }
    }

    console.error("Transport Manager invitation resend failed:", error);
    finishWithError("creation-failed");
  }

  revalidatePath(pagePath);
  revalidatePath("/organization/assignments");
  revalidatePath("/organization");

  if (!emailSent) {
    finishWithError("creation-failed");
  }

  redirect(`${pagePath}?message=invitation-sent`);
}
