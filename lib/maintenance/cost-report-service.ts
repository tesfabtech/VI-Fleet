import "server-only";

import { Prisma, type CostReportStatus, type VerificationStatus } from "@prisma/client";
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
import { createIdempotentAlert } from "@/lib/workflow/notifications";
import { SERVICE_INTERVAL_KM } from "@/lib/maintenance/business-logic";

export interface MaintenanceActor {
  userId: string;
  actorLabel: string;
}

interface CreateMaintenanceCostReportInput {
  maintenanceRequestId: string;
  vehicleId: string;
  maintenanceRecordId?: string | null;
  actualCost: number | string;
  partsCost?: number | string | null;
  labourCost?: number | string | null;
  otherCharges?: number | string | null;
  serviceProvider?: string | null;
  serviceDate: Date | string;
  odometer?: number | string | null;
  description?: string | null;
}

interface MaintenanceCostReportFilters {
  vehicleId?: string | null;
  status?: CostReportStatus | null;
  verificationStatus?: VerificationStatus | null;
  submittedById?: string | null;
  from?: Date | null;
  to?: Date | null;
  search?: string | null;
}

interface PaginatedMaintenanceCostReports {
  reports: Array<{
    id: string;
    maintenanceRequestId: string;
    vehicleId: string;
    vehicleRegistration: string | null;
    maintenanceRecordId: string | null;
    actualCost: Prisma.Decimal;
    serviceProvider: string | null;
    serviceDate: Date;
    odometer: Prisma.Decimal | null;
    description: string | null;
    status: CostReportStatus;
    submittedById: string;
    submittedByName: string | null;
    submittedAt: Date;
    verifiedById: string | null;
    verifiedByName: string | null;
    verifiedAt: Date | null;
    verificationStatus: VerificationStatus;
    verificationNotes: string | null;
    estimatedCost: Prisma.Decimal | null;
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
 * Lock a maintenance cost report row for update.
 */
async function lockCostReportRow(
  tx: Prisma.TransactionClient,
  organizationId: string,
  reportId: string,
) {
  await tx.$executeRawUnsafe(
    `SELECT id FROM maintenance_cost_reports WHERE id = $1::uuid AND organization_id = $2::uuid FOR UPDATE`,
    reportId,
    organizationId,
  );
}

/**
 * Create a maintenance cost report. Links actual cost to an approved maintenance request.
 * Preserves original estimate separately from actual cost.
 * Requester cannot verify their own report.
 */
export async function createMaintenanceCostReport(
  organizationId: string,
  actor: MaintenanceActor,
  input: CreateMaintenanceCostReportInput,
) {
  const context = await requireAuthorizationContext();
  context.requirePermission(PERMISSIONS.MAINTENANCE_COST_REPORT_CREATE, {
    organizationId,
  });

  return prisma.$transaction(async (tx) => {
    // Validate the maintenance request exists, is approved/completed, and belongs to org
    const maintenanceRequest = await tx.maintenanceRequest.findFirst({
      where: {
        id: input.maintenanceRequestId,
        organizationId,
        deletedAt: null,
      },
      select: {
        id: true,
        status: true,
        vehicleId: true,
        estimatedCost: true,
        requestedById: true,
      },
    });

    if (!maintenanceRequest) {
      throw new NotFoundError(
        "Maintenance request not found or does not belong to your organization.",
      );
    }

    if (
      maintenanceRequest.status !== "APPROVED" &&
      maintenanceRequest.status !== "COMPLETED"
    ) {
      throw new ConflictError(
        `Only APPROVED or COMPLETED maintenance requests can have cost reports (current status: ${maintenanceRequest.status}).`,
      );
    }

    // Validate vehicle matches the request
    if (maintenanceRequest.vehicleId !== input.vehicleId) {
      throw new ValidationError(
        "Vehicle does not match the linked maintenance request.",
        { vehicleId: "Vehicle must match the linked maintenance request." },
      );
    }

    // Check if a cost report already exists for this request (one-to-one)
    const existingReport = await tx.maintenanceCostReport.findFirst({
      where: {
        maintenanceRequestId: input.maintenanceRequestId,
        organizationId,
        deletedAt: null,
      },
      select: { id: true, status: true },
    });

    if (existingReport) {
      throw new ConflictError(
        "A cost report already exists for this maintenance request.",
      );
    }

    // Validate maintenance record if provided
    if (input.maintenanceRecordId) {
      const record = await tx.maintenanceRecord.findFirst({
        where: {
          id: input.maintenanceRecordId,
          organizationId,
          vehicleId: input.vehicleId,
          deletedAt: null,
        },
        select: { id: true },
      });
      if (!record) {
        throw new NotFoundError(
          "Maintenance record not found or does not belong to this vehicle/organization.",
        );
      }
    }

    const actualCost = new Prisma.Decimal(input.actualCost);
    const partsCost =
      input.partsCost !== null && input.partsCost !== undefined
        ? new Prisma.Decimal(input.partsCost)
        : null;
    const labourCost =
      input.labourCost !== null && input.labourCost !== undefined
        ? new Prisma.Decimal(input.labourCost)
        : null;
    const otherCharges =
      input.otherCharges !== null && input.otherCharges !== undefined
        ? new Prisma.Decimal(input.otherCharges)
        : null;
    const odometer =
      input.odometer !== null && input.odometer !== undefined
        ? new Prisma.Decimal(input.odometer)
        : null;

    // Validate cost breakdown consistency: if breakdown provided, sum must match actualCost
    if (
      (partsCost !== null || labourCost !== null || otherCharges !== null) &&
      actualCost !== null
    ) {
      const breakdownSum = (partsCost ?? new Prisma.Decimal(0))
        .plus(labourCost ?? new Prisma.Decimal(0))
        .plus(otherCharges ?? new Prisma.Decimal(0));
      if (!breakdownSum.equals(actualCost)) {
        throw new ValidationError(
          "Parts, labour, and other charges must sum to the actual cost.",
        );
      }
    }

    const created = await tx.maintenanceCostReport.create({
      data: {
        organizationId,
        maintenanceRequestId: input.maintenanceRequestId,
        vehicleId: input.vehicleId,
        maintenanceRecordId: input.maintenanceRecordId ?? null,
        actualCost,
        partsCost,
        labourCost,
        otherCharges,
        serviceProvider: input.serviceProvider ?? null,
        serviceDate:
          input.serviceDate instanceof Date
            ? input.serviceDate
            : new Date(input.serviceDate),
        odometer,
        description: input.description ?? null,
        status: "SUBMITTED",
        submittedById: actor.userId,
        verificationStatus: "PENDING",
      },
    });

    // Notify the requester that their cost report has been submitted
    await createIdempotentAlert({
      tx,
      organizationId,
      recipientUserId: actor.userId,
      alertType: "MAINTENANCE_COST_REPORT_SUBMITTED",
      severity: "INFO",
      title: `Maintenance Cost Report Submitted`,
      message: `Your cost report for maintenance request ${input.maintenanceRequestId} has been submitted and is awaiting verification.`,
      entityType: "MAINTENANCE_COST_REPORT",
      entityId: created.id,
      actionUrl: `/transport/maintenance/cost-reports/${created.id}`,
      idempotencyKey: `mcr:${created.id}:submitted:${actor.userId}`,
    });

    // Calculate variance against the original estimate
    const estimatedCost = maintenanceRequest.estimatedCost;
    const costVariance =
      estimatedCost !== null ? actualCost.minus(estimatedCost) : null;

    return {
      report: {
        ...created,
        estimatedCost,
        costVariance,
      },
    };
  }, { timeout: 15000, maxWait: 10000 });
}

/**
 * Core transactional body of maintenance cost report verification.
 * Extracted so callers and PostgreSQL integration tests can execute the exact
 * production verification logic inside a real database transaction after
 * verifying `MAINTENANCE_COST_REPORT_VERIFY` permission.
 */
export async function verifyMaintenanceCostReportInTx(
  tx: Prisma.TransactionClient,
  organizationId: string,
  actor: MaintenanceActor,
  input: SubmitVerificationInput,
) {
    await lockCostReportRow(tx, organizationId, input.reportId);

    const existing = await tx.maintenanceCostReport.findFirst({
      where: {
        id: input.reportId,
        organizationId,
        deletedAt: null,
      },
      include: {
        submittedBy: { select: { id: true } },
      },
    });

    if (!existing) {
      throw new NotFoundError(
        "Maintenance cost report not found or does not belong to your organization.",
      );
    }

    if (existing.currentRevisionNumber > 0) {
      throw new ConflictError(
        "Revision-managed maintenance cost reports must be verified through decideExpenditureRevision.",
      );
    }

    if (existing.status !== "SUBMITTED") {
      throw new ConflictError(
        `Cannot verify a cost report that is currently ${existing.status}.`,
      );
    }

    // Requester cannot verify their own report
    if (existing.submittedById === actor.userId) {
      throw new ValidationError(
        "You cannot verify a cost report you submitted.",
      );
    }

    const now = new Date();
    let newStatus: CostReportStatus;
    let newVerificationStatus: VerificationStatus;

    if (input.action === "VERIFY") {
      newStatus = "VERIFIED";
      newVerificationStatus = "VERIFIED";
    } else if (input.action === "RETURN") {
      newStatus = "SUBMITTED";
      newVerificationStatus = "RETURNED";
    } else {
      newStatus = "REJECTED";
      newVerificationStatus = "REJECTED";
    }

    const updated = await tx.maintenanceCostReport.update({
      where: { id: existing.id },
      data: {
        status: newStatus,
        verificationStatus: newVerificationStatus,
        verifiedById: actor.userId,
        verifiedAt: now,
        verificationNotes: input.notes ?? null,
      },
    });

    // Mileage reset on verification: only when VERIFY action
    if (input.action === "VERIFY" && existing.odometer) {
      const maintenanceRequest = await tx.maintenanceRequest.findFirst({
        where: {
          id: existing.maintenanceRequestId,
          organizationId,
          deletedAt: null,
        },
        select: {
          id: true,
          linkedScheduleId: true,
          vehicleId: true,
        },
      });

      if (maintenanceRequest && maintenanceRequest.linkedScheduleId) {
        const vehicle = await tx.vehicle.findFirst({
          where: {
            id: existing.vehicleId,
            organizationId,
            deletedAt: null,
          },
          select: {
            id: true,
            currentOdometer: true,
          },
        });

        const schedule = await tx.maintenanceSchedule.findFirst({
          where: {
            id: maintenanceRequest.linkedScheduleId,
            organizationId,
            deletedAt: null,
          },
          select: { id: true, status: true, maintenanceType: true, isRecurring: true },
        });

        if (vehicle && schedule && schedule.maintenanceType === "PREVENTIVE") {
          const verifiedOdometer = existing.odometer;
          const currentOdometer = vehicle.currentOdometer;

          // Retrieve vehicle's service mileage (defaults to 5000 KM)
          const vehicleData = await tx.vehicle.findFirst({
            where: { id: vehicle.id, organizationId, deletedAt: null },
            select: { serviceMileage: true },
          });
          const serviceMileage =
            vehicleData?.serviceMileage ?? new Prisma.Decimal(SERVICE_INTERVAL_KM);

          // Update vehicle current odometer if verified reading is newer
          let newCurrentOdometer = currentOdometer;
          if (!currentOdometer || verifiedOdometer.greaterThan(currentOdometer)) {
            newCurrentOdometer = verifiedOdometer;
          }

          // IMPORTANT: This establishes a NEW service cycle (not ordinary odometer update)
          // Calculate new next service odometer = verified odometer + service mileage interval
          const nextServiceOdometer = verifiedOdometer.add(serviceMileage);

          // Use centralized calculation for remaining mileage
          const { recalculateRemainingMileage } = await import("@/lib/vehicles/vehicle-service");
          const recalculated = recalculateRemainingMileage(
            newCurrentOdometer ?? verifiedOdometer,
            nextServiceOdometer,
            serviceMileage,
          );

          // Update vehicle mileage with new service cycle
          await tx.vehicle.updateMany({
            where: { id: vehicle.id, organizationId, deletedAt: null },
            data: {
              currentOdometer: newCurrentOdometer,
              lastServiceOdometer: verifiedOdometer,
              nextServiceOdometer,
              serviceMileage,
              remainingMileage: recalculated.remainingMileage,
              remainingMileagePercentage: recalculated.remainingMileagePercentage,
            },
          });

          // Mark one-time schedule as COMPLETED; never overwrite a recurring schedule's
          // next SCHEDULED cycle managed by the execution-event lifecycle.
          if (!schedule.isRecurring) {
            await tx.maintenanceSchedule.updateMany({
              where: { id: schedule.id, organizationId, deletedAt: null },
              data: { status: "COMPLETED" },
            });
          }
          // Do NOT prematurely close MaintenanceRequest here; Task 3/4 own evidence acceptance
          // and final closure (request stays in its approval status / AWAITING_EVIDENCE).
        }
      }
    }

    // Notify the submitter of the verification decision
    await createIdempotentAlert({
      tx,
      organizationId,
      recipientUserId: existing.submittedById,
      alertType: "MAINTENANCE_COST_REPORT_VERIFIED",
      severity: input.action === "VERIFY" ? "INFO" : "WARNING",
      title:
        input.action === "VERIFY"
          ? `Maintenance Cost Report Verified`
          : `Maintenance Cost Report Returned`,
      message:
        input.action === "VERIFY"
          ? `Your maintenance cost report has been verified and approved.`
          : `Your maintenance cost report was returned. ${input.notes ? `Reason: ${input.notes}` : ""}`,
      entityType: "MAINTENANCE_COST_REPORT",
      entityId: existing.id,
      actionUrl: `/transport/maintenance/cost-reports/${existing.id}`,
      idempotencyKey: `mcr:${existing.id}:verified:${actor.userId}`,
    });

    return updated;
}

/**
 * Submit verification decision on a maintenance cost report.
 * Delegates strictly to the immutable revision decision service (`decideExpenditureRevision`)
 * so no caller can bypass revision checks, configured verifier-role eligibility,
 * independent verification permissions, non-self-verification, mandatory RETURN/REJECT reasons,
 * lifecycle validation, or append-only `ExpenditureVerificationDecision` records.
 */
export async function verifyMaintenanceCostReport(
  organizationId: string,
  actor: MaintenanceActor,
  input: SubmitVerificationInput,
) {
  const context = await requireAuthorizationContext();
  if (!context.organizationId || context.organizationId !== organizationId) {
    throw new ConflictError("Organization context does not match the authenticated user.");
  }
  context.requirePermission(PERMISSIONS.MAINTENANCE_COST_REPORT_VERIFY, {
    organizationId,
  });

  const latestRevision = await prisma.expenditureReportRevision.findFirst({
    where: {
      organizationId,
      domain: "MAINTENANCE_COST_REPORT",
      maintenanceCostReportId: input.reportId,
    },
    orderBy: { revisionNumber: "desc" },
    select: { id: true },
  });

  if (!latestRevision) {
    throw new ConflictError(
      "This maintenance cost report has no submitted evidence revision. Submit an evidence draft revision before verification.",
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

  return prisma.maintenanceCostReport.findFirstOrThrow({
    where: { id: input.reportId, organizationId, deletedAt: null },
  });
}

/**
 * Get a paginated list of maintenance cost reports with variance info.
 * Enforces organization isolation.
 */
export async function getMaintenanceCostReports(
  organizationId: string,
  page: number,
  pageSize: number,
  filters: MaintenanceCostReportFilters = {},
): Promise<PaginatedMaintenanceCostReports> {
  const context = await requireAuthorizationContext();
  context.requirePermission(PERMISSIONS.MAINTENANCE_COST_REPORT_VIEW, {
    organizationId,
  });

  const skip = (page - 1) * pageSize;
  const take = Math.min(pageSize, 100);

  const where: Prisma.MaintenanceCostReportWhereInput = {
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
    where.serviceDate = {};
    if (filters.from) where.serviceDate.gte = filters.from;
    if (filters.to) where.serviceDate.lte = filters.to;
  }
  if (filters.search) {
    where.OR = [
      { serviceProvider: { contains: filters.search, mode: "insensitive" } },
      { description: { contains: filters.search, mode: "insensitive" } },
      { vehicle: { registrationNumber: { contains: filters.search, mode: "insensitive" } } },
    ];
  }

  const [reports, total] = await Promise.all([
    prisma.maintenanceCostReport.findMany({
      where,
      skip,
      take,
      orderBy: [{ serviceDate: "desc" }, { createdAt: "desc" }],
      select: {
        id: true,
        maintenanceRequestId: true,
        vehicleId: true,
        vehicle: { select: { registrationNumber: true } },
        maintenanceRecordId: true,
        actualCost: true,
        partsCost: true,
        labourCost: true,
        otherCharges: true,
        serviceProvider: true,
        serviceDate: true,
        odometer: true,
        description: true,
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
        maintenanceRequest: {
          select: {
            estimatedCost: true,
          },
        },
      },
    }),
    prisma.maintenanceCostReport.count({ where }),
  ]);

  const items = reports.map((r) => {
    const estimatedCost = r.maintenanceRequest?.estimatedCost ?? null;
    const costVariance =
      estimatedCost !== null ? r.actualCost.minus(estimatedCost) : null;

    return {
      id: r.id,
      maintenanceRequestId: r.maintenanceRequestId,
      vehicleId: r.vehicleId,
      vehicleRegistration: r.vehicle?.registrationNumber ?? null,
      maintenanceRecordId: r.maintenanceRecordId,
      actualCost: r.actualCost,
      partsCost: r.partsCost,
      labourCost: r.labourCost,
      otherCharges: r.otherCharges,
      serviceProvider: r.serviceProvider,
      serviceDate: r.serviceDate,
      odometer: r.odometer,
      description: r.description,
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
      estimatedCost,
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
 * Get a single maintenance cost report by ID with organization isolation.
 */
export async function getMaintenanceCostReportById(
  organizationId: string,
  reportId: string,
) {
  const context = await requireAuthorizationContext();
  context.requirePermission(PERMISSIONS.MAINTENANCE_COST_REPORT_VIEW, {
    organizationId,
  });

  const report = await prisma.maintenanceCostReport.findFirst({
    where: {
      id: reportId,
      organizationId,
      deletedAt: null,
    },
    include: {
      vehicle: { select: { registrationNumber: true } },
      maintenanceRecord: {
        select: {
          id: true,
          title: true,
          maintenanceDate: true,
          cost: true,
        },
      },
      maintenanceRequest: {
        select: {
          id: true,
          title: true,
          estimatedCost: true,
          status: true,
        },
      },
      submittedBy: { select: { firstName: true, lastName: true } },
      verifiedBy: { select: { firstName: true, lastName: true } },
    },
  });

  if (!report) {
    throw new NotFoundError("Maintenance cost report not found.");
  }

  return report;
}
