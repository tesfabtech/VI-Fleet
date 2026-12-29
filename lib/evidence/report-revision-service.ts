import "server-only";

import {
  Prisma,
  type ExpenditureVerificationAction,
} from "@prisma/client";
import { prisma } from "@/lib/prisma";
import {
  assertLifecycleStageTransitionWithApproval,
  evaluateEvidenceSubmissionOwnership,
  OperationalLifecycleError,
} from "@/lib/operational-lifecycle";
import { evaluateEvidenceVerifierEligibility } from "@/lib/operational-lifecycle/responsibilities";
import {
  validateFuelFinancials,
  validateMaintenancePartsAndTotals,
  validatePhoneNumber,
  validateRequiredEvidenceCategories,
  validateVerificationDecisionReason,
  type MaintenancePartLineInput,
} from "./expenditure-lifecycle";
import { generateVerificationReportInTx } from "./verification-report-service";
import { enqueueReportDistributionsInTx } from "./report-distribution-service";

export interface FuelDraftInput {
  organizationId: string;
  actorUserId: string;
  actorOrganizationId: string | null;
  fuelRequestId: string;
  actualLiters: number | string;
  actualUnitPrice: number | string;
  actualTotalCost: number | string;
  actualOdometer?: number | string | null;
  transactionDate: Date;
  stationProvider: string;
  supplierPhone: string;
  receiptNumber?: string | null;
  paymentReference?: string | null;
}

export interface MaintenanceDraftInput {
  organizationId: string;
  actorUserId: string;
  actorOrganizationId: string | null;
  maintenanceRequestId: string;
  actualCost: number | string;
  parts: MaintenancePartLineInput[];
  labourCost: number | string;
  otherCharges?: number | string | null;
  serviceProvider: string;
  serviceProviderPhone: string;
  serviceDate: Date;
  odometer?: number | string | null;
  workReport: string;
  daysInGarage: number;
}

/**
 * Resolves a Prisma P2002 unique-constraint error for `idempotency_key` outside
 * an aborted interactive transaction. Only handles `idempotency_key` collisions;
 * rethrows every unrelated database error untouched.
 */
function isIdempotencyKeyUniqueViolation(err: unknown): boolean {
  if (!(err instanceof Prisma.PrismaClientKnownRequestError) || err.code !== "P2002") {
    return false;
  }
  const target = err.meta?.target;
  if (Array.isArray(target)) {
    return target.some((t) => String(t).includes("idempotency_key") || String(t).includes("idempotencyKey"));
  }
  const msg = `${String(target ?? "")} ${err.message}`.toLowerCase();
  return msg.includes("idempotency_key") || msg.includes("idempotencykey") || msg.includes("exp_rev_org_idem_key");
}

async function recoverIdempotentRevision(params: {
  organizationId: string;
  idempotencyKey: string;
  expectedDomain: "FUEL_PURCHASE_REPORT" | "MAINTENANCE_COST_REPORT";
  expectedReportId: string;
}) {
  const dup = await prisma.expenditureReportRevision.findUnique({
    where: {
      organizationId_idempotencyKey: {
        organizationId: params.organizationId,
        idempotencyKey: params.idempotencyKey,
      },
    },
  });
  if (!dup) return null;

  const matchesParent =
    params.expectedDomain === "FUEL_PURCHASE_REPORT"
      ? dup.fuelPurchaseReportId === params.expectedReportId
      : dup.maintenanceCostReportId === params.expectedReportId;

  if (dup.domain !== params.expectedDomain || !matchesParent) {
    throw new OperationalLifecycleError(
      "Idempotency key is already associated with a different report or domain.",
      "IDEMPOTENCY_KEY_CONFLICT",
      409,
    );
  }
  return { revision: dup, deduplicated: true };
}

/**
 * Resolves the workflow instance associated with a Fuel or Maintenance request
 * so verifier resolution uses the immutable instance snapshot (Issue #83/#87).
 */
async function findWorkflowInstanceIdForRequest(
  tx: Prisma.TransactionClient,
  organizationId: string,
  entityType: "FUEL_REQUEST" | "MAINTENANCE_REQUEST",
  entityId: string,
): Promise<string | null> {
  const wf = await tx.approvalWorkflowInstance.findFirst({
    where: {
      organizationId,
      entityType,
      entityId,
    },
    orderBy: { createdAt: "desc" },
    select: { id: true },
  });
  return wf?.id ?? null;
}

/**
 * Creates or updates a Fuel evidence report DRAFT for the original requester.
 * Verifiers cannot see or decide drafts.
 */
