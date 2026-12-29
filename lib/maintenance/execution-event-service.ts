import "server-only";

import {
  Prisma,
  type MaintenanceExecutionEventType,
} from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { OperationalLifecycleError } from "@/lib/operational-lifecycle";
import {
  evaluatePreventiveAuthorizerEligibility,
  getEligibleUsersForRoleAndPermission,
  resolvePreventiveAuthorizationRole,
} from "@/lib/operational-lifecycle/responsibilities";
import { PERMISSIONS, resolveAuthorizationContextForUser } from "@/lib/rbac";
import { createIdempotentAlert } from "@/lib/workflow/notifications";
import { computeNextRecurringTargets } from "./preventive-due-processor";
import { transitionVehicleMaintenanceStatusInTx } from "./vehicle-status";

export interface ReportMaintenanceEventInput {
  organizationId: string;
  maintenanceRequestId: string;
  actorId: string;
  eventType: MaintenanceExecutionEventType;
  odometer?: number | string | null;
  notes?: string | null;
  idempotencyKey?: string | null;
  now?: Date;
}

/**
 * Checks whether an actor can directly confirm execution events for this request:
 * - For PREVENTIVE: must satisfy configured `PREVENTIVE_AUTHORIZATION` role + `maintenance:update`.
 * - For CORRECTIVE / other: must hold independent `maintenance:update` in the organization.
 */
async function canActorDirectlyConfirmEvent(params: {
  organizationId: string;
  userId: string;
  maintenanceType: string;
  tx: Prisma.TransactionClient;
}): Promise<boolean> {
  const { organizationId, userId, maintenanceType, tx } = params;
  if (maintenanceType === "PREVENTIVE") {
    const elig = await evaluatePreventiveAuthorizerEligibility({
      organizationId,
      userId,
      tx,
    });
    return elig.allowed;
  }

  const ctx = await resolveAuthorizationContextForUser(userId, tx);
  return Boolean(
    ctx &&
      ctx.organizationId === organizationId &&
      ctx.hasPermission(PERMISSIONS.MAINTENANCE_UPDATE, { organizationId }),
  );
}

/**
 * Checks whether the reporting actor is legitimately associated with the maintenance request
 * (requester, assigned personnel, or linked driver's user account) or is an authorized confirmer.
 */
async function isActorEligibleToReportEvent(params: {
  tx: Prisma.TransactionClient;
  organizationId: string;
  actorId: string;
  request: {
    requestedById: string;
    assignedPersonnelId: string | null;
    driverId: string | null;
  };
  canConfirm: boolean;
}): Promise<boolean> {
  if (params.canConfirm) return true;
  if (params.request.requestedById === params.actorId) return true;
  if (params.request.assignedPersonnelId === params.actorId) return true;

  if (params.request.driverId) {
    const driver = await params.tx.driver.findFirst({
      where: {
        id: params.request.driverId,
        organizationId: params.organizationId,
        userId: params.actorId,
        status: "ACTIVE",
        deletedAt: null,
      },
      select: { id: true },
    });
    if (driver) return true;
  }

  return false;
}

/**
 * Pure validation helper for whether an execution event is allowed for the
 * current request execution state.
 */
export function validateExecutionEventState(params: {
  requestStatus: string;
  executionStatus: string;
  eventType: MaintenanceExecutionEventType;
}): void {
  const { requestStatus, executionStatus, eventType } = params;

  if (requestStatus !== "APPROVED" && requestStatus !== "COMPLETED") {
    throw new OperationalLifecycleError(
      `Cannot record execution event for request in status "${requestStatus}".`,
      "INVALID_EXECUTION_STATE",
      409,
    );
  }

  if (eventType === "STARTED") {
    if (executionStatus !== "APPROVED" && executionStatus !== "SCHEDULED") {
      throw new OperationalLifecycleError(
        `Cannot report STARTED when execution status is "${executionStatus}".`,
        "INVALID_EXECUTION_STATE",
        409,
      );
    }
    return;
  }

  // FINISHED requires confirmed STARTED (executionStatus === "IN_PROGRESS")
  if (executionStatus !== "IN_PROGRESS") {
    throw new OperationalLifecycleError(
      `Cannot report FINISHED before maintenance is IN_PROGRESS (current: "${executionStatus}").`,
      "START_CONFIRMATION_REQUIRED",
      409,
    );
  }
}

