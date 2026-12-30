import "server-only";

import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import {
  assertOccurrenceStatusTransition,
  OperationalLifecycleError,
} from "@/lib/operational-lifecycle";
import { evaluatePreventiveAuthorizerEligibility } from "@/lib/operational-lifecycle/responsibilities";
import { lockVehicleRows } from "@/lib/trips/scheduling-service";
import { createIdempotentAlert } from "@/lib/workflow/notifications";
import {
  buildWorkOrderSnapshot,
  generateWorkOrderNumber,
} from "./work-order";

export interface AuthorizePreventiveOccurrenceInput {
  organizationId: string;
  occurrenceId: string;
  actorId: string;
  actorName: string;
  notes?: string | null;
  assignedPersonnelId?: string | null;
  now?: Date;
}

/**
 * Authorizes a due preventive maintenance occurrence awaiting Transport Manager approval.
 *
 * Atomically:
 * - Verifies independent `PREVENTIVE_AUTHORIZATION` role + `maintenance:update` permission.
 * - Locks the vehicle and occurrence row to prevent concurrent double-authorization.
 * - Creates the linked `PREVENTIVE` `MaintenanceRequest` (status `APPROVED`, `lifecycleStage: READY_FOR_EXECUTION`).
 * - Generates an org-unique `workOrderNumber` and immutable `workOrderSnapshot`.
 * - Transitions the occurrence to `AUTHORIZED`.
 * - Notifies the resolved driver and assigned executor (idempotently).
 */
