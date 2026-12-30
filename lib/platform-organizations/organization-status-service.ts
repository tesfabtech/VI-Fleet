import "server-only";

import type { OrganizationStatus } from "@prisma/client";
import { isValidOrganizationId } from "@/lib/admin/organization-helpers";
import { prisma } from "@/lib/prisma";
import { requireSystemAdministrator } from "@/lib/rbac/authorization";
import type { AuthorizationContext } from "@/lib/rbac/types";
import {
  isOrganizationStatus,
  isValidOrganizationStatusTransition,
  OrganizationStatusError,
  validateOrganizationStatusReason,
  type OrganizationStatusChangeInput,
  type OrganizationStatusChangeResult,
  type OrganizationStatusHistoryItem,
} from "./organization-status-types";

type LockedOrganizationRow = {
  id: string;
  name: string;
  status: OrganizationStatus;
  deleted_at: Date | null;
};

function assertSystemAdministrator(authContext: AuthorizationContext): void {
  if (!authContext.isSystemAdministrator) {
    throw new OrganizationStatusError(
      "FORBIDDEN",
      "Platform administrator privileges required.",
      403,
    );
  }
}

function formatActorName(user: {
  firstName: string | null;
  middleName: string | null;
  lastName: string | null;
  email: string | null;
}): string {
  return (
    [user.firstName, user.middleName, user.lastName]
      .filter(Boolean)
      .join(" ")
      .trim() ||
    user.email ||
    "System Administrator"
  );
}

/**
 * Core transactional lifecycle transition service.
 *
 * Guarantees:
 * - Only authenticated System Administrators are authorized (never org roles).
 * - Actor ID is always derived from the verified server-side authContext.
 * - Row-level FOR UPDATE lock prevents concurrent lost updates.
 * - Previous status is always read from PostgreSQL, never trusted from client.
 * - Conditional updateMany guards against unexpected status drift.
 * - Organization status update and append-only audit entry commit atomically
 *   in the same PostgreSQL transaction; failure in either rolls back both.
 * - Rejected/invalid operations never write audit records.
 */
export async function changeOrganizationStatusWithContext(
  authContext: AuthorizationContext,
  input: OrganizationStatusChangeInput,
  db: typeof prisma = prisma,
): Promise<OrganizationStatusChangeResult> {
  assertSystemAdministrator(authContext);

  if (!isValidOrganizationId(input.organizationId)) {
    throw new OrganizationStatusError(
      "INVALID_INPUT",
      "Invalid organization identifier.",
      400,
    );
  }

  if (!isOrganizationStatus(input.newStatus)) {
    throw new OrganizationStatusError(
      "INVALID_INPUT",
      "Invalid requested organization status.",
      400,
    );
  }

  const newStatus: OrganizationStatus = input.newStatus;

  let expectedCurrentStatus: OrganizationStatus | null = null;
  if (
    input.expectedCurrentStatus !== undefined &&
    input.expectedCurrentStatus !== null &&
    input.expectedCurrentStatus !== ""
  ) {
    if (!isOrganizationStatus(input.expectedCurrentStatus)) {
      throw new OrganizationStatusError(
        "INVALID_INPUT",
        "Invalid expected current organization status.",
        400,
      );
    }
    expectedCurrentStatus = input.expectedCurrentStatus;
  }

  const reasonResult = validateOrganizationStatusReason(newStatus, input.reason);
  if (!reasonResult.ok) {
    throw new OrganizationStatusError(
      reasonResult.code,
      reasonResult.message,
      400,
    );
  }

  return db.$transaction(async (tx) => {
    const lockedRows = await tx.$queryRaw<LockedOrganizationRow[]>`
      SELECT "id", "name", "status", "deleted_at"
      FROM "organizations"
      WHERE "id" = ${input.organizationId}::uuid
      FOR UPDATE
    `;

    const locked = lockedRows[0];
    if (!locked || locked.deleted_at !== null) {
      throw new OrganizationStatusError(
        "NOT_FOUND",
        "Organization not found.",
        404,
      );
    }

    const previousStatus = locked.status;

    if (
      expectedCurrentStatus !== null &&
      previousStatus !== expectedCurrentStatus
    ) {
      throw new OrganizationStatusError(
        "CONFLICT",
        `This organization's status changed to ${previousStatus} before your request could be applied. Refresh the page and try again.`,
        409,
      );
    }

    if (!isValidOrganizationStatusTransition(previousStatus, newStatus)) {
      throw new OrganizationStatusError(
        "INVALID_TRANSITION",
        `Cannot transition organization status from ${previousStatus} to ${newStatus}.`,
        409,
      );
    }

    const updated = await tx.organization.updateMany({
      where: {
        id: locked.id,
        status: previousStatus,
        deletedAt: null,
      },
      data: {
        status: newStatus,
      },
    });

    if (updated.count !== 1) {
      throw new OrganizationStatusError(
        "CONFLICT",
        "This organization's status was modified concurrently. Refresh the page and try again.",
        409,
      );
    }

    const auditEntry = await tx.organizationStatusHistory.create({
      data: {
        organizationId: locked.id,
        previousStatus,
        newStatus,
        changedById: authContext.userId,
        reason: reasonResult.reason,
      },
      select: {
        id: true,
        organizationId: true,
        previousStatus: true,
        newStatus: true,
        changedById: true,
        reason: true,
        createdAt: true,
      },
    });

    return {
      organizationId: auditEntry.organizationId,
      organizationName: locked.name,
      previousStatus: auditEntry.previousStatus,
      newStatus: auditEntry.newStatus,
      auditId: auditEntry.id,
      changedById: auditEntry.changedById,
      reason: auditEntry.reason,
      createdAt: auditEntry.createdAt,
    };
  });
}

/**
 * Authenticated server entry point for changing an organization's lifecycle status.
 * Always derives actor identity from `requireSystemAdministrator()`.
 */
export async function changeOrganizationStatus(
  input: OrganizationStatusChangeInput,
): Promise<OrganizationStatusChangeResult> {
  const authContext = await requireSystemAdministrator();
  return changeOrganizationStatusWithContext(authContext, input);
}

/**
 * Read-only, append-only status-change audit history query for System Administrators.
 */
export async function queryOrganizationStatusHistory(
  authContext: AuthorizationContext,
  organizationId: string,
  db: Pick<typeof prisma, "organizationStatusHistory"> = prisma,
): Promise<OrganizationStatusHistoryItem[]> {
  assertSystemAdministrator(authContext);

  if (!isValidOrganizationId(organizationId)) {
    return [];
  }

  const rows = await db.organizationStatusHistory.findMany({
    where: { organizationId },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    select: {
      id: true,
      organizationId: true,
      previousStatus: true,
      newStatus: true,
      changedById: true,
      reason: true,
      createdAt: true,
      changedBy: {
        select: {
          firstName: true,
          middleName: true,
          lastName: true,
          email: true,
        },
      },
    },
  });

  return rows.map((row) => ({
    id: row.id,
    organizationId: row.organizationId,
    previousStatus: row.previousStatus,
    newStatus: row.newStatus,
    changedById: row.changedById,
    changedByName: formatActorName(row.changedBy),
    changedByEmail: row.changedBy.email,
    reason: row.reason,
    createdAt: row.createdAt,
  }));
}

/**
 * Authenticated server entry point for retrieving an organization's immutable audit history.
 */
export async function getOrganizationStatusHistory(
  organizationId: string,
): Promise<OrganizationStatusHistoryItem[]> {
  const authContext = await requireSystemAdministrator();
  return queryOrganizationStatusHistory(authContext, organizationId);
}