/**
 * Applies an officially CONFIRMED execution event atomically:
 * - Updates `MaintenanceRequest.executionStatus` & `lifecycleStage` (leaving at `AWAITING_EVIDENCE` on FINISHED for Task 3).
 * - Updates `MaintenanceScheduleOccurrence.status` where linked.
 * - Transitions official `Vehicle.status` + recalculates availability via `transitionVehicleMaintenanceStatusInTx`.
 * - Advances recurring preventive schedule from ACTUAL completed date/odometer on confirmed FINISHED.
 */
export async function applyConfirmedEventInTx(params: {
  tx: Prisma.TransactionClient;
  organizationId: string;
  request: {
    id: string;
    vehicleId: string;
    maintenanceType: string;
    linkedScheduleId: string | null;
    preventiveOccurrence: { id: string; status: string } | null;
  };
  eventType: MaintenanceExecutionEventType;
  odometer: Prisma.Decimal | null;
  now: Date;
}) {
  const { tx, organizationId, request, eventType, odometer, now } = params;

  // Lock and re-read authoritative request state inside the transaction so a
  // confirmed execution event can NEVER mutate a CLOSED request or its
  // preventive occurrence (even with stale caller-provided data).
  await tx.$executeRawUnsafe(
    `SELECT id FROM maintenance_requests WHERE id = $1::uuid AND organization_id = $2::uuid FOR UPDATE`,
    request.id,
    organizationId,
  );
  const currentReq = await tx.maintenanceRequest.findFirst({
    where: {
      id: request.id,
      organizationId,
      deletedAt: null,
    },
    select: {
      id: true,
      lifecycleStage: true,
    },
  });
  if (!currentReq) {
    throw new OperationalLifecycleError(
      "Maintenance request not found in this organization.",
      "REQUEST_NOT_FOUND",
      404,
    );
  }
  if (currentReq.lifecycleStage === "CLOSED") {
    throw new OperationalLifecycleError(
      "Cannot apply an execution event to a maintenance request that is already CLOSED.",
      "REQUEST_ALREADY_CLOSED",
      409,
    );
  }

  if (eventType === "STARTED") {
    await tx.maintenanceRequest.update({
      where: { id: request.id },
      data: {
        executionStatus: "IN_PROGRESS",
        lifecycleStage: "IN_EXECUTION",
      },
    });

    if (
      request.preventiveOccurrence &&
      request.preventiveOccurrence.status === "AUTHORIZED"
    ) {
      await tx.maintenanceScheduleOccurrence.update({
        where: { id: request.preventiveOccurrence.id },
        data: { status: "IN_EXECUTION" },
      });
    }

    return transitionVehicleMaintenanceStatusInTx({
      tx,
      organizationId,
      vehicleId: request.vehicleId,
      maintenanceRequestId: request.id,
      action: "START",
      now,
    });
  }

  // FINISHED -> leave lifecycleStage at AWAITING_EVIDENCE for Task 3 (do NOT close!)
  await tx.maintenanceRequest.update({
    where: { id: request.id },
    data: {
      executionStatus: "COMPLETED",
      lifecycleStage: "AWAITING_EVIDENCE",
    },
  });

  if (
    request.preventiveOccurrence &&
    request.preventiveOccurrence.status === "IN_EXECUTION"
  ) {
    await tx.maintenanceScheduleOccurrence.update({
      where: { id: request.preventiveOccurrence.id },
      data: { status: "COMPLETED" },
    });
  }

  // Advance recurring preventive schedule from actual completion date & odometer
  if (request.linkedScheduleId && request.maintenanceType === "PREVENTIVE") {
    const schedule = await tx.maintenanceSchedule.findFirst({
      where: {
        id: request.linkedScheduleId,
        organizationId,
        deletedAt: null,
      },
      select: {
        id: true,
        isRecurring: true,
        intervalDays: true,
        intervalKm: true,
        currentCycleSequence: true,
      },
    });
    if (schedule) {
      const next = computeNextRecurringTargets({
        isRecurring: schedule.isRecurring,
        intervalDays: schedule.intervalDays,
        intervalKm: schedule.intervalKm,
        completedDate: now,
        completedOdometer: odometer,
        currentCycleSequence: schedule.currentCycleSequence,
      });

      if (next.advance) {
        await tx.maintenanceSchedule.update({
          where: { id: schedule.id },
          data: {
            lastServiceDate: now,
            lastServiceOdometer: odometer ?? undefined,
            nextServiceDate: next.nextServiceDate ?? undefined,
            nextServiceOdometer: next.nextServiceOdometer ?? undefined,
            currentCycleSequence: next.nextCycleSequence,
            status: "SCHEDULED",
          },
        });
      } else {
        await tx.maintenanceSchedule.update({
          where: { id: schedule.id },
          data: {
            lastServiceDate: now,
            lastServiceOdometer: odometer ?? undefined,
            status: "COMPLETED",
          },
        });
      }
    }
  }

  return transitionVehicleMaintenanceStatusInTx({
    tx,
    organizationId,
    vehicleId: request.vehicleId,
    maintenanceRequestId: request.id,
    action: "FINISH",
    now,
  });
}

