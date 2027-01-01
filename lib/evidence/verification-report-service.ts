import "server-only";

import {
  Prisma,
  type ExpenditureReportDomain,
} from "@prisma/client";
import { OperationalLifecycleError } from "@/lib/operational-lifecycle";

export type HistoricalApprovalSource =
  | "WORKFLOW_CYCLE_SNAPSHOT"
  | "PREVENTIVE_WORK_ORDER_SNAPSHOT"
  | "LEGACY_UNAVAILABLE";

export type IdentityProvenance = "SNAPSHOT" | "CURRENT_RECORD_SUPPLEMENTAL";

export interface VerificationReportSnapshot {
  schemaVersion: 1;
  reportNumber: string;
  generatedAt: string;
  organizationId: string;
  domain: ExpenditureReportDomain;
  requestId: string;
  parentReportId: string;
  historicalApprovalSource: HistoricalApprovalSource;
  approvedScopeSnapshot: Record<string, unknown> | null;
  preventiveAuthorizationSnapshot: Record<string, unknown> | null;
  approvalChain: Array<{
    decisionId: string;
    cycleNumber: number;
    stageInstanceId: string;
    decisionType: string;
    comment: string | null;
    decidedAt: string;
    approverId: string;
    approverName: string | null;
    approverNameProvenance: IdentityProvenance;
    matchedRoleId: string | null;
    matchedRoleName: string | null;
    matchedRoleNameProvenance: IdentityProvenance;
  }>;
  amendmentHistory: {
    workflowCycles: Array<{
      cycleNumber: number;
      status: string;
      startedAt: string;
      completedAt: string | null;
      resubmissionComment: string | null;
      hasRequestSnapshot: boolean;
    }>;
    evidenceRevisions: Array<{
      revisionId: string;
      revisionNumber: number;
      submittedAt: string;
      submittedById: string;
      decisionAction: string | null;
      decisionReason: string | null;
      decidedAt: string | null;
    }>;
  };
  acceptedRevision: {
    revisionId: string;
    revisionNumber: number;
    submittedAt: string;
    submittedById: string;
    payloadSnapshot: Record<string, unknown>;
    parts: Array<{
      id: string;
      partName: string;
      partNumber: string | null;
      quantity: string;
      unitPrice: string;
      totalPrice: string;
      notes: string | null;
    }>;
    evidence: Array<{
      id: string;
      category: string;
      fileName: string;
      mimeType: string;
      sizeBytes: number;
      uploadedById: string;
      uploadedAt: string;
    }>;
  };
  verificationDecision: {
    decisionId: string;
    action: string;
    decidedById: string;
    decidedByName: string;
    decidedAt: string;
    reason: string | null;
  };
  legacyContextNotice: string | null;
}

/**
 * Generates a deterministic, human-readable, globally unique verification report number.
 * Does NOT include random components so retries for the same revision produce the same key.
 */
export function generateVerificationReportNumber(params: {
  domain: ExpenditureReportDomain;
  requestId: string;
  revisionNumber: number;
  verifiedAt: Date;
}): string {
  const prefix = params.domain === "FUEL_PURCHASE_REPORT" ? "VRF" : "VRM";
  const datePart = params.verifiedAt.toISOString().slice(0, 10).replace(/-/g, "");
  const reqPart = params.requestId.replace(/-/g, "").slice(0, 8).toUpperCase();
  const revPart = String(params.revisionNumber).padStart(2, "0");
  return `${prefix}-${datePart}-${reqPart}-R${revPart}`;
}

/**
 * Pure snapshot builder using strictly authoritative historical sources.
 * - Never embeds expiring signed URLs (only evidence IDs and immutable metadata).
 * - Never fabricates historical approval facts for legacy records lacking snapshots.
 * - Explicitly tags whether approver/role names came from snapshots or current records.
 */
export function buildVerificationReportSnapshot(
  input: Omit<VerificationReportSnapshot, "schemaVersion">,
): VerificationReportSnapshot {
  return {
    schemaVersion: 1,
    ...input,
  };
}

/**
 * Generates and persists an immutable ExpenditureVerificationReport inside the
 * caller's database transaction. Idempotent per (organizationId, decisionId).
 *
 * MUST be invoked inside the same transaction that records the VERIFY decision
 * and transitions the request lifecycle to REPORTING_PENDING.
 */
