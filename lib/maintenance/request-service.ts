import "server-only";

import { Prisma, type MaintenanceRequestStatus, type MaintenanceType, type MaintenanceUrgency } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import {
  ConflictError,
  NotFoundError,
  ValidationError,
} from "@/lib/driver-trip/types";
import { isPreventiveMaintenanceEligible } from "./business-logic";
import {
  PERMISSIONS,
  requireAuthorizationContext,
} from "@/lib/rbac";
import { createIdempotentAlert } from "@/lib/workflow/notifications";

export interface MaintenanceActor {
  userId: string;
  actorLabel: string;
}

interface CreateMaintenanceRequestInput {
  vehicleId: string;
  maintenanceType: MaintenanceType;
  title?: string;
  description?: string | null;
  issueCategory?: string | null;
  urgency?: MaintenanceUrgency | null;
  estimatedCost?: number | string | null;
  odometer?: number | string | null;
  requestedDate: Date | string;
  preferredServiceDate?: Date | string | null;
  beneficiaryId?: string | null;
  driverId?: string | null;
  linkedScheduleId?: string | null;
  linkedRecordId?: string | null;
  idempotencyKey?: string | null;
}

interface MaintenanceRequestFilters {
  vehicleId?: string | null;
  status?: MaintenanceRequestStatus | null;
  maintenanceType?: MaintenanceType | null;
  requestedById?: string | null;
  from?: Date | null;
  to?: Date | null;
  search?: string | null;
}