/**
 * Validates that the current active cycle of a preventive maintenance schedule
 * has an authorized occurrence with a confirmed FINISHED execution event, and
 * optionally enforces actor ownership. Prevents Cycle 1's historical confirmed
 * finish from ever unlocking Cycle 2+ completion.
 */
export async function assertCurrentCycleConfirmedFinishInTx(params: {
  tx: Prisma.TransactionClient;
  organizationId: string;
  scheduleId: string;
  actorUserId?: string;
  actorDriverId?: string | null;
}) {
  const { tx, organizationId, scheduleId, actorUserId, actorDriverId } = params;

  const schedule = await tx.maintenanceSchedule.findFirst({
    where: {
      id: scheduleId,
      organizationId,
      maintenanceType: "PREVENTIVE",
      status: "SCHEDULED",
      deletedAt: null,
    },
    select: { id: true, currentCycleSequence: true },
  });
  if (!schedule) {
    throw new OperationalLifecycleError(
      "Schedule not found or not currently active.",
      "SCHEDULE_NOT_ACTIVE",
      409,
    );
  }

  const currentOccurrence = await tx.maintenanceScheduleOccurrence.findFirst({
    where: {
      organizationId,
      scheduleId: schedule.id,
      cycleSequence: schedule.currentCycleSequence,
    },
    select: {
      id: true,
      maintenanceRequestId: true,
      resolvedDriverId: true,
      maintenanceRequest: {
        select: {
          requestedById: true,
          assignedPersonnelId: true,
          driverId: true,
        },
      },
    },
  });

  if (!currentOccurrence || !currentOccurrence.maintenanceRequestId) {
    throw new OperationalLifecycleError(
      "Current schedule cycle has no authorized preventive maintenance work order.",
      "CURRENT_CYCLE_NOT_AUTHORIZED",
      409,
    );
  }

  if (actorUserId || actorDriverId) {
    const req = currentOccurrence.maintenanceRequest;
    const isOwner =
      (actorUserId &&
        (req?.requestedById === actorUserId ||
          req?.assignedPersonnelId === actorUserId)) ||
      (actorDriverId &&
        (currentOccurrence.resolvedDriverId === actorDriverId ||
          req?.driverId === actorDriverId));

    if (!isOwner) {
      throw new OperationalLifecycleError(
        "You are not an authorized participant for this schedule's current maintenance cycle.",
        "EXECUTION_COMPLETION_FORBIDDEN",
        403,
      );
    }
  }

  const confirmedFinish = await tx.maintenanceExecutionEvent.findFirst({
    where: {
      organizationId,
      occurrenceId: currentOccurrence.id,
      maintenanceRequestId: currentOccurrence.maintenanceRequestId,
      eventType: "FINISHED",
      confirmationStatus: "CONFIRMED",
    },
    select: { id: true },
  });

  if (!confirmedFinish) {
    throw new OperationalLifecycleError(
      "Current preventive maintenance cycle requires a confirmed Maintenance Finished event before completion can be submitted.",
      "CURRENT_CYCLE_FINISH_REQUIRED",
      409,
    );
  }

  return { schedule, currentOccurrence, confirmedFinish };
}

