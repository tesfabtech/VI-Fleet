"use server";

import { prisma } from "@/lib/prisma";
import { createHash } from "node:crypto";
import { redirect } from "next/navigation";

export type VerifyEmailState = {
  success: boolean;
  message: string;
};

const eligibleOrganizationUserScope = {
  role: { not: "SYSTEM_ADMINISTRATOR" as const },
  organizationId: { not: null },
  organization: {
    status: "ACTIVE" as const,
    deletedAt: null,
  },
  OR: [
    { role: { not: "DEPARTMENT_USER" as const } },
    { departmentId: { not: null } },
  ],
};

export async function verifyAccountEmail(
  _previousState: VerifyEmailState,
  formData: FormData,
): Promise<VerifyEmailState> {
  const value = formData.get("token");
  const token = typeof value === "string" ? value.trim() : "";

  if (!/^[a-f0-9]{64}$/i.test(token)) {
    return { success: false, message: "Invalid verification link." };
  }

  const tokenHash = createHash("sha256").update(token).digest("hex");
  const now = new Date();

  try {
    await prisma.$transaction(async (tx) => {
      const verification = await tx.emailVerificationToken.findFirst({
        where: {
          tokenHash,
          consumedAt: null,
          expiresAt: { gt: now },
          user: {
            deletedAt: null,
            status: "INACTIVE",
            pendingEmail: { not: null },
            passwordHash: { not: null },
            ...eligibleOrganizationUserScope,
          },
        },
        select: {
          id: true,
          userId: true,
        },
      });

      if (!verification) {
        throw new Error("TOKEN_INVALID");
      }

      const user = await tx.user.findFirst({
        where: {
          id: verification.userId,
          deletedAt: null,
          status: "INACTIVE",
          pendingEmail: { not: null },
          passwordHash: { not: null },
          ...eligibleOrganizationUserScope,
        },
        select: {
          pendingEmail: true,
          role: true,
          organizationId: true,
        },
      });

      if (!user?.pendingEmail) {
        throw new Error("TOKEN_INVALID");
      }

      // Ensure pendingEmail has not been claimed as a verified email by another account.
      const conflictingUser = await tx.user.findFirst({
        where: {
          id: { not: verification.userId },
          email: { equals: user.pendingEmail, mode: "insensitive" },
        },
        select: { id: true },
      });

      if (conflictingUser) {
        throw new Error("EMAIL_ALREADY_USED");
      }

      const claimed = await tx.emailVerificationToken.updateMany({
        where: {
          id: verification.id,
          tokenHash,
          consumedAt: null,
          expiresAt: { gt: new Date() },
        },
        data: {
          consumedAt: new Date(),
        },
      });

      if (claimed.count !== 1) {
        throw new Error("TOKEN_INVALID");
      }

      const changed = await tx.user.updateMany({
        where: {
          id: verification.userId,
          status: "INACTIVE",
          pendingEmail: user.pendingEmail,
          deletedAt: null,
        },
        data: {
          email: user.pendingEmail,
          pendingEmail: null,
          status: "ACTIVE",
        },
      });

      if (changed.count !== 1) {
        throw new Error("TOKEN_INVALID");
      }

      // Activate the linked Driver record only after the user's email
      // has been verified successfully.
      if (user.role === "DRIVER" && user.organizationId) {
        await tx.driver.updateMany({
          where: {
            organizationId: user.organizationId,
            userId: verification.userId,
            status: "INACTIVE",
            deletedAt: null,
          },
          data: {
            status: "ACTIVE",
          },
        });
      }

      // Activate eligible UserRoleAssignment records for the verified user in their organization.
      // Activates only pending verification assignments, leaving deliberately inactive or revoked records unchanged.
      // Excludes inactive/deleted roles or inactive/deleted departments.
      if (user.organizationId) {
        const activatedAssignments = await tx.userRoleAssignment.updateMany({
          where: {
            userId: verification.userId,
            organizationId: user.organizationId,
            status: "PENDING_VERIFICATION",
            role: {
              status: "ACTIVE",
              deletedAt: null,
            },
            OR: [
              { departmentId: null },
              {
                department: {
                  status: "ACTIVE",
                  deletedAt: null,
                },
              },
            ],
          },
          data: {
            status: "ACTIVE",
          },
        });

        // Custom-role accounts have no built-in role fallback and must still hold
        // at least one valid pending assignment to be activated via verification.
        if (user.role === "CUSTOM" && activatedAssignments.count === 0) {
          throw new Error("TOKEN_INVALID");
        }
      } else if (user.role === "CUSTOM") {
        throw new Error("TOKEN_INVALID");
      }
    });
  } catch (error) {
    console.error("Account email verification failed:", error);

    return {
      success: false,
      message:
        "This verification link is invalid, expired, already used, or the email could not be activated.",
    };
  }

  redirect("/login?verified=1");
}
