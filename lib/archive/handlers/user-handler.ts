import type { Prisma, RoleAssignmentStatus } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import {
  acquireOrganizationRbacLock,
  assertOrganizationContinuityAfterMutation,
  BUILT_IN_ROLES,
} from "@/lib/rbac";
import { recordArchiveAuditEvent } from "../audit";
import type {
  ArchiveActor,
  ArchiveEntityHandler,
  ArchiveRecordItem,
} from "../types";
import { ArchiveError } from "../types";

function formatPersonName(person: {
  firstName: string | null;
  middleName?: string | null;
  lastName: string | null;
  email: string | null;
  pendingEmail?: string | null;
}): string {
  const fullName = [person.firstName, person.middleName, person.lastName]
    .filter(Boolean)
    .join(" ")
    .trim();
  return fullName || person.email || person.pendingEmail || "Unnamed User";
}

function formatLegacyRoleLabel(role: string): string {
  switch (role) {
    case "ORGANIZATION_ADMINISTRATOR":
      return "Organization Administrator";
    case "VICE_ORGANIZATION_ADMINISTRATOR":
      return "Vice Organization Administrator";
    case "TRANSPORT_MANAGER":
      return "Transport Manager";
    case "VICE_TRANSPORT_MANAGER":
      return "Vice Transport Manager";
    case "DEPARTMENT_USER":
      return "Department User";
    case "DRIVER":
      return "Driver";
    default:
      return role;
  }
}

function summarizeBlockingUserDependencies(deps: {
  submittedRequests: number;
  requestedWorkflowInstances: number;
  startedWorkflowCycles: number;
  approvalDecisions: number;
  publishedWorkflowVersions: number;
  immutableStageApprovers: number;
  changedTripStatuses: number;
  uploadedTripEvidence: number;
  createdInvitations: number;
  createdDepartmentRegistrationLinks: number;
  activeDriverTrips: number;
}): string[] {
  const blockers: string[] = [];
  if (deps.submittedRequests > 0) {
    blockers.push(`${deps.submittedRequests} transportation request(s)`);
  }
  if (deps.requestedWorkflowInstances > 0) {
    blockers.push(`${deps.requestedWorkflowInstances} workflow instance(s)`);
  }
  if (deps.startedWorkflowCycles > 0) {
    blockers.push(`${deps.startedWorkflowCycles} workflow cycle(s)`);
  }
  if (deps.approvalDecisions > 0) {
    blockers.push(`${deps.approvalDecisions} approval decision(s)`);
  }
  if (deps.publishedWorkflowVersions > 0) {
    blockers.push(`${deps.publishedWorkflowVersions} workflow version publication(s)`);
  }
  if (deps.immutableStageApprovers > 0) {
    blockers.push(`${deps.immutableStageApprovers} published/archived workflow stage approver rule(s)`);
  }
  if (deps.changedTripStatuses > 0) {
    blockers.push(`${deps.changedTripStatuses} trip status history entry(s)`);
  }
  if (deps.uploadedTripEvidence > 0) {
    blockers.push(`${deps.uploadedTripEvidence} trip evidence upload(s)`);
  }
  if (deps.createdInvitations > 0) {
    blockers.push(`${deps.createdInvitations} issued user invitation(s)`);
  }
  if (deps.createdDepartmentRegistrationLinks > 0) {
    blockers.push(`${deps.createdDepartmentRegistrationLinks} department registration link(s)`);
  }
  if (deps.activeDriverTrips > 0) {
    blockers.push(`${deps.activeDriverTrips} active driver trip(s)`);
  }
  return blockers;
}