function assertIdempotencyEventMatches(params: {
  existing: {
    id: string;
    organizationId: string;
    maintenanceRequestId: string;
    eventType: MaintenanceExecutionEventType;
    idempotencyKey: string | null;
  };
  expected: {
    organizationId: string;
    maintenanceRequestId: string;
    eventType: MaintenanceExecutionEventType;
    idempotencyKey: string;
  };
}) {
  const { existing, expected } = params;
  if (
    existing.organizationId !== expected.organizationId ||
    existing.idempotencyKey !== expected.idempotencyKey ||
    existing.maintenanceRequestId !== expected.maintenanceRequestId ||
    existing.eventType !== expected.eventType
  ) {
    throw new OperationalLifecycleError(
      `Idempotency key "${expected.idempotencyKey}" is already associated with a different maintenance request or event type.`,
      "IDEMPOTENCY_KEY_CONFLICT",
      409,
    );
  }
}

/**
 * Reports a `STARTED` or `FINISHED` maintenance execution event.
 * - If reporter is an authorized TM/confirmer -> immediately `CONFIRMED` + official vehicle status updated.
 * - If reporter is a driver / maintenance employee -> `PENDING_CONFIRMATION` (official vehicle status untouched!).
 * - Never leaves a matching `PENDING_CONFIRMATION` event orphaned (rejects duplicate pending reports even for TMs).
 * - Handles concurrent duplicate `idempotencyKey` safely outside the aborted interactive transaction,
 *   verifying organizationId, maintenanceRequestId, eventType, and idempotencyKey match.
 */