export async function saveFuelEvidenceDraft(input: FuelDraftInput) {
  const stationProvider = input.stationProvider.trim();
  if (!stationProvider) {
    throw new OperationalLifecycleError(
      "stationProvider is required.",
      "MISSING_SUPPLIER_NAME",
      400,
    );
  }
  const supplierPhone = validatePhoneNumber(input.supplierPhone, "supplierPhone");

  return prisma.$transaction(async (tx) => {
    await tx.$executeRawUnsafe(
      `SELECT id FROM fuel_requests WHERE id = $1::uuid AND organization_id = $2::uuid FOR UPDATE`,
      input.fuelRequestId,
      input.organizationId,
    );

    const request = await tx.fuelRequest.findFirst({
      where: {
        id: input.fuelRequestId,
        organizationId: input.organizationId,
        deletedAt: null,
      },
      select: {
        id: true,
        vehicleId: true,
        requestedById: true,
        status: true,
        estimatedTotalCost: true,
      },
    });

    if (!request) {
      throw new OperationalLifecycleError(
        "Fuel request not found in this organization.",
        "REQUEST_NOT_FOUND",
        404,
      );
    }

    const ownership = evaluateEvidenceSubmissionOwnership({
      actorUserId: input.actorUserId,
      actorOrganizationId: input.actorOrganizationId,
      targetOrganizationId: input.organizationId,
      originalRequesterId: request.requestedById,
    });
    if (!ownership.allowed) {
      throw new OperationalLifecycleError(
        "Only the original requester may create or edit fuel evidence drafts.",
        "EVIDENCE_OWNER_REQUIRED",
        403,
      );
    }

    if (!["APPROVED", "PURCHASED"].includes(request.status)) {
      throw new OperationalLifecycleError(
        `Fuel request in status "${request.status}" cannot accept an evidence draft.`,
        "INVALID_REQUEST_STATUS",
        409,
      );
    }

    const financials = validateFuelFinancials({
      actualLiters: input.actualLiters,
      actualUnitPrice: input.actualUnitPrice,
      actualTotalCost: input.actualTotalCost,
      approvedTotalCostLimit: request.estimatedTotalCost,
    });

    const existing = await tx.fuelPurchaseReport.findFirst({
      where: {
        organizationId: input.organizationId,
        fuelRequestId: request.id,
        deletedAt: null,
      },
    });

    if (existing) {
      if (existing.status !== "DRAFT" && existing.status !== "RETURNED") {
        throw new OperationalLifecycleError(
          `Cannot modify fuel evidence report while status is "${existing.status}".`,
          "REPORT_NOT_EDITABLE",
          409,
        );
      }

      return tx.fuelPurchaseReport.update({
        where: { id: existing.id },
        data: {
          actualLiters: financials.actualLiters,
          actualUnitPrice: financials.actualUnitPrice,
          actualTotalCost: financials.actualTotalCost,
          actualOdometer:
            input.actualOdometer !== null && input.actualOdometer !== undefined
              ? new Prisma.Decimal(input.actualOdometer)
              : null,
          transactionDate: input.transactionDate,
          stationProvider,
          supplierPhone,
          receiptNumber: input.receiptNumber?.trim() || null,
          paymentReference: input.paymentReference?.trim() || null,
          status: "DRAFT",
        },
      });
    }

    return tx.fuelPurchaseReport.create({
      data: {
        organizationId: input.organizationId,
        fuelRequestId: request.id,
        vehicleId: request.vehicleId,
        actualLiters: financials.actualLiters,
        actualUnitPrice: financials.actualUnitPrice,
        actualTotalCost: financials.actualTotalCost,
        actualOdometer:
          input.actualOdometer !== null && input.actualOdometer !== undefined
            ? new Prisma.Decimal(input.actualOdometer)
            : null,
        transactionDate: input.transactionDate,
        stationProvider,
        supplierPhone,
        receiptNumber: input.receiptNumber?.trim() || null,
        paymentReference: input.paymentReference?.trim() || null,
        status: "DRAFT",
        verificationStatus: "PENDING",
        submittedById: input.actorUserId,
        currentRevisionNumber: 0,
      },
    });
  });
}

/**
 * Submits (or resubmits) a Fuel evidence draft as a new immutable ExpenditureReportRevision.
 */
