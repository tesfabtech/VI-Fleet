import "server-only";

import { Prisma, type PurchaseReportStatus, type VerificationStatus } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import {
  ConflictError,
  NotFoundError,
  ServiceError,
  ValidationError,
} from "@/lib/driver-trip/types";
import {
  PERMISSIONS,
  requirePermission,
  requireAuthorizationContext,
  type AuthorizationContext,
} from "@/lib/rbac";

export interface FuelActor {
  userId: string;
  actorLabel: string;
}

interface CreateFuelPurchaseReportInput {
  fuelRequestId: string;
  vehicleId: string;
  fuelRecordId?: string | null;
  actualLiters: number | string;
  actualUnitPrice: number | string;
  actualTotalCost: number | string;
  actualOdometer?: number | string | null;
  transactionDate: Date | string;
  stationProvider?: string | null;
  receiptNumber?: string | null;
  paymentReference?: string | null;
}

interface FuelPurchaseReportFilters {
  vehicleId?: string | null;
  status?: PurchaseReportStatus | null;
  verificationStatus?: VerificationStatus | null;
  submittedById?: string | null;
  from?: Date | null;
  to?: Date | null;
  search?: string | null;
}

interface PaginatedFuelPurchaseReports {
  reports: Array<{
    id: string;
    fuelRequestId: string;
    vehicleId: string;
    vehicleRegistration: string | null;
    fuelRecordId: string | null;
    actualLiters: Prisma.Decimal;
    actualUnitPrice: Prisma.Decimal;
    actualTotalCost: Prisma.Decimal;
    actualOdometer: Prisma.Decimal | null;
    transactionDate: Date;
    stationProvider: string | null;
    receiptNumber: string | null;
    paymentReference: string | null;
    status: PurchaseReportStatus;
    submittedById: string;
    submittedByName: string | null;
    submittedAt: Date;
    verifiedById: string | null;
    verifiedByName: string | null;
    verifiedAt: Date | null;
    verificationStatus: VerificationStatus;
    verificationNotes: string | null;
    estimatedLiters: Prisma.Decimal | null;
    estimatedTotalCost: Prisma.Decimal | null;
    litersVariance: Prisma.Decimal | null;
    costVariance: Prisma.Decimal | null;
    createdAt: Date;
    updatedAt: Date;
  }>;
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

interface SubmitVerificationInput {
  reportId: string;
  action: "VERIFY" | "RETURN" | "REJECT";
  notes?: string | null;
}

/**
 * Lock a fuel purchase report row for update.
 */
async function lockPurchaseReportRow(
  tx: Prisma.TransactionClient,
  organizationId: string,
  reportId: string,
) {
  await tx.$executeRawUnsafe(
    `SELECT id FROM fuel_purchase_reports WHERE id = $1::uuid AND organization_id = $2::uuid FOR UPDATE`,
    reportId,
    organizationId,
  );
}

/**
 * Create a fuel purchase report. Links actual purchase to an approved fuel request.
 * Preserves original estimates separately from actual values.
 * Requester cannot verify their own report.
 */
export async function createFuelPurchaseReport(
  organizationId: string,
  actor: FuelActor,
  input: CreateFuelPurchaseReportInput,
) {
  const context = await requireAuthorizationContext();
  context.requirePermission(PERMISSIONS.FUEL_PURCHASE_REPORT_CREATE, {
    organizationId,
  });

  return prisma.$transaction(async (tx) => {
    // Lock parent fuel request row before checking authoritative lifecycle state
    await tx.$executeRawUnsafe(
      `SELECT id FROM fuel_requests WHERE id = $1::uuid AND organization_id = $2::uuid FOR UPDATE`,
      input.fuelRequestId,
      organizationId,
    );

    // Validate the fuel request exists, is approved, and belongs to org
    const fuelRequest = await tx.fuelRequest.findFirst({
      where: {
        id: input.fuelRequestId,
        organizationId,
        deletedAt: null,
      },
      select: {
        id: true,
        status: true,
        lifecycleStage: true,
        vehicleId: true,
        driverId: true,
        estimatedLiters: true,
        estimatedTotalCost: true,
        requestedById: true,
        purchaseActionAt: true,
      },
    });

    if (!fuelRequest) {
      throw new NotFoundError(
        "Fuel request not found or does not belong to your organization.",
      );
    }

    if (fuelRequest.lifecycleStage === "CLOSED") {
      throw new ConflictError(
        "Cannot create a purchase report for a fuel request that is already CLOSED.",
      );
    }

    // Accept APPROVED, PURCHASED (new flow), and FULFILLED (legacy) statuses
    const allowedForReport: string[] = ["APPROVED", "PURCHASED", "FULFILLED"];
    if (!allowedForReport.includes(fuelRequest.status)) {
      throw new ConflictError(
        `Only APPROVED or PURCHASED fuel requests can have purchase reports (current status: ${fuelRequest.status}).`,
      );
    }

    // Validate vehicle matches the request
    if (fuelRequest.vehicleId !== input.vehicleId) {
      throw new ValidationError(
        "Vehicle does not match the linked fuel request.",
        { vehicleId: "Vehicle must match the linked fuel request." },
      );
    }

    // Check if a purchase report already exists for this request (one-to-one)
    const existingReport = await tx.fuelPurchaseReport.findFirst({
      where: {
        fuelRequestId: input.fuelRequestId,
        organizationId,
        deletedAt: null,
      },
      select: { id: true, status: true },
    });

    if (existingReport) {
      throw new ConflictError(
        "A purchase report already exists for this fuel request.",
      );
    }

    // Validate fuel record if provided
    if (input.fuelRecordId) {
      const fuelRecord = await tx.fuelRecord.findFirst({
        where: {
          id: input.fuelRecordId,
          organizationId,
          vehicleId: input.vehicleId,
          deletedAt: null,
        },
        select: { id: true },
      });
      if (!fuelRecord) {
        throw new NotFoundError(
          "Fuel record not found or does not belong to this vehicle/organization.",
        );
      }

      // Check if this fuel record is already linked to another purchase report
      const recordLinked = await tx.fuelPurchaseReport.findFirst({
        where: {
          fuelRecordId: input.fuelRecordId,
          organizationId,
          deletedAt: null,
        },
        select: { id: true },
      });
      if (recordLinked) {
        throw new ConflictError(
          "This fuel record is already linked to another purchase report.",
        );
      }
    }

    const actualLiters = new Prisma.Decimal(input.actualLiters);
    const actualUnitPrice = new Prisma.Decimal(input.actualUnitPrice);
    const actualTotalCost = new Prisma.Decimal(input.actualTotalCost);
    const actualOdometer =
      input.actualOdometer !== null && input.actualOdometer !== undefined
        ? new Prisma.Decimal(input.actualOdometer)
        : null;

    const created = await tx.fuelPurchaseReport.create({
      data: {
        organizationId,
        fuelRequestId: input.fuelRequestId,
        vehicleId: input.vehicleId,
        fuelRecordId: input.fuelRecordId ?? null,
        actualLiters,
        actualUnitPrice,
        actualTotalCost,
        actualOdometer,
        transactionDate:
          input.transactionDate instanceof Date
            ? input.transactionDate
            : new Date(input.transactionDate),
        stationProvider: input.stationProvider ?? null,
        receiptNumber: input.receiptNumber ?? null,
        paymentReference: input.paymentReference ?? null,
        status: "SUBMITTED",
        submittedById: actor.userId,
        verificationStatus: "PENDING",
      },
    });

    // Keep the fuel request in PURCHASED status while the purchase report awaits verification.
    // Transition to FULFILLED occurs only after successful expenditure verification.
    const updatedFuel = await tx.fuelRequest.updateMany({
      where: {
        organizationId,
        id: input.fuelRequestId,
        deletedAt: null,
        OR: [{ lifecycleStage: null }, { lifecycleStage: { not: "CLOSED" } }],
      },
      data: {
        status: fuelRequest.status === "FULFILLED" ? "FULFILLED" : "PURCHASED",
        purchaseActionAt: fuelRequest.purchaseActionAt ?? new Date(),
        purchaseActionById: fuelRequest.driverId ?? null,
      },
    });
    if (updatedFuel.count === 0) {
      throw new ConflictError(
        "Cannot create a purchase report for a fuel request that is already CLOSED.",
      );
    }

    // Calculate variances against the original estimate
    const estimatedLiters = fuelRequest.estimatedLiters;
    const estimatedTotalCost = fuelRequest.estimatedTotalCost;

    const litersVariance =
      estimatedLiters !== null
        ? actualLiters.minus(estimatedLiters)
        : null;
    const costVariance = actualTotalCost.minus(estimatedTotalCost);

    return {
      report: {
        ...created,
        estimatedLiters,
        estimatedTotalCost,
        litersVariance,
        costVariance,
      },
    };
  }, { timeout: 15000, maxWait: 10000 });
}

/**
 * Submit verification decision on a fuel purchase report.
 * Delegates strictly to the immutable revision decision service (`decideExpenditureRevision`)
 * so no caller can bypass revision checks, configured verifier-role eligibility,
 * independent verification permissions, non-self-verification, mandatory RETURN/REJECT reasons,
 * or append-only `ExpenditureVerificationDecision` records.
 */
export async function verifyFuelPurchaseReport(
  organizationId: string,
  actor: FuelActor,
  input: SubmitVerificationInput,
) {
  const context = await requireAuthorizationContext();
  if (!context.organizationId || context.organizationId !== organizationId) {
    throw new ConflictError("Organization context does not match the authenticated user.");
  }
  context.requirePermission(PERMISSIONS.FUEL_PURCHASE_REPORT_VERIFY, {
    organizationId,
  });

  const latestRevision = await prisma.expenditureReportRevision.findFirst({
    where: {
      organizationId,
      domain: "FUEL_PURCHASE_REPORT",
      fuelPurchaseReportId: input.reportId,
    },
    orderBy: { revisionNumber: "desc" },
    select: { id: true },
  });

  if (!latestRevision) {
    throw new ConflictError(
      "This fuel purchase report has no submitted evidence revision. Submit an evidence draft revision before verification.",
    );
  }

  const { decideExpenditureRevision } = await import(
    "@/lib/evidence/report-revision-service"
  );

  await decideExpenditureRevision({
    organizationId,
    actorUserId: actor.userId,
    actorOrganizationId: context.organizationId,
    revisionId: latestRevision.id,
    action: input.action,
    reason: input.notes ?? null,
  });

  return prisma.fuelPurchaseReport.findFirstOrThrow({
    where: { id: input.reportId, organizationId, deletedAt: null },
  });
}

/**
 * Get a paginated list of fuel purchase reports with variance info.
 * Enforces organization isolation.
 */
export async function getFuelPurchaseReports(
  organizationId: string,
  page: number,
  pageSize: number,
  filters: FuelPurchaseReportFilters = {},
): Promise<PaginatedFuelPurchaseReports> {
  const context = await requireAuthorizationContext();
  context.requirePermission(PERMISSIONS.FUEL_PURCHASE_REPORT_VIEW, {
    organizationId,
  });

  const skip = (page - 1) * pageSize;
  const take = Math.min(pageSize, 100);

  const where: Prisma.FuelPurchaseReportWhereInput = {
    organizationId,
    deletedAt: null,
  };

  if (filters.vehicleId) {
    where.vehicleId = filters.vehicleId;
  }
  if (filters.status) {
    where.status = filters.status;
  }
  if (filters.verificationStatus) {
    where.verificationStatus = filters.verificationStatus;
  }
  if (filters.submittedById) {
    where.submittedById = filters.submittedById;
  }
  if (filters.from || filters.to) {
    where.transactionDate = {};
    if (filters.from) where.transactionDate.gte = filters.from;
    if (filters.to) where.transactionDate.lte = filters.to;
  }
  if (filters.search) {
    where.OR = [
      { stationProvider: { contains: filters.search, mode: "insensitive" } },
      { receiptNumber: { contains: filters.search, mode: "insensitive" } },
      { vehicle: { registrationNumber: { contains: filters.search, mode: "insensitive" } } },
    ];
  }

  const [reports, total] = await Promise.all([
    prisma.fuelPurchaseReport.findMany({
      where,
      skip,
      take,
      orderBy: [{ transactionDate: "desc" }, { createdAt: "desc" }],
      select: {
        id: true,
        fuelRequestId: true,
        vehicleId: true,
        vehicle: { select: { registrationNumber: true } },
        fuelRecordId: true,
        actualLiters: true,
        actualUnitPrice: true,
        actualTotalCost: true,
        actualOdometer: true,
        transactionDate: true,
        stationProvider: true,
        receiptNumber: true,
        paymentReference: true,
        status: true,
        submittedById: true,
        submittedBy: { select: { firstName: true, lastName: true } },
        submittedAt: true,
        verifiedById: true,
        verifiedBy: { select: { firstName: true, lastName: true } },
        verifiedAt: true,
        verificationStatus: true,
        verificationNotes: true,
        createdAt: true,
        updatedAt: true,
        fuelRequest: {
          select: {
            estimatedLiters: true,
            estimatedTotalCost: true,
          },
        },
      },
    }),
    prisma.fuelPurchaseReport.count({ where }),
  ]);

  const items = reports.map((r) => {
    const estimatedLiters = r.fuelRequest?.estimatedLiters ?? null;
    const estimatedTotalCost = r.fuelRequest?.estimatedTotalCost ?? null;
    const litersVariance =
      estimatedLiters !== null ? r.actualLiters.minus(estimatedLiters) : null;
    const costVariance = r.actualTotalCost.minus(estimatedTotalCost);

    return {
      id: r.id,
      fuelRequestId: r.fuelRequestId,
      vehicleId: r.vehicleId,
      vehicleRegistration: r.vehicle?.registrationNumber ?? null,
      fuelRecordId: r.fuelRecordId,
      actualLiters: r.actualLiters,
      actualUnitPrice: r.actualUnitPrice,
      actualTotalCost: r.actualTotalCost,
      actualOdometer: r.actualOdometer,
      transactionDate: r.transactionDate,
      stationProvider: r.stationProvider,
      receiptNumber: r.receiptNumber,
      paymentReference: r.paymentReference,
      status: r.status,
      submittedById: r.submittedById,
      submittedByName: r.submittedBy
        ? `${r.submittedBy.firstName ?? ""} ${r.submittedBy.lastName ?? ""}`.trim() ||
          null
        : null,
      submittedAt: r.submittedAt,
      verifiedById: r.verifiedById,
      verifiedByName: r.verifiedBy
        ? `${r.verifiedBy.firstName ?? ""} ${r.verifiedBy.lastName ?? ""}`.trim() ||
          null
        : null,
      verifiedAt: r.verifiedAt,
      verificationStatus: r.verificationStatus,
      verificationNotes: r.verificationNotes,
      estimatedLiters,
      estimatedTotalCost,
      litersVariance,
      costVariance,
      createdAt: r.createdAt,
      updatedAt: r.updatedAt,
    };
  });

  return {
    reports: items,
    total,
    page,
    pageSize: take,
    totalPages: Math.ceil(total / take),
  };
}

/**
 * Get a single fuel purchase report by ID with organization isolation.
 */
export async function getFuelPurchaseReportById(
  organizationId: string,
  reportId: string,
) {
  const context = await requireAuthorizationContext();
  context.requirePermission(PERMISSIONS.FUEL_PURCHASE_REPORT_VIEW, {
    organizationId,
  });

  const report = await prisma.fuelPurchaseReport.findFirst({
    where: {
      id: reportId,
      organizationId,
      deletedAt: null,
    },
    include: {
      vehicle: { select: { registrationNumber: true, fuelType: true } },
      fuelRecord: {
        select: {
          id: true,
          quantityLiters: true,
          unitPrice: true,
          totalCost: true,
          transactionDate: true,
          isFullTank: true,
        },
      },
      fuelRequest: {
        select: {
          id: true,
          estimatedLiters: true,
          estimatedTotalCost: true,
          status: true,
          purpose: true,
        },
      },
      submittedBy: { select: { firstName: true, lastName: true } },
      verifiedBy: { select: { firstName: true, lastName: true } },
    },
  });

  if (!report) {
    throw new NotFoundError("Fuel purchase report not found.");
  }

  return report;
}