export async function reportMaintenanceEvent(input: ReportMaintenanceEventInput) {
  const {
    organizationId,
    maintenanceRequestId,
    actorId,
    eventType,
    odometer = null,
    notes = null,
    idempotencyKey = null,
    now = new Date(),
  } = input;

  const odometerDecimal =
    odometer !== null && odometer !== undefined && String(odometer).trim() !== ""
      ? new Prisma.Decimal(odometer)
      : null;
  if (odometerDecimal && odometerDecimal.isNegative()) {
    throw new OperationalLifecycleError(
      "Odometer reading must be non-negative.",
      "INVALID_ODOMETER",
      400,
    );
  }

  // 1. Fast-path idempotency check before entering the transaction
  if (idempotencyKey) {
    const dup = await prisma.maintenanceExecutionEvent.findUnique({
      where: {
        organizationId_idempotencyKey: {
          organizationId,
          idempotencyKey,
        },
      },
    });
    if (dup) {
      assertIdempotencyEventMatches({
        existing: dup,
        expected: { organizationId, maintenanceRequestId, eventType, idempotencyKey },
      });
      return { event: dup, deduplicated: true, vehicleDecision: null };
    }
  }

  try {
    return await prisma.$transaction(async (tx) => {
      // Consistent lock order: 1. maintenance_requests -> 2. maintenance_execution_events -> 3. vehicles
      await tx.$executeRawUnsafe(
        `SELECT id FROM maintenance_requests WHERE id = $1::uuid AND organization_id = $2::uuid FOR UPDATE`,
        maintenanceRequestId,
        organizationId,
      );

      // 2. In-transaction duplicate idempotency check
      if (idempotencyKey) {
        const dup = await tx.maintenanceExecutionEvent.findUnique({
          where: {
            organizationId_idempotencyKey: {
              organizationId,
              idempotencyKey,
            },
          },
        });
        if (dup) {
          assertIdempotencyEventMatches({
            existing: dup,
            expected: { organizationId, maintenanceRequestId, eventType, idempotencyKey },
          });
          return { event: dup, deduplicated: true, vehicleDecision: null };
        }
      }

      const request = await tx.maintenanceRequest.findFirst({
        where: {
          id: maintenanceRequestId,
          organizationId,
          deletedAt: null,
        },
        include: {
          vehicle: { select: { id: true, registrationNumber: true } },
          preventiveOccurrence: { select: { id: true, status: true } },
        },
      });

      if (!request) {
        throw new OperationalLifecycleError(
          "Maintenance request not found in this organization.",
          "REQUEST_NOT_FOUND",
          404,
        );
      }

      const canConfirm = await canActorDirectlyConfirmEvent({
        organizationId,
        userId: actorId,
        maintenanceType: request.maintenanceType,
        tx,
      });

      const eligible = await isActorEligibleToReportEvent({
        tx,
        organizationId,
        actorId,
        request,
        canConfirm,
      });
      if (!eligible) {
        throw new OperationalLifecycleError(
          "You are not authorized to report execution events for this maintenance request.",
          "EXECUTION_REPORT_FORBIDDEN",
          403,
        );
      }

      validateExecutionEventState({
        requestStatus: request.status,
        executionStatus: request.executionStatus,
        eventType,
      });

      // Prevent duplicate pending event of the same type on this request — INCLUDING for TMs,
      // so a driver's pending event can never be silently orphaned.
      const existingPending = await tx.maintenanceExecutionEvent.findFirst({
        where: {
          organizationId,
          maintenanceRequestId: request.id,
          eventType,
          confirmationStatus: "PENDING_CONFIRMATION",
        },
        select: { id: true },
      });
      if (existingPending) {
        throw new OperationalLifecycleError(
          `A ${eventType} event is already awaiting confirmation for this maintenance request. Confirm or reject the pending event first.`,
          "DUPLICATE_PENDING_EVENT",
          409,
        );
      }

      const event = await tx.maintenanceExecutionEvent.create({
        data: {
          organizationId,
          maintenanceRequestId: request.id,
          occurrenceId: request.preventiveOccurrence?.id ?? null,
          eventType,
          confirmationStatus: canConfirm ? "CONFIRMED" : "PENDING_CONFIRMATION",
          reportedById: actorId,
          reportedAt: now,
          confirmedById: canConfirm ? actorId : null,
          confirmedAt: canConfirm ? now : null,
          odometer: odometerDecimal,
          notes: notes?.trim() || null,
          idempotencyKey,
        },
      });

      let vehicleDecision = null;
      if (canConfirm) {
        vehicleDecision = await applyConfirmedEventInTx({
          tx,
          organizationId,
          request,
          eventType,
          odometer: odometerDecimal,
          now,
        });
      } else {
        // Notify eligible Transport Managers / confirmers
        let recipientIds: string[] = [];
        if (request.maintenanceType === "PREVENTIVE") {
          const authRole = await resolvePreventiveAuthorizationRole({
            organizationId,
            tx,
          });
          if (authRole.allowed && authRole.roleId) {
            recipientIds = await getEligibleUsersForRoleAndPermission({
              organizationId,
              roleId: authRole.roleId,
              requiredPermission: PERMISSIONS.MAINTENANCE_UPDATE,
              excludeUserIds: [actorId],
              tx,
            });
          }
        } else {
          const candidates = await tx.userRoleAssignment.findMany({
            where: {
              organizationId,
              status: "ACTIVE",
              user: {
                organizationId,
                status: "ACTIVE",
                deletedAt: null,
                role: { not: "SYSTEM_ADMINISTRATOR" },
              },
            },
            select: { userId: true },
          });
          const uniqueIds = Array.from(
            new Set(candidates.map((c) => c.userId)),
          ).filter((id) => id !== actorId);
          for (const uid of uniqueIds) {
            const ctx = await resolveAuthorizationContextForUser(uid, tx);
            if (
              ctx &&
              ctx.organizationId === organizationId &&
              ctx.hasPermission(PERMISSIONS.MAINTENANCE_UPDATE, {
                organizationId,
              })
            ) {
              recipientIds.push(uid);
            }
          }
        }

        for (const recipientId of recipientIds) {
          await createIdempotentAlert({
            tx,
            organizationId,
            recipientUserId: recipientId,
            alertType:
              eventType === "STARTED"
                ? "MAINTENANCE_START_PENDING_CONFIRMATION"
                : "MAINTENANCE_FINISH_PENDING_CONFIRMATION",
            severity: "INFO",
            title: `Maintenance ${eventType === "STARTED" ? "Start" : "Finish"} Reported: ${request.vehicle.registrationNumber}`,
            message: `A ${eventType} event was reported for "${request.title}" and requires confirmation before official vehicle status changes.`,
            entityType: "MAINTENANCE_EXECUTION_EVENT",
            entityId: event.id,
            actionUrl: `/transport/maintenance/scheduled`,
            idempotencyKey: `maint-evt:${event.id}:confirm-req:${recipientId}`,
          });
        }
      }

      return { event, deduplicated: false, vehicleDecision };
    });
  } catch (error) {
    // Recover safely outside the aborted interactive transaction on concurrent duplicate idempotencyKey
    if (
      idempotencyKey &&
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2002"
    ) {
      const existing = await prisma.maintenanceExecutionEvent.findUnique({
        where: {
          organizationId_idempotencyKey: {
            organizationId,
            idempotencyKey,
          },
        },
      });
      // 3. Post-transaction P2002 recovery
      if (existing) {
        assertIdempotencyEventMatches({
          existing,
          expected: { organizationId, maintenanceRequestId, eventType, idempotencyKey },
        });
        return { event: existing, deduplicated: true, vehicleDecision: null };
      }
    }
    throw error;
  }
}