export async function authorizePreventiveOccurrence(
  input: AuthorizePreventiveOccurrenceInput,
) {
  const {
    organizationId,
    occurrenceId,
    actorId,
    actorName,
    notes = null,
    assignedPersonnelId = null,
    now = new Date(),
  } = input;

  return prisma.$transaction(async (tx) => {
    // 1. Lock occurrence row FOR UPDATE before checking eligibility and state
    await tx.$executeRawUnsafe(
      `SELECT id FROM maintenance_schedule_occurrences WHERE id = $1::uuid AND organization_id = $2::uuid FOR UPDATE`,
      occurrenceId,
      organizationId,
    );

    // 2. Re-evaluate authorizer eligibility INSIDE the transaction using tx
    const eligibility = await evaluatePreventiveAuthorizerEligibility({
      organizationId,
      userId: actorId,
      tx,
    });

    if (!eligibility.allowed || !eligibility.roleId || !eligibility.roleName) {
      throw new OperationalLifecycleError(
        eligibility.reason ??
          "You are not authorized to authorize preventive maintenance occurrences.",
        "PREVENTIVE_AUTH_FORBIDDEN",
        403,
      );
    }

    const occurrence = await tx.maintenanceScheduleOccurrence.findFirst({
      where: {
        id: occurrenceId,
        organizationId,
      },
      include: {
        organization: { select: { id: true, name: true } },
        schedule: {
          select: {
            id: true,
            title: true,
            description: true,
            maintenanceType: true,
            isRecurring: true,
            intervalDays: true,
            intervalKm: true,
            status: true,
            deletedAt: true,
          },
        },
        vehicle: {
          select: {
            id: true,
            registrationNumber: true,
            make: true,
            model: true,
            year: true,
            status: true,
            currentOdometer: true,
            deletedAt: true,
          },
        },
        resolvedDriver: {
          select: {
            id: true,
            userId: true,
            firstName: true,
            lastName: true,
          },
        },
      },
    });

    if (!occurrence) {
      throw new OperationalLifecycleError(
        "Preventive maintenance occurrence not found in this organization.",
        "OCCURRENCE_NOT_FOUND",
        404,
      );
    }

    // Idempotent return if already authorized
    if (
      occurrence.status === "AUTHORIZED" &&
      occurrence.maintenanceRequestId &&
      occurrence.workOrderNumber
    ) {
      return { occurrence, deduplicated: true };
    }

    assertOccurrenceStatusTransition(occurrence.status, "AUTHORIZED");

    if (occurrence.schedule.deletedAt || occurrence.schedule.status !== "SCHEDULED") {
      throw new OperationalLifecycleError(
        "Parent maintenance schedule is no longer active.",
        "SCHEDULE_NOT_ACTIVE",
        409,
      );
    }

    if (occurrence.vehicle.deletedAt || occurrence.vehicle.status === "INACTIVE") {
      throw new OperationalLifecycleError(
        "Cannot authorize maintenance for an inactive or deleted vehicle.",
        "VEHICLE_NOT_ELIGIBLE",
        409,
      );
    }

    await lockVehicleRows(tx, organizationId, [occurrence.vehicleId]);

    const activeMaintenanceCount = await tx.maintenanceRequest.count({
      where: {
        organizationId,
        vehicleId: occurrence.vehicleId,
        executionStatus: "IN_PROGRESS",
        deletedAt: null,
      },
    });
    if (activeMaintenanceCount > 0) {
      throw new OperationalLifecycleError(
        "Another maintenance operation is currently in progress for this vehicle.",
        "VEHICLE_MAINTENANCE_CONFLICT",
        409,
      );
    }

    let personnelInfo: { id: string; name: string } | null = null;
    if (assignedPersonnelId) {
      const personnel = await tx.user.findFirst({
        where: {
          id: assignedPersonnelId,
          organizationId,
          status: "ACTIVE",
          deletedAt: null,
        },
        select: { id: true, firstName: true, lastName: true },
      });
      if (!personnel) {
        throw new OperationalLifecycleError(
          "Assigned personnel not found or inactive in this organization.",
          "PERSONNEL_NOT_FOUND",
          422,
        );
      }
      personnelInfo = {
        id: personnel.id,
        name: `${personnel.firstName} ${personnel.lastName}`.trim(),
      };
    }

    const request = await tx.maintenanceRequest.create({
      data: {
        organizationId,
        vehicleId: occurrence.vehicleId,
        maintenanceType: occurrence.maintenanceType,
        title: occurrence.schedule.title,
        description: occurrence.schedule.description,
        odometer: occurrence.vehicle.currentOdometer,
        requestedDate: now,
        scheduledDate: occurrence.postponedDueDate ?? occurrence.dueDate ?? now,
        assignedPersonnelId: personnelInfo?.id ?? null,
        schedulingNotes: notes?.trim() || null,
        status: "APPROVED",
        executionStatus: "SCHEDULED",
        lifecycleStage: "READY_FOR_EXECUTION",
        requestedById: actorId,
        driverId: occurrence.resolvedDriverId,
        approvedById: actorId,
        approvedAt: now,
        linkedScheduleId: occurrence.scheduleId,
        idempotencyKey: `pm-occ-auth:${occurrence.id}`,
      },
    });

    const workOrderNumber = generateWorkOrderNumber({
      scheduleId: occurrence.scheduleId,
      cycleSequence: occurrence.cycleSequence,
      issuedAt: now,
    });

    const snapshot = buildWorkOrderSnapshot({
      workOrderNumber,
      organization: occurrence.organization,
      vehicle: {
        id: occurrence.vehicle.id,
        registrationNumber: occurrence.vehicle.registrationNumber,
        make: occurrence.vehicle.make,
        model: occurrence.vehicle.model,
        year: occurrence.vehicle.year,
        currentOdometer: occurrence.vehicle.currentOdometer?.toString() ?? null,
      },
      schedule: {
        id: occurrence.schedule.id,
        title: occurrence.schedule.title,
        description: occurrence.schedule.description,
        maintenanceType: occurrence.schedule.maintenanceType,
        isRecurring: occurrence.schedule.isRecurring,
        intervalDays: occurrence.schedule.intervalDays,
        intervalKm: occurrence.schedule.intervalKm?.toString() ?? null,
      },
      occurrence: {
        id: occurrence.id,
        cycleKey: occurrence.cycleKey,
        cycleSequence: occurrence.cycleSequence,
        dueDate: (occurrence.postponedDueDate ?? occurrence.dueDate)
          ?.toISOString()
          .slice(0, 10) ?? null,
        dueOdometer: occurrence.dueOdometer?.toString() ?? null,
        detectedAt: occurrence.detectedAt.toISOString(),
      },
      authorization: {
        authorizedById: actorId,
        authorizedByName: actorName,
        authorizedByRoleId: eligibility.roleId!,
        authorizedByRoleName: eligibility.roleName!,
        authorizedAt: now.toISOString(),
        notes: notes?.trim() || null,
      },
      assignedExecutor: {
        driverId: occurrence.resolvedDriver?.id ?? null,
        driverName: occurrence.resolvedDriver
          ? `${occurrence.resolvedDriver.firstName} ${occurrence.resolvedDriver.lastName}`.trim()
          : null,
        driverResolutionStatus: occurrence.driverResolutionStatus,
        personnelUserId: personnelInfo?.id ?? null,
        personnelName: personnelInfo?.name ?? null,
      },
      maintenanceRequestId: request.id,
      instructions: notes?.trim() || occurrence.schedule.description,
    });

    const updated = await tx.maintenanceScheduleOccurrence.update({
      where: { id: occurrence.id },
      data: {
        status: "AUTHORIZED",
        authorizedByRoleId: eligibility.roleId!,
        authorizedById: actorId,
        authorizedAt: now,
        authorizationNotes: notes?.trim() || null,
        maintenanceRequestId: request.id,
        workOrderNumber,
        workOrderSnapshot: snapshot as unknown as Prisma.InputJsonValue,
        workOrderIssuedAt: now,
        workOrderIssuedById: actorId,
      },
    });

    // Notify resolved driver
    if (occurrence.resolvedDriver?.userId) {
      await createIdempotentAlert({
        tx,
        organizationId,
        recipientUserId: occurrence.resolvedDriver.userId,
        alertType: "PREVENTIVE_WORK_ORDER_ISSUED",
        severity: "INFO",
        title: `Work Order Issued: ${workOrderNumber}`,
        message: `Preventive maintenance for ${occurrence.vehicle.registrationNumber} has been authorized. You may report when work starts and finishes.`,
        entityType: "MAINTENANCE_SCHEDULE_OCCURRENCE",
        entityId: occurrence.id,
        actionUrl: `/dashboard/maintenance`,
        idempotencyKey: `pm-occ:${occurrence.id}:wo-issued:${occurrence.resolvedDriver.userId}`,
      });
    }

    // Notify assigned personnel if distinct
    if (
      personnelInfo &&
      personnelInfo.id !== occurrence.resolvedDriver?.userId
    ) {
      await createIdempotentAlert({
        tx,
        organizationId,
        recipientUserId: personnelInfo.id,
        alertType: "PREVENTIVE_WORK_ORDER_ISSUED",
        severity: "INFO",
        title: `Work Order Assigned: ${workOrderNumber}`,
        message: `You have been assigned preventive maintenance work order ${workOrderNumber} for ${occurrence.vehicle.registrationNumber}.`,
        entityType: "MAINTENANCE_SCHEDULE_OCCURRENCE",
        entityId: occurrence.id,
        actionUrl: `/transport/maintenance/work-orders/${occurrence.id}`,
        idempotencyKey: `pm-occ:${occurrence.id}:wo-issued:${personnelInfo.id}`,
      });
    }

    return { occurrence: updated, request, workOrderNumber, deduplicated: false };
  });
}

