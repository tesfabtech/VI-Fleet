import type { PrismaClient } from "@prisma/client";
import { createHash, randomBytes } from "node:crypto";
import { createPendingRoleAssignment } from "@/lib/rbac";

export const INVITATION_LIFETIME_MS = 48 * 60 * 60 * 1000;

export interface ApplicationReviewEmailAdapters {
  sendUnderReviewEmail: (input: {
    to: string;
    organizationName: string;
    applicationNumber: string;
    trackingUrl: string;
  }) => Promise<void>;
  sendApprovedEmail: (input: {
    to: string;
    organizationName: string;
    invitationUrl: string;
    applicationNumber: string;
    trackingUrl: string;
  }) => Promise<void>;
  sendRejectedEmail: (input: {
    to: string;
    organizationName: string;
    applicationNumber: string;
    rejectionReason: string;
    trackingUrl: string;
  }) => Promise<void>;
  sendInvitationReminderEmail: (input: {
    to: string;
    organizationName: string;
    applicationNumber: string;
    trackingUrl: string;
  }) => Promise<void>;
  buildAppUrl: (path: string) => string;
}

export interface ReviewActionResult {
  success: boolean;
  message: string;
  invitationPath?: string;
  emailSent?: boolean;
}

export async function createDefaultReviewAdapters(): Promise<{
  prisma: PrismaClient;
  email: ApplicationReviewEmailAdapters;
}> {
  const [{ prisma }, gmail] = await Promise.all([
    import("@/lib/prisma"),
    import("@/lib/gmail-email"),
  ]);

  return {
    prisma,
    email: {
      sendUnderReviewEmail: gmail.sendOrganizationApplicationUnderReviewEmail,
      sendApprovedEmail: gmail.sendAdministratorInvitationEmail,
      sendRejectedEmail: gmail.sendOrganizationApplicationRejectedEmail,
      sendInvitationReminderEmail: gmail.sendAdministratorInvitationReminderEmail,
      buildAppUrl: gmail.getAppUrl,
    },
  };
}

/**
 * Allocate a sequential VIF-00000 organization code.
 * Existing five-digit codes are preserved. If none exist, allocation begins at VIF-00110.
 */
