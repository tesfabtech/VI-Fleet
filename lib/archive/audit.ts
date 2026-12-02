import type { ArchiveAction, ArchiveEntityType, Prisma } from "@prisma/client";

export interface RecordArchiveAuditInput {
  organizationId: string;
  entityType: ArchiveEntityType;
  entityId: string;
  action: ArchiveAction;
  actorId: string | null;
  actorLabel: string;
  entityLabel: string;
  reason?: string | null;
  metadata?: Prisma.InputJsonValue;
}

/**
 * Records an immutable Archive lifecycle audit event inside the active transaction.
 * Callers must pass non-PII labels for HARD_DELETE events on personal records.
 */
export async function recordArchiveAuditEvent(
  tx: Prisma.TransactionClient,
  input: RecordArchiveAuditInput,
) {
  const trimmedReason = input.reason?.trim() || null;

  return tx.archiveAuditEvent.create({
    data: {
      organizationId: input.organizationId,
      entityType: input.entityType,
      entityId: input.entityId,
      action: input.action,
      actorId: input.actorId,
      actorLabel: input.actorLabel.slice(0, 150),
      entityLabel: input.entityLabel.slice(0, 200),
      reason: trimmedReason ? trimmedReason.slice(0, 1000) : null,
      ...(input.metadata !== undefined ? { metadata: input.metadata } : {}),
    },
  });
}