interface PaginatedMaintenanceRequests {
  requests: Array<{
    id: string;
    vehicleId: string;
    vehicleRegistration: string | null;
    maintenanceType: MaintenanceType;
    title: string;
    description: string | null;
    issueCategory: string | null;
    urgency: string | null;
    estimatedCost: Prisma.Decimal | null;
    odometer: Prisma.Decimal | null;
    requestedDate: Date;
    preferredServiceDate: Date | null;
    scheduledDate: Date | null;
    status: MaintenanceRequestStatus;
    executionStatus: string;
    requestedById: string;
    requestedByName: string | null;
    beneficiaryId: string | null;
    beneficiaryName: string | null;
    approvedById: string | null;
    approvedByName: string | null;
    approvedAt: Date | null;
    rejectionReason: string | null;
    linkedScheduleId: string | null;
    linkedRecordId: string | null;
    idempotencyKey: string | null;
    createdAt: Date;
    updatedAt: Date;
    hasCostReport: boolean;
    serviceMileage: Prisma.Decimal | null;
    lastServiceOdometer: Prisma.Decimal | null;
    nextServiceOdometer: Prisma.Decimal | null;
    remainingMileage: Prisma.Decimal | null;
    remainingMileagePercentage: Prisma.Decimal | null;
  }>;
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

interface DecideMaintenanceRequestInput {
  requestId: string;
  action: "APPROVE" | "REJECT";
  reason?: string | null;
}

/**
 * Lock a maintenance request row for update.
 */
async function lockMaintenanceRequestRow(
  tx: Prisma.TransactionClient,
  organizationId: string,
  requestId: string,
) {
  await tx.$executeRawUnsafe(
    `SELECT id FROM maintenance_requests WHERE id = $1::uuid AND organization_id = $2::uuid FOR UPDATE`,
    requestId,
    organizationId,
  );
}

/**
 * Create a maintenance request. Can link to an existing MaintenanceSchedule
 * or MaintenanceRecord. Request remains distinct from both.
 */
export async function createMaintenanceRequest(
  organizationId: string,
  actor: MaintenanceActor,
  input: CreateMaintenanceRequestInput,
) {
  const context = await requireAuthorizationContext();
  context.requirePermission(PERMISSIONS.MAINTENANCE_REQUEST_CREATE, {
    organizationId,
  });

  return prisma.$transaction(async (tx) => {
    // Idempotency check
    if (input.idempotencyKey) {
      const existing = await tx.maintenanceRequest.findFirst({
        where: {
          organizationId,
          idempotencyKey: input.idempotencyKey,
          deletedAt: null,
        },
        select: { id: true, status: true, createdAt: true },
      });
      if (existing) {
        return { request: existing, deduplicated: true };
      }
    }

    // Validate vehicle exists and belongs to organization
    const vehicle = await tx.vehicle.findFirst({
      where: {
        id: input.vehicleId,
        organizationId,
        deletedAt: null,
      },
      select: {
        id: true,
        registrationNumber: true,
        currentOdometer: true,
        serviceMileage: true,
        lastServiceOdometer: true,
        nextServiceOdometer: true,
        remainingMileage: true,
        remainingMileagePercentage: true,
      },
    });

    if (!vehicle) {
      throw new NotFoundError(
        "Vehicle not found or does not belong to your organization.",
      );
    }

    // Preventive maintenance eligibility validation
    if (input.maintenanceType === "PREVENTIVE") {
      // Validate eligibility using authoritative function
      if (!isPreventiveMaintenanceEligible(vehicle)) {
        const remainingMileage = vehicle.nextServiceOdometer
          ? vehicle.nextServiceOdometer.sub(vehicle.currentOdometer ?? new Prisma.Decimal(0))
          : null;
        throw new ValidationError(
          `Vehicle ${vehicle.registrationNumber} is not eligible for preventive maintenance. Remaining mileage is ${remainingMileage?.toString() ?? "not configured"} km. Preventive maintenance is only available when remaining mileage is 500 km or less (DUE or OVERDUE).`,
        );
      }

      // Prevent duplicate active preventive schedule for the same vehicle
      const existingActiveSchedule = await tx.maintenanceSchedule.findFirst({
        where: {
          organizationId,
          vehicleId: input.vehicleId,
          deletedAt: null,
          status: "SCHEDULED",
          maintenanceType: "PREVENTIVE",
        },
        select: { id: true, nextServiceDate: true },
      });

      if (existingActiveSchedule) {
        throw new ConflictError(
          `An active preventive maintenance schedule already exists for vehicle ${vehicle.registrationNumber}. Complete or cancel the existing schedule before creating a new preventive request.`,
        );
      }
    }

    if (input.odometer !== null && input.odometer !== undefined) {
      const reportedOdometer = Number(input.odometer);
      if (!Number.isFinite(reportedOdometer) || reportedOdometer <= 0) {
        throw new ValidationError("Odometer reading must be positive.");
      }
      if (
        vehicle.currentOdometer &&
        reportedOdometer < vehicle.currentOdometer.toNumber()
      ) {
        throw new ValidationError(
          "Reported odometer cannot be below the latest trusted reading.",
        );
      }
    }

    if (input.driverId) {
      const driver = await tx.driver.findFirst({
        where: {
          id: input.driverId,
          organizationId,
          deletedAt: null,
          OR: [
            { preferredVehicleId: input.vehicleId },
            { trips: { some: { vehicleId: input.vehicleId, deletedAt: null } } },
          ],
        },
        select: { id: true },
      });
      if (!driver) {
        throw new ValidationError(
          "Selected driver is not assigned or eligible for this vehicle.",
        );
      }
    }

    // Validate linked schedule if provided
    if (input.linkedScheduleId) {
      const schedule = await tx.maintenanceSchedule.findFirst({
        where: {
          id: input.linkedScheduleId,
          organizationId,
          vehicleId: input.vehicleId,
          deletedAt: null,
        },
        select: { id: true, status: true },
      });
      if (!schedule) {
        throw new NotFoundError(
          "Linked maintenance schedule not found or does not belong to this vehicle/organization.",
        );
      }
    }

    // Validate linked record if provided
    if (input.linkedRecordId) {
      const record = await tx.maintenanceRecord.findFirst({
        where: {
          id: input.linkedRecordId,
          organizationId,
          vehicleId: input.vehicleId,
          deletedAt: null,
        },
        select: { id: true, status: true },
      });
      if (!record) {
        throw new NotFoundError(
          "Linked maintenance record not found or does not belong to this vehicle/organization.",
        );
      }
    }

    // Validate beneficiary if provided (must belong to same organization)
    if (input.beneficiaryId) {
      const beneficiary = await tx.user.findFirst({
        where: {
          id: input.beneficiaryId,
          organizationId,
          deletedAt: null,
        },
        select: { id: true },
      });
      if (!beneficiary) {
        throw new NotFoundError(
          "Beneficiary user not found or does not belong to your organization.",
        );
      }
    }

    const estimatedCost =
      input.estimatedCost !== null && input.estimatedCost !== undefined
        ? new Prisma.Decimal(input.estimatedCost)
        : null;
    const odometer =
      input.odometer !== null && input.odometer !== undefined
        ? new Prisma.Decimal(input.odometer)
        : null;

    // Generate a title for preventive maintenance requests when not provided
    const requestTitle =
      input.maintenanceType === "PREVENTIVE" && (!input.title || input.title.trim() === "")
        ? `Preventive Maintenance - ${vehicle.registrationNumber}`
        : input.title?.trim();

    if (!requestTitle) {
      throw new ValidationError("Title is required.");
    }

    const created = await tx.maintenanceRequest.create({
      data: {
        organizationId,
        vehicleId: vehicle.id,
        maintenanceType: input.maintenanceType,
        title: requestTitle,
        description: input.description ?? null,
        issueCategory: input.issueCategory ?? null,
        urgency: input.urgency ?? "MEDIUM",
        estimatedCost,
        odometer,
        requestedDate:
          input.requestedDate instanceof Date
            ? input.requestedDate
            : new Date(input.requestedDate),
        preferredServiceDate:
          input.preferredServiceDate instanceof Date
            ? input.preferredServiceDate
            : input.preferredServiceDate
              ? new Date(input.preferredServiceDate)
              : null,
        beneficiaryId: input.beneficiaryId ?? null,
        driverId: input.driverId ?? null,
        status: "PENDING",
        requestedById: actor.userId,
        linkedScheduleId: input.linkedScheduleId ?? null,
        linkedRecordId: input.linkedRecordId ?? null,
        idempotencyKey: input.idempotencyKey ?? null,
      },
    });

    // Notify the requester that their maintenance request was submitted
    await createIdempotentAlert({
      tx,
      organizationId,
      recipientUserId: actor.userId,
      alertType: "MAINTENANCE_REQUEST_SUBMITTED",
      severity: "INFO",
      title: `Maintenance Request Submitted: ${requestTitle}`,
      message: `Your maintenance request for vehicle ${vehicle.registrationNumber} has been submitted and is awaiting review.`,
      entityType: "MAINTENANCE_REQUEST",
      entityId: created.id,
      actionUrl: `/transport/maintenance/requests/${created.id}`,
      idempotencyKey: `mr:${created.id}:submitted:${actor.userId}`,
    });

    return { request: created, deduplicated: false };
  }, { timeout: 15000, maxWait: 10000 });
}

/**
 * Approve or reject a maintenance request.
 */
export async function decideMaintenanceRequest(
  organizationId: string,
  actor: MaintenanceActor,
  input: DecideMaintenanceRequestInput,
) {
  const context = await requireAuthorizationContext();

  if (input.action === "APPROVE") {
    context.requirePermission(PERMISSIONS.MAINTENANCE_REQUEST_APPROVE, {
      organizationId,
    });
  } else {
    context.requirePermission(PERMISSIONS.MAINTENANCE_REQUEST_REJECT, {
      organizationId,
    });
  }

  return prisma.$transaction(async (tx) => {
    await lockMaintenanceRequestRow(tx, organizationId, input.requestId);

    const existing = await tx.maintenanceRequest.findFirst({
      where: {
        id: input.requestId,
        organizationId,
        deletedAt: null,
      },
    });

    if (!existing) {
      throw new NotFoundError(
        "Maintenance request not found or does not belong to your organization.",
      );
    }

    if (existing.status !== "PENDING") {
      throw new ConflictError(
        `Cannot ${input.action.toLowerCase()} a maintenance request that is currently ${existing.status}.`,
      );
    }

    if (input.action === "REJECT") {
      const reason = input.reason?.trim();
      if (!reason || reason.length < 3) {
        throw new ValidationError(
          "A rejection reason (at least 3 characters) is required.",
          { reason: "A rejection reason (at least 3 characters) is required." },
        );
      }
    }

    const now = new Date();
    const updated = await tx.maintenanceRequest.update({
      where: { id: existing.id },
      data: {
        status: input.action === "APPROVE" ? "APPROVED" : "REJECTED",
        approvedById: actor.userId,
        approvedAt: now,
        rejectionReason:
          input.action === "REJECT" ? input.reason?.trim() ?? null : null,
      },
    });

    // Notify the requester of the approval/rejection decision
    await createIdempotentAlert({
      tx,
      organizationId,
      recipientUserId: existing.requestedById,
      alertType:
        input.action === "APPROVE"
          ? "MAINTENANCE_REQUEST_APPROVED"
          : "MAINTENANCE_REQUEST_REJECTED",
      severity: input.action === "APPROVE" ? "INFO" : "WARNING",
      title:
        input.action === "APPROVE"
          ? `Maintenance Request Approved: ${existing.title}`
          : `Maintenance Request Rejected: ${existing.title}`,
      message:
        input.action === "APPROVE"
          ? `Your maintenance request "${existing.title}" has been approved.`
          : `Your maintenance request "${existing.title}" was rejected. Reason: ${input.reason?.trim() ?? "No reason provided."}`,
      entityType: "MAINTENANCE_REQUEST",
      entityId: existing.id,
      actionUrl: `/transport/maintenance/requests/${existing.id}`,
      idempotencyKey: `mr:${existing.id}:decided:${actor.userId}`,
    });

    return updated;
  }, { timeout: 15000, maxWait: 10000 });
}

/**
 * Complete a maintenance request. Transitions from APPROVED to COMPLETED.
 * Optionally links to a MaintenanceRecord.
 */
export async function completeMaintenanceRequest(
  organizationId: string,
  actor: MaintenanceActor,
  requestId: string,
  linkedRecordId?: string | null,
) {
  const context = await requireAuthorizationContext();
  context.requirePermission(PERMISSIONS.MAINTENANCE_REQUEST_APPROVE, {
    organizationId,
  });

  return prisma.$transaction(async (tx) => {
    await lockMaintenanceRequestRow(tx, organizationId, requestId);

    const existing = await tx.maintenanceRequest.findFirst({
      where: {
        id: requestId,
        organizationId,
        deletedAt: null,
      },
    });

    if (!existing) {
      throw new NotFoundError(
        "Maintenance request not found or does not belong to your organization.",
      );
    }

    if (existing.status !== "APPROVED") {
      throw new ConflictError(
        `Only APPROVED maintenance requests can be completed (current status: ${existing.status}).`,
      );
    }

    // Validate linked record if provided
    if (linkedRecordId) {
      const record = await tx.maintenanceRecord.findFirst({
        where: {
          id: linkedRecordId,
          organizationId,
          vehicleId: existing.vehicleId,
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

    const updated = await tx.maintenanceRequest.update({
      where: { id: existing.id },
      data: {
        status: "COMPLETED",
        linkedRecordId: linkedRecordId ?? null,
      },
    });

    return updated;
  }, { timeout: 15000, maxWait: 10000 });
}

/**
 * Get a paginated list of maintenance requests with organization isolation.
 */
export async function getMaintenanceRequests(
  organizationId: string,
  page: number,
  pageSize: number,
  filters: MaintenanceRequestFilters = {},
): Promise<PaginatedMaintenanceRequests> {
  const context = await requireAuthorizationContext();
  context.requirePermission(PERMISSIONS.MAINTENANCE_REQUEST_VIEW, {
    organizationId,
  });

  const skip = (page - 1) * pageSize;
  const take = Math.min(pageSize, 100);

  const where: Prisma.MaintenanceRequestWhereInput = {
    organizationId,
    deletedAt: null,
  };

  if (filters.vehicleId) {
    where.vehicleId = filters.vehicleId;
  }
  if (filters.status) {
    where.status = filters.status;
  }
  if (filters.maintenanceType) {
    where.maintenanceType = filters.maintenanceType;
  }
  if (filters.requestedById) {
    where.requestedById = filters.requestedById;
  }
  if (filters.from || filters.to) {
    where.requestedDate = {};
    if (filters.from) where.requestedDate.gte = filters.from;
    if (filters.to) where.requestedDate.lte = filters.to;
  }
  if (filters.search) {
    where.OR = [
      { title: { contains: filters.search, mode: "insensitive" } },
      { description: { contains: filters.search, mode: "insensitive" } },
      { vehicle: { registrationNumber: { contains: filters.search, mode: "insensitive" } } },
    ];
  }

  const [rawRequests, total] = await Promise.all([
    prisma.maintenanceRequest.findMany({
      where,
      skip,
      take,
      orderBy: [{ requestedDate: "desc" }, { createdAt: "desc" }],
      select: {
        id: true,
        vehicleId: true,
        vehicle: {
          select: {
            registrationNumber: true,
            serviceMileage: true,
            lastServiceOdometer: true,
            nextServiceOdometer: true,
            remainingMileage: true,
            remainingMileagePercentage: true,
          },
        },
        maintenanceType: true,
        title: true,
        description: true,
        issueCategory: true,
        urgency: true,
        estimatedCost: true,
        odometer: true,
        requestedDate: true,
        preferredServiceDate: true,
        scheduledDate: true,
        status: true,
        executionStatus: true,
        requestedById: true,
        requestedBy: { select: { firstName: true, lastName: true } },
        beneficiaryId: true,
        beneficiary: { select: { firstName: true, lastName: true } },
        approvedById: true,
        approvedBy: { select: { firstName: true, lastName: true } },
        approvedAt: true,
        rejectionReason: true,
        linkedScheduleId: true,
        linkedRecordId: true,
        idempotencyKey: true,
        createdAt: true,
        updatedAt: true,
        costReport: { select: { id: true, status: true } },
      },
    }),
    prisma.maintenanceRequest.count({ where }),
  ]);

  const items = rawRequests.map((r) => ({
    id: r.id,
    vehicleId: r.vehicleId,
    vehicleRegistration: r.vehicle?.registrationNumber ?? null,
    maintenanceType: r.maintenanceType,
    title: r.title,
    description: r.description,
    issueCategory: r.issueCategory ?? null,
    urgency: r.urgency ?? null,
    estimatedCost: r.estimatedCost,
    odometer: r.odometer,
    requestedDate: r.requestedDate,
    preferredServiceDate: r.preferredServiceDate,
    scheduledDate: r.scheduledDate,
    status: r.status,
    executionStatus: r.executionStatus,
    requestedById: r.requestedById,
    requestedByName: r.requestedBy
      ? `${r.requestedBy.firstName ?? ""} ${r.requestedBy.lastName ?? ""}`.trim() ||
        null
      : null,
    beneficiaryId: r.beneficiaryId ?? null,
    beneficiaryName: r.beneficiary
      ? `${r.beneficiary.firstName ?? ""} ${r.beneficiary.lastName ?? ""}`.trim() ||
        null
      : null,
    approvedById: r.approvedById,
    approvedByName: r.approvedBy
      ? `${r.approvedBy.firstName ?? ""} ${r.approvedBy.lastName ?? ""}`.trim() ||
        null
      : null,
    approvedAt: r.approvedAt,
    rejectionReason: r.rejectionReason,
    linkedScheduleId: r.linkedScheduleId,
    linkedRecordId: r.linkedRecordId,
    idempotencyKey: r.idempotencyKey,
    createdAt: r.createdAt,
    updatedAt: r.updateAt ?? r.createdAt,
    hasCostReport: !!r.costReport,
    serviceMileage: r.vehicle?.serviceMileage ?? null,
    lastServiceOdometer: r.vehicle?.lastServiceOdometer ?? null,
    nextServiceOdometer: r.vehicle?.nextServiceOdometer ?? null,
    remainingMileage: r.vehicle?.remainingMileage ?? null,
    remainingMileagePercentage: r.vehicle?.remainingMileagePercentage ?? null,
  }));

  return {
    requests: items,
    total,
    page,
    pageSize: take,
    totalPages: Math.ceil(total / take),
  };
}

/**
 * Get a single maintenance request by ID with organization isolation.
 */
export async function getMaintenanceRequestById(
  organizationId: string,
  requestId: string,
) {
  const context = await requireAuthorizationContext();
  context.requirePermission(PERMISSIONS.MAINTENANCE_REQUEST_VIEW, {
    organizationId,
  });

  const request = await prisma.maintenanceRequest.findFirst({
    where: {
      id: requestId,
      organizationId,
      deletedAt: null,
    },
    include: {
      vehicle: { select: { registrationNumber: true } },
      requestedBy: { select: { firstName: true, lastName: true } },
      beneficiary: { select: { firstName: true, lastName: true } },
      assignedPersonnel: { select: { firstName: true, lastName: true } },
      approvedBy: { select: { firstName: true, lastName: true } },
      linkedSchedule: {
        select: { id: true, title: true, nextServiceDate: true, status: true },
      },
      linkedRecord: {
        select: { id: true, title: true, maintenanceDate: true, cost: true },
      },
      costReport: {
        select: {
          id: true,
          actualCost: true,
          status: true,
          verificationStatus: true,
        },
      },
    },
  });

  if (!request) {
    throw new NotFoundError("Maintenance request not found.");
  }

  return request;
}

/**
 * Schedule an approved maintenance request.
 * Transitions executionStatus from APPROVED to SCHEDULED.
 */
export async function scheduleMaintenanceRequest(
  organizationId: string,
  actor: MaintenanceActor,
  requestId: string,
  plannedServiceDate?: Date | string | null,
  workshop?: string | null,
  assignedPersonnelId?: string | null,
  schedulingNotes?: string | null,
) {
  const context = await requireAuthorizationContext();
  context.requirePermission(PERMISSIONS.MAINTENANCE_REQUEST_APPROVE, {
    organizationId,
  });

  // Validate assigned personnel if provided
  if (assignedPersonnelId) {
    const personnel = await prisma.user.findFirst({
      where: {
        id: assignedPersonnelId,
        organizationId,
        deletedAt: null,
      },
      select: { id: true },
    });
    if (!personnel) {
      throw new NotFoundError(
        "Assigned personnel not found or does not belong to your organization.",
      );
    }
  }

  return prisma.$transaction(async (tx) => {
    await lockMaintenanceRequestRow(tx, organizationId, requestId);

    const existing = await tx.maintenanceRequest.findFirst({
      where: {
        id: requestId,
        organizationId,
        deletedAt: null,
      },
    });

    if (!existing) {
      throw new NotFoundError(
        "Maintenance request not found or does not belong to your organization.",
      );
    }

    if (existing.status !== "APPROVED") {
      throw new ConflictError(
        `Only APPROVED maintenance requests can be scheduled (current status: ${existing.status}).`,
      );
    }

    // Update the request to SCHEDULED execution status
    const updated = await tx.maintenanceRequest.update({
      where: { id: existing.id },
      data: {
        executionStatus: "SCHEDULED",
        scheduledDate:
          plannedServiceDate instanceof Date
            ? plannedServiceDate
            : plannedServiceDate
              ? new Date(plannedServiceDate)
              : null,
      },
    });

    return updated;
  }, { timeout: 15000, maxWait: 10000 });
}

/**
 * Cancel a maintenance request.
 * Only PENDING or APPROVED requests can be cancelled.
 */
export async function cancelMaintenanceRequest(
  organizationId: string,
  actor: MaintenanceActor,
  requestId: string,
) {
  const context = await requireAuthorizationContext();
  context.requirePermission(PERMISSIONS.MAINTENANCE_REQUEST_CREATE, {
    organizationId,
  });

  return prisma.$transaction(async (tx) => {
    await lockMaintenanceRequestRow(tx, organizationId, requestId);

    const existing = await tx.maintenanceRequest.findFirst({
      where: {
        id: requestId,
        organizationId,
        deletedAt: null,
      },
    });

    if (!existing) {
      throw new NotFoundError(
        "Maintenance request not found or does not belong to your organization.",
      );
    }

    if (!["PENDING", "APPROVED"].includes(existing.status)) {
      throw new ConflictError(
        `Cannot cancel a maintenance request that is currently ${existing.status}.`,
      );
    }

    const updated = await tx.maintenanceRequest.update({
      where: { id: existing.id },
      data: {
        status: "CANCELLED",
      },
    });

    // Notify the requester
    await createIdempotentAlert({
      tx,
      organizationId,
      recipientUserId: existing.requestedById,
      alertType: "MAINTENANCE_REQUEST_CANCELLED",
      severity: "WARNING",
      title: `Maintenance Request Cancelled: ${existing.title}`,
      message: `Your maintenance request "${existing.title}" has been cancelled.`,
      entityType: "MAINTENANCE_REQUEST",
      entityId: existing.id,
      actionUrl: `/transport/maintenance/requests/${existing.id}`,
      idempotencyKey: `mr:${existing.id}:cancelled:${actor.userId}`,
    });

    return updated;
  }, { timeout: 15000, maxWait: 10000 });
}

/**
 * Start maintenance work on an approved/scheduled request.
 * Transitions executionStatus to IN_PROGRESS.
 */
export async function startMaintenanceWork(
  organizationId: string,
  actor: MaintenanceActor,
  requestId: string,
) {
  const context = await requireAuthorizationContext();
  context.requirePermission(PERMISSIONS.MAINTENANCE_REQUEST_APPROVE, {
    organizationId,
  });

  return prisma.$transaction(async (tx) => {
    await lockMaintenanceRequestRow(tx, organizationId, requestId);

    const existing = await tx.maintenanceRequest.findFirst({
      where: {
        id: requestId,
        organizationId,
        deletedAt: null,
      },
    });

    if (!existing) {
      throw new NotFoundError(
        "Maintenance request not found or does not belong to your organization.",
      );
    }

    if (existing.status !== "APPROVED" && existing.executionStatus !== "SCHEDULED") {
      throw new ConflictError(
        `Cannot start work on a maintenance request with status ${existing.status} and execution status ${existing.executionStatus}.`,
      );
    }

    const updated = await tx.maintenanceRequest.update({
      where: { id: existing.id },
      data: {
        executionStatus: "IN_PROGRESS",
      },
    });

    return updated;
  }, { timeout: 15000, maxWait: 10000 });
}

/**
 * Report maintenance completion.
 * Transitions executionStatus to COMPLETED and creates a cost report draft.
 */
export async function reportMaintenanceCompletion(
  organizationId: string,
  actor: MaintenanceActor,
  requestId: string,
  completionData: {
    title?: string;
    description?: string | null;
    maintenanceType?: string | null;
    maintenanceDate?: Date | string;
    odometer?: number | string | null;
    serviceProvider?: string | null;
    cost?: number | string | null;
    notes?: string | null;
    vehicleId?: string;
    actualCost?: number | string | null;
    serviceDate?: Date | string;
    partsUsed?: string | null;
  },
) {
  const context = await requireAuthorizationContext();
  context.requirePermission(PERMISSIONS.MAINTENANCE_REQUEST_CREATE, {
    organizationId,
  });

  return prisma.$transaction(async (tx) => {
    await lockMaintenanceRequestRow(tx, organizationId, requestId);

    const existing = await tx.maintenanceRequest.findFirst({
      where: {
        id: requestId,
        organizationId,
        deletedAt: null,
      },
      include: {
        vehicle: { select: { id: true, registrationNumber: true } },
      },
    });

    if (!existing) {
      throw new NotFoundError(
        "Maintenance request not found or does not belong to your organization.",
      );
    }

    if (existing.executionStatus !== "IN_PROGRESS") {
      throw new ConflictError(
        `Cannot report completion for a request that is not IN_PROGRESS (current: ${existing.executionStatus}).`,
      );
    }

    const actualCost =
      (completionData.actualCost ?? completionData.cost) !== null &&
      (completionData.actualCost ?? completionData.cost) !== undefined
        ? new Prisma.Decimal(completionData.actualCost ?? completionData.cost)
        : new Prisma.Decimal(0);
    const odometer =
      completionData.odometer !== null && completionData.odometer !== undefined
        ? new Prisma.Decimal(completionData.odometer)
        : null;
    const serviceDate =
      completionData.serviceDate instanceof Date
        ? completionData.serviceDate
        : completionData.serviceDate
          ? new Date(completionData.serviceDate)
          : completionData.maintenanceDate instanceof Date
            ? completionData.maintenanceDate
            : completionData.maintenanceDate
              ? new Date(completionData.maintenanceDate)
              : new Date();

    // Update request execution status
    const updated = await tx.maintenanceRequest.update({
      where: { id: existing.id },
      data: {
        executionStatus: "COMPLETED",
      },
    });

    // Create a cost report
    const costReport = await tx.maintenanceCostReport.create({
      data: {
        organizationId,
        vehicleId: existing.vehicleId,
        maintenanceRequestId: existing.id,
        actualCost,
        odometer,
        serviceDate,
        serviceProvider: completionData.serviceProvider ?? null,
        description: completionData.description ?? null,
        status: "SUBMITTED",
        verificationStatus: "PENDING",
        submittedById: actor.userId,
        submittedAt: new Date(),
      },
    });

    // Notify the approver that completion was reported
    await createIdempotentAlert({
      tx,
      organizationId,
      recipientUserId: existing.approvedById ?? existing.requestedById,
      alertType: "MAINTENANCE_COMPLETION_REPORTED",
      severity: "INFO",
      title: `Maintenance Completion Reported: ${existing.title}`,
      message: `Completion reported for vehicle ${existing.vehicle?.registrationNumber}. Awaiting verification.`,
      entityType: "MAINTENANCE_COST_REPORT",
      entityId: costReport.id,
      actionUrl: `/transport/maintenance/cost-reports/${costReport.id}`,
      idempotencyKey: `mr:${existing.id}:completion:${actor.userId}`,
    });

    return { request: updated, costReport };
  }, { timeout: 15000, maxWait: 10000 });
}