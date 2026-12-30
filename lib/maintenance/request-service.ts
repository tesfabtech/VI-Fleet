import "server-only";

import { Prisma, type MaintenanceRequestStatus, type MaintenanceType, type MaintenanceUrgency } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { issueApprovalCertificateInTx } from "@/lib/workflow/approval-certificate-service";
import {
  ConflictError,
  ForbiddenError,
  NotFoundError,
  ValidationError,
} from "@/lib/driver-trip/types";
import { isPreventiveMaintenanceEligible } from "./business-logic";
import { lockDriverRows, lockVehicleRows } from "@/lib/trips/scheduling-service";
import {
  PERMISSIONS,
  requireAuthorizationContext,
} from "@/lib/rbac";
import {
  createIdempotentAlert,
  notifyFinalResponsibilityEntered,
  notifyFinalResponsibilityMissingUsers,
  notifyOperationalWorkflowApproved,
  notifyStageEntered,
  notifyWorkflowRejected,
  recordApprovalDecision,
  resolveDedicatedCategoryWorkflow,
  resubmitWorkflowInstance,
  startWorkflowInstance,
} from "@/lib/workflow";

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
 * Shared helper that atomically starts the dedicated MAINTENANCE_REQUEST approval
 * workflow for a corrective maintenance request inside the caller's transaction.
 * Rejects creation if no active dedicated MAINTENANCE_REQUEST workflow exists.
 */
export async function startCorrectiveMaintenanceWorkflowInTx(params: {
  tx: Prisma.TransactionClient;
  organizationId: string;
  requesterId: string;
  requestId: string;
  title: string;
  description?: string | null;
  vehicleId: string;
  vehicleRegistration?: string | null;
  issueCategory?: string | null;
  urgency?: string | null;
  estimatedCost?: Prisma.Decimal | null;
  odometer?: Prisma.Decimal | null;
  preferredServiceDate?: Date | null;
  driverId?: string | null;
  beneficiaryId?: string | null;
  requestedDate: Date;
}) {
  const {
    tx,
    organizationId,
    requesterId,
    requestId,
    title,
    description,
    vehicleId,
    vehicleRegistration,
    issueCategory,
    urgency,
    estimatedCost,
    odometer,
    preferredServiceDate,
    driverId,
    beneficiaryId,
    requestedDate,
  } = params;

  const dedicatedWorkflow = await resolveDedicatedCategoryWorkflow({
    organizationId,
    category: "MAINTENANCE_REQUEST",
    tx,
  });

  const requestSnapshot: Prisma.InputJsonValue = {
    vehicleId,
    vehicleRegistration: vehicleRegistration ?? null,
    maintenanceType: "CORRECTIVE",
    title,
    description: description ?? null,
    issueCategory: issueCategory ?? null,
    urgency: urgency ?? "MEDIUM",
    estimatedCost: estimatedCost ? estimatedCost.toString() : null,
    odometer: odometer ? odometer.toString() : null,
    preferredServiceDate: preferredServiceDate
      ? preferredServiceDate.toISOString()
      : null,
    requestedDate: requestedDate.toISOString(),
    driverId: driverId ?? null,
    beneficiaryId: beneficiaryId ?? null,
  };

  const started = await startWorkflowInstance({
    organizationId,
    workflowType: "TRANSPORTATION_REQUEST",
    category: "MAINTENANCE_REQUEST",
    entityType: "MAINTENANCE_REQUEST",
    entityId: requestId,
    requesterId,
    departmentId: null,
    requestSnapshot,
    tx,
    resolvedWorkflow: dedicatedWorkflow,
  });

  if (started.stageInstance && started.firstStage) {
    await notifyStageEntered({
      tx,
      organizationId,
      instanceId: started.instance.id,
      stageInstanceId: started.stageInstance.id,
      stageId: started.firstStage.id,
      stageName: started.firstStage.name,
      stageOrder: started.firstStage.stageOrder,
      cycleNumber: started.cycle.cycleNumber,
      requesterId,
      departmentId: null,
      requestPurpose: title,
      requestEntityId: requestId,
      entityType: "MAINTENANCE_REQUEST",
      isResubmission: false,
    });
    return { workflowInstance: started.instance, autoApproved: false };
  }

  if (
    started.outcome === "FINAL_RESPONSIBILITY_PENDING" &&
    started.finalResponsibleRoleId
  ) {
    if (started.missingEligibleUsers) {
      await notifyFinalResponsibilityMissingUsers({
        tx,
        organizationId,
        instanceId: started.instance.id,
        workflowId: started.instance.workflowId,
        cycleNumber: started.cycle.cycleNumber,
        finalResponsibleRoleId: started.finalResponsibleRoleId,
        entityType: "MAINTENANCE_REQUEST",
        requestEntityId: requestId,
        requestTitle: title,
      });
    } else {
      await notifyFinalResponsibilityEntered({
        tx,
        organizationId,
        instanceId: started.instance.id,
        cycleNumber: started.cycle.cycleNumber,
        finalResponsibleRoleId: started.finalResponsibleRoleId,
        requesterId,
        departmentId: null,
        entityType: "MAINTENANCE_REQUEST",
        requestEntityId: requestId,
        requestTitle: title,
        eligibleUserIds: started.eligibleFinalUserIds,
      });
    }
    return { workflowInstance: started.instance, autoApproved: false };
  }

  if (started.outcome === "WORKFLOW_APPROVED") {
    // Phase 1 all-stage automatic skip: never fabricate a human approver.
    const approved = await tx.maintenanceRequest.update({
      where: { id: requestId },
      data: {
        status: "APPROVED",
        approvedById: null,
        approvedAt: started.instance.completedAt ?? new Date(),
        rejectionReason: null,
      },
    });

    await issueApprovalCertificateInTx({
      tx,
      organizationId,
      domain: "MAINTENANCE_REQUEST",
      requestId,
      workflowInstanceId: started.instance.id,
      cycleNumber: started.cycle.cycleNumber,
      issuedById: null,
      approvalMode: "AUTO_APPROVED",
      issuedAt: approved.approvedAt ?? new Date(),
      issuerNote: "Automatic approval (all stages skipped / self-approval prevention)",
    });

    await notifyOperationalWorkflowApproved({
      tx,
      organizationId,
      instanceId: started.instance.id,
      cycleNumber: started.cycle.cycleNumber,
      actorName: "System (automatic self-approval prevention)",
      requesterId,
      entityType: "MAINTENANCE_REQUEST",
      requestEntityId: requestId,
      requestTitle: title,
      actionUrl: `/transport/maintenance/requests/${requestId}`,
    });

    return { workflowInstance: started.instance, autoApproved: true, updatedRequest: approved };
  }

  return { workflowInstance: started.instance, autoApproved: false };
}

