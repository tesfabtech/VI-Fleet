import "server-only";

import { prisma } from "@/lib/prisma";
import type { AuthorizationContext } from "@/lib/rbac";
import {
  requireArchiveAccess,
  requireSoftDeleteAccess,
  UUID_PATTERN,
} from "./authorization";
import {
  getArchiveHandler,
  getSupportedArchiveCategories,
  getSupportedArchiveHandlers,
  parseArchiveCategory,
} from "./registry";
import type {
  ArchiveCategory,
  ArchiveDirectoryResult,
  ArchiveLifecycleResult,
  ArchiveListFilters,
  ArchiveRecordItem,
} from "./types";
import { ArchiveError } from "./types";

const DEFAULT_PAGE_SIZE = 15;
const MAX_PAGE_SIZE = 50;

export interface ArchiveOperationOptions {
  actorContext?: AuthorizationContext | null;
  reason?: string | null;
}

export interface HardDeleteOptions extends ArchiveOperationOptions {
  confirmed?: boolean;
}

function validateCategoryAndId(
  rawCategory: unknown,
  rawEntityId: unknown,
): { category: ArchiveCategory; entityId: string } {
  const category = parseArchiveCategory(rawCategory);
  if (!category) {
    throw new ArchiveError(
      "UNSUPPORTED_CATEGORY",
      "The requested Archive category is not supported.",
    );
  }

  const entityId = typeof rawEntityId === "string" ? rawEntityId.trim() : "";
  if (!UUID_PATTERN.test(entityId)) {
    throw new ArchiveError("INVALID_INPUT", "Invalid record identifier.");
  }

  return { category, entityId };
}

/**
 * Lists archived records across all registered categories for the actor's
 * authenticated organization with search, filtering, sorting, and pagination.
 */
export async function listArchivedRecords(
  filters: ArchiveListFilters = {},
  options?: { actorContext?: AuthorizationContext | null },
): Promise<ArchiveDirectoryResult> {
  const actor = await requireArchiveAccess("view", options?.actorContext);
  const organizationId = actor.organizationId;

  const handlers = getSupportedArchiveHandlers();
  const perHandlerResults = await Promise.all(
    handlers.map((handler) => handler.listArchived(organizationId)),
  );

  const allItems: ArchiveRecordItem[] = perHandlerResults.flat();

  const categoryCounts: Record<ArchiveCategory, number> = {
    USER: 0,
    DEPARTMENT: 0,
    CUSTOM_ROLE: 0,
  };
  const deletedByMap = new Map<string, string>();

  for (const item of allItems) {
    categoryCounts[item.category] = (categoryCounts[item.category] ?? 0) + 1;
    if (item.deletedById) {
      deletedByMap.set(item.deletedById, item.deletedByName);
    }
  }

  const normalizedQuery = filters.query?.trim().toLowerCase() ?? "";
  const categoryFilter =
    filters.category && filters.category !== "ALL"
      ? parseArchiveCategory(filters.category)
      : null;
  const deletedByFilter =
    filters.deletedById && UUID_PATTERN.test(filters.deletedById)
      ? filters.deletedById
      : null;
  const deletedFrom =
    filters.deletedFrom instanceof Date &&
    !Number.isNaN(filters.deletedFrom.getTime())
      ? filters.deletedFrom
      : null;
  const deletedTo =
    filters.deletedTo instanceof Date &&
    !Number.isNaN(filters.deletedTo.getTime())
      ? filters.deletedTo
      : null;

  const filtered = allItems.filter((item) => {
    if (categoryFilter && item.category !== categoryFilter) {
      return false;
    }
    if (deletedByFilter && item.deletedById !== deletedByFilter) {
      return false;
    }
    if (deletedFrom && item.deletedAt < deletedFrom) {
      return false;
    }
    if (deletedTo && item.deletedAt > deletedTo) {
      return false;
    }
    if (normalizedQuery) {
      const haystack = [
        item.displayName,
        item.identifyingInfo,
        item.secondaryInfo ?? "",
        item.deletedByName,
        item.id,
      ]
        .join(" ")
        .toLowerCase();
      if (!haystack.includes(normalizedQuery)) {
        return false;
      }
    }
    return true;
  });

  const sortBy = filters.sortBy === "name" ? "name" : "deletedAt";
  const sortOrder =
    filters.sortOrder === "asc" || filters.sortOrder === "desc"
      ? filters.sortOrder
      : sortBy === "name"
        ? "asc"
        : "desc";

  filtered.sort((a, b) => {
    const dir = sortOrder === "asc" ? 1 : -1;
    if (sortBy === "name") {
      return a.displayName.localeCompare(b.displayName) * dir;
    }
    return (a.deletedAt.getTime() - b.deletedAt.getTime()) * dir;
  });

  const pageSize = Math.min(
    MAX_PAGE_SIZE,
    Math.max(1, Number(filters.pageSize) || DEFAULT_PAGE_SIZE),
  );
  const totalCount = filtered.length;
  const totalPages = Math.max(1, Math.ceil(totalCount / pageSize));
  const page = Math.min(totalPages, Math.max(1, Number(filters.page) || 1));
  const startIndex = (page - 1) * pageSize;
  const items = filtered.slice(startIndex, startIndex + pageSize);

  const deletedByOptions = Array.from(deletedByMap.entries())
    .map(([id, name]) => ({ id, name }))
    .sort((a, b) => a.name.localeCompare(b.name));

  const recentAuditEvents = await prisma.archiveAuditEvent.findMany({
    where: { organizationId },
    orderBy: { createdAt: "desc" },
    take: 15,
    select: {
      id: true,
      entityType: true,
      entityId: true,
      action: true,
      actorId: true,
      actorLabel: true,
      entityLabel: true,
      reason: true,
      createdAt: true,
    },
  });

  return {
    items,
    totalCount,
    page,
    pageSize,
    totalPages,
    categoryCounts,
    supportedCategories: getSupportedArchiveCategories(),
    deletedByOptions,
    recentAuditEvents,
  };
}