async function allocateOrganizationCode(
  tx: Parameters<Parameters<PrismaClient["$transaction"]>[0]>[0],
): Promise<string> {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(710110)`;

  const rows = await tx.$queryRaw<Array<{ next_code: number }>>`
    SELECT (
      COALESCE(
        MAX(SUBSTRING(code FROM 5)::INTEGER),
        109
      ) + 1
    )::INTEGER AS next_code
    FROM organizations
    WHERE code ~ '^VIF-[0-9]{5}$'
  `;

  const nextCode = Number(rows[0]?.next_code);

  if (!Number.isInteger(nextCode) || nextCode < 1 || nextCode > 99999) {
    throw new Error("ORGANIZATION_CODE_ALLOCATION_FAILED");
  }

  return `VIF-${String(nextCode).padStart(5, "0")}`;
}

async function runEmailSafely(label: string, fn: () => Promise<void>): Promise<boolean> {
  try {
    await fn();
    return true;
  } catch (error) {
    console.error(
      `${label}:`,
      error instanceof Error ? error.message : "Unknown email error",
    );
    return false;
  }
}

export async function markApplicationUnderReviewCore(
  params: { applicationId: string; administratorId: string },
  deps: { prisma: PrismaClient; email: ApplicationReviewEmailAdapters },
): Promise<ReviewActionResult> {
  const { applicationId, administratorId } = params;
  const { prisma, email } = deps;

  let notifiedTarget: {
    contactEmail: string;
    organizationName: string;
    applicationNumber: string;
  } | null = null;

  try {
    notifiedTarget = await prisma.$transaction(async (tx) => {
      const claim = await tx.organizationApplication.updateMany({
        where: {
          id: applicationId,
          status: "PENDING",
          organizationId: null,
        },
        data: {
          status: "UNDER_REVIEW",
          reviewedById: administratorId,
          reviewedAt: new Date(),
        },
      });

      if (claim.count !== 1) {
        return null;
      }

      return tx.organizationApplication.findUnique({
        where: { id: applicationId },
        select: {
          contactEmail: true,
          organizationName: true,
          applicationNumber: true,
        },
      });
    });

    if (!notifiedTarget) {
      return {
        success: false,
        message:
          "This application is no longer pending. Refresh the page and check its current status.",
      };
    }
  } catch (error) {
    console.error("Mark application under review failed:", error);
    return {
      success: false,
      message: "Unable to update the application. Please try again.",
    };
  }

  const emailSent = await runEmailSafely(
    "Application under-review email failed",
    async () => {
      await email.sendUnderReviewEmail({
        to: notifiedTarget.contactEmail,
        organizationName: notifiedTarget.organizationName,
        applicationNumber: notifiedTarget.applicationNumber,
        trackingUrl: email.buildAppUrl("/track-application"),
      });
    },
  );

  return {
    success: true,
    emailSent,
    message: emailSent
      ? "The application is now under review and the applicant has been notified."
      : "The application is now under review, though the status notification email could not be sent.",
  };
}

export async function rejectOrganizationApplicationCore(
  params: {
    applicationId: string;
    administratorId: string;
    rejectionReason: string;
    reviewNotes: string;
  },
  deps: { prisma: PrismaClient; email: ApplicationReviewEmailAdapters },
): Promise<ReviewActionResult> {
  const { applicationId, administratorId, rejectionReason, reviewNotes } = params;
  const { prisma, email } = deps;

  if (rejectionReason.length < 10 || rejectionReason.length > 2000) {
    return {
      success: false,
      message:
        "Provide an applicant-facing rejection reason between 10 and 2,000 characters.",
    };
  }

  if (reviewNotes.length > 2000) {
    return {
      success: false,
      message: "Internal review notes must be 2,000 characters or fewer.",
    };
  }

  let rejectedTarget: {
    contactEmail: string;
    organizationName: string;
    applicationNumber: string;
    rejectionReason: string | null;
  } | null = null;

  try {
    rejectedTarget = await prisma.$transaction(async (tx) => {
      const claim = await tx.organizationApplication.updateMany({
        where: {
          id: applicationId,
          status: { in: ["PENDING", "UNDER_REVIEW"] },
          organizationId: null,
        },
        data: {
          status: "REJECTED",
          rejectionReason,
          reviewNotes: reviewNotes || null,
          reviewedById: administratorId,
          reviewedAt: new Date(),
        },
      });

      if (claim.count !== 1) {
        return null;
      }

      return tx.organizationApplication.findUnique({
        where: { id: applicationId },
        select: {
          contactEmail: true,
          organizationName: true,
          applicationNumber: true,
          rejectionReason: true,
        },
      });
    });

    if (!rejectedTarget) {
      return {
        success: false,
        message:
          "This application has already been processed. Refresh the page to see its current status.",
      };
    }
  } catch (error) {
    console.error("Reject organization application failed:", error);
    return {
      success: false,
      message: "Unable to reject the application. Please try again.",
    };
  }

  const emailSent = await runEmailSafely(
    "Application rejection email failed",
    async () => {
      await email.sendRejectedEmail({
        to: rejectedTarget.contactEmail,
        organizationName: rejectedTarget.organizationName,
        applicationNumber: rejectedTarget.applicationNumber,
        rejectionReason: rejectedTarget.rejectionReason ?? rejectionReason,
        trackingUrl: email.buildAppUrl("/track-application"),
      });
    },
  );

  return {
    success: true,
    emailSent,
    message: emailSent
      ? "The application has been rejected and the applicant has been notified."
      : "The application has been rejected and recorded, though the notification email could not be sent.",
  };
}

export async function approveOrganizationApplicationCore(
  params: {
    applicationId: string;
    administratorId: string;
    reviewNotes: string;
  },
  deps: { prisma: PrismaClient; email: ApplicationReviewEmailAdapters },
): Promise<ReviewActionResult> {
  const { applicationId, administratorId, reviewNotes } = params;
  const { prisma, email } = deps;

  if (reviewNotes.length > 2000) {
    return {
      success: false,
      message: "Review notes must be 2,000 characters or fewer.",
    };
  }

  const rawToken = randomBytes(32).toString("hex");
  const tokenHash = createHash("sha256").update(rawToken).digest("hex");
  const expiresAt = new Date(Date.now() + INVITATION_LIFETIME_MS);

  let approvedTarget: {
    contactEmail: string;
    organizationName: string;
    applicationNumber: string;
  } | null = null;

  try {
    approvedTarget = await prisma.$transaction(async (tx) => {
      const claim = await tx.organizationApplication.updateMany({
        where: {
          id: applicationId,
          status: { in: ["PENDING", "UNDER_REVIEW"] },
          organizationId: null,
        },
        data: {
          status: "APPROVED",
          reviewedById: administratorId,
          reviewedAt: new Date(),
          reviewNotes: reviewNotes || null,
        },
      });

      if (claim.count !== 1) {
        throw new Error("APPLICATION_ALREADY_PROCESSED");
      }

      const application = await tx.organizationApplication.findUnique({
        where: { id: applicationId },
      });

      if (!application) {
        throw new Error("APPLICATION_NOT_FOUND");
      }

      const code = await allocateOrganizationCode(tx);

      const organization = await tx.organization.create({
        data: {
          name: application.organizationName,
          description: application.description,
          contactEmail: application.contactEmail,
          phone: application.phone,
          code,
          organizationType: application.organizationType,
          website: application.website,
          country: application.country,
          region: application.region,
          city: application.city,
          streetAddress: application.streetAddress,
          departmentCount: application.departmentCount,
          estimatedFleetSize: application.estimatedFleetSize,
        },
      });

      await tx.$executeRaw`SELECT provision_organization_built_in_roles(${organization.id}::uuid)`;

      const user = await tx.user.create({
        data: {
          organization: {
            connect: { id: organization.id },
          },
          firstName: null,
          middleName: null,
          lastName: null,
          email: null,
          pendingEmail: null,
          passwordHash: null,
          phone: null,
          role: "ORGANIZATION_ADMINISTRATOR",
          status: "INACTIVE",
        },
      });

      await createPendingRoleAssignment(tx, {
        organizationId: organization.id,
        userId: user.id,
        roleSlug: "org-admin",
        departmentId: null,
      });

      await tx.organizationInvitation.create({
        data: {
          userId: user.id,
          createdById: administratorId,
          tokenHash,
          expiresAt,
        },
      });

      await tx.organizationApplication.update({
        where: { id: applicationId },
        data: { organizationId: organization.id },
      });

      return {
        contactEmail: application.contactEmail,
        organizationName: application.organizationName,
        applicationNumber: application.applicationNumber,
      };
    });
  } catch (error) {
    if (error instanceof Error && error.message === "APPLICATION_ALREADY_PROCESSED") {
      return {
        success: false,
        message:
          "This application has already been processed. Refresh the page before taking further action.",
      };
    }

    console.error("Approve organization application failed:", error);
    return {
      success: false,
      message:
        "Approval failed. No partial organization setup was committed. Check the server logs for details.",
    };
  }

  const emailSent = await runEmailSafely(
    "Administrator invitation email failed",
    async () => {
      await email.sendApprovedEmail({
        to: approvedTarget.contactEmail,
        organizationName: approvedTarget.organizationName,
        invitationUrl: email.buildAppUrl(`/setup-password?token=${rawToken}`),
        applicationNumber: approvedTarget.applicationNumber,
        trackingUrl: email.buildAppUrl("/track-application"),
      });
    },
  );

  if (emailSent) {
    return {
      success: true,
      emailSent: true,
      message:
        "The organization has been approved and an administrator invitation email has been sent. The administrator must complete setup and verify their login email before signing in.",
    };
  }

  return {
    success: true,
    emailSent: false,
    message:
      "The organization was approved and created, but the invitation email could not be sent. Check your email configuration and reissue the invitation when ready.",
    invitationPath:
      process.env.NODE_ENV === "development"
        ? `/setup-password?token=${rawToken}`
        : undefined,
  };
}

export async function reissueAdministratorInvitationCore(
  params: { applicationId: string; administratorId: string },
  deps: { prisma: PrismaClient; email: ApplicationReviewEmailAdapters },
): Promise<ReviewActionResult> {
  const { applicationId, administratorId } = params;
  const { prisma, email } = deps;

  const rawToken = randomBytes(32).toString("hex");
  const tokenHash = createHash("sha256").update(rawToken).digest("hex");
  const expiresAt = new Date(Date.now() + INVITATION_LIFETIME_MS);

  let target: {
    contactEmail: string;
    organizationName: string;
    applicationNumber: string;
  } | null = null;

  try {
    target = await prisma.$transaction(async (tx) => {
      const application = await tx.organizationApplication.findUnique({
        where: { id: applicationId },
        select: {
          status: true,
          organizationId: true,
          organizationName: true,
          contactEmail: true,
          applicationNumber: true,
        },
      });

      if (
        !application ||
        application.status !== "APPROVED" ||
        !application.organizationId
      ) {
        throw new Error("APPROVED_ORGANIZATION_NOT_FOUND");
      }

      const user = await tx.user.findFirst({
        where: {
          organizationId: application.organizationId,
          role: "ORGANIZATION_ADMINISTRATOR",
          status: "INACTIVE",
          deletedAt: null,
        },
        select: {
          id: true,
          email: true,
          pendingEmail: true,
          passwordHash: true,
        },
      });

      if (!user) {
        throw new Error("INACTIVE_ADMINISTRATOR_NOT_FOUND");
      }

      if (user.passwordHash || user.email || user.pendingEmail) {
        throw new Error("ADMINISTRATOR_SETUP_ALREADY_STARTED");
      }

      await tx.organizationInvitation.updateMany({
        where: {
          userId: user.id,
          consumedAt: null,
          revokedAt: null,
        },
        data: {
          revokedAt: new Date(),
        },
      });

      await tx.organizationInvitation.create({
        data: {
          userId: user.id,
          createdById: administratorId,
          tokenHash,
          expiresAt,
        },
      });

      await createPendingRoleAssignment(tx, {
        organizationId: application.organizationId,
        userId: user.id,
        roleSlug: "org-admin",
        departmentId: null,
        assignedById: administratorId,
      });

      return {
        contactEmail: application.contactEmail,
        organizationName: application.organizationName,
        applicationNumber: application.applicationNumber,
      };
    });
  } catch (error) {
    if (error instanceof Error) {
      if (error.message === "APPROVED_ORGANIZATION_NOT_FOUND") {
        return {
          success: false,
          message: "No approved organization is linked to this application.",
        };
      }
      if (error.message === "INACTIVE_ADMINISTRATOR_NOT_FOUND") {
        return {
          success: false,
          message:
            "No inactive organization administrator was found for this organization.",
        };
      }
      if (error.message === "ADMINISTRATOR_SETUP_ALREADY_STARTED") {
        return {
          success: false,
          message:
            "The administrator's setup has already started. Do not issue a setup invitation through this action.",
        };
      }
    }

    console.error("Reissue administrator invitation failed:", error);
    return {
      success: false,
      message:
        "Unable to create a replacement invitation. Check the server logs for details.",
    };
  }

  const emailSent = await runEmailSafely(
    "Replacement administrator invitation email failed",
    async () => {
      await email.sendApprovedEmail({
        to: target.contactEmail,
        organizationName: target.organizationName,
        invitationUrl: email.buildAppUrl(`/setup-password?token=${rawToken}`),
        applicationNumber: target.applicationNumber,
        trackingUrl: email.buildAppUrl("/track-application"),
      });
    },
  );

  if (emailSent) {
    return {
      success: true,
      emailSent: true,
      message:
        "A replacement administrator invitation email has been sent. The previous unused invitation has been revoked.",
    };
  }

  return {
    success: true,
    emailSent: false,
    message:
      "The replacement invitation was created, but its email could not be sent. Check your email configuration.",
    invitationPath:
      process.env.NODE_ENV === "development"
        ? `/setup-password?token=${rawToken}`
        : undefined,
  };
}

export async function remindAdministratorInvitationCore(
  params: { applicationId: string },
  deps: { prisma: PrismaClient; email: ApplicationReviewEmailAdapters },
): Promise<ReviewActionResult> {
  const { applicationId } = params;
  const { prisma, email } = deps;

  const application = await prisma.organizationApplication.findUnique({
    where: { id: applicationId },
    select: {
      status: true,
      organizationId: true,
      organizationName: true,
      contactEmail: true,
      applicationNumber: true,
    },
  });

  if (
    !application ||
    application.status !== "APPROVED" ||
    !application.organizationId
  ) {
    return {
      success: false,
      message: "No approved organization is linked to this application.",
    };
  }

  const pendingInvite = await prisma.organizationInvitation.findFirst({
    where: {
      consumedAt: null,
      revokedAt: null,
      expiresAt: { gt: new Date() },
      user: {
        organizationId: application.organizationId,
        role: "ORGANIZATION_ADMINISTRATOR",
        status: "INACTIVE",
        deletedAt: null,
        passwordHash: null,
        email: null,
        pendingEmail: null,
      },
    },
    select: { id: true },
  });

  if (!pendingInvite) {
    return {
      success: false,
      message:
        "No active unused invitation exists for this application. Generate a replacement invitation instead.",
    };
  }

  const emailSent = await runEmailSafely(
    "Administrator invitation reminder email failed",
    async () => {
      await email.sendInvitationReminderEmail({
        to: application.contactEmail,
        organizationName: application.organizationName,
        applicationNumber: application.applicationNumber,
        trackingUrl: email.buildAppUrl("/track-application"),
      });
    },
  );

  if (!emailSent) {
    return {
      success: false,
      emailSent: false,
      message: "Unable to send invitation reminder email right now.",
    };
  }

  return {
    success: true,
    emailSent: true,
    message:
      "An administrator setup reminder email has been sent to the applicant contact email.",
  };
}