export const userArchiveHandler: ArchiveEntityHandler = {
  definition: {
    category: "USER",
    label: "User",
    pluralLabel: "Users",
    description:
      "Soft-deleted organization accounts across built-in, custom, mixed, and pending roles.",
  },

  async listArchived(organizationId: string): Promise<ArchiveRecordItem[]> {
    const users = await prisma.user.findMany({
      where: {
        organizationId,
        deletedAt: { not: null },
        role: { not: "SYSTEM_ADMINISTRATOR" },
      },
      orderBy: { deletedAt: "desc" },
      select: {
        id: true,
        firstName: true,
        middleName: true,
        lastName: true,
        email: true,
        pendingEmail: true,
        role: true,
        status: true,
        departmentId: true,
        deletedAt: true,
        deletedById: true,
        department: {
          select: {
            id: true,
            name: true,
            status: true,
            deletedAt: true,
          },
        },
        deletedBy: {
          select: {
            id: true,
            firstName: true,
            middleName: true,
            lastName: true,
            email: true,
          },
        },
        driver: {
          select: {
            id: true,
            _count: {
              select: {
                trips: {
                  where: {
                    deletedAt: null,
                    status: { in: ["SCHEDULED", "IN_PROGRESS"] },
                  },
                },
              },
            },
          },
        },
        roleAssignments: {
          where: {
            status: { not: "REVOKED" },
          },
          select: {
            role: { select: { name: true } },
          },
        },
        _count: {
          select: {
            submittedRequests: true,
            requestedWorkflowInstances: true,
            startedWorkflowCycles: true,
            approvalDecisions: true,
            publishedWorkflowVersions: true,
            changedTripStatuses: true,
            uploadedTripEvidence: true,
            createdInvitations: true,
            createdDepartmentRegistrationLinks: true,
            stageApproverAssignments: {
              where: {
                stage: {
                  version: {
                    status: { not: "DRAFT" },
                  },
                },
              },
            },
          },
        },
      },
    });

    if (users.length === 0) {
      return [];
    }

    const activeUsers = await prisma.user.findMany({
      where: {
        deletedAt: null,
      },
      select: {
        id: true,
        email: true,
        pendingEmail: true,
      },
    });

    const takenEmails = new Map<string, string>();
    for (const u of activeUsers) {
      if (u.email) takenEmails.set(u.email.toLowerCase(), u.id);
      if (u.pendingEmail) takenEmails.set(u.pendingEmail.toLowerCase(), u.id);
    }

    return users.map((u) => {
      const displayName = formatPersonName(u);
      const emailDisplay = u.email ?? u.pendingEmail ?? "No email";
      const roleNames = Array.from(
        new Set(u.roleAssignments.map((a) => a.role.name)),
      );
      const roleSummary =
        roleNames.length > 0
          ? roleNames.join(", ")
          : formatLegacyRoleLabel(u.role);

      let restoreBlockedReason: string | null = null;
      const emailKey = u.email?.toLowerCase();
      const pendingKey = u.pendingEmail?.toLowerCase();
      if (emailKey && takenEmails.has(emailKey) && takenEmails.get(emailKey) !== u.id) {
        restoreBlockedReason = "Email address is currently used by another account.";
      } else if (
        pendingKey &&
        takenEmails.has(pendingKey) &&
        takenEmails.get(pendingKey) !== u.id
      ) {
        restoreBlockedReason =
          "Pending email address is currently used by another account.";
      } else if (
        u.role === "DEPARTMENT_USER" &&
        (!u.department ||
          u.department.deletedAt !== null ||
          u.department.status !== "ACTIVE")
      ) {
        restoreBlockedReason =
          "Assigned department must be active (not archived or inactive) before restoring.";
      }

      const blockers = summarizeBlockingUserDependencies({
        submittedRequests: u._count.submittedRequests,
        requestedWorkflowInstances: u._count.requestedWorkflowInstances,
        startedWorkflowCycles: u._count.startedWorkflowCycles,
        approvalDecisions: u._count.approvalDecisions,
        publishedWorkflowVersions: u._count.publishedWorkflowVersions,
        immutableStageApprovers: u._count.stageApproverAssignments,
        changedTripStatuses: u._count.changedTripStatuses,
        uploadedTripEvidence: u._count.uploadedTripEvidence,
        createdInvitations: u._count.createdInvitations,
        createdDepartmentRegistrationLinks:
          u._count.createdDepartmentRegistrationLinks,
        activeDriverTrips: u.driver?._count.trips ?? 0,
      });

      const hardDeleteBlockedReason =
        blockers.length > 0
          ? `Blocked by operational/audit history: ${blockers.join(", ")}.`
          : null;

      return {
        id: u.id,
        category: "USER",
        categoryLabel: "User",
        displayName,
        identifyingInfo: `${emailDisplay} • ${roleSummary}`,
        secondaryInfo: `Status: ${u.status}${u.department ? ` • Dept: ${u.department.name}` : ""}`,
        deletedAt: u.deletedAt!,
        deletedById: u.deletedById,
        deletedByName: u.deletedBy
          ? formatPersonName(u.deletedBy)
          : "System / Removed Actor",
        canRestore: restoreBlockedReason === null,
        canHardDelete: hardDeleteBlockedReason === null,
        restoreBlockedReason,
        hardDeleteBlockedReason,
      };
    });
  },

  async softDelete(
    tx: Prisma.TransactionClient,
    actor: ArchiveActor,
    entityId: string,
    reason?: string | null,
  ) {
    const user = await tx.user.findFirst({
      where: {
        id: entityId,
      },
      select: {
        id: true,
        organizationId: true,
        departmentId: true,
        firstName: true,
        middleName: true,
        lastName: true,
        email: true,
        pendingEmail: true,
        role: true,
        status: true,
        deletedAt: true,
        driver: {
          select: {
            id: true,
            _count: {
              select: {
                trips: {
                  where: {
                    deletedAt: null,
                    status: { in: ["SCHEDULED", "IN_PROGRESS"] },
                  },
                },
              },
            },
          },
        },
        roleAssignments: {
          where: {
            status: { in: ["ACTIVE", "PENDING_VERIFICATION"] },
          },
          select: {
            id: true,
            status: true,
          },
        },
      },
    });

    if (!user) {
      throw new ArchiveError("NOT_FOUND", "User account was not found.");
    }

    if (user.role === "SYSTEM_ADMINISTRATOR") {
      throw new ArchiveError(
        "PROTECTED_ENTITY",
        "Platform System Administrator accounts cannot be archived or deleted by organization administrators.",
      );
    }

    if (user.organizationId !== actor.organizationId) {
      throw new ArchiveError(
        "NOT_FOUND",
        "User account was not found in your organization.",
      );
    }

    if (user.id === actor.userId) {
      throw new ArchiveError(
        "PROTECTED_ENTITY",
        "You cannot archive your own active administrator account.",
      );
    }

    if (user.deletedAt !== null) {
      throw new ArchiveError(
        "ALREADY_ARCHIVED",
        "This user account is already in the Archive.",
      );
    }

    if (user.driver && user.driver._count.trips > 0) {
      throw new ArchiveError(
        "DEPENDENCY_BLOCKED",
        "Cannot archive a driver who still has scheduled or in-progress trips. Complete or reassign active trips first.",
      );
    }

    // Prevent leaving the organization with zero active Organization Administrators.
    if (user.role === "ORGANIZATION_ADMINISTRATOR" && user.status === "ACTIVE") {
      const remainingAdmins = await tx.user.count({
        where: {
          organizationId: actor.organizationId,
          id: { not: user.id },
          role: "ORGANIZATION_ADMINISTRATOR",
          status: "ACTIVE",
          deletedAt: null,
        },
      });
      if (remainingAdmins === 0) {
        throw new ArchiveError(
          "PROTECTED_ENTITY",
          "Cannot archive the only remaining active Organization Administrator.",
        );
      }
    }

    const now = new Date();
    const updated = await tx.user.updateMany({
      where: {
        id: user.id,
        organizationId: actor.organizationId,
        deletedAt: null,
        role: { not: "SYSTEM_ADMINISTRATOR" },
      },
      data: {
        deletedAt: now,
        deletedById: actor.userId,
      },
    });

    if (updated.count !== 1) {
      throw new ArchiveError(
        "ALREADY_ARCHIVED",
        "This user account was already archived concurrently.",
      );
    }

    // Revoke pending invitations & invalidate unused verification / reset tokens immediately.
    await Promise.all([
      tx.organizationInvitation.updateMany({
        where: {
          userId: user.id,
          consumedAt: null,
          revokedAt: null,
        },
        data: { revokedAt: now },
      }),
      tx.emailVerificationToken.updateMany({
        where: {
          userId: user.id,
          consumedAt: null,
        },
        data: { consumedAt: now },
      }),
      tx.passwordResetToken.updateMany({
        where: {
          userId: user.id,
          usedAt: null,
        },
        data: { usedAt: now },
      }),
    ]);

    // Disable active role assignments cleanly while preserving revoked/inactive distinctions.
    const activeAssignmentIds = user.roleAssignments
      .filter((a) => a.status === "ACTIVE")
      .map((a) => a.id);
    const pendingAssignmentIds = user.roleAssignments
      .filter((a) => a.status === "PENDING_VERIFICATION")
      .map((a) => a.id);

    if (activeAssignmentIds.length > 0 || pendingAssignmentIds.length > 0) {
      if (activeAssignmentIds.length > 0) {
        await acquireOrganizationRbacLock(tx, actor.organizationId);
      }
      await tx.userRoleAssignment.updateMany({
        where: {
          organizationId: actor.organizationId,
          userId: user.id,
          id: { in: [...activeAssignmentIds, ...pendingAssignmentIds] },
          status: { in: ["ACTIVE", "PENDING_VERIFICATION"] },
        },
        data: {
          status: "INACTIVE",
        },
      });
      if (activeAssignmentIds.length > 0) {
        await assertOrganizationContinuityAfterMutation(
          tx,
          actor.organizationId,
        );
      }
    }

    const entityLabel = formatPersonName(user);
    await recordArchiveAuditEvent(tx, {
      organizationId: actor.organizationId,
      entityType: "USER",
      entityId: user.id,
      action: "SOFT_DELETE",
      actorId: actor.userId,
      actorLabel: actor.userName,
      entityLabel,
      reason,
      metadata: {
        priorStatus: user.status,
        deactivatedActiveAssignmentIds: activeAssignmentIds,
        deactivatedPendingAssignmentIds: pendingAssignmentIds,
      },
    });

    return {
      category: "USER",
      entityId: user.id,
      action: "SOFT_DELETE",
      message: `User "${entityLabel}" has been moved to the Archive.`,
    };
  },

  async restore(
    tx: Prisma.TransactionClient,
    actor: ArchiveActor,
    entityId: string,
    reason?: string | null,
  ) {
    const user = await tx.user.findFirst({
      where: {
        id: entityId,
        organizationId: actor.organizationId,
        role: { not: "SYSTEM_ADMINISTRATOR" },
      },
      select: {
        id: true,
        firstName: true,
        middleName: true,
        lastName: true,
        email: true,
        pendingEmail: true,
        passwordHash: true,
        role: true,
        status: true,
        departmentId: true,
        deletedAt: true,
        department: {
          select: {
            id: true,
            status: true,
            deletedAt: true,
          },
        },
        driver: {
          select: {
            id: true,
            status: true,
            deletedAt: true,
          },
        },
      },
    });

    if (!user) {
      throw new ArchiveError("NOT_FOUND", "Archived user account was not found.");
    }

    if (user.deletedAt === null) {
      throw new ArchiveError(
        "NOT_ARCHIVED",
        "This user account is not archived.",
      );
    }

    // Check email / pendingEmail conflicts against all other accounts.
    const emailsToCheck = [user.email, user.pendingEmail]
      .filter((e): e is string => Boolean(e && e.trim()))
      .map((e) => e.trim().toLowerCase());

    if (emailsToCheck.length > 0) {
      const conflict = await tx.user.findFirst({
        where: {
          id: { not: user.id },
          OR: emailsToCheck.flatMap((e) => [
            { email: { equals: e, mode: "insensitive" as const } },
            { pendingEmail: { equals: e, mode: "insensitive" as const } },
          ]),
        },
        select: { id: true },
      });

      if (conflict) {
        throw new ArchiveError(
          "CONFLICT",
          "Cannot restore user because their email address is currently in use by another account.",
        );
      }
    }

    if (user.role === "DEPARTMENT_USER") {
      if (
        !user.department ||
        user.department.deletedAt !== null ||
        user.department.status !== "ACTIVE"
      ) {
        throw new ArchiveError(
          "DEPENDENCY_BLOCKED",
          "Cannot restore this Department User until their assigned department is restored and active.",
        );
      }
    }

    const restored = await tx.user.updateMany({
      where: {
        id: user.id,
        organizationId: actor.organizationId,
        deletedAt: { not: null },
      },
      data: {
        deletedAt: null,
        deletedById: null,
      },
    });

    if (restored.count !== 1) {
      throw new ArchiveError(
        "NOT_ARCHIVED",
        "This user account was already restored or deleted concurrently.",
      );
    }

    // Read the most recent SOFT_DELETE audit record to restore ONLY eligible assignments
    // without touching revoked assignments, inactive/deleted roles, or inactive/deleted departments,
    // and never activating assignments for SUSPENDED users or restoring expired invitations.
    const lastArchiveEvent = await tx.archiveAuditEvent.findFirst({
      where: {
        organizationId: actor.organizationId,
        entityType: "USER",
        entityId: user.id,
        action: "SOFT_DELETE",
      },
      orderBy: { createdAt: "desc" },
      select: { metadata: true },
    });

    const meta = (lastArchiveEvent?.metadata ?? {}) as {
      deactivatedActiveAssignmentIds?: unknown;
    };
    const priorActiveIds = Array.isArray(meta.deactivatedActiveAssignmentIds)
      ? meta.deactivatedActiveAssignmentIds.filter(
          (id): id is string => typeof id === "string",
        )
      : [];

    if (user.status === "ACTIVE" && priorActiveIds.length > 0) {
      const candidateAssignments = await tx.userRoleAssignment.findMany({
        where: {
          organizationId: actor.organizationId,
          userId: user.id,
          id: { in: priorActiveIds },
          status: "INACTIVE",
        },
        select: {
          id: true,
          departmentId: true,
          role: {
            select: {
              slug: true,
              status: true,
              deletedAt: true,
            },
          },
          department: {
            select: {
              status: true,
              deletedAt: true,
            },
          },
        },
      });

      const eligibleIdsToRestore: string[] = [];
      for (const a of candidateAssignments) {
        if (a.role.status !== "ACTIVE" || a.role.deletedAt !== null) {
          continue;
        }
        if (a.departmentId !== null) {
          if (
            !a.department ||
            a.department.status !== "ACTIVE" ||
            a.department.deletedAt !== null
          ) {
            continue;
          }
        }
        if (a.role.slug === BUILT_IN_ROLES.DRIVER) {
          if (
            !user.driver ||
            user.driver.status !== "ACTIVE" ||
            user.driver.deletedAt !== null
          ) {
            continue;
          }
        }
        eligibleIdsToRestore.push(a.id);
      }

      if (eligibleIdsToRestore.length > 0) {
        await tx.userRoleAssignment.updateMany({
          where: {
            organizationId: actor.organizationId,
            userId: user.id,
            id: { in: eligibleIdsToRestore },
            status: "INACTIVE",
          },
          data: {
            status: "ACTIVE",
          },
        });
      }
    }

    const entityLabel = formatPersonName(user);
    await recordArchiveAuditEvent(tx, {
      organizationId: actor.organizationId,
      entityType: "USER",
      entityId: user.id,
      action: "RESTORE",
      actorId: actor.userId,
      actorLabel: actor.userName,
      entityLabel,
      reason,
      metadata: {
        restoredStatus: user.status,
      },
    });

    const statusNote =
      user.status === "SUSPENDED"
        ? " (account remains SUSPENDED until explicitly reactivated)"
        : user.status === "INACTIVE"
          ? " (account remains INACTIVE; issue a fresh invitation if setup was incomplete)"
          : "";

    return {
      category: "USER",
      entityId: user.id,
      action: "RESTORE",
      message: `User "${entityLabel}" has been restored${statusNote}.`,
    };
  },

  async hardDelete(
    tx: Prisma.TransactionClient,
    actor: ArchiveActor,
    entityId: string,
    reason?: string | null,
  ) {
    const user = await tx.user.findFirst({
      where: {
        id: entityId,
        organizationId: actor.organizationId,
      },
      select: {
        id: true,
        role: true,
        deletedAt: true,
        driver: {
          select: {
            id: true,
            _count: {
              select: {
                trips: true,
                interruptionReports: true,
                completionReports: true,
                completionReportRevisions: true,
                alerts: true,
              },
            },
          },
        },
        _count: {
          select: {
            submittedRequests: true,
            requestedWorkflowInstances: true,
            startedWorkflowCycles: true,
            approvalDecisions: true,
            publishedWorkflowVersions: true,
            changedTripStatuses: true,
            uploadedTripEvidence: true,
            createdInvitations: true,
            createdDepartmentRegistrationLinks: true,
            stageApproverAssignments: {
              where: {
                stage: {
                  version: {
                    status: { not: "DRAFT" },
                  },
                },
              },
            },
          },
        },
      },
    });

    if (!user) {
      throw new ArchiveError("NOT_FOUND", "Archived user account was not found.");
    }

    if (user.role === "SYSTEM_ADMINISTRATOR") {
      throw new ArchiveError(
        "PROTECTED_ENTITY",
        "Platform System Administrator accounts cannot be deleted.",
      );
    }

    if (user.id === actor.userId) {
      throw new ArchiveError(
        "PROTECTED_ENTITY",
        "You cannot permanently delete your own account.",
      );
    }

    if (user.deletedAt === null) {
      throw new ArchiveError(
        "NOT_ARCHIVED",
        "Users must be moved to the Archive before permanent deletion.",
      );
    }

    let activeDriverTrips = 0;
    if (user.driver) {
      activeDriverTrips = await tx.trip.count({
        where: {
          organizationId: actor.organizationId,
          driverId: user.driver.id,
          deletedAt: null,
          status: { in: ["SCHEDULED", "IN_PROGRESS"] },
        },
      });
    }

    const blockers = summarizeBlockingUserDependencies({
      submittedRequests: user._count.submittedRequests,
      requestedWorkflowInstances: user._count.requestedWorkflowInstances,
      startedWorkflowCycles: user._count.startedWorkflowCycles,
      approvalDecisions: user._count.approvalDecisions,
      publishedWorkflowVersions: user._count.publishedWorkflowVersions,
      immutableStageApprovers: user._count.stageApproverAssignments,
      changedTripStatuses: user._count.changedTripStatuses,
      uploadedTripEvidence: user._count.uploadedTripEvidence,
      createdInvitations: user._count.createdInvitations,
      createdDepartmentRegistrationLinks:
        user._count.createdDepartmentRegistrationLinks,
      activeDriverTrips,
    });

    if (blockers.length > 0) {
      throw new ArchiveError(
        "DEPENDENCY_BLOCKED",
        `Permanent deletion blocked to preserve business and audit history: ${blockers.join(", ")}. Keep the account archived instead.`,
        blockers,
      );
    }

    const orgId = actor.organizationId;

    // 1. Preserve non-personal operational & audit records by clearing nullable actor FKs.
    await Promise.all([
      tx.organizationApplication.updateMany({
        where: { reviewedById: user.id },
        data: { reviewedById: null },
      }),
      tx.departmentUserApplication.updateMany({
        where: { organizationId: orgId, reviewedById: user.id },
        data: { reviewedById: null },
      }),
      tx.departmentUserApplication.updateMany({
        where: { organizationId: orgId, createdUserId: user.id },
        data: { createdUserId: null },
      }),
      tx.geofence.updateMany({
        where: { organizationId: orgId, createdById: user.id },
        data: { createdById: null },
      }),
      tx.organizationRole.updateMany({
        where: {
          organizationId: orgId,
          createdById: user.id,
          roleType: "CUSTOM",
        },
        data: { createdById: null },
      }),
      tx.userRoleAssignment.updateMany({
        where: { organizationId: orgId, assignedById: user.id },
        data: { assignedById: null },
      }),
      tx.userRoleAssignment.updateMany({
        where: { organizationId: orgId, revokedById: user.id },
        data: { revokedById: null },
      }),
      tx.transportationRequest.updateMany({
        where: { organizationId: orgId, reviewedById: user.id },
        data: { reviewedById: null },
      }),
      tx.tripInterruptionReport.updateMany({
        where: { organizationId: orgId, reviewedById: user.id },
        data: { reviewedById: null },
      }),
      tx.tripCompletionReport.updateMany({
        where: { organizationId: orgId, reviewedById: user.id },
        data: { reviewedById: null },
      }),
      tx.approvalWorkflow.updateMany({
        where: { organizationId: orgId, createdById: user.id },
        data: { createdById: null },
      }),
      tx.approvalWorkflowInstance.updateMany({
        where: { organizationId: orgId, cancelledById: user.id },
        data: { cancelledById: null },
      }),
      tx.approvalWorkflowEvent.updateMany({
        where: { organizationId: orgId, actorId: user.id },
        data: { actorId: null },
      }),
    ]);

    // 2. Preserve historical Driver record & its trips/reports by unlinking userId,
    // or remove completely unused draft Driver profile created with zero history.
    if (user.driver) {
      const hasDriverHistory =
        user.driver._count.trips > 0 ||
        user.driver._count.interruptionReports > 0 ||
        user.driver._count.completionReports > 0 ||
        user.driver._count.completionReportRevisions > 0 ||
        user.driver._count.alerts > 0;

      if (hasDriverHistory) {
        await tx.driver.updateMany({
          where: { id: user.driver.id, organizationId: orgId },
          data: { userId: null },
        });
      } else {
        await tx.driver.deleteMany({
          where: { id: user.driver.id, organizationId: orgId },
        });
      }
    }

    // 3. Remove user-owned credentials, invitations, verification tokens, and role assignments.
    await Promise.all([
      tx.emailVerificationToken.deleteMany({ where: { userId: user.id } }),
      tx.passwordResetToken.deleteMany({ where: { userId: user.id } }),
      tx.organizationInvitation.deleteMany({ where: { userId: user.id } }),
      tx.userRoleAssignment.deleteMany({
        where: { organizationId: orgId, userId: user.id },
      }),
      tx.approvalStageApprover.deleteMany({
        where: {
          organizationId: orgId,
          userId: user.id,
          stage: { version: { status: "DRAFT" } },
        },
      }),
    ]);

    const redactedLabel = `Archived User (${user.id.slice(0, 8)} • PII Redacted)`;

    // 4. Redact prior archive audit labels referencing this user's PII before physical deletion.
    await Promise.all([
      tx.archiveAuditEvent.updateMany({
        where: {
          organizationId: orgId,
          entityType: "USER",
          entityId: user.id,
        },
        data: {
          entityLabel: redactedLabel,
        },
      }),
      tx.archiveAuditEvent.updateMany({
        where: {
          organizationId: orgId,
          actorId: user.id,
        },
        data: {
          actorLabel: "Removed Administrator",
        },
      }),
    ]);

    // 5. Physically remove the User record conditionally on archived state.
    const deleted = await tx.user.deleteMany({
      where: {
        id: user.id,
        organizationId: orgId,
        deletedAt: { not: null },
        role: { not: "SYSTEM_ADMINISTRATOR" },
      },
    });

    if (deleted.count !== 1) {
      throw new ArchiveError(
        "NOT_ARCHIVED",
        "User record could not be permanently deleted because it was modified concurrently.",
      );
    }

    // 6. Record permanent deletion event without retaining user PII.
    await recordArchiveAuditEvent(tx, {
      organizationId: orgId,
      entityType: "USER",
      entityId: user.id,
      action: "HARD_DELETE",
      actorId: actor.userId,
      actorLabel: actor.userName,
      entityLabel: redactedLabel,
      reason,
      metadata: {
        piiRedacted: true,
        priorLegacyRole: user.role as string,
      },
    });

    return {
      category: "USER",
      entityId: user.id,
      action: "HARD_DELETE",
      message:
        "User account and associated personal credentials have been permanently deleted.",
    };
  },
};

export type UserAssignmentStatusSnapshot = RoleAssignmentStatus;