/**
 * Moves an eligible organization record into the centralized Archive.
 */
export async function softDeleteArchiveEntity(
  rawCategory: unknown,
  rawEntityId: unknown,
  options?: ArchiveOperationOptions,
): Promise<ArchiveLifecycleResult> {
  const { category, entityId } = validateCategoryAndId(
    rawCategory,
    rawEntityId,
  );
  const actor = await requireSoftDeleteAccess(category, options?.actorContext);
  const handler = getArchiveHandler(category);

  return prisma.$transaction(
    async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`archive:${category}:${entityId}`}))`;
      return handler.softDelete(tx, actor, entityId, options?.reason);
    },
    { timeout: 20000 },
  );
}

/**
 * Restores an eligible record from the Archive cleanly.
 */
export async function restoreArchiveEntity(
  rawCategory: unknown,
  rawEntityId: unknown,
  options?: ArchiveOperationOptions,
): Promise<ArchiveLifecycleResult> {
  const { category, entityId } = validateCategoryAndId(
    rawCategory,
    rawEntityId,
  );
  const actor = await requireArchiveAccess("restore", options?.actorContext);
  const handler = getArchiveHandler(category);

  return prisma.$transaction(
    async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`archive:${category}:${entityId}`}))`;
      return handler.restore(tx, actor, entityId, options?.reason);
    },
    { timeout: 20000 },
  );
}

/**
 * Permanently deletes an eligible archived record after explicit confirmation
 * and full dependency / FK safety verification.
 */
export async function hardDeleteArchiveEntity(
  rawCategory: unknown,
  rawEntityId: unknown,
  options?: HardDeleteOptions,
): Promise<ArchiveLifecycleResult> {
  if (!options?.confirmed) {
    throw new ArchiveError(
      "INVALID_INPUT",
      "Explicit confirmation is required before permanent deletion.",
    );
  }

  const { category, entityId } = validateCategoryAndId(
    rawCategory,
    rawEntityId,
  );
  const actor = await requireArchiveAccess("delete", options?.actorContext);
  const handler = getArchiveHandler(category);

  return prisma.$transaction(
    async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`archive:${category}:${entityId}`}))`;
      return handler.hardDelete(tx, actor, entityId, options?.reason);
    },
    { timeout: 20000 },
  );
}