export async function submitFuelEvidenceDraft(params: {
  organizationId: string;
  actorUserId: string;
  actorOrganizationId: string | null;
  reportId: string;
  idempotencyKey?: string | null;
  now?: Date;
}) {
  const {
    organizationId,
    actorUserId,
    actorOrganizationId,
    reportId,
    idempotencyKey = null,
    now = new Date(),
  } = params;

  if (idempotencyKey) {
    const recovered = await recoverIdempotentRevision({
      organizationId,
      idempotencyKey,
      expectedDomain: "FUEL_PURCHASE_REPORT",
      expectedReportId: reportId,
    });
    if (recovered) return recovered;
  }

  try {
    return await prisma.$transaction(async (tx) => {
    await tx.$executeRawUnsafe(
      `SELECT id FROM fuel_purchase_reports WHERE id = $1::uuid AND organization_id = $2::uuid FOR UPDATE`,
      reportId,
      organizationId,
    );

    if (idempotencyKey) {
      const inTxDup = await tx.expenditureReportRevision.findUnique({
        where: { organizationId_idempotencyKey: { organizationId, idempotencyKey } },
      });
      if (inTxDup) {
        if (
          inTxDup.domain !== "FUEL_PURCHASE_REPORT" ||
          inTxDup.fuelPurchaseReportId !== reportId
        ) {
          throw new OperationalLifecycleError(
            "Idempotency key is already associated with a different report or domain.",
            "IDEMPOTENCY_KEY_CONFLICT",
            409,
          );
        }
        return { revision: inTxDup, deduplicated: true };
      }
    }

    const report = await tx.fuelPurchaseReport.findFirst({
      where: { id: reportId, organizationId, deletedAt: null },
      include: {
        fuelRequest: {
          include: {
            vehicle: { select: { id: true, registrationNumber: true, fuelType: true } },
            trip: { select: { id: true, status: true } },
          },
        },
      },
    });
    if (!report) {
      throw new OperationalLifecycleError(
        "Fuel evidence draft not found in this organization.",
        "REPORT_NOT_FOUND",
        404,
      );
    }

    const ownership = evaluateEvidenceSubmissionOwnership({
      actorUserId,
      actorOrganizationId,
      targetOrganizationId: organizationId,
      originalRequesterId: report.fuelRequest.requestedById,
    });
    if (!ownership.allowed) {
      throw new OperationalLifecycleError(
        "Only the original requester may submit fuel evidence.",
        "EVIDENCE_OWNER_REQUIRED",
        403,
      );
    }

    if (report.status !== "DRAFT") {
      throw new OperationalLifecycleError(
        `Only DRAFT fuel reports can be submitted (current: "${report.status}").`,
        "REPORT_NOT_DRAFT",
        409,
      );
    }

    const financials = validateFuelFinancials({
      actualLiters: report.actualLiters,
      actualUnitPrice: report.actualUnitPrice,
      actualTotalCost: report.actualTotalCost,
      approvedTotalCostLimit: report.fuelRequest.estimatedTotalCost,
    });
    const supplierPhone = validatePhoneNumber(
      report.supplierPhone,
      "supplierPhone",
    );

    const draftAttachments = await tx.expenditureEvidence.findMany({
      where: {
        organizationId,
        entityType: "fuel_purchase_report",
        entityId: report.id,
        revisionId: null,
      },
      select: { id: true, category: true, fileName: true, mimeType: true, sizeBytes: true },
    });
    validateRequiredEvidenceCategories({
      domain: "FUEL",
      presentCategories: draftAttachments.map((a) => a.category),
    });

    // Validate lifecycle transition (preserving legacy null compatibility explicitly)
    const currentStage = report.fuelRequest.lifecycleStage;
    if (currentStage !== null) {
      assertLifecycleStageTransitionWithApproval({
        from: currentStage,
        to: "EVIDENCE_SUBMITTED",
        fromApprovalStatus: report.fuelRequest.status,
        toApprovalStatus: report.fuelRequest.status === "APPROVED" ? "PURCHASED" : report.fuelRequest.status,
      });
    }

    const nextRevisionNumber = report.currentRevisionNumber + 1;

    const revision = await tx.expenditureReportRevision.create({
      data: {
        organizationId,
        domain: "FUEL_PURCHASE_REPORT",
        fuelPurchaseReportId: report.id,
        revisionNumber: nextRevisionNumber,
        idempotencyKey,
        submittedById: actorUserId,
        submittedAt: now,
        payloadSnapshot: {
          domain: "FUEL_PURCHASE_REPORT",
          revisionNumber: nextRevisionNumber,
          actualLiters: financials.actualLiters.toString(),
          actualUnitPrice: financials.actualUnitPrice.toString(),
          actualTotalCost: financials.actualTotalCost.toString(),
          actualOdometer: report.actualOdometer?.toString() ?? null,
          transactionDate: report.transactionDate.toISOString(),
          stationProvider: report.stationProvider,
          supplierPhone,
          receiptNumber: report.receiptNumber,
          paymentReference: report.paymentReference,
          approvedRequestContext: {
            fuelRequestId: report.fuelRequest.id,
            requestType: report.fuelRequest.requestType,
            vehicleId: report.fuelRequest.vehicle.id,
            vehicleRegistration: report.fuelRequest.vehicle.registrationNumber,
            tripId: report.fuelRequest.trip?.id ?? null,
            estimatedLiters: report.fuelRequest.estimatedLiters.toString(),
            estimatedUnitPrice: report.fuelRequest.estimatedUnitPrice?.toString() ?? null,
            estimatedTotalCost: report.fuelRequest.estimatedTotalCost.toString(),
            purpose: report.fuelRequest.purpose,
            approvalStatus: report.fuelRequest.status,
          },
          attachments: draftAttachments.map((a) => ({
            id: a.id,
            category: a.category,
            fileName: a.fileName,
            mimeType: a.mimeType,
            sizeBytes: a.sizeBytes,
          })),
        },
      },
    });

    // Bind draft attachments immutably to this revision
    await tx.expenditureEvidence.updateMany({
      where: {
        id: { in: draftAttachments.map((a) => a.id) },
        organizationId,
        revisionId: null,
      },
      data: { revisionId: revision.id },
    });

    await tx.fuelPurchaseReport.update({
      where: { id: report.id },
      data: {
        status: "SUBMITTED",
        verificationStatus: "PENDING",
        currentRevisionNumber: nextRevisionNumber,
        submittedAt: now,
        submittedById: actorUserId,
      },
    });

    await tx.fuelRequest.update({
      where: { id: report.fuelRequest.id },
      data: {
        status: report.fuelRequest.status === "FULFILLED" ? "FULFILLED" : "PURCHASED",
        lifecycleStage: "EVIDENCE_SUBMITTED",
        purchaseActionAt: report.fuelRequest.purchaseActionAt ?? now,
      },
    });

    return { revision, deduplicated: false };
    });
  } catch (err) {
    if (idempotencyKey && isIdempotencyKeyUniqueViolation(err)) {
      const recovered = await recoverIdempotentRevision({
        organizationId,
        idempotencyKey,
        expectedDomain: "FUEL_PURCHASE_REPORT",
        expectedReportId: reportId,
      });
      if (recovered) return recovered;
    }
    throw err;
  }
}