export async function generateVerificationReportInTx(params: {
  tx: Prisma.TransactionClient;
  organizationId: string;
  domain: ExpenditureReportDomain;
  decisionId: string;
  revisionId: string;
  parentReportId: string;
  requestId: string;
  generatedById: string;
  verifiedAt: Date;
  verificationReason: string | null;
}) {
  const {
    tx,
    organizationId,
    domain,
    decisionId,
    revisionId,
    parentReportId,
    requestId,
    generatedById,
    verifiedAt,
    verificationReason,
  } = params;

  // Idempotency check: at most one verification report per (organizationId, decisionId)
  const existing = await tx.expenditureVerificationReport.findUnique({
    where: {
      organizationId_decisionId: { organizationId, decisionId },
    },
  });
  if (existing) {
    return existing;
  }

  const revision = await tx.expenditureReportRevision.findFirst({
    where: { id: revisionId, organizationId },
    include: {
      parts: { orderBy: { createdAt: "asc" } },
      evidence: {
        orderBy: { uploadedAt: "asc" },
        select: {
          id: true,
          category: true,
          fileName: true,
          mimeType: true,
          sizeBytes: true,
          uploadedById: true,
          uploadedAt: true,
        },
      },
    },
  });

  if (!revision) {
    throw new OperationalLifecycleError(
      "Accepted evidence revision not found when generating verification report.",
      "REVISION_NOT_FOUND",
      404,
    );
  }

  const verifier = await tx.user.findFirst({
    where: { id: generatedById, organizationId },
    select: { firstName: true, lastName: true, email: true },
  });
  const decidedByName = verifier
    ? `${verifier.firstName} ${verifier.lastName}`.trim() || verifier.email
    : "Unknown";

  const isFuel = domain === "FUEL_PURCHASE_REPORT";
  let historicalApprovalSource: HistoricalApprovalSource = "LEGACY_UNAVAILABLE";
  let approvedScopeSnapshot: Record<string, unknown> | null = null;
  let preventiveAuthorizationSnapshot: Record<string, unknown> | null = null;
  let legacyContextNotice: string | null = null;
  let approvalChain: VerificationReportSnapshot["approvalChain"] = [];
  let workflowCycles: VerificationReportSnapshot["amendmentHistory"]["workflowCycles"] = [];

  if (!isFuel) {
    const occurrence = await tx.maintenanceScheduleOccurrence.findFirst({
      where: { organizationId, maintenanceRequestId: requestId },
      select: { workOrderSnapshot: true },
    });
    if (
      occurrence?.workOrderSnapshot &&
      typeof occurrence.workOrderSnapshot === "object" &&
      !Array.isArray(occurrence.workOrderSnapshot)
    ) {
      historicalApprovalSource = "PREVENTIVE_WORK_ORDER_SNAPSHOT";
      preventiveAuthorizationSnapshot = occurrence.workOrderSnapshot as Record<string, unknown>;
      approvedScopeSnapshot = preventiveAuthorizationSnapshot;
    }
  }

  if (historicalApprovalSource === "LEGACY_UNAVAILABLE") {
    const wfInstance = await tx.approvalWorkflowInstance.findFirst({
      where: {
        organizationId,
        entityType: isFuel ? "FUEL_REQUEST" : "MAINTENANCE_REQUEST",
        entityId: requestId,
      },
      orderBy: { createdAt: "desc" },
      include: {
        cycles: { orderBy: { cycleNumber: "asc" } },
        decisions: {
          orderBy: [{ cycleNumber: "asc" }, { decidedAt: "asc" }],
          include: {
            approver: { select: { firstName: true, lastName: true, email: true } },
            matchedRole: { select: { name: true } },
          },
        },
      },
    });

    if (wfInstance) {
      workflowCycles = wfInstance.cycles.map((c) => ({
        cycleNumber: c.cycleNumber,
        status: c.status,
        startedAt: c.startedAt.toISOString(),
        completedAt: c.completedAt?.toISOString() ?? null,
        resubmissionComment: c.resubmissionComment,
        hasRequestSnapshot: c.requestSnapshot !== null,
      }));

      const approvedCycle =
        [...wfInstance.cycles]
          .reverse()
          .find((c) => c.status === "APPROVED" && c.requestSnapshot !== null) ??
        wfInstance.cycles.find(
          (c) => c.cycleNumber === wfInstance.currentCycleNumber && c.requestSnapshot !== null,
        );

      if (
        approvedCycle?.requestSnapshot &&
        typeof approvedCycle.requestSnapshot === "object" &&
        !Array.isArray(approvedCycle.requestSnapshot)
      ) {
        historicalApprovalSource = "WORKFLOW_CYCLE_SNAPSHOT";
        approvedScopeSnapshot = approvedCycle.requestSnapshot as Record<string, unknown>;
      } else {
        legacyContextNotice =
          "Approval workflow instance exists, but the approved cycle lacks an immutable requestSnapshot. Historical approved scope is marked LEGACY_UNAVAILABLE.";
      }

      approvalChain = wfInstance.decisions.map((d) => {
        const hasApproverSnap = Boolean(d.approverNameSnapshot);
        const hasRoleSnap = Boolean(d.matchedRoleNameSnapshot);
        const currentApproverName = `${d.approver.firstName} ${d.approver.lastName}`.trim() || d.approver.email;
        return {
          decisionId: d.id,
          cycleNumber: d.cycleNumber,
          stageInstanceId: d.stageInstanceId,
          decisionType: d.decisionType,
          comment: d.comment,
          decidedAt: d.decidedAt.toISOString(),
          approverId: d.approverId,
          approverName: hasApproverSnap ? d.approverNameSnapshot : currentApproverName,
          approverNameProvenance: hasApproverSnap ? "SNAPSHOT" : "CURRENT_RECORD_SUPPLEMENTAL",
          matchedRoleId: d.matchedRoleId,
          matchedRoleName: hasRoleSnap ? d.matchedRoleNameSnapshot : (d.matchedRole?.name ?? null),
          matchedRoleNameProvenance: hasRoleSnap ? "SNAPSHOT" : "CURRENT_RECORD_SUPPLEMENTAL",
        };
      });
    } else {
      legacyContextNotice =
        "No approval workflow instance or preventive work-order snapshot exists for this request (legacy record). Approved scope was NOT reconstructed from mutable parent request fields.";
    }
  }

  const allRevisions = await tx.expenditureReportRevision.findMany({
    where: {
      organizationId,
      domain,
      ...(isFuel
        ? { fuelPurchaseReportId: parentReportId }
        : { maintenanceCostReportId: parentReportId }),
    },
    orderBy: { revisionNumber: "asc" },
    include: {
      decision: {
        select: { action: true, reason: true, decidedAt: true },
      },
    },
  });

  const reportNumber = generateVerificationReportNumber({
    domain,
    requestId,
    revisionNumber: revision.revisionNumber,
    verifiedAt,
  });

  const snapshot = buildVerificationReportSnapshot({
    reportNumber,
    generatedAt: verifiedAt.toISOString(),
    organizationId,
    domain,
    requestId,
    parentReportId,
    historicalApprovalSource,
    approvedScopeSnapshot,
    preventiveAuthorizationSnapshot,
    approvalChain,
    amendmentHistory: {
      workflowCycles,
      evidenceRevisions: allRevisions.map((r) => ({
        revisionId: r.id,
        revisionNumber: r.revisionNumber,
        submittedAt: r.submittedAt.toISOString(),
        submittedById: r.submittedById,
        decisionAction: r.decision?.action ?? null,
        decisionReason: r.decision?.reason ?? null,
        decidedAt: r.decision?.decidedAt.toISOString() ?? null,
      })),
    },
    acceptedRevision: {
      revisionId: revision.id,
      revisionNumber: revision.revisionNumber,
      submittedAt: revision.submittedAt.toISOString(),
      submittedById: revision.submittedById,
      payloadSnapshot:
        typeof revision.payloadSnapshot === "object" &&
        revision.payloadSnapshot !== null &&
        !Array.isArray(revision.payloadSnapshot)
          ? (revision.payloadSnapshot as Record<string, unknown>)
          : {},
      parts: revision.parts.map((p) => ({
        id: p.id,
        partName: p.partName,
        partNumber: p.partNumber,
        quantity: p.quantity.toString(),
        unitPrice: p.unitPrice.toString(),
        totalPrice: p.totalPrice.toString(),
        notes: p.notes,
      })),
      evidence: revision.evidence.map((e) => ({
        id: e.id,
        category: e.category,
        fileName: e.fileName,
        mimeType: e.mimeType,
        sizeBytes: e.sizeBytes,
        uploadedById: e.uploadedById,
        uploadedAt: e.uploadedAt.toISOString(),
      })),
    },
    verificationDecision: {
      decisionId,
      action: "VERIFY",
      decidedById: generatedById,
      decidedByName,
      decidedAt: verifiedAt.toISOString(),
      reason: verificationReason,
    },
    legacyContextNotice,
  });

  return tx.expenditureVerificationReport.create({
    data: {
      organizationId,
      domain,
      decisionId,
      revisionId,
      fuelPurchaseReportId: isFuel ? parentReportId : null,
      maintenanceCostReportId: isFuel ? null : parentReportId,
      reportNumber,
      reportSnapshot: snapshot as unknown as Prisma.InputJsonValue,
      generatedById,
      generatedAt: verifiedAt,
    },
  });
}