export interface DecideMaintenanceEventInput {
  organizationId: string;
  eventId: string;
  actorId: string;
  now?: Date;
}

/**
 * Confirms a pending maintenance execution event and applies the official
 * vehicle status transition + availability recalculation atomically.
 *
 * Lock order matches `reportMaintenanceEvent`:
 * 1. maintenance_requests -> 2. maintenance_execution_events -> 3. vehicles
 */
export async function confirmMaintenanceEvent(input: DecideMaintenanceEventInput) {
  const { organizationId, eventId, actorId, now = new Date() } = input;

  // Resolve parent requestId first (lock-free) to establish canonical lock order
  const eventRef = await prisma.maintenanceExecutionEvent.findFirst({
    where: { id: eventId, organizationId },
    select: { id: true, maintenanceRequestId: true },
  });
  if (!eventRef) {
    throw new OperationalLifecycleError(
      "Maintenance execution event not found in this organization.",
      "EVENT_NOT_FOUND",
      404,
    );
  }

  return prisma.$transaction(async (tx) => {
    // 1. Lock maintenance_requests
    await tx.$executeRawUnsafe(
      `SELECT id FROM maintenance_requests WHERE id = $1::uuid AND organization_id = $2::uuid FOR UPDATE`,
      eventRef.maintenanceRequestId,
      organizationId,
    );
    // 2. Lock maintenance_execution_events
    await tx.$executeRawUnsafe(
      `SELECT id FROM maintenance_execution_events WHERE id = $1::uuid AND organization_id = $2::uuid FOR UPDATE`,
      eventId,
      organizationId,
    );

    const existing = await tx.maintenanceExecutionEvent.findFirst({
      where: { id: eventId, organizationId },
      include: {
        maintenanceRequest: {
          include: {
            vehicle: { select: { registrationNumber: true } },
            preventiveOccurrence: { select: { id: true, status: true } },
          },
        },
      },
    });

    if (!existing) {
      throw new OperationalLifecycleError(
        "Maintenance execution event not found in this organization.",
        "EVENT_NOT_FOUND",
        404,
      );
    }

    const canConfirm = await canActorDirectlyConfirmEvent({
      organizationId,
      userId: actorId,
      maintenanceType: existing.maintenanceRequest.maintenanceType,
      tx,
    });
    if (!canConfirm) {
      throw new OperationalLifecycleError(
        "You are not authorized to confirm this maintenance execution event.",
        "EVENT_CONFIRM_FORBIDDEN",
        403,
      );
    }

    if (existing.confirmationStatus !== "PENDING_CONFIRMATION") {
      throw new OperationalLifecycleError(
        `Event is already ${existing.confirmationStatus}.`,
        "EVENT_NOT_PENDING",
        409,
      );
    }

    validateExecutionEventState({
      requestStatus: existing.maintenanceRequest.status,
      executionStatus: existing.maintenanceRequest.executionStatus,
      eventType: existing.eventType,
    });

    const updatedEvent = await tx.maintenanceExecutionEvent.update({
      where: { id: existing.id },
      data: {
        confirmationStatus: "CONFIRMED",
        confirmedById: actorId,
        confirmedAt: now,
      },
    });

    // 3. Locks vehicles inside applyConfirmedEventInTx -> transitionVehicleMaintenanceStatusInTx
    const vehicleDecision = await applyConfirmedEventInTx({
      tx,
      organizationId,
      request: existing.maintenanceRequest,
      eventType: existing.eventType,
      odometer: existing.odometer,
      now,
    });

    await createIdempotentAlert({
      tx,
      organizationId,
      recipientUserId: existing.reportedById,
      alertType:
        existing.eventType === "STARTED"
          ? "MAINTENANCE_START_CONFIRMED"
          : "MAINTENANCE_FINISH_CONFIRMED",
      severity: "INFO",
      title: `Maintenance ${existing.eventType === "STARTED" ? "Start" : "Finish"} Confirmed`,
      message: `Your reported ${existing.eventType} event for ${existing.maintenanceRequest.vehicle.registrationNumber} has been confirmed.`,
      entityType: "MAINTENANCE_EXECUTION_EVENT",
      entityId: existing.id,
      actionUrl: `/dashboard/maintenance`,
      idempotencyKey: `maint-evt:${existing.id}:confirmed:${existing.reportedById}`,
    });

    return { event: updatedEvent, vehicleDecision };
  });
}