/**
 * Decides (VERIFY, RETURN, or REJECT) on the latest submitted ExpenditureReportRevision.
 * Guarantees:
 * - Eligible verifier role + independent verification permission + non-self-verification.
 * - Immutable append-only ExpenditureVerificationDecision (unique per revision).
 * - Mandatory non-empty reason for RETURN and REJECT.
 * - Original approval status preserved intact; VERIFY ends at EVIDENCE_VERIFIED (Task 4 owns closure).
 */
export async function decideExpenditureRevision(params: {
  organizationId: string;
  actorUserId: string;
  actorOrganizationId: string | null;
  revisionId: string;
  action: ExpenditureVerificationAction;
  reason?: string | null;
  now?: Date;
}) {
  const {
    organizationId,
    actorUserId,
    actorOrganizationId,
    revisionId,
    action,
    now = new Date(),
  } = params;

  const normalizedReason = validateVerificationDecisionReason(
    action,
    params.reason,
  );

  return prisma.$transaction(async (tx) => {
    // Acquire parent report row lock BEFORE revision row lock to match the lock
    // order used by submitFuelEvidenceDraft / submitMaintenanceEvidenceDraft and
    // eliminate deadlock risk across concurrent submit/edit vs decide transactions.
    const meta = await tx.expenditureReportRevision.findFirst({
      where: { id: revisionId, organizationId },
      select: {
        domain: true,
        fuelPurchaseReportId: true,
        maintenanceCostReportId: true,
      },
    });
    if (!meta) {
      throw new OperationalLifecycleError(
        "Submitted evidence revision not found in this organization.",
        "REVISION_NOT_FOUND",
        404,
      );
    }

    if (meta.domain === "FUEL_PURCHASE_REPORT" && meta.fuelPurchaseReportId) {
      await tx.$executeRawUnsafe(
        `SELECT id FROM fuel_purchase_reports WHERE id = $1::uuid AND organization_id = $2::uuid FOR UPDATE`,
        meta.fuelPurchaseReportId,
        organizationId,
      );
    } else if (
      meta.domain === "MAINTENANCE_COST_REPORT" &&
      meta.maintenanceCostReportId
    ) {
      await tx.$executeRawUnsafe(
        `SELECT id FROM maintenance_cost_reports WHERE id = $1::uuid AND organization_id = $2::uuid FOR UPDATE`,
        meta.maintenanceCostReportId,
        organizationId,
      );
    }

    await tx.$executeRawUnsafe(
      `SELECT id FROM expenditure_report_revisions WHERE id = $1::uuid AND organization_id = $2::uuid FOR UPDATE`,
      revisionId,
      organizationId,
    );

    const revision = await tx.expenditureReportRevision.findFirst({
      where: { id: revisionId, organizationId },
      include: {
        decision: true,
        fuelPurchaseReport: {
          include: { fuelRequest: true },
        },
        maintenanceCostReport: {
          include: { maintenanceRequest: true },
        },
      },
    });

    if (!revision) {
      throw new OperationalLifecycleError(
        "Submitted evidence revision not found in this organization.",
        "REVISION_NOT_FOUND",
        404,
      );
    }

    if (revision.decision) {
      throw new OperationalLifecycleError(
        `This revision already has a final verification decision (${revision.decision.action}).`,
        "REVISION_ALREADY_DECIDED",
        409,
      );
    }

    const isFuel = revision.domain === "FUEL_PURCHASE_REPORT";
    const parentReport = isFuel
      ? revision.fuelPurchaseReport
      : revision.maintenanceCostReport;
    const parentRequest = isFuel
      ? revision.fuelPurchaseReport?.fuelRequest
      : revision.maintenanceCostReport?.maintenanceRequest;

    if (!parentReport || !parentRequest) {
      throw new OperationalLifecycleError(
        "Parent report or request not found.",
        "PARENT_NOT_FOUND",
        404,
      );
    }

    if (parentReport.status !== "SUBMITTED") {
      throw new OperationalLifecycleError(
        `Cannot decide a report while status is "${parentReport.status}". Expected "SUBMITTED".`,
        "REPORT_NOT_SUBMITTED",
        409,
      );
    }

    if (revision.revisionNumber !== parentReport.currentRevisionNumber) {
      throw new OperationalLifecycleError(
        "Cannot decide a stale revision. Decide the latest submitted revision.",
        "STALE_REVISION",
        409,
      );
    }

    const workflowInstanceId = await findWorkflowInstanceIdForRequest(
      tx,
      organizationId,
      isFuel ? "FUEL_REQUEST" : "MAINTENANCE_REQUEST",
      parentRequest.id,
    );

    const eligibility = await evaluateEvidenceVerifierEligibility({
      organizationId,
      userId: actorUserId,
      userOrganizationId: actorOrganizationId,
      domain: isFuel ? "FUEL" : "MAINTENANCE",
      submittedById: revision.submittedById,
      originalRequesterId: parentRequest.requestedById,
      workflowInstanceId,
      tx,
    });

    if (!eligibility.allowed) {
      throw new OperationalLifecycleError(
        eligibility.reason ?? "You are not authorized to verify this evidence.",
        "VERIFIER_NOT_ELIGIBLE",
        403,
      );
    }

    const nextStage =
      action === "VERIFY"
        ? "EVIDENCE_VERIFIED"
        : action === "RETURN"
          ? "EVIDENCE_RETURNED"
          : "REJECTED";

    if (parentRequest.lifecycleStage !== null) {
      assertLifecycleStageTransitionWithApproval({
        from: parentRequest.lifecycleStage,
        to: nextStage,
        fromApprovalStatus: parentRequest.status,
        toApprovalStatus: parentRequest.status, // Original approval ALWAYS preserved!
      });
    }

    const decision = await tx.expenditureVerificationDecision.create({
      data: {
        organizationId,
        revisionId: revision.id,
        action,
        decidedById: actorUserId,
        decidedAt: now,
        reason: normalizedReason,
      },
    });

    const reportStatus =
      action === "VERIFY"
        ? "VERIFIED"
        : action === "RETURN"
          ? "RETURNED"
          : "REJECTED";
    const verificationStatus =
      action === "VERIFY"
        ? "VERIFIED"
        : action === "RETURN"
          ? "RETURNED"
          : "REJECTED";

    let verificationReport = null;
    let distributionEnqueue: { enqueuedCount: number; missingRecipients: boolean } | null = null;
    let finalLifecycleStage = nextStage;

    if (action === "VERIFY") {
      verificationReport = await generateVerificationReportInTx({
        tx,
        organizationId,
        domain: revision.domain,
        decisionId: decision.id,
        revisionId: revision.id,
        parentReportId: parentReport.id,
        requestId: parentRequest.id,
        generatedById: actorUserId,
        verifiedAt: now,
        verificationReason: normalizedReason,
      });

      // Atomically enqueue durable IN_APP distribution records (NO Alert creation in TX!)
      distributionEnqueue = await enqueueReportDistributionsInTx({
        tx,
        organizationId,
        reportId: verificationReport.id,
        now,
      });

      // Transition EVIDENCE_VERIFIED -> REPORTING_PENDING atomically with report creation.
      // Never jump directly to CLOSED (Task 4.3 owns closure after distribution).
      assertLifecycleStageTransitionWithApproval({
        from: "EVIDENCE_VERIFIED",
        to: "REPORTING_PENDING",
        fromApprovalStatus: parentRequest.status,
        toApprovalStatus: parentRequest.status,
      });
      finalLifecycleStage = "REPORTING_PENDING";
    }

    if (isFuel) {
      await tx.fuelPurchaseReport.update({
        where: { id: parentReport.id },
        data: {
          status: reportStatus,
          verificationStatus,
          verifiedById: actorUserId,
          verifiedAt: now,
          verificationNotes: normalizedReason,
        },
      });
      // Keep FuelRequest.status at PURCHASED (Task 4.3 owns FULFILLED / CLOSED!)
      await tx.fuelRequest.update({
        where: { id: parentRequest.id },
        data: { lifecycleStage: finalLifecycleStage },
      });
    } else {
      await tx.maintenanceCostReport.update({
        where: { id: parentReport.id },
        data: {
          status: reportStatus,
          verificationStatus,
          verifiedById: actorUserId,
          verifiedAt: now,
          verificationNotes: normalizedReason,
        },
      });
      // Keep MaintenanceRequest.status APPROVED and executionStatus COMPLETED!
      await tx.maintenanceRequest.update({
        where: { id: parentRequest.id },
        data: { lifecycleStage: finalLifecycleStage },
      });
    }

    return {
      decision,
      verificationReport,
      distributionEnqueue,
      nextStage: finalLifecycleStage,
    };
  });
}