export interface ResubmitCorrectiveMaintenanceRequestInput {
  requestId: string;
  title?: string;
  description?: string | null;
  issueCategory?: string | null;
  urgency?: MaintenanceUrgency;
  estimatedCost?: number | string | null;
  odometer?: number | string | null;
  preferredServiceDate?: Date | string | null;
  comment?: string | null;
}

/**
 * Shared atomic helper to resubmit a CHANGES_REQUESTED corrective maintenance request.
 * Reuses the existing workflow instance and pinned published version, starts a new
 * approval cycle, preserves prior cycle history, and handles Phase 1 auto-skip completion.
 */
export async function resubmitCorrectiveMaintenanceRequestInTx(params: {
  tx: Prisma.TransactionClient;
  organizationId: string;
  requesterId: string;
  input: ResubmitCorrectiveMaintenanceRequestInput;
}) {
  const { tx, organizationId, requesterId, input } = params;

  await lockMaintenanceRequestRow(tx, organizationId, input.requestId);

  const existing = await tx.maintenanceRequest.findFirst({
    where: {
      id: input.requestId,
      organizationId,
      deletedAt: null,
    },
    include: {
      vehicle: { select: { id: true, registrationNumber: true, currentOdometer: true } },
    },
  });

  if (!existing) {
    throw new NotFoundError(
      "Maintenance request not found or does not belong to your organization.",
    );
  }

  if (existing.maintenanceType !== "CORRECTIVE") {
    throw new ValidationError(
      "Only corrective maintenance requests use this workflow resubmission path.",
    );
  }

  if (existing.requestedById !== requesterId) {
    throw new ValidationError(
      "Only the original requester may resubmit this maintenance request.",
    );
  }

  if (existing.status !== "CHANGES_REQUESTED") {
    throw new ConflictError(
      `Only CHANGES_REQUESTED corrective maintenance requests can be resubmitted (current status: ${existing.status}).`,
    );
  }

  if (existing.linkedRecordId) {
    throw new ConflictError(
      "Cannot resubmit a maintenance request after execution work has been recorded.",
    );
  }

  const nextTitle = input.title !== undefined ? input.title.trim() : existing.title;
  if (!nextTitle || nextTitle.length < 3) {
    throw new ValidationError("Title must be at least 3 characters.");
  }

  const nextDescription =
    input.description !== undefined ? input.description : existing.description;
  const nextIssueCategory =
    input.issueCategory !== undefined ? input.issueCategory : existing.issueCategory;
  const nextUrgency = input.urgency ?? existing.urgency;

  let nextEstimatedCost = existing.estimatedCost;
  if (input.estimatedCost !== undefined) {
    if (input.estimatedCost === null) {
      nextEstimatedCost = null;
    } else {
      const numericCost = Number(input.estimatedCost);
      if (!Number.isFinite(numericCost) || numericCost < 0) {
        throw new ValidationError(
          "Estimated cost must be a finite non-negative number.",
        );
      }
      nextEstimatedCost = new Prisma.Decimal(input.estimatedCost);
    }
  }

  let nextOdometer = existing.odometer;
  if (input.odometer !== undefined) {
    if (input.odometer === null) {
      nextOdometer = null;
    } else {
      const numericOdo = Number(input.odometer);
      if (!Number.isFinite(numericOdo) || numericOdo <= 0) {
        throw new ValidationError(
          "Odometer reading must be a finite positive number.",
        );
      }
      nextOdometer = new Prisma.Decimal(input.odometer);
    }
  }

  let nextPreferredServiceDate = existing.preferredServiceDate;
  if (input.preferredServiceDate !== undefined) {
    if (input.preferredServiceDate === null) {
      nextPreferredServiceDate = null;
    } else {
      const parsedDate =
        input.preferredServiceDate instanceof Date
          ? input.preferredServiceDate
          : new Date(input.preferredServiceDate);
      if (Number.isNaN(parsedDate.getTime())) {
        throw new ValidationError("Invalid preferred service date.");
      }
      nextPreferredServiceDate = parsedDate;
    }
  }

  const wfInstance = await tx.approvalWorkflowInstance.findFirst({
    where: {
      organizationId,
      entityType: "MAINTENANCE_REQUEST",
      entityId: existing.id,
    },
    orderBy: { createdAt: "desc" },
  });

  if (!wfInstance) {
    throw new ConflictError(
      "This corrective maintenance request has no associated approval workflow instance and cannot be resubmitted.",
    );
  }

  const requestSnapshot: Prisma.InputJsonValue = {
    vehicleId: existing.vehicleId,
    vehicleRegistration: existing.vehicle.registrationNumber,
    maintenanceType: "CORRECTIVE",
    title: nextTitle,
    description: nextDescription ?? null,
    issueCategory: nextIssueCategory ?? null,
    urgency: nextUrgency,
    estimatedCost: nextEstimatedCost ? nextEstimatedCost.toString() : null,
    odometer: nextOdometer ? nextOdometer.toString() : null,
    preferredServiceDate: nextPreferredServiceDate
      ? nextPreferredServiceDate.toISOString()
      : null,
    requestedDate: existing.requestedDate.toISOString(),
    driverId: existing.driverId ?? null,
    beneficiaryId: existing.beneficiaryId ?? null,
  };

  const resubmitted = await resubmitWorkflowInstance({
    organizationId,
    instanceId: wfInstance.id,
    requesterId,
    comment: input.comment?.trim() || undefined,
    requestSnapshot,
    tx,
  });

  if (resubmitted.stageInstance && resubmitted.firstStage) {
    const updated = await tx.maintenanceRequest.update({
      where: { id: existing.id },
      data: {
        title: nextTitle,
        description: nextDescription,
        issueCategory: nextIssueCategory,
        urgency: nextUrgency,
        estimatedCost: nextEstimatedCost,
        odometer: nextOdometer,
        preferredServiceDate: nextPreferredServiceDate,
        status: "PENDING",
        rejectionReason: null,
      },
    });

    await notifyStageEntered({
      tx,
      organizationId,
      instanceId: wfInstance.id,
      stageInstanceId: resubmitted.stageInstance.id,
      stageId: resubmitted.firstStage.id,
      stageName: resubmitted.firstStage.name,
      stageOrder: resubmitted.firstStage.stageOrder,
      cycleNumber: resubmitted.cycle.cycleNumber,
      requesterId,
      departmentId: wfInstance.departmentId,
      requestPurpose: nextTitle,
      requestEntityId: existing.id,
      entityType: "MAINTENANCE_REQUEST",
      isResubmission: true,
    });

    return {
      request: updated,
      workflowInstance: resubmitted.instance,
      cycle: resubmitted.cycle,
      autoApproved: false,
    };
  }

  if (
    resubmitted.outcome === "FINAL_RESPONSIBILITY_PENDING" &&
    resubmitted.finalResponsibleRoleId
  ) {
    const updated = await tx.maintenanceRequest.update({
      where: { id: existing.id },
      data: {
        title: nextTitle,
        description: nextDescription,
        issueCategory: nextIssueCategory,
        urgency: nextUrgency,
        estimatedCost: nextEstimatedCost,
        odometer: nextOdometer,
        preferredServiceDate: nextPreferredServiceDate,
        status: "PENDING",
        rejectionReason: null,
      },
    });

    if (resubmitted.missingEligibleUsers) {
      await notifyFinalResponsibilityMissingUsers({
        tx,
        organizationId,
        instanceId: wfInstance.id,
        workflowId: wfInstance.workflowId,
        cycleNumber: resubmitted.cycle.cycleNumber,
        finalResponsibleRoleId: resubmitted.finalResponsibleRoleId,
        entityType: "MAINTENANCE_REQUEST",
        requestEntityId: existing.id,
        requestTitle: nextTitle,
      });
    } else {
      await notifyFinalResponsibilityEntered({
        tx,
        organizationId,
        instanceId: wfInstance.id,
        cycleNumber: resubmitted.cycle.cycleNumber,
        finalResponsibleRoleId: resubmitted.finalResponsibleRoleId,
        requesterId,
        departmentId: wfInstance.departmentId,
        entityType: "MAINTENANCE_REQUEST",
        requestEntityId: existing.id,
        requestTitle: nextTitle,
        eligibleUserIds: resubmitted.eligibleFinalUserIds,
      });
    }
    return {
      request: updated,
      workflowInstance: resubmitted.instance,
      cycle: resubmitted.cycle,
      autoApproved: false,
    };
  }

  if (resubmitted.outcome === "WORKFLOW_APPROVED") {
    const updated = await tx.maintenanceRequest.update({
      where: { id: existing.id },
      data: {
        title: nextTitle,
        description: nextDescription,
        issueCategory: nextIssueCategory,
        urgency: nextUrgency,
        estimatedCost: nextEstimatedCost,
        odometer: nextOdometer,
        preferredServiceDate: nextPreferredServiceDate,
        status: "APPROVED",
        approvedById: null,
        approvedAt: resubmitted.instance.completedAt ?? new Date(),
        rejectionReason: null,
      },
    });

    await issueApprovalCertificateInTx({
      tx,
      organizationId,
      domain: "MAINTENANCE_REQUEST",
      requestId: existing.id,
      workflowInstanceId: resubmitted.instance.id,
      cycleNumber: resubmitted.cycle.cycleNumber,
      issuedById: null,
      approvalMode: "AUTO_APPROVED",
      issuedAt: updated.approvedAt ?? new Date(),
      issuerNote: "Automatic approval on resubmission",
    });

    await notifyOperationalWorkflowApproved({
      tx,
      organizationId,
      instanceId: wfInstance.id,
      cycleNumber: resubmitted.cycle.cycleNumber,
      actorName: "System (automatic self-approval prevention)",
      requesterId,
      entityType: "MAINTENANCE_REQUEST",
      requestEntityId: existing.id,
      requestTitle: nextTitle,
      actionUrl: `/transport/maintenance/requests/${existing.id}`,
    });

    return {
      request: updated,
      workflowInstance: resubmitted.instance,
      cycle: resubmitted.cycle,
      autoApproved: true,
    };
  }

  throw new ConflictError(
    `Unexpected workflow outcome "${resubmitted.outcome}" when resubmitting maintenance request.`,
  );
}

