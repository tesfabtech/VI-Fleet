import { DepartmentStatus, type Prisma } from "@prisma/client";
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

export const departmentArchiveHandler: ArchiveEntityHandler = {
  definition: {
    category: "DEPARTMENT",
    label: "Department",
    pluralLabel: "Departments",
    description:
      "Archived organization departments that retain historical references while blocked from new assignments.",
  },

  async listArchived(organizationId: string): Promise<ArchiveRecordItem[]> {
    const departments = await prisma.department.findMany({
      where: {
        organizationId,
        deletedAt: { not: null },
      },
      orderBy: { deletedAt: "desc" },
      select: {
        id: true,
        name: true,
        description: true,
        status: true,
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
            users: true,
            userRoleAssignments: true,
            transportationRequests: true,
            departmentUserApplications: true,
            approvalWorkflowInstances: true,
          },
        },
      },
    });

    if (departments.length === 0) {
      return [];
    }

    const activeDepartments = await prisma.department.findMany({
      where: {
        organizationId,
        deletedAt: null,
      },
      select: {
        name: true,
      },
    });
    const activeNames = new Set(
      activeDepartments.map((d) => d.name.trim().toLowerCase()),
    );

    return departments.map((d) => {
      const nameConflict = activeNames.has(d.name.trim().toLowerCase());
      const restoreBlockedReason = nameConflict
        ? `An active department named "${d.name}" already exists.`
        : null;

      const blockers: string[] = [];
      if (d._count.users > 0) blockers.push(`${d._count.users} user(s)`);
      if (d._count.userRoleAssignments > 0) {
        blockers.push(`${d._count.userRoleAssignments} role assignment(s)`);
      }
      if (d._count.transportationRequests > 0) {
        blockers.push(`${d._count.transportationRequests} transport request(s)`);
      }
      if (d._count.departmentUserApplications > 0) {
        blockers.push(
          `${d._count.departmentUserApplications} user application(s)`,
        );
      }
      if (d._count.approvalWorkflowInstances > 0) {
        blockers.push(
          `${d._count.approvalWorkflowInstances} workflow instance(s)`,
        );
      }

      const hardDeleteBlockedReason =
        blockers.length > 0
          ? `Blocked by existing references: ${blockers.join(", ")}.`
          : null;

      return {
        id: d.id,
        category: "DEPARTMENT",
        categoryLabel: "Department",
        displayName: d.name,
        identifyingInfo:
          d.description?.trim() || "No department description",
        secondaryInfo: `${d._count.users} user(s) • ${d._count.transportationRequests} request(s)`,
        deletedAt: d.deletedAt!,
        deletedById: d.deletedById,
        deletedByName: formatActorName(d.deletedBy),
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
    const department = await tx.department.findFirst({
      where: {
        id: entityId,
        organizationId: actor.organizationId,
      },
      select: {
        id: true,
        name: true,
        deletedAt: true,
      },
    });

    if (!department) {
      throw new ArchiveError("NOT_FOUND", "Department was not found.");
    }

    if (department.deletedAt !== null) {
      throw new ArchiveError(
        "ALREADY_ARCHIVED",
        "This department is already in the Archive.",
      );
    }

    const [pendingRequestsCount, inProgressWorkflowsCount] = await Promise.all([
      tx.transportationRequest.count({
        where: {
          organizationId: actor.organizationId,
          departmentId: department.id,
          status: { in: ["PENDING", "CHANGES_REQUESTED"] },
          deletedAt: null,
        },
      }),
      tx.approvalWorkflowInstance.count({
        where: {
          organizationId: actor.organizationId,
          departmentId: department.id,
          status: "IN_PROGRESS",
        },
      }),
    ]);

    if (pendingRequestsCount > 0 || inProgressWorkflowsCount > 0) {
      const parts: string[] = [];
      if (pendingRequestsCount > 0) {
        parts.push(`${pendingRequestsCount} pending/open transportation request(s)`);
      }
      if (inProgressWorkflowsCount > 0) {
        parts.push(`${inProgressWorkflowsCount} in-progress approval workflow(s)`);
      }
      throw new ArchiveError(
        "DEPENDENCY_BLOCKED",
        `Cannot archive department "${department.name}" while it has ${parts.join(" and ")}. Resolve them first.`,
      );
    }

    const now = new Date();
    const updated = await tx.department.updateMany({
      where: {
        id: department.id,
        organizationId: actor.organizationId,
        deletedAt: null,
      },
      data: {
        status: DepartmentStatus.INACTIVE,
        deletedAt: now,
        deletedById: actor.userId,
      },
    });

    if (updated.count !== 1) {
      throw new ArchiveError(
        "ALREADY_ARCHIVED",
        "Department was already archived concurrently.",
      );
    }

    await recordArchiveAuditEvent(tx, {
      organizationId: actor.organizationId,
      entityType: "DEPARTMENT",
      entityId: department.id,
      action: "SOFT_DELETE",
      actorId: actor.userId,
      actorLabel: actor.userName,
      entityLabel: department.name,
      reason,
    });

    return {
      category: "DEPARTMENT",
      entityId: department.id,
      action: "SOFT_DELETE",
      message: `Department "${department.name}" has been moved to the Archive.`,
    };
  },

  async restore(
    tx: Prisma.TransactionClient,
    actor: ArchiveActor,
    entityId: string,
    reason?: string | null,
  ) {
    const department = await tx.department.findFirst({
      where: {
        id: entityId,
        organizationId: actor.organizationId,
      },
      select: {
        id: true,
        name: true,
        deletedAt: true,
      },
    });

    if (!department) {
      throw new ArchiveError("NOT_FOUND", "Archived department was not found.");
    }

    if (department.deletedAt === null) {
      throw new ArchiveError(
        "NOT_ARCHIVED",
        "This department is not archived.",
      );
    }

    const duplicate = await tx.department.findFirst({
      where: {
        organizationId: actor.organizationId,
        id: { not: department.id },
        name: { equals: department.name, mode: "insensitive" },
        deletedAt: null,
      },
      select: { id: true },
    });

    if (duplicate) {
      throw new ArchiveError(
        "CONFLICT",
        `Cannot restore department "${department.name}" because an active department with the same name already exists.`,
      );
    }

    const restored = await tx.department.updateMany({
      where: {
        id: department.id,
        organizationId: actor.organizationId,
        deletedAt: { not: null },
      },
      data: {
        deletedAt: null,
        deletedById: null,
        status: DepartmentStatus.ACTIVE,
      },
    });

    if (restored.count !== 1) {
      throw new ArchiveError(
        "NOT_ARCHIVED",
        "Department was already restored or deleted concurrently.",
      );
    }

    await recordArchiveAuditEvent(tx, {
      organizationId: actor.organizationId,
      entityType: "DEPARTMENT",
      entityId: department.id,
      action: "RESTORE",
      actorId: actor.userId,
      actorLabel: actor.userName,
      entityLabel: department.name,
      reason,
    });

    return {
      category: "DEPARTMENT",
      entityId: department.id,
      action: "RESTORE",
      message: `Department "${department.name}" has been restored and marked active.`,
    };
  },

  async hardDelete(
    tx: Prisma.TransactionClient,
    actor: ArchiveActor,
    entityId: string,
    reason?: string | null,
  ) {
    const department = await tx.department.findFirst({
      where: {
        id: entityId,
        organizationId: actor.organizationId,
      },
      select: {
        id: true,
        name: true,
        deletedAt: true,
        _count: {
          select: {
            users: true,
            userRoleAssignments: true,
            transportationRequests: true,
            departmentUserApplications: true,
            approvalWorkflowInstances: true,
          },
        },
      },
    });

    if (!department) {
      throw new ArchiveError("NOT_FOUND", "Archived department was not found.");
    }

    if (department.deletedAt === null) {
      throw new ArchiveError(
        "NOT_ARCHIVED",
        "Departments must be moved to the Archive before permanent deletion.",
      );
    }

    const blockers: string[] = [];
    if (department._count.users > 0) {
      blockers.push(`${department._count.users} user(s)`);
    }
    if (department._count.userRoleAssignments > 0) {
      blockers.push(
        `${department._count.userRoleAssignments} role assignment(s)`,
      );
    }
    if (department._count.transportationRequests > 0) {
      blockers.push(
        `${department._count.transportationRequests} transportation request(s)`,
      );
    }
    if (department._count.departmentUserApplications > 0) {
      blockers.push(
        `${department._count.departmentUserApplications} user application(s)`,
      );
    }
    if (department._count.approvalWorkflowInstances > 0) {
      blockers.push(
        `${department._count.approvalWorkflowInstances} approval workflow instance(s)`,
      );
    }

    if (blockers.length > 0) {
      throw new ArchiveError(
        "DEPENDENCY_BLOCKED",
        `Permanent deletion blocked: department "${department.name}" still has ${blockers.join(", ")}.`,
        blockers,
      );
    }

    const deleted = await tx.department.deleteMany({
      where: {
        id: department.id,
        organizationId: actor.organizationId,
        deletedAt: { not: null },
      },
    });

    if (deleted.count !== 1) {
      throw new ArchiveError(
        "NOT_ARCHIVED",
        "Department could not be permanently deleted because it was modified concurrently.",
      );
    }

    await recordArchiveAuditEvent(tx, {
      organizationId: actor.organizationId,
      entityType: "DEPARTMENT",
      entityId: department.id,
      action: "HARD_DELETE",
      actorId: actor.userId,
      actorLabel: actor.userName,
      entityLabel: department.name,
      reason,
    });

    return {
      category: "DEPARTMENT",
      entityId: department.id,
      action: "HARD_DELETE",
      message: `Department "${department.name}" has been permanently deleted.`,
    };
  },
};