/**
 * Creates or updates a Maintenance evidence report DRAFT for the original requester.
 */
export async function saveMaintenanceEvidenceDraft(input: MaintenanceDraftInput) {
  const serviceProvider = input.serviceProvider.trim();
  if (!serviceProvider) {
    throw new OperationalLifecycleError(
      "serviceProvider is required.",
      "MISSING_PROVIDER_NAME",
      400,
    );
  }
  const serviceProviderPhone = validatePhoneNumber(
    input.serviceProviderPhone,
    "serviceProviderPhone",
  );
  const workReport = input.workReport.trim();
  if (!workReport) {
    throw new OperationalLifecycleError(
      "Written maintenance workReport is required.",
      "MISSING_WORK_REPORT",
      400,
    );
  }
  if (!Number.isInteger(input.daysInGarage) || input.daysInGarage < 0) {
    throw new OperationalLifecycleError(
      "daysInGarage must be a non-negative integer.",
      "INVALID_DAYS_IN_GARAGE",
      400,
    );
  }

  return prisma.$transaction(async (tx) => {
    await tx.$executeRawUnsafe(
      `SELECT id FROM maintenance_requests WHERE id = $1::uuid AND organization_id = $2::uuid FOR UPDATE`,
      input.maintenanceRequestId,
      input.organizationId,
    );

    const request = await tx.maintenanceRequest.findFirst({
      where: {
        id: input.maintenanceRequestId,
        organizationId: input.organizationId,
        deletedAt: null,
      },
      select: {
        id: true,
        vehicleId: true,
        requestedById: true,
        status: true,
        executionStatus: true,
        lifecycleStage: true,
        estimatedCost: true,
      },
    });

    if (!request) {
      throw new OperationalLifecycleError(
        "Maintenance request not found in this organization.",
        "REQUEST_NOT_FOUND",
        404,
      );
    }

    const ownership = evaluateEvidenceSubmissionOwnership({
      actorUserId: input.actorUserId,
      actorOrganizationId: input.actorOrganizationId,
      targetOrganizationId: input.organizationId,
      originalRequesterId: request.requestedById,
    });
    if (!ownership.allowed) {
      throw new OperationalLifecycleError(
        "Only the original requester may create or edit maintenance evidence drafts.",
        "EVIDENCE_OWNER_REQUIRED",
        403,
      );
    }

    if (request.status !== "APPROVED") {
      throw new OperationalLifecycleError(
        `Maintenance request in status "${request.status}" cannot accept an evidence draft. Request must be APPROVED.`,
        "INVALID_REQUEST_STATUS",
        409,
      );
    }
    if (request.executionStatus !== "COMPLETED") {
      throw new OperationalLifecycleError(
        `Maintenance execution must be COMPLETED before submitting evidence (current: "${request.executionStatus}").`,
        "EXECUTION_NOT_COMPLETED",
        409,
      );
    }
    if (
      request.lifecycleStage !== null &&
      request.lifecycleStage !== "AWAITING_EVIDENCE" &&
      request.lifecycleStage !== "EVIDENCE_RETURNED"
    ) {
      throw new OperationalLifecycleError(
        `Maintenance request lifecycle stage "${request.lifecycleStage}" cannot accept an evidence draft.`,
        "INVALID_LIFECYCLE_STAGE",
        409,
      );
    }

    const financials = validateMaintenancePartsAndTotals({
      parts: input.parts,
      labourCost: input.labourCost,
      otherCharges: input.otherCharges,
      actualCost: input.actualCost,
      approvedCostLimit: request.estimatedCost,
    });

    const existing = await tx.maintenanceCostReport.findFirst({
      where: {
        organizationId: input.organizationId,
        maintenanceRequestId: request.id,
        deletedAt: null,
      },
    });

    if (existing) {
      if (existing.status !== "DRAFT" && existing.status !== "RETURNED") {
        throw new OperationalLifecycleError(
          `Cannot modify maintenance evidence report while status is "${existing.status}".`,
          "REPORT_NOT_EDITABLE",
          409,
        );
      }
      return tx.maintenanceCostReport.update({
        where: { id: existing.id },
        data: {
          actualCost: financials.actualCost,
          partsCost: financials.partsTotal,
          labourCost: financials.labourCost,
          otherCharges: financials.otherCharges,
          serviceProvider,
          serviceProviderPhone,
          serviceDate: input.serviceDate,
          odometer:
            input.odometer !== null && input.odometer !== undefined
              ? new Prisma.Decimal(input.odometer)
              : null,
          workReport,
          daysInGarage: input.daysInGarage,
          status: "DRAFT",
        },
      });
    }

    return tx.maintenanceCostReport.create({
      data: {
        organizationId: input.organizationId,
        maintenanceRequestId: request.id,
        vehicleId: request.vehicleId,
        actualCost: financials.actualCost,
        partsCost: financials.partsTotal,
        labourCost: financials.labourCost,
        otherCharges: financials.otherCharges,
        serviceProvider,
        serviceProviderPhone,
        serviceDate: input.serviceDate,
        odometer:
          input.odometer !== null && input.odometer !== undefined
            ? new Prisma.Decimal(input.odometer)
            : null,
        workReport,
        daysInGarage: input.daysInGarage,
        status: "DRAFT",
        verificationStatus: "PENDING",
        submittedById: input.actorUserId,
        currentRevisionNumber: 0,
      },
    });
  });
}