/**
 * Rejects a pending maintenance execution event with a mandatory non-empty reason.
 * Preserves the original event, leaves official vehicle status unchanged, and allows
 * a valid subsequent report to be submitted without overwriting the rejected event.
 *
 * Lock order matches `reportMaintenanceEvent` and `confirmMaintenanceEvent`:
 * 1. maintenance_requests -> 2. maintenance_execution_events
 */
export async function rejectMaintenanceEvent(
  input: DecideMaintenanceEventInput & { reason: string },
) {
  const { organizationId, eventId, actorId, reason, now = new Date() } = input;
  const trimmedReason = reason.trim();
  if (!trimmedReason) {
    throw new OperationalLifecycleError(
      "A non-empty rejection reason is required.",
      "REJECTION_REASON_REQUIRED",
      400,
    );
  }

  const eventRef = await prisma.maintenanceExecutionEvent.findFirst({
    where: { id: eventId, organizationId },
    select: { id: true, maintenanceRequestId: true },
  });
  if (!eventRef) {
    throw new OperationalLifecycleError(
      "Maintenance execution event not found in this organization.",
      "EVENT_NOT_FOUND",
      404,
    );
  }

  return prisma.$transaction(async (tx) => {
    // 1. Lock maintenance_requests
    await tx.$executeRawUnsafe(
      `SELECT id FROM maintenance_requests WHERE id = $1::uuid AND organization_id = $2::uuid FOR UPDATE`,
      eventRef.maintenanceRequestId,
      organizationId,
    );
    // 2. Lock maintenance_execution_events
    await tx.$executeRawUnsafe(
      `SELECT id FROM maintenance_execution_events WHERE id = $1::uuid AND organization_id = $2::uuid FOR UPDATE`,
      eventId,
      organizationId,
    );

    const existing = await tx.maintenanceExecutionEvent.findFirst({
      where: { id: eventId, organizationId },
      include: {
        maintenanceRequest: {
          include: { vehicle: { select: { registrationNumber: true } } },
        },
      },
    });

    if (!existing) {
      throw new OperationalLifecycleError(
        "Maintenance execution event not found in this organization.",
        "EVENT_NOT_FOUND",
        404,
      );
    }

    const canConfirm = await canActorDirectlyConfirmEvent({
      organizationId,
      userId: actorId,
      maintenanceType: existing.maintenanceRequest.maintenanceType,
      tx,
    });
    if (!canConfirm) {
      throw new OperationalLifecycleError(
        "You are not authorized to reject this maintenance execution event.",
        "EVENT_REJECT_FORBIDDEN",
        403,
      );
    }

    if (existing.confirmationStatus !== "PENDING_CONFIRMATION") {
      throw new OperationalLifecycleError(
        `Event is already ${existing.confirmationStatus}.`,
        "EVENT_NOT_PENDING",
        409,
      );
    }

    const updated = await tx.maintenanceExecutionEvent.update({
      where: { id: existing.id },
      data: {
        confirmationStatus: "REJECTED",
        confirmedById: actorId,
        confirmedAt: now,
        rejectionReason: trimmedReason,
      },
    });

    await createIdempotentAlert({
      tx,
      organizationId,
      recipientUserId: existing.reportedById,
      alertType:
        existing.eventType === "STARTED"
          ? "MAINTENANCE_START_REJECTED"
          : "MAINTENANCE_FINISH_REJECTED",
      severity: "WARNING",
      title: `Maintenance ${existing.eventType === "STARTED" ? "Start" : "Finish"} Rejected`,
      message: `Your reported ${existing.eventType} event for ${existing.maintenanceRequest.vehicle.registrationNumber} was rejected. Reason: ${trimmedReason}`,
      entityType: "MAINTENANCE_EXECUTION_EVENT",
      entityId: existing.id,
      actionUrl: `/dashboard/maintenance`,
      idempotencyKey: `maint-evt:${existing.id}:rejected:${existing.reportedById}`,
    });

    return updated;
  });
}