export interface DeferPreventiveOccurrenceInput {
  organizationId: string;
  occurrenceId: string;
  actorId: string;
  reason: string;
  postponedDueDate?: Date | null;
  now?: Date;
}

/**
 * Defers/postpones a due preventive occurrence with a mandatory non-empty reason.
 * Preserves the original occurrence, original due date, and full audit attribution.
 */
export async function deferPreventiveOccurrence(
  input: DeferPreventiveOccurrenceInput,
) {
  const {
    organizationId,
    occurrenceId,
    actorId,
    reason,
    postponedDueDate = null,
    now = new Date(),
  } = input;

  const trimmedReason = reason.trim();
  if (!trimmedReason) {
    throw new OperationalLifecycleError(
      "A non-empty reason is required to defer a preventive maintenance occurrence.",
      "DEFERRAL_REASON_REQUIRED",
      400,
    );
  }

  return prisma.$transaction(async (tx) => {
    // 1. Lock occurrence row FOR UPDATE before checking eligibility and state
    await tx.$executeRawUnsafe(
      `SELECT id FROM maintenance_schedule_occurrences WHERE id = $1::uuid AND organization_id = $2::uuid FOR UPDATE`,
      occurrenceId,
      organizationId,
    );

    // 2. Re-evaluate preventive authorizer eligibility INSIDE the transaction using tx
    const eligibility = await evaluatePreventiveAuthorizerEligibility({
      organizationId,
      userId: actorId,
      tx,
    });
    if (!eligibility.allowed) {
      throw new OperationalLifecycleError(
        eligibility.reason ??
          "You are not authorized to defer preventive maintenance occurrences.",
        "PREVENTIVE_AUTH_FORBIDDEN",
        403,
      );
    }

    const occurrence = await tx.maintenanceScheduleOccurrence.findFirst({
      where: { id: occurrenceId, organizationId },
      include: {
        resolvedDriver: { select: { userId: true } },
        vehicle: { select: { registrationNumber: true } },
      },
    });

    if (!occurrence) {
      throw new OperationalLifecycleError(
        "Preventive maintenance occurrence not found in this organization.",
        "OCCURRENCE_NOT_FOUND",
        404,
      );
    }

    assertOccurrenceStatusTransition(occurrence.status, "DEFERRED");

    const updated = await tx.maintenanceScheduleOccurrence.update({
      where: { id: occurrence.id },
      data: {
        status: "DEFERRED",
        deferredReason: trimmedReason,
        deferredById: actorId,
        deferredAt: now,
        postponedDueDate,
      },
    });

    if (occurrence.resolvedDriver?.userId) {
      await createIdempotentAlert({
        tx,
        organizationId,
        recipientUserId: occurrence.resolvedDriver.userId,
        alertType: "PREVENTIVE_MAINTENANCE_DEFERRED",
        severity: "INFO",
        title: `Maintenance Deferred: ${occurrence.vehicle.registrationNumber}`,
        message: `Scheduled maintenance was deferred. Reason: ${trimmedReason}`,
        entityType: "MAINTENANCE_SCHEDULE_OCCURRENCE",
        entityId: occurrence.id,
        actionUrl: `/dashboard/maintenance`,
        idempotencyKey: `pm-occ:${occurrence.id}:deferred:${occurrence.resolvedDriver.userId}`,
      });
    }

    return updated;
  });
}
