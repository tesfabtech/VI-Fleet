import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import {
  assertLifecycleStageTransitionWithApproval,
} from "@/lib/operational-lifecycle/transitions";
import {
  getReportDistributionReadiness,
  type ReportDistributionReadiness,
} from "./report-distribution-service";

export type ExpenditureClosureDomain =
  | "FUEL_PURCHASE_REPORT"
  | "MAINTENANCE_COST_REPORT";

export type ClosureAttemptOutcome = "CLOSED" | "ALREADY_CLOSED" | "BLOCKED";

export interface ClosureAttemptResult {
  outcome: ClosureAttemptOutcome;
  domain?: ExpenditureClosureDomain;
  requestId?: string;
  parentReportId?: string;
  reportId: string;
  reasonCode?: string;
  reason?: string;
  readiness?: ReportDistributionReadiness;
}

export interface VerificationReportClosureRecord {
  id: string;
  revisionId: string;
  revisionNumber: number;
  decisionAction: string | null;
  readiness: ReportDistributionReadiness;
}

export interface ClosureEligibilityInput {
  domain: ExpenditureClosureDomain;
  requestDeletedAt: Date | null;
  requestStatus: string;
  executionStatus?: string | null;
  lifecycleStage: string | null;
  parentReportExists: boolean;
  parentReportDeletedAt: Date | null;
  parentReportStatus: string | null;
  parentReportVerificationStatus: string | null;
  currentRevisionNumber: number | null;
  verificationReports: VerificationReportClosureRecord[];
}

export interface ClosureEligibilityDecision {
  outcome: "ELIGIBLE" | "ALREADY_CLOSED" | "BLOCKED";
  reasonCode?: string;
  reason?: string;
  blockingReadiness?: ReportDistributionReadiness;
}

/**
 * Pure authoritative closure-eligibility evaluator shared by production code
 * and unit tests. Fails closed for every missing, ambiguous, or non-delivered
 * condition.
 */
export function evaluateClosureEligibility(
  input: ClosureEligibilityInput,
): ClosureEligibilityDecision {
  if (input.requestDeletedAt !== null) {
    return {
      outcome: "BLOCKED",
      reasonCode: "REQUEST_DELETED",
      reason: "Parent request is deleted.",
    };
  }

  if (input.lifecycleStage === "CLOSED") {
    return {
      outcome: "ALREADY_CLOSED",
      reasonCode: "ALREADY_CLOSED",
      reason: "Request is already closed.",
    };
  }

  if (input.lifecycleStage !== "REPORTING_PENDING") {
    return {
      outcome: "BLOCKED",
      reasonCode: "INVALID_LIFECYCLE_STAGE",
      reason: `Expected lifecycle stage "REPORTING_PENDING", found "${input.lifecycleStage ?? "NULL"}".`,
    };
  }

  if (input.domain === "FUEL_PURCHASE_REPORT") {
    if (input.requestStatus !== "PURCHASED") {
      return {
        outcome: "BLOCKED",
        reasonCode: "INVALID_FUEL_STATUS",
        reason: `Expected fuel request status "PURCHASED", found "${input.requestStatus}".`,
      };
    }
  } else {
    if (input.requestStatus !== "APPROVED") {
      return {
        outcome: "BLOCKED",
        reasonCode: "INVALID_MAINTENANCE_STATUS",
        reason: `Expected maintenance request status "APPROVED", found "${input.requestStatus}".`,
      };
    }
    if (input.executionStatus !== "COMPLETED") {
      return {
        outcome: "BLOCKED",
        reasonCode: "INVALID_EXECUTION_STATUS",
        reason: `Expected maintenance execution status "COMPLETED", found "${input.executionStatus ?? "NULL"}".`,
      };
    }
  }

  if (!input.parentReportExists || input.parentReportDeletedAt !== null) {
    return {
      outcome: "BLOCKED",
      reasonCode: "PARENT_REPORT_MISSING",
      reason: "Parent expenditure report does not exist or is deleted.",
    };
  }

  if (
    input.parentReportStatus !== "VERIFIED" ||
    input.parentReportVerificationStatus !== "VERIFIED"
  ) {
    return {
      outcome: "BLOCKED",
      reasonCode: "PARENT_REPORT_NOT_VERIFIED",
      reason: "Parent expenditure report must have status VERIFIED and verificationStatus VERIFIED.",
    };
  }

  if (input.verificationReports.length === 0) {
    return {
      outcome: "BLOCKED",
      reasonCode: "VERIFICATION_REPORT_MISSING",
      reason: "No immutable verification report exists for the parent expenditure report.",
    };
  }

  const latestRevisionNumber = input.currentRevisionNumber;
  if (
    latestRevisionNumber === null ||
    latestRevisionNumber < 1
  ) {
    return {
      outcome: "BLOCKED",
      reasonCode: "LATEST_REVISION_MISSING",
      reason: "Parent expenditure report does not reference a valid submitted revision.",
    };
  }

  const hasLatestVerifyReport = input.verificationReports.some(
    (r) =>
      r.revisionNumber === latestRevisionNumber &&
      r.decisionAction === "VERIFY",
  );
  if (!hasLatestVerifyReport) {
    return {
      outcome: "BLOCKED",
      reasonCode: "LATEST_VERIFY_REPORT_MISSING",
      reason: `Latest accepted revision (#${latestRevisionNumber}) does not have an immutable VERIFY report.`,
    };
  }

  // Every verification report belonging to the parent expenditure report is an
  // authoritative closure obligation and must satisfy strict distribution readiness.
  for (const report of input.verificationReports) {
    const r = report.readiness;
    if (
      !r.readyForClosure ||
      r.missingRecipients ||
      r.requiredTotal <= 0 ||
      r.requiredDelivered !== r.requiredTotal
    ) {
      return {
        outcome: "BLOCKED",
        reasonCode: r.missingRecipients
          ? "MISSING_RECIPIENTS"
          : `DISTRIBUTION_${r.status}`,
        reason: `Verification report ${report.id} is not ready for closure (status: ${r.status}, delivered: ${r.requiredDelivered}/${r.requiredTotal}).`,
        blockingReadiness: r,
      };
    }
  }

  return { outcome: "ELIGIBLE" };
}

export interface TryCloseExpenditureRequestParams {
  organizationId: string;
  reportId: string;
  /**
   * Optional internal hook invoked inside the closure transaction strictly after
   * the conditional update, used to verify PostgreSQL rollback behavior in
   * integration tests. Never passed in production callers.
   */
  onAfterUpdateInTx?: (tx: Prisma.TransactionClient) => Promise<void>;
}

/**
 * Attempts to automatically close the Fuel or Maintenance request associated
 * with an immutable `ExpenditureVerificationReport`.
 *
 * - Locks the parent request row with PostgreSQL `FOR UPDATE`.
 * - Revalidates organization scope, deletion status, lifecycle stage, business
 *   status, parent report verification state, latest accepted revision `VERIFY`
 *   report, and distribution readiness for EVERY verification report linked to
 *   the parent expenditure report inside the transaction.
 * - Never closes a request when required recipients are missing or any required
 *   distribution is not `DELIVERED`.
 * - Never modifies `Vehicle.status` or `Vehicle.availability`.
 * - Never changes `MaintenanceRequest.status` to `COMPLETED`.
 * - Idempotent: already-`CLOSED` requests return `ALREADY_CLOSED`.
 */