/**
 * Submits (or resubmits) a Maintenance evidence draft as a new immutable revision
 * with normalized MaintenanceCostReportPartItem records and revision-owned attachments.
 */
export async function submitMaintenanceEvidenceDraft(params: {
  organizationId: string;
  actorUserId: string;
  actorOrganizationId: string | null;
  reportId: string;
  parts: MaintenancePartLineInput[];
  idempotencyKey?: string | null;
  now?: Date;
}) {
  const {
    organizationId,
    actorUserId,
    actorOrganizationId,
    reportId,
    parts,
    idempotencyKey = null,
    now = new Date(),
  } = params;

  if (idempotencyKey) {
    const recovered = await recoverIdempotentRevision({
      organizationId,
      idempotencyKey,
      expectedDomain: "MAINTENANCE_COST_REPORT",
      expectedReportId: reportId,
    });
    if (recovered) return recovered;
  }

  try {
    return await prisma.$transaction(async (tx) => {
    await tx.$executeRawUnsafe(
      `SELECT id FROM maintenance_cost_reports WHERE id = $1::uuid AND organization_id = $2::uuid FOR UPDATE`,
      reportId,
      organizationId,
    );

    if (idempotencyKey) {
      const inTxDup = await tx.expenditureReportRevision.findUnique({
        where: { organizationId_idempotencyKey: { organizationId, idempotencyKey } },
      });
      if (inTxDup) {
        if (
          inTxDup.domain !== "MAINTENANCE_COST_REPORT" ||
          inTxDup.maintenanceCostReportId !== reportId
        ) {
          throw new OperationalLifecycleError(
            "Idempotency key is already associated with a different report or domain.",
            "IDEMPOTENCY_KEY_CONFLICT",
            409,
          );
        }
        return { revision: inTxDup, deduplicated: true };
      }
    }

    const report = await tx.maintenanceCostReport.findFirst({
      where: { id: reportId, organizationId, deletedAt: null },
      include: {
        maintenanceRequest: {
          include: {
            vehicle: { select: { id: true, registrationNumber: true } },
            preventiveOccurrence: {
              select: { id: true, workOrderNumber: true, workOrderSnapshot: true },
            },
          },
        },
      },
    });
    if (!report) {
      throw new OperationalLifecycleError(
        "Maintenance evidence draft not found in this organization.",
        "REPORT_NOT_FOUND",
        404,
      );
    }

    const ownership = evaluateEvidenceSubmissionOwnership({
      actorUserId,
      actorOrganizationId,
      targetOrganizationId: organizationId,
      originalRequesterId: report.maintenanceRequest.requestedById,
    });
    if (!ownership.allowed) {
      throw new OperationalLifecycleError(
        "Only the original requester may submit maintenance evidence.",
        "EVIDENCE_OWNER_REQUIRED",
        403,
      );
    }

    if (report.status !== "DRAFT") {
      throw new OperationalLifecycleError(
        `Only DRAFT maintenance reports can be submitted (current: "${report.status}").`,
        "REPORT_NOT_DRAFT",
        409,
      );
    }

    const financials = validateMaintenancePartsAndTotals({
      parts,
      labourCost: report.labourCost ?? 0,
      otherCharges: report.otherCharges ?? 0,
      actualCost: report.actualCost,
      approvedCostLimit: report.maintenanceRequest.estimatedCost,
    });

    if (!report.workReport?.trim()) {
      throw new OperationalLifecycleError(
        "Written maintenance workReport is required.",
        "MISSING_WORK_REPORT",
        400,
      );
    }
    const serviceProviderPhone = validatePhoneNumber(
      report.serviceProviderPhone,
      "serviceProviderPhone",
    );
    if (report.daysInGarage === null || report.daysInGarage < 0) {
      throw new OperationalLifecycleError(
        "daysInGarage must be a non-negative integer.",
        "INVALID_DAYS_IN_GARAGE",
        400,
      );
    }

    const draftAttachments = await tx.expenditureEvidence.findMany({
      where: {
        organizationId,
        entityType: "maintenance_cost_report",
        entityId: report.id,
        revisionId: null,
      },
      select: { id: true, category: true, fileName: true, mimeType: true, sizeBytes: true },
    });
    validateRequiredEvidenceCategories({
      domain: "MAINTENANCE",
      presentCategories: draftAttachments.map((a) => a.category),
    });

    if (report.maintenanceRequest.lifecycleStage !== null) {
      assertLifecycleStageTransitionWithApproval({
        from: report.maintenanceRequest.lifecycleStage,
        to: "EVIDENCE_SUBMITTED",
        fromApprovalStatus: report.maintenanceRequest.status,
        toApprovalStatus: report.maintenanceRequest.status,
      });
    }

    const nextRevisionNumber = report.currentRevisionNumber + 1;

    const revision = await tx.expenditureReportRevision.create({
      data: {
        organizationId,
        domain: "MAINTENANCE_COST_REPORT",
        maintenanceCostReportId: report.id,
        revisionNumber: nextRevisionNumber,
        idempotencyKey,
        submittedById: actorUserId,
        submittedAt: now,
        payloadSnapshot: {
          domain: "MAINTENANCE_COST_REPORT",
          revisionNumber: nextRevisionNumber,
          actualCost: financials.actualCost.toString(),
          partsCost: financials.partsTotal.toString(),
          labourCost: financials.labourCost.toString(),
          otherCharges: financials.otherCharges.toString(),
          serviceProvider: report.serviceProvider,
          serviceProviderPhone,
          serviceDate: report.serviceDate.toISOString(),
          odometer: report.odometer?.toString() ?? null,
          workReport: report.workReport,
          daysInGarage: report.daysInGarage,
          parts: financials.normalizedParts.map((p) => ({
            partName: p.partName,
            partNumber: p.partNumber,
            quantity: p.quantity.toString(),
            unitPrice: p.unitPrice.toString(),
            totalPrice: p.totalPrice.toString(),
            notes: p.notes,
          })),
          approvedRequestContext: {
            maintenanceRequestId: report.maintenanceRequest.id,
            maintenanceType: report.maintenanceRequest.maintenanceType,
            title: report.maintenanceRequest.title,
            description: report.maintenanceRequest.description,
            estimatedCost: report.maintenanceRequest.estimatedCost?.toString() ?? null,
            vehicleId: report.maintenanceRequest.vehicle.id,
            vehicleRegistration: report.maintenanceRequest.vehicle.registrationNumber,
            workOrderNumber: report.maintenanceRequest.preventiveOccurrence?.workOrderNumber ?? null,
            approvalStatus: report.maintenanceRequest.status,
          },
          attachments: draftAttachments.map((a) => ({
            id: a.id,
            category: a.category,
            fileName: a.fileName,
            mimeType: a.mimeType,
            sizeBytes: a.sizeBytes,
          })),
        },
      },
    });

    if (financials.normalizedParts.length > 0) {
      await tx.maintenanceCostReportPartItem.createMany({
        data: financials.normalizedParts.map((p) => ({
          organizationId,
          revisionId: revision.id,
          partName: p.partName,
          partNumber: p.partNumber,
          quantity: p.quantity,
          unitPrice: p.unitPrice,
          totalPrice: p.totalPrice,
          notes: p.notes,
        })),
      });
    }

    await tx.expenditureEvidence.updateMany({
      where: {
        id: { in: draftAttachments.map((a) => a.id) },
        organizationId,
        revisionId: null,
      },
      data: { revisionId: revision.id },
    });

    await tx.maintenanceCostReport.update({
      where: { id: report.id },
      data: {
        status: "SUBMITTED",
        verificationStatus: "PENDING",
        currentRevisionNumber: nextRevisionNumber,
        submittedAt: now,
        submittedById: actorUserId,
      },
    });

    await tx.maintenanceRequest.update({
      where: { id: report.maintenanceRequest.id },
      data: { lifecycleStage: "EVIDENCE_SUBMITTED" },
    });

    return { revision, deduplicated: false };
    });
  } catch (err) {
    if (idempotencyKey && isIdempotencyKeyUniqueViolation(err)) {
      const recovered = await recoverIdempotentRevision({
        organizationId,
        idempotencyKey,
        expectedDomain: "MAINTENANCE_COST_REPORT",
        expectedReportId: reportId,
      });
      if (recovered) return recovered;
    }
    throw err;
  }
}
