import { RoleStatus, type Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { recordArchiveAuditEvent } from "../audit";
import type {
  ArchiveActor,
  ArchiveEntityHandler,
  ArchiveRecordItem,
} from "../types";
import { ArchiveError } from "../types";

function formatActorName(
  user: {
    firstName: string | null;
    middleName: string | null;
    lastName: string | null;
    email: string | null;
  } | null,
): string {
  if (!user) return "System / Removed Actor";
  return (
    [user.firstName, user.middleName, user.lastName]
      .filter(Boolean)
      .join(" ")
      .trim() ||
    user.email ||
    "Administrator"
  );
}

export const customRoleArchiveHandler: ArchiveEntityHandler = {
  definition: {
    category: "CUSTOM_ROLE",
    label: "Custom Role",
    pluralLabel: "Custom Roles",
    description:
      "Soft-deleted custom organization roles. Built-in protected roles can never be archived or deleted.",
  },

  async listArchived(organizationId: string): Promise<ArchiveRecordItem[]> {
    const roles = await prisma.organizationRole.findMany({
      where: {
        organizationId,
        roleType: "CUSTOM",
        isSystemRole: false,
        deletedAt: { not: null },
      },
      orderBy: { deletedAt: "desc" },
      select: {
        id: true,
        name: true,
        slug: true,
        description: true,
        scopeAllowed: true,
        deletedAt: true,
        deletedById: true,
        deletedBy: {
          select: {
            id: true,
            firstName: true,
            middleName: true,
            lastName: true,
            email: true,
          },
        },
        _count: {
          select: {
            rolePermissions: true,
            userAssignments: true,
            stageApproverAssignments: true,
            workflowInitiatingRoles: true,
            initiatedWorkflowInstances: true,
            matchedApprovalDecisions: true,
          },
        },
      },
    });

    if (roles.length === 0) {
      return [];
    }

    const activeRoles = await prisma.organizationRole.findMany({
      where: {
        organizationId,
        deletedAt: null,
      },
      select: {
        name: true,
        slug: true,
      },
    });

    const activeNames = new Set(activeRoles.map((r) => r.name.trim().toLowerCase()));
    const activeSlugs = new Set(activeRoles.map((r) => r.slug.trim().toLowerCase()));

    return roles.map((r) => {
      let restoreBlockedReason: string | null = null;
      if (activeNames.has(r.name.trim().toLowerCase())) {
        restoreBlockedReason = `An active role named "${r.name}" already exists.`;
      } else if (activeSlugs.has(r.slug.trim().toLowerCase())) {
        restoreBlockedReason = `An active role with slug "${r.slug}" already exists.`;
      }

      const blockers: string[] = [];
      if (r._count.userAssignments > 0) {
        blockers.push(
          `${r._count.userAssignments} historical/existing role assignment(s)`,
        );
      }
      if (r._count.stageApproverAssignments > 0) {
        blockers.push(
          `${r._count.stageApproverAssignments} workflow stage approver reference(s)`,
        );
      }
      if (r._count.workflowInitiatingRoles > 0) {
        blockers.push(
          `${r._count.workflowInitiatingRoles} workflow initiating role reference(s)`,
        );
      }
      if (r._count.initiatedWorkflowInstances > 0) {
        blockers.push(
          `${r._count.initiatedWorkflowInstances} workflow instance initiation record(s)`,
        );
      }
      if (r._count.matchedApprovalDecisions > 0) {
        blockers.push(
          `${r._count.matchedApprovalDecisions} approval decision attribution(s)`,
        );
      }

      const hardDeleteBlockedReason =
        blockers.length > 0
          ? `Blocked to protect authorization history: ${blockers.join(", ")}.`
          : null;

      return {
        id: r.id,
        category: "CUSTOM_ROLE",
        categoryLabel: "Custom Role",
        displayName: r.name,
        identifyingInfo: `Slug: ${r.slug} • Scope: ${r.scopeAllowed}`,
        secondaryInfo: `${r._count.rolePermissions} permission(s) • ${r._count.userAssignments} assignment record(s)`,
        deletedAt: r.deletedAt!,
        deletedById: r.deletedById,
        deletedByName: formatActorName(r.deletedBy),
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
    const role = await tx.organizationRole.findFirst({
      where: {
        id: entityId,
        organizationId: actor.organizationId,
      },
      select: {
        id: true,
        name: true,
        roleType: true,
        isSystemRole: true,
        deletedAt: true,
        userAssignments: {
          where: {
            status: { in: ["ACTIVE", "PENDING_VERIFICATION"] },
            user: {
              deletedAt: null,
            },
          },
          select: {
            id: true,
            user: {
              select: {
                firstName: true,
                lastName: true,
                email: true,
                pendingEmail: true,
              },
            },
          },
        },
        stageApproverAssignments: {
          where: {
            stage: {
              deletedAt: null,
              version: {
                status: { in: ["DRAFT", "PUBLISHED"] },
                workflow: {
                  deletedAt: null,
                },
              },
            },
          },
          select: { id: true },
        },
        workflowInitiatingRoles: {
          where: {
            version: {
              status: { in: ["DRAFT", "PUBLISHED"] },
              workflow: {
                deletedAt: null,
              },
            },
          },
          select: { id: true },
        },
      },
    });

    if (!role) {
      throw new ArchiveError("NOT_FOUND", "Role was not found.");
    }

    if (role.roleType === "BUILT_IN" || role.isSystemRole) {
      throw new ArchiveError(
        "PROTECTED_ENTITY",
        "Built-in roles are protected system roles and cannot be archived or deleted.",
      );
    }

    if (role.deletedAt !== null) {
      throw new ArchiveError(
        "ALREADY_ARCHIVED",
        "This custom role is already in the Archive.",
      );
    }

    if (role.userAssignments.length > 0) {
      const affectedUsers = role.userAssignments.map((a) => {
        const name = [a.user.firstName, a.user.lastName]
          .filter(Boolean)
          .join(" ")
          .trim();
        const contact = a.user.email ?? a.user.pendingEmail ?? "No email";
        return name ? `${name} (${contact})` : contact;
      });
      const preview = affectedUsers.slice(0, 5).join(", ");
      const remainder =
        affectedUsers.length > 5 ? ` and ${affectedUsers.length - 5} more` : "";

      throw new ArchiveError(
        "DEPENDENCY_BLOCKED",
        `Cannot archive role "${role.name}" while ${affectedUsers.length} user(s) still hold active or pending assignments (${preview}${remainder}). Revoke or reassign those users first.`,
        affectedUsers,
      );
    }

    if (role.stageApproverAssignments.length > 0) {
      throw new ArchiveError(
        "DEPENDENCY_BLOCKED",
        `Cannot archive role "${role.name}" while it is configured as an approver in ${role.stageApproverAssignments.length} active or draft approval workflow stage(s). Remove it from those workflows first.`,
      );
    }

    if (role.workflowInitiatingRoles.length > 0) {
      throw new ArchiveError(
        "DEPENDENCY_BLOCKED",
        `Cannot archive role "${role.name}" while it is configured as an initiating role in ${role.workflowInitiatingRoles.length} active or draft approval workflow(s). Remove it from those workflows first.`,
      );
    }

    const now = new Date();
    const updated = await tx.organizationRole.updateMany({
      where: {
        id: role.id,
        organizationId: actor.organizationId,
        roleType: "CUSTOM",
        isSystemRole: false,
        deletedAt: null,
      },
      data: {
        status: RoleStatus.INACTIVE,
        deletedAt: now,
        deletedById: actor.userId,
      },
    });

    if (updated.count !== 1) {
      throw new ArchiveError(
        "ALREADY_ARCHIVED",
        "Custom role was already archived concurrently.",
      );
    }

    await recordArchiveAuditEvent(tx, {
      organizationId: actor.organizationId,
      entityType: "CUSTOM_ROLE",
      entityId: role.id,
      action: "SOFT_DELETE",
      actorId: actor.userId,
      actorLabel: actor.userName,
      entityLabel: role.name,
      reason,
    });

    return {
      category: "CUSTOM_ROLE",
      entityId: role.id,
      action: "SOFT_DELETE",
      message: `Custom role "${role.name}" has been moved to the Archive.`,
    };
  },

  async restore(
    tx: Prisma.TransactionClient,
    actor: ArchiveActor,
    entityId: string,
    reason?: string | null,
  ) {
    const role = await tx.organizationRole.findFirst({
      where: {
        id: entityId,
        organizationId: actor.organizationId,
      },
      select: {
        id: true,
        name: true,
        slug: true,
        roleType: true,
        isSystemRole: true,
        deletedAt: true,
      },
    });

    if (!role) {
      throw new ArchiveError("NOT_FOUND", "Archived custom role was not found.");
    }

    if (role.roleType === "BUILT_IN" || role.isSystemRole) {
      throw new ArchiveError(
        "PROTECTED_ENTITY",
        "Built-in roles are not managed through the custom role Archive.",
      );
    }

    if (role.deletedAt === null) {
      throw new ArchiveError(
        "NOT_ARCHIVED",
        "This custom role is not archived.",
      );
    }

    const duplicate = await tx.organizationRole.findFirst({
      where: {
        organizationId: actor.organizationId,
        id: { not: role.id },
        deletedAt: null,
        OR: [
          { name: { equals: role.name, mode: "insensitive" } },
          { slug: { equals: role.slug, mode: "insensitive" } },
        ],
      },
      select: { id: true, name: true },
    });

    if (duplicate) {
      throw new ArchiveError(
        "CONFLICT",
        `Cannot restore custom role "${role.name}" because another active role ("${duplicate.name}") uses the same name or slug.`,
      );
    }

    // Restoring sets status ACTIVE while leaving any prior INACTIVE or REVOKED assignments untouched.
    const restored = await tx.organizationRole.updateMany({
      where: {
        id: role.id,
        organizationId: actor.organizationId,
        roleType: "CUSTOM",
        isSystemRole: false,
        deletedAt: { not: null },
      },
      data: {
        deletedAt: null,
        deletedById: null,
        status: RoleStatus.ACTIVE,
      },
    });

    if (restored.count !== 1) {
      throw new ArchiveError(
        "NOT_ARCHIVED",
        "Custom role was already restored or deleted concurrently.",
      );
    }

    await recordArchiveAuditEvent(tx, {
      organizationId: actor.organizationId,
      entityType: "CUSTOM_ROLE",
      entityId: role.id,
      action: "RESTORE",
      actorId: actor.userId,
      actorLabel: actor.userName,
      entityLabel: role.name,
      reason,
    });

    return {
      category: "CUSTOM_ROLE",
      entityId: role.id,
      action: "RESTORE",
      message: `Custom role "${role.name}" has been restored and reactivated.`,
    };
  },

  async hardDelete(
    tx: Prisma.TransactionClient,
    actor: ArchiveActor,
    entityId: string,
    reason?: string | null,
  ) {
    const role = await tx.organizationRole.findFirst({
      where: {
        id: entityId,
        organizationId: actor.organizationId,
      },
      select: {
        id: true,
        name: true,
        roleType: true,
        isSystemRole: true,
        deletedAt: true,
        _count: {
          select: {
            userAssignments: true,
            stageApproverAssignments: true,
            workflowInitiatingRoles: true,
            initiatedWorkflowInstances: true,
            matchedApprovalDecisions: true,
          },
        },
      },
    });

    if (!role) {
      throw new ArchiveError("NOT_FOUND", "Archived custom role was not found.");
    }

    if (role.roleType === "BUILT_IN" || role.isSystemRole) {
      throw new ArchiveError(
        "PROTECTED_ENTITY",
        "Built-in roles are protected and cannot be deleted.",
      );
    }

    if (role.deletedAt === null) {
      throw new ArchiveError(
        "NOT_ARCHIVED",
        "Custom roles must be moved to the Archive before permanent deletion.",
      );
    }

    const blockers: string[] = [];
    if (role._count.userAssignments > 0) {
      blockers.push(
        `${role._count.userAssignments} historical/existing user assignment record(s)`,
      );
    }
    if (role._count.stageApproverAssignments > 0) {
      blockers.push(
        `${role._count.stageApproverAssignments} workflow stage approver rule(s)`,
      );
    }
    if (role._count.workflowInitiatingRoles > 0) {
      blockers.push(
        `${role._count.workflowInitiatingRoles} workflow initiating role rule(s)`,
      );
    }
    if (role._count.initiatedWorkflowInstances > 0) {
      blockers.push(
        `${role._count.initiatedWorkflowInstances} initiated workflow instance record(s)`,
      );
    }
    if (role._count.matchedApprovalDecisions > 0) {
      blockers.push(
        `${role._count.matchedApprovalDecisions} recorded approval decision(s)`,
      );
    }

    if (blockers.length > 0) {
      throw new ArchiveError(
        "DEPENDENCY_BLOCKED",
        `Permanent deletion blocked for custom role "${role.name}" to protect historical authorization data: ${blockers.join(", ")}. Keep it in the Archive instead.`,
        blockers,
      );
    }

    const deleted = await tx.organizationRole.deleteMany({
      where: {
        id: role.id,
        organizationId: actor.organizationId,
        roleType: "CUSTOM",
        isSystemRole: false,
        deletedAt: { not: null },
      },
    });

    if (deleted.count !== 1) {
      throw new ArchiveError(
        "NOT_ARCHIVED",
        "Custom role could not be permanently deleted because it was modified concurrently.",
      );
    }

    await recordArchiveAuditEvent(tx, {
      organizationId: actor.organizationId,
      entityType: "CUSTOM_ROLE",
      entityId: role.id,
      action: "HARD_DELETE",
      actorId: actor.userId,
      actorLabel: actor.userName,
      entityLabel: role.name,
      reason,
    });

    return {
      category: "CUSTOM_ROLE",
      entityId: role.id,
      action: "HARD_DELETE",
      message: `Custom role "${role.name}" has been permanently deleted.`,
    };
  },
};