export async function tryCloseExpenditureRequest(
  params: TryCloseExpenditureRequestParams,
): Promise<ClosureAttemptResult> {
  const { organizationId, reportId, onAfterUpdateInTx } = params;

  const reportHeader = await prisma.expenditureVerificationReport.findFirst({
    where: {
      id: reportId,
      organizationId,
    },
    select: {
      id: true,
      domain: true,
      fuelPurchaseReport: {
        select: {
          id: true,
          fuelRequestId: true,
        },
      },
      maintenanceCostReport: {
        select: {
          id: true,
          maintenanceRequestId: true,
        },
      },
    },
  });

  if (!reportHeader) {
    return {
      outcome: "BLOCKED",
      reportId,
      reasonCode: "REPORT_NOT_FOUND",
      reason: "Verification report not found in this organization.",
    };
  }

  const domain = reportHeader.domain;

  if (domain === "FUEL_PURCHASE_REPORT") {
    const parentRef = reportHeader.fuelPurchaseReport;
    if (!parentRef) {
      return {
        outcome: "BLOCKED",
        domain,
        reportId,
        reasonCode: "PARENT_REPORT_MISSING",
        reason: "Associated fuel purchase report not found.",
      };
    }

    return prisma.$transaction(async (tx) => {
      await tx.$executeRawUnsafe(
        `SELECT id FROM fuel_requests WHERE id = $1::uuid AND organization_id = $2::uuid FOR UPDATE`,
        parentRef.fuelRequestId,
        organizationId,
      );

      const request = await tx.fuelRequest.findFirst({
        where: {
          id: parentRef.fuelRequestId,
          organizationId,
        },
        select: {
          id: true,
          status: true,
          lifecycleStage: true,
          deletedAt: true,
        },
      });

      if (!request) {
        return {
          outcome: "BLOCKED",
          domain,
          requestId: parentRef.fuelRequestId,
          parentReportId: parentRef.id,
          reportId,
          reasonCode: "REQUEST_NOT_FOUND",
          reason: "Fuel request not found in this organization.",
        };
      }

      if (request.lifecycleStage === "CLOSED") {
        return {
          outcome: "ALREADY_CLOSED",
          domain,
          requestId: request.id,
          parentReportId: parentRef.id,
          reportId,
          reasonCode: "ALREADY_CLOSED",
          reason: "Fuel request is already closed.",
        };
      }

      const parentReport = await tx.fuelPurchaseReport.findFirst({
        where: {
          id: parentRef.id,
          organizationId,
          fuelRequestId: request.id,
        },
        select: {
          id: true,
          status: true,
          verificationStatus: true,
          currentRevisionNumber: true,
          deletedAt: true,
        },
      });

      const allReports = parentReport
        ? await tx.expenditureVerificationReport.findMany({
            where: {
              organizationId,
              fuelPurchaseReportId: parentReport.id,
            },
            orderBy: [{ generatedAt: "asc" }, { id: "asc" }],
            select: {
              id: true,
              revisionId: true,
              revision: {
                select: {
                  revisionNumber: true,
                  decision: {
                    select: { action: true },
                  },
                },
              },
            },
          })
        : [];

      const reportRecords: VerificationReportClosureRecord[] = [];
      for (const r of allReports) {
        const readiness = await getReportDistributionReadiness({
          organizationId,
          reportId: r.id,
          tx,
        });
        reportRecords.push({
          id: r.id,
          revisionId: r.revisionId,
          revisionNumber: r.revision.revisionNumber,
          decisionAction: r.revision.decision?.action ?? null,
          readiness,
        });
      }

      const decision = evaluateClosureEligibility({
        domain,
        requestDeletedAt: request.deletedAt,
        requestStatus: request.status,
        lifecycleStage: request.lifecycleStage,
        parentReportExists: parentReport !== null,
        parentReportDeletedAt: parentReport?.deletedAt ?? null,
        parentReportStatus: parentReport?.status ?? null,
        parentReportVerificationStatus: parentReport?.verificationStatus ?? null,
        currentRevisionNumber: parentReport?.currentRevisionNumber ?? null,
        verificationReports: reportRecords,
      });

      if (decision.outcome !== "ELIGIBLE") {
        return {
          outcome: decision.outcome,
          domain,
          requestId: request.id,
          parentReportId: parentRef.id,
          reportId,
          reasonCode: decision.reasonCode,
          reason: decision.reason,
          readiness: decision.blockingReadiness,
        };
      }

      assertLifecycleStageTransitionWithApproval({
        from: "REPORTING_PENDING",
        to: "CLOSED",
        fromApprovalStatus: "PURCHASED",
        toApprovalStatus: "FULFILLED",
        reportDistributed: true,
      });

      const updated = await tx.fuelRequest.updateMany({
        where: {
          id: request.id,
          organizationId,
          deletedAt: null,
          status: "PURCHASED",
          lifecycleStage: "REPORTING_PENDING",
        },
        data: {
          status: "FULFILLED",
          lifecycleStage: "CLOSED",
        },
      });

      if (updated.count === 0) {
        return {
          outcome: "ALREADY_CLOSED",
          domain,
          requestId: request.id,
          parentReportId: parentRef.id,
          reportId,
          reasonCode: "CONCURRENT_STATE_CHANGE",
          reason: "Fuel request state changed before closure update.",
        };
      }

      if (onAfterUpdateInTx) {
        await onAfterUpdateInTx(tx);
      }

      return {
        outcome: "CLOSED",
        domain,
        requestId: request.id,
        parentReportId: parentRef.id,
        reportId,
      };
    });
  }

  // MAINTENANCE_COST_REPORT
  const parentRef = reportHeader.maintenanceCostReport;
  if (!parentRef) {
    return {
      outcome: "BLOCKED",
      domain,
      reportId,
      reasonCode: "PARENT_REPORT_MISSING",
      reason: "Associated maintenance cost report not found.",
    };
  }

  return prisma.$transaction(async (tx) => {
    await tx.$executeRawUnsafe(
      `SELECT id FROM maintenance_requests WHERE id = $1::uuid AND organization_id = $2::uuid FOR UPDATE`,
      parentRef.maintenanceRequestId,
      organizationId,
    );

    const request = await tx.maintenanceRequest.findFirst({
      where: {
        id: parentRef.maintenanceRequestId,
        organizationId,
      },
      select: {
        id: true,
        status: true,
        executionStatus: true,
        lifecycleStage: true,
        deletedAt: true,
      },
    });

    if (!request) {
      return {
        outcome: "BLOCKED",
        domain,
        requestId: parentRef.maintenanceRequestId,
        parentReportId: parentRef.id,
        reportId,
        reasonCode: "REQUEST_NOT_FOUND",
        reason: "Maintenance request not found in this organization.",
      };
    }

    if (request.lifecycleStage === "CLOSED") {
      return {
        outcome: "ALREADY_CLOSED",
        domain,
        requestId: request.id,
        parentReportId: parentRef.id,
        reportId,
        reasonCode: "ALREADY_CLOSED",
        reason: "Maintenance request is already closed.",
      };
    }

    const parentReport = await tx.maintenanceCostReport.findFirst({
      where: {
        id: parentRef.id,
        organizationId,
        maintenanceRequestId: request.id,
      },
      select: {
        id: true,
        status: true,
        verificationStatus: true,
        currentRevisionNumber: true,
        deletedAt: true,
      },
    });

    const allReports = parentReport
      ? await tx.expenditureVerificationReport.findMany({
          where: {
            organizationId,
            maintenanceCostReportId: parentReport.id,
          },
          orderBy: [{ generatedAt: "asc" }, { id: "asc" }],
          select: {
            id: true,
            revisionId: true,
            revision: {
              select: {
                revisionNumber: true,
                decision: {
                  select: { action: true },
                },
              },
            },
          },
        })
      : [];

    const reportRecords: VerificationReportClosureRecord[] = [];
    for (const r of allReports) {
      const readiness = await getReportDistributionReadiness({
        organizationId,
        reportId: r.id,
        tx,
      });
      reportRecords.push({
        id: r.id,
        revisionId: r.revisionId,
        revisionNumber: r.revision.revisionNumber,
        decisionAction: r.revision.decision?.action ?? null,
        readiness,
      });
    }

    const decision = evaluateClosureEligibility({
      domain,
      requestDeletedAt: request.deletedAt,
      requestStatus: request.status,
      executionStatus: request.executionStatus,
      lifecycleStage: request.lifecycleStage,
      parentReportExists: parentReport !== null,
      parentReportDeletedAt: parentReport?.deletedAt ?? null,
      parentReportStatus: parentReport?.status ?? null,
      parentReportVerificationStatus: parentReport?.verificationStatus ?? null,
      currentRevisionNumber: parentReport?.currentRevisionNumber ?? null,
      verificationReports: reportRecords,
    });

    if (decision.outcome !== "ELIGIBLE") {
      return {
        outcome: decision.outcome,
        domain,
        requestId: request.id,
        parentReportId: parentRef.id,
        reportId,
        reasonCode: decision.reasonCode,
        reason: decision.reason,
        readiness: decision.blockingReadiness,
      };
    }

    assertLifecycleStageTransitionWithApproval({
      from: "REPORTING_PENDING",
      to: "CLOSED",
      fromApprovalStatus: "APPROVED",
      toApprovalStatus: "APPROVED",
      reportDistributed: true,
    });

    // Keep MaintenanceRequest.status = APPROVED and executionStatus = COMPLETED.
    // Never touch Vehicle.status or Vehicle.availability.
    const updated = await tx.maintenanceRequest.updateMany({
      where: {
        id: request.id,
        organizationId,
        deletedAt: null,
        status: "APPROVED",
        executionStatus: "COMPLETED",
        lifecycleStage: "REPORTING_PENDING",
      },
      data: {
        lifecycleStage: "CLOSED",
      },
    });

    if (updated.count === 0) {
      return {
        outcome: "ALREADY_CLOSED",
        domain,
        requestId: request.id,
        parentReportId: parentRef.id,
        reportId,
        reasonCode: "CONCURRENT_STATE_CHANGE",
        reason: "Maintenance request state changed before closure update.",
      };
    }

    if (onAfterUpdateInTx) {
      await onAfterUpdateInTx(tx);
    }

    return {
      outcome: "CLOSED",
      domain,
      requestId: request.id,
      parentReportId: parentRef.id,
      reportId,
    };
  });
}

