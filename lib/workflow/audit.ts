import type { Prisma, WorkflowConfigAuditAction } from "@prisma/client";

export interface RecordWorkflowConfigAuditInput {
  organizationId: string;
  workflowId?: string | null;
  versionId?: string | null;
  stageId?: string | null;
  action: WorkflowConfigAuditAction;
  actorId: string | null;
  actorLabel: string;
  entityLabel: string;
  reason?: string | null;
  metadata?: Prisma.InputJsonValue;
}

export async function resolveWorkflowActorLabel(
  tx: Prisma.TransactionClient,
  organizationId: string,
  actorId?: string | null,
): Promise<string> {
  if (!actorId) return "VI-Fleet System";
  const user = await tx.user.findFirst({
    where: { id: actorId, organizationId },
    select: { firstName: true, middleName: true, lastName: true, email: true },
  });
  if (!user) return "Administrator";
  return (
    [user.firstName, user.middleName, user.lastName]
      .filter(Boolean)
      .join(" ")
      .trim() ||
    user.email ||
    "Administrator"
  );
}

/**
 * Records an immutable workflow configuration / lifecycle audit event inside the active transaction.
 */
export async function recordWorkflowConfigAuditEvent(
  tx: Prisma.TransactionClient,
  input: RecordWorkflowConfigAuditInput,
) {
  const trimmedReason = input.reason?.trim() || null;

  return tx.workflowConfigAuditEvent.create({
    data: {
      organizationId: input.organizationId,
      workflowId: input.workflowId ?? null,
      versionId: input.versionId ?? null,
      stageId: input.stageId ?? null,
      action: input.action,
      actorId: input.actorId,
      actorLabel: input.actorLabel.slice(0, 150),
      entityLabel: input.entityLabel.slice(0, 200),
      reason: trimmedReason ? trimmedReason.slice(0, 1000) : null,
      ...(input.metadata !== undefined ? { metadata: input.metadata } : {}),
    },
  });
}
