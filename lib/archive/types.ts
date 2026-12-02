import type { ArchiveAction, ArchiveEntityType, Prisma } from "@prisma/client";
import type { AuthorizationContext } from "@/lib/rbac";

export type ArchiveCategory = ArchiveEntityType;

export type ArchiveSortField = "deletedAt" | "name";
export type ArchiveSortOrder = "asc" | "desc";

export type ArchiveErrorCode =
  | "INVALID_INPUT"
  | "UNSUPPORTED_CATEGORY"
  | "ORGANIZATION_INACTIVE"
  | "NOT_FOUND"
  | "PROTECTED_ENTITY"
  | "ALREADY_ARCHIVED"
  | "NOT_ARCHIVED"
  | "DEPENDENCY_BLOCKED"
  | "CONFLICT";

export class ArchiveError extends Error {
  readonly code: ArchiveErrorCode;
  readonly affectedItems?: string[];

  constructor(
    code: ArchiveErrorCode,
    message: string,
    affectedItems?: string[],
  ) {
    super(message);
    this.name = "ArchiveError";
    this.code = code;
    this.affectedItems = affectedItems;
  }
}

export interface ArchiveActor {
  userId: string;
  userName: string;
  organizationId: string;
  organizationName: string;
  authContext: AuthorizationContext;
}

export interface ArchiveListFilters {
  category?: ArchiveCategory | "ALL";
  query?: string;
  deletedById?: string;
  deletedFrom?: Date | null;
  deletedTo?: Date | null;
  sortBy?: ArchiveSortField;
  sortOrder?: ArchiveSortOrder;
  page?: number;
  pageSize?: number;
}

export interface ArchiveRecordItem {
  id: string;
  category: ArchiveCategory;
  categoryLabel: string;
  displayName: string;
  identifyingInfo: string;
  secondaryInfo: string | null;
  deletedAt: Date;
  deletedById: string | null;
  deletedByName: string;
  canRestore: boolean;
  canHardDelete: boolean;
  restoreBlockedReason: string | null;
  hardDeleteBlockedReason: string | null;
}

export interface ArchiveCategoryDefinition {
  category: ArchiveCategory;
  label: string;
  pluralLabel: string;
  description: string;
}

export interface ArchiveAuditEventItem {
  id: string;
  entityType: ArchiveCategory;
  entityId: string;
  action: ArchiveAction;
  actorId: string | null;
  actorLabel: string;
  entityLabel: string;
  reason: string | null;
  createdAt: Date;
}

export interface ArchiveDirectoryResult {
  items: ArchiveRecordItem[];
  totalCount: number;
  page: number;
  pageSize: number;
  totalPages: number;
  categoryCounts: Record<ArchiveCategory, number>;
  supportedCategories: ArchiveCategoryDefinition[];
  deletedByOptions: Array<{ id: string; name: string }>;
  recentAuditEvents: ArchiveAuditEventItem[];
}

export interface ArchiveLifecycleResult {
  category: ArchiveCategory;
  entityId: string;
  action: ArchiveAction;
  message: string;
}

export interface ArchiveEntityHandler {
  definition: ArchiveCategoryDefinition;
  listArchived: (
    organizationId: string,
  ) => Promise<ArchiveRecordItem[]>;
  softDelete: (
    tx: Prisma.TransactionClient,
    actor: ArchiveActor,
    entityId: string,
    reason?: string | null,
  ) => Promise<ArchiveLifecycleResult>;
  restore: (
    tx: Prisma.TransactionClient,
    actor: ArchiveActor,
    entityId: string,
    reason?: string | null,
  ) => Promise<ArchiveLifecycleResult>;
  hardDelete: (
    tx: Prisma.TransactionClient,
    actor: ArchiveActor,
    entityId: string,
    reason?: string | null,
  ) => Promise<ArchiveLifecycleResult>;
}