export interface SweepReadyReportsResult {
  scannedFuel: number;
  scannedMaintenance: number;
  closedFuel: number;
  closedMaintenance: number;
  alreadyClosed: number;
  blocked: number;
  errors: number;
}

export interface SweepReadyReportsOptions {
  organizationId?: string;
  batchSize?: number;
  maxBatches?: number;
}

export const CLOSURE_SWEEP_DEFAULT_BATCH_SIZE = 50;

/**
 * Deterministic keyset-paginated recovery sweep over all `REPORTING_PENDING`
 * Fuel and Maintenance requests.
 *
 * Uses immutable `id` ascending keyset pagination so permanently blocked
 * requests (e.g., `FAILED_PERMANENT` or `missingRecipients`) can NEVER starve
 * eligible requests later in the table.
 *
 * Safe to run repeatedly and concurrently; failures are isolated per request.
 */
export async function sweepReadyReportsForClosure(
  options: SweepReadyReportsOptions = {},
): Promise<SweepReadyReportsResult> {
  const batchSize = Math.min(
    Math.max(options.batchSize ?? CLOSURE_SWEEP_DEFAULT_BATCH_SIZE, 1),
    200,
  );
  const maxBatches = Math.min(Math.max(options.maxBatches ?? 100, 1), 500);
  const orgFilter = options.organizationId
    ? { organizationId: options.organizationId }
    : {};

  const result: SweepReadyReportsResult = {
    scannedFuel: 0,
    scannedMaintenance: 0,
    closedFuel: 0,
    closedMaintenance: 0,
    alreadyClosed: 0,
    blocked: 0,
    errors: 0,
  };

  // Sweep Fuel requests using id ASC keyset cursor
  let fuelCursor: string | undefined;
  for (let batch = 0; batch < maxBatches; batch += 1) {
    const rows = await prisma.fuelRequest.findMany({
      where: {
        ...orgFilter,
        deletedAt: null,
        lifecycleStage: "REPORTING_PENDING",
        status: "PURCHASED",
        ...(fuelCursor ? { id: { gt: fuelCursor } } : {}),
      },
      orderBy: { id: "asc" },
      take: batchSize,
      select: {
        id: true,
        organizationId: true,
        purchaseReport: {
          select: {
            verificationReports: {
              orderBy: [{ generatedAt: "desc" }, { id: "desc" }],
              take: 1,
              select: { id: true },
            },
          },
        },
      },
    });

    if (rows.length === 0) break;
    fuelCursor = rows[rows.length - 1].id;
    result.scannedFuel += rows.length;

    for (const row of rows) {
      const reportId = row.purchaseReport?.verificationReports[0]?.id;
      if (!reportId) {
        result.blocked += 1;
        continue;
      }
      try {
        const res = await tryCloseExpenditureRequest({
          organizationId: row.organizationId,
          reportId,
        });
        if (res.outcome === "CLOSED") result.closedFuel += 1;
        else if (res.outcome === "ALREADY_CLOSED") result.alreadyClosed += 1;
        else result.blocked += 1;
      } catch (err) {
        result.errors += 1;
        console.error(
          JSON.stringify({
            event: "EXPENDITURE_CLOSURE_SWEEP_ITEM_FAILED",
            domain: "FUEL_PURCHASE_REPORT",
            organizationId: row.organizationId,
            requestId: row.id,
            reportId,
            errorCode:
              err && typeof err === "object" && "code" in err
                ? String((err as { code?: unknown }).code)
                : undefined,
            message:
              err instanceof Error
                ? err.message.slice(0, 300)
                : "Unknown closure error",
          }),
        );
      }
    }

    if (rows.length < batchSize) break;
  }

  // Sweep Maintenance requests using id ASC keyset cursor
  let maintCursor: string | undefined;
  for (let batch = 0; batch < maxBatches; batch += 1) {
    const rows = await prisma.maintenanceRequest.findMany({
      where: {
        ...orgFilter,
        deletedAt: null,
        lifecycleStage: "REPORTING_PENDING",
        status: "APPROVED",
        executionStatus: "COMPLETED",
        ...(maintCursor ? { id: { gt: maintCursor } } : {}),
      },
      orderBy: { id: "asc" },
      take: batchSize,
      select: {
        id: true,
        organizationId: true,
        costReport: {
          select: {
            verificationReports: {
              orderBy: [{ generatedAt: "desc" }, { id: "desc" }],
              take: 1,
              select: { id: true },
            },
          },
        },
      },
    });

    if (rows.length === 0) break;
    maintCursor = rows[rows.length - 1].id;
    result.scannedMaintenance += rows.length;

    for (const row of rows) {
      const reportId = row.costReport?.verificationReports[0]?.id;
      if (!reportId) {
        result.blocked += 1;
        continue;
      }
      try {
        const res = await tryCloseExpenditureRequest({
          organizationId: row.organizationId,
          reportId,
        });
        if (res.outcome === "CLOSED") result.closedMaintenance += 1;
        else if (res.outcome === "ALREADY_CLOSED") result.alreadyClosed += 1;
        else result.blocked += 1;
      } catch (err) {
        result.errors += 1;
        console.error(
          JSON.stringify({
            event: "EXPENDITURE_CLOSURE_SWEEP_ITEM_FAILED",
            domain: "MAINTENANCE_COST_REPORT",
            organizationId: row.organizationId,
            requestId: row.id,
            reportId,
            errorCode:
              err && typeof err === "object" && "code" in err
                ? String((err as { code?: unknown }).code)
                : undefined,
            message:
              err instanceof Error
                ? err.message.slice(0, 300)
                : "Unknown closure error",
          }),
        );
      }
    }

    if (rows.length < batchSize) break;
  }

  return result;
}