/**
 * Resubmit a CHANGES_REQUESTED corrective maintenance request into a new approval cycle
 * on its existing workflow instance.
 */
export async function resubmitCorrectiveMaintenanceRequest(
  organizationId: string,
  actor: MaintenanceActor,
  input: ResubmitCorrectiveMaintenanceRequestInput,
) {
  const context = await requireAuthorizationContext();
  if (!context.organizationId || context.organizationId !== organizationId) {
    throw new ForbiddenError(
      "Organization context does not match the authenticated user.",
    );
  }
  if (actor.userId !== context.userId) {
    throw new ForbiddenError(
      "Actor identity does not match the authenticated user.",
    );
  }
  context.requirePermission(PERMISSIONS.MAINTENANCE_REQUEST_CREATE, {
    organizationId,
  });

  return prisma.$transaction(
    (tx) =>
      resubmitCorrectiveMaintenanceRequestInTx({
        tx,
        organizationId,
        requesterId: actor.userId,
        input,
      }),
    { timeout: 15000, maxWait: 10000 },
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

    // Acquire shared row locks in global order (vehicles → drivers) before reading/validating
    await lockVehicleRows(tx, organizationId, [input.vehicleId]);
    if (input.driverId) {
      await lockDriverRows(tx, organizationId, [input.driverId]);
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

    // Only CORRECTIVE maintenance requests enter the dedicated approval workflow.
    if (input.maintenanceType === "CORRECTIVE") {
      const wfResult = await startCorrectiveMaintenanceWorkflowInTx({
        tx,
        organizationId,
        requesterId: actor.userId,
        requestId: created.id,
        title: requestTitle,
        description: created.description,
        vehicleId: vehicle.id,
        vehicleRegistration: vehicle.registrationNumber,
        issueCategory: input.issueCategory ?? null,
        urgency: input.urgency ?? "MEDIUM",
        estimatedCost,
        odometer: created.odometer,
        preferredServiceDate: created.preferredServiceDate,
        driverId: created.driverId,
        beneficiaryId: created.beneficiaryId,
        requestedDate: created.requestedDate,
      });

      return {
        request: wfResult.updatedRequest ?? created,
        deduplicated: false,
        workflowInstance: wfResult.workflowInstance,
      };
    }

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

    // Corrective maintenance decisions must go through the workflow engine.
    if (existing.maintenanceType === "CORRECTIVE") {
      const wfInstance = await tx.approvalWorkflowInstance.findFirst({
        where: {
          organizationId,
          entityType: "MAINTENANCE_REQUEST",
          entityId: existing.id,
        },
        orderBy: { createdAt: "desc" },
      });

      if (!wfInstance) {
        throw new ConflictError(
          "This corrective maintenance request has no associated approval workflow instance and cannot be decided directly.",
        );
      }

      if (wfInstance.status === "FINAL_RESPONSIBILITY_PENDING") {
        throw new ConflictError(
          `This corrective maintenance request has completed all intermediate approval stages and is pending a final responsibility decision. Use the final responsibility ${input.action.toLowerCase()} action instead.`,
        );
      }

      const trimmedReason = input.reason?.trim() ?? null;
      const decisionResult = await recordApprovalDecision({
        organizationId,
        instanceId: wfInstance.id,
        approverId: actor.userId,
        decisionType: input.action,
        comment: trimmedReason,
        tx,
      });

      if (
        decisionResult.outcome === "STAGE_ADVANCED" &&
        decisionResult.nextStageInstance
      ) {
        const nextStage = await tx.approvalWorkflowStage.findUnique({
          where: { id: decisionResult.nextStageInstance.stageId },
          select: { id: true, name: true, stageOrder: true },
        });
        if (nextStage) {
          await notifyStageEntered({
            tx,
            organizationId,
            instanceId: wfInstance.id,
            stageInstanceId: decisionResult.nextStageInstance.id,
            stageId: nextStage.id,
            stageName: nextStage.name,
            stageOrder: nextStage.stageOrder,
            cycleNumber: decisionResult.nextStageInstance.cycleNumber,
            requesterId: existing.requestedById,
            departmentId: wfInstance.departmentId,
            requestPurpose: existing.title,
            requestEntityId: existing.id,
            entityType: "MAINTENANCE_REQUEST",
            isResubmission: false,
          });
        }
        return existing;
      }

      if (
        decisionResult.outcome === "FINAL_RESPONSIBILITY_PENDING" &&
        decisionResult.finalResponsibleRoleId
      ) {
        if (decisionResult.missingEligibleUsers) {
          await notifyFinalResponsibilityMissingUsers({
            tx,
            organizationId,
            instanceId: wfInstance.id,
            workflowId: wfInstance.workflowId,
            cycleNumber: decisionResult.stageInstance.cycleNumber,
            finalResponsibleRoleId: decisionResult.finalResponsibleRoleId,
            entityType: "MAINTENANCE_REQUEST",
            requestEntityId: existing.id,
            requestTitle: existing.title,
          });
        } else {
          await notifyFinalResponsibilityEntered({
            tx,
            organizationId,
            instanceId: wfInstance.id,
            cycleNumber: decisionResult.stageInstance.cycleNumber,
            finalResponsibleRoleId: decisionResult.finalResponsibleRoleId,
            requesterId: existing.requestedById,
            departmentId: wfInstance.departmentId,
            entityType: "MAINTENANCE_REQUEST",
            requestEntityId: existing.id,
            requestTitle: existing.title,
            eligibleUserIds: decisionResult.eligibleFinalUserIds,
          });
        }
        return existing;
      }

      if (decisionResult.outcome === "WORKFLOW_APPROVED") {
        const now = new Date();
        const updated = await tx.maintenanceRequest.update({
          where: { id: existing.id },
          data: {
            status: "APPROVED",
            approvedById: actor.userId,
            approvedAt: now,
            rejectionReason: null,
          },
        });

        await issueApprovalCertificateInTx({
          tx,
          organizationId,
          domain: "MAINTENANCE_REQUEST",
          requestId: existing.id,
          workflowInstanceId: wfInstance.id,
          cycleNumber: decisionResult.stageInstance.cycleNumber,
          issuedById: actor.userId,
          approvalMode: "HUMAN_APPROVAL",
          issuedAt: now,
        });

        await notifyOperationalWorkflowApproved({
          tx,
          organizationId,
          instanceId: wfInstance.id,
          cycleNumber: decisionResult.stageInstance.cycleNumber,
          actorName: actor.actorLabel,
          requesterId: existing.requestedById,
          entityType: "MAINTENANCE_REQUEST",
          requestEntityId: existing.id,
          requestTitle: existing.title,
          actionUrl: `/transport/maintenance/requests/${existing.id}`,
        });

        return updated;
      }

      if (decisionResult.outcome === "REJECTED") {
        const now = new Date();
        const updated = await tx.maintenanceRequest.update({
          where: { id: existing.id },
          data: {
            status: "REJECTED",
            approvedById: actor.userId,
            approvedAt: now,
            rejectionReason: trimmedReason,
          },
        });

        await notifyWorkflowRejected({
          tx,
          organizationId,
          instanceId: wfInstance.id,
          stageInstanceId: decisionResult.stageInstance.id,
          stageName: decisionResult.stage.name,
          cycleNumber: decisionResult.stageInstance.cycleNumber,
          actorId: actor.userId,
          actorName: actor.actorLabel,
          requesterId: existing.requestedById,
          requestPurpose: existing.title,
          requestEntityId: existing.id,
          reason: trimmedReason ?? "No reason provided.",
          entityType: "MAINTENANCE_REQUEST",
          requesterActionUrl: `/transport/maintenance/requests/${existing.id}`,
        });

        return updated;
      }

      return existing;
    }

    throw new ConflictError(
      "This maintenance request has no associated approval workflow instance and cannot be decided directly.",
    );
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
  context.requirePermission(PERMISSIONS.MAINTENANCE_UPDATE, {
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

    if (existing.lifecycleStage === "CLOSED") {
      throw new ConflictError(
        "Cannot complete a maintenance request that is already CLOSED.",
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
    updatedAt: r.updatedAt,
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
  context.requirePermission(PERMISSIONS.MAINTENANCE_UPDATE, {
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

    if (existing.lifecycleStage === "CLOSED") {
      throw new ConflictError(
        "Cannot schedule a maintenance request that is already CLOSED.",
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
  const canManageOrApprove =
    context.hasPermission(PERMISSIONS.MAINTENANCE_REQUEST_APPROVE, {
      organizationId,
    }) ||
    context.hasPermission(PERMISSIONS.MAINTENANCE_REQUEST_REJECT, {
      organizationId,
    });
  const canCreate = context.hasPermission(PERMISSIONS.MAINTENANCE_REQUEST_CREATE, {
    organizationId,
  });

  if (!canManageOrApprove && !canCreate) {
    throw new ForbiddenError(
      "You do not have permission to cancel this maintenance request.",
    );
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

    // Requesters may cancel only their own requests unless they hold managerial/approval authority
    if (!canManageOrApprove && existing.requestedById !== actor.userId) {
      throw new ForbiddenError(
        "You can only cancel maintenance requests that you submitted.",
      );
    }

    if (existing.lifecycleStage === "CLOSED") {
      throw new ConflictError(
        "Cannot cancel a maintenance request that is already CLOSED.",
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
 * Delegates to the centralized execution-event service so confirmation,
 * official vehicle status transitions, availability recalculation, and audit
 * history are enforced consistently.
 */
export async function startMaintenanceWork(
  organizationId: string,
  actor: MaintenanceActor,
  requestId: string,
) {
  const context = await requireAuthorizationContext();
  context.requirePermission(PERMISSIONS.MAINTENANCE_UPDATE, {
    organizationId,
  });

  const { reportMaintenanceEvent } = await import("./execution-event-service");
  await reportMaintenanceEvent({
    organizationId,
    maintenanceRequestId: requestId,
    actorId: actor.userId,
    eventType: "STARTED",
  });

  return prisma.maintenanceRequest.findFirstOrThrow({
    where: {
      id: requestId,
      organizationId,
      deletedAt: null,
    },
  });
}

/**
 * Report maintenance completion.
 * Requires confirmed IN_PROGRESS execution via the centralized execution-event
 * service so no caller can silently skip start/finish confirmation.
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

  const { reportMaintenanceEvent } = await import("./execution-event-service");
  const { event } = await reportMaintenanceEvent({
    organizationId,
    maintenanceRequestId: requestId,
    actorId: actor.userId,
    eventType: "FINISHED",
    odometer: completionData.odometer ?? null,
    notes: completionData.description ?? completionData.notes ?? null,
  });

  const request = await prisma.maintenanceRequest.findFirstOrThrow({
    where: {
      id: requestId,
      organizationId,
      deletedAt: null,
    },
  });

  // If the event is still PENDING_CONFIRMATION, do NOT mark completed or create cost report prematurely.
  if (event.confirmationStatus !== "CONFIRMED") {
    return { request, costReport: null, event };
  }

  return prisma.$transaction(async (tx) => {
    const costValue = completionData.actualCost ?? completionData.cost;
    const actualCost =
      costValue == null
        ? new Prisma.Decimal(0)
        : new Prisma.Decimal(costValue);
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

    const costReport = await tx.maintenanceCostReport.create({
      data: {
        organizationId,
        vehicleId: request.vehicleId,
        maintenanceRequestId: request.id,
        actualCost,
        odometer,
        serviceDate,
        serviceProvider: completionData.serviceProvider ?? null,
        description: completionData.description ?? null,
        status: "DRAFT",
        verificationStatus: "PENDING",
        submittedById: actor.userId,
        currentRevisionNumber: 0,
      },
    });

    await createIdempotentAlert({
      tx,
      organizationId,
      recipientUserId: request.approvedById ?? request.requestedById,
      alertType: "MAINTENANCE_COMPLETION_REPORTED",
      severity: "INFO",
      title: `Maintenance Completion Reported: ${request.title}`,
      message: `Completion confirmed for request "${request.title}".`,
      entityType: "MAINTENANCE_COST_REPORT",
      entityId: costReport.id,
      actionUrl: `/transport/maintenance/cost-reports/${costReport.id}`,
      idempotencyKey: `mr:${request.id}:completion:${actor.userId}`,
    });

    return { request, costReport, event };
  }, { timeout: 15000, maxWait: 10000 });
}