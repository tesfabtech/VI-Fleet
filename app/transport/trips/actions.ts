"use server";

import { revalidatePath } from "next/cache";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { getAuthorizationContext, PERMISSIONS } from "@/lib/rbac";
import {
  hasScopedTripPermission,
  hasTransportDispatchAuthority,
} from "@/lib/trips/access";
import {
  decodeSpecialRequirements,
  encodeSpecialRequirements,
  formatAddisDateTime,
  isUuid,
} from "@/lib/department-auth";
import {
  canTransitionTripStatus,
  validateTripScheduleWindow,
  type EvaluatedDriverCandidate,
  type EvaluatedVehicleCandidate,
} from "@/lib/trip-scheduling";
import { parseAddisDateTime } from "@/lib/request-schedule";
import { dispatchRecentAlertsForTrip } from "@/lib/notifications/push-dispatch-service";
import {
  assertNoOtherActiveTripInTx,
  getSchedulingCandidatesForWindow,
  lockDriverRows,
  lockTransportationRequestRow,
  lockTripRow,
  lockVehicleRows,
  recalculateVehicleAvailabilityInTx,
  syncVehicleTrackingActiveTripInTx,
  validateTripAssignmentInTx,
} from "@/lib/trips/scheduling-service";
import {
  closeSmartphoneSessionsForTripInTx,
  ensureActiveSmartphoneSessionInTx,
} from "@/lib/gps/smartphone-session-service";
import { finalizeTripTrackingSummary } from "@/lib/gps/trip-summary-service";
import { publishVehicleTrackingUpdate } from "@/lib/gps/realtime-hub";
import { recordTripStatusHistory } from "@/lib/driver-trip/history-service";
import {
  notifyTransportManagerCancelledRequest,
  notifyTransportManagerChangesRequested,
  requestChangesFromApprovedWorkflowInstance,
} from "@/lib/workflow";

export type TripActionState = {
  ok?: boolean;
  error?: string;
  message?: string;
  tripId?: string;
  staleConflict?: boolean;
};

export type SchedulingEligibilityResult = {
  ok: boolean;
  error?: string;
  vehicles?: EvaluatedVehicleCandidate[];
  drivers?: EvaluatedDriverCandidate[];
};

function revalidateTripPaths(tripId?: string, requestId?: string) {
  try {
    revalidatePath("/transport");
    revalidatePath("/transport/trips");
    revalidatePath("/transport/vehicles");
    revalidatePath("/transport/drivers");
    revalidatePath("/organization");
    revalidatePath("/organization/requests");
    revalidatePath("/department");
    revalidatePath("/department/requests");
    revalidatePath("/approvals");
    revalidatePath("/driver");
    if (tripId) revalidatePath(`/transport/trips/${tripId}`);
    if (requestId) {
      revalidatePath(`/transport/trips/schedule/${requestId}`);
      revalidatePath(`/organization/requests/${requestId}`);
      revalidatePath(`/department/requests/${requestId}`);
    }
  } catch {
    // Ignore outside request context
  }
}

async function requireTransportManagerContext(
  requiredPermission: string = PERMISSIONS.TRIPS_DISPATCH,
) {
  const authContext = await getAuthorizationContext();
  if (!authContext?.userId) {
    return {
      ok: false as const,
      error: "Your session has expired. Please sign in again.",
    };
  }

  const hasRequiredPermission =
    requiredPermission === PERMISSIONS.TRIPS_DISPATCH
      ? hasTransportDispatchAuthority(authContext)
      : authContext.isSystemAdministrator ||
        authContext.hasPermission(requiredPermission);

  if (!authContext.organizationId || !hasRequiredPermission) {
    return {
      ok: false as const,
      error:
        "Only authorized Transport Managers can perform this trip operation.",
    };
  }

  return {
    ok: true as const,
    ctx: {
      userId: authContext.userId,
      userRole: authContext.legacyRole,
      actorName: authContext.userName,
      organizationId: authContext.organizationId,
      organizationName: authContext.organizationName ?? "Organization",
      authContext,
    },
  };
}

/**
 * Dynamically re-evaluates vehicle and driver eligibility when a Transport Manager
 * changes scheduled start/end dates on the scheduling or reassignment form.
 */
export async function evaluateSchedulingCandidatesAction(input: {
  requestId: string;
  tripId?: string | null;
  scheduledStart: string;
  scheduledEnd: string;
  mode: "schedule" | "reassign";
}): Promise<SchedulingEligibilityResult> {
  try {
    const authRes = await requireTransportManagerContext(
      PERMISSIONS.TRIPS_DISPATCH,
    );
    if (!authRes.ok) return { ok: false, error: authRes.error };
    const { ctx } = authRes;

    if (!isUuid(input.requestId)) {
      return { ok: false, error: "Invalid transportation request ID." };
    }
    if (input.tripId && !isUuid(input.tripId)) {
      return { ok: false, error: "Invalid trip ID." };
    }

    const request = await prisma.transportationRequest.findFirst({
      where: {
        id: input.requestId,
        organizationId: ctx.organizationId,
        deletedAt: null,
      },
      include: {
        trip: {
          select: { id: true, scheduledStart: true, status: true },
        },
      },
    });

    if (!request) {
      return { ok: false, error: "Transportation request not found." };
    }

    if (
      !hasScopedTripPermission(
        ctx.authContext,
        PERMISSIONS.TRIPS_DISPATCH,
        ctx.organizationId,
        request.departmentId,
      )
    ) {
      return {
        ok: false,
        error: "You are not authorized to dispatch trips for this department.",
      };
    }

    const dateCheck = validateTripScheduleWindow({
      scheduledStart: input.scheduledStart,
      scheduledEnd: input.scheduledEnd,
      mode: input.mode,
      originalScheduledStart: request.trip?.scheduledStart ?? null,
    });

    if (!dateCheck.ok || !dateCheck.scheduledStart || !dateCheck.scheduledEnd) {
      return {
        ok: false,
        error:
          dateCheck.error ??
          "Please provide valid scheduled start and end dates/times.",
      };
    }

    const meta = decodeSpecialRequirements(request.specialRequirements);
    const excludeTripId =
      input.tripId ??
      (request.trip && request.trip.status !== "CANCELLED"
        ? request.trip.id
        : null);

    const { vehicles, drivers } = await getSchedulingCandidatesForWindow({
      organizationId: ctx.organizationId,
      scheduledStart: dateCheck.scheduledStart,
      scheduledEnd: dateCheck.scheduledEnd,
      passengerCount: request.passengerCount,
      vehiclePreference: meta.vehiclePreference,
      excludeTripId,
    });

    return { ok: true, vehicles, drivers };
  } catch (err) {
    console.error("evaluateSchedulingCandidatesAction failed:", err);
    return {
      ok: false,
      error: "Failed to refresh vehicle and driver eligibility.",
    };
  }
}

export async function scheduleOrReassignTrip(
  _prev: TripActionState,
  formData: FormData,
): Promise<TripActionState> {
  try {
    const authRes = await requireTransportManagerContext(
      PERMISSIONS.TRIPS_DISPATCH,
    );
    if (!authRes.ok) return { error: authRes.error };
    const { ctx } = authRes;

    const requestId = String(formData.get("requestId") ?? "").trim();
    const vehicleId = String(formData.get("vehicleId") ?? "").trim();
    const driverId = String(formData.get("driverId") ?? "").trim();
    const rawStart = String(formData.get("scheduledStart") ?? "").trim();
    const rawEnd = String(formData.get("scheduledEnd") ?? "").trim();
    const expectedUpdatedAt = String(
      formData.get("expectedUpdatedAt") ?? "",
    ).trim();
    const expectedTripUpdatedAt = String(
      formData.get("expectedTripUpdatedAt") ?? "",
    ).trim();
    const dispatchNotes = String(formData.get("notes") ?? "")
      .trim()
      .slice(0, 800);

    if (!isUuid(requestId)) return { error: "Invalid transportation request ID." };
    if (!isUuid(vehicleId)) return { error: "Please select an eligible vehicle." };
    if (!isUuid(driverId)) return { error: "Please select an eligible driver." };

    const parsedStart = parseAddisDateTime(rawStart);
    const parsedEnd = parseAddisDateTime(rawEnd);
    if (!parsedStart || !parsedEnd) {
      return {
        error: "Please provide valid scheduled start and end dates/times.",
      };
    }

    const now = new Date();
    const outcome = await prisma.$transaction(async (tx) => {
      // 1. Lock transportation_request first (global topological lock order)
      await lockTransportationRequestRow(tx, ctx.organizationId, requestId);

      const request = await tx.transportationRequest.findFirst({
        where: {
          id: requestId,
          organizationId: ctx.organizationId,
          deletedAt: null,
        },
        include: {
          department: { select: { name: true } },
          trip: true,
        },
      });

      if (!request) {
        return {
          ok: false as const,
          error: "Transportation request not found.",
        };
      }

      if (
        !hasScopedTripPermission(
          ctx.authContext,
          PERMISSIONS.TRIPS_DISPATCH,
          ctx.organizationId,
          request.departmentId,
        )
      ) {
        return {
          ok: false as const,
          error: "You are not authorized to schedule trips for this department.",
        };
      }

      if (
        expectedUpdatedAt &&
        request.updatedAt.toISOString() !== expectedUpdatedAt
      ) {
        return {
          ok: false as const,
          staleConflict: true,
          error:
            "This transportation request was updated since you opened the scheduling page. Please refresh and try again.",
        };
      }

      if (request.status !== "APPROVED") {
        return {
          ok: false as const,
          error: `Only APPROVED requests can be scheduled (current status: ${request.status}).`,
        };
      }

      const existingTrip = request.trip;
      if (existingTrip) {
        await lockTripRow(tx, ctx.organizationId, existingTrip.id);
        if (
          expectedTripUpdatedAt &&
          existingTrip.updatedAt.toISOString() !== expectedTripUpdatedAt
        ) {
          return {
            ok: false as const,
            staleConflict: true,
            error:
              "This trip assignment was modified concurrently. Please refresh the page before reassigning.",
          };
        }
        if (
          existingTrip.status === "IN_PROGRESS" ||
          existingTrip.status === "COMPLETED"
        ) {
          return {
            ok: false as const,
            error: `Cannot modify assignment because the trip is already ${existingTrip.status}.`,
          };
        }
      }

      const scheduleMode =
        existingTrip && existingTrip.status === "SCHEDULED"
          ? "reassign"
          : "schedule";

      const dateCheck = validateTripScheduleWindow({
        scheduledStart: parsedStart,
        scheduledEnd: parsedEnd,
        mode: scheduleMode,
        originalScheduledStart: existingTrip?.scheduledStart ?? null,
        now,
      });

      if (!dateCheck.ok || !dateCheck.scheduledStart || !dateCheck.scheduledEnd) {
        return {
          ok: false as const,
          error:
            dateCheck.error ??
            "Invalid scheduled departure or return date/time.",
        };
      }

      const scheduledStart = dateCheck.scheduledStart;
      const scheduledEnd = dateCheck.scheduledEnd;

      // 2. Lock vehicles and drivers in sorted UUID order
      await lockVehicleRows(tx, ctx.organizationId, [
        existingTrip?.vehicleId,
        vehicleId,
      ]);
      await lockDriverRows(tx, ctx.organizationId, [
        existingTrip?.driverId,
        driverId,
      ]);

      const meta = decodeSpecialRequirements(request.specialRequirements);
      const excludeTripId =
        existingTrip && existingTrip.status !== "CANCELLED"
          ? existingTrip.id
          : null;

      // 3. Run shared authoritative scheduling validation
      const validation = await validateTripAssignmentInTx(tx, {
        organizationId: ctx.organizationId,
        vehicleId,
        driverId,
        scheduledStart,
        scheduledEnd,
        passengerCount: request.passengerCount,
        vehiclePreference: meta.vehiclePreference,
        excludeTripId,
        now,
      });

      if (!validation.ok) {
        return {
          ok: false as const,
          error: validation.error,
        };
      }

      const { vehicle, driver } = validation;
      const actionLabel = existingTrip
        ? existingTrip.status === "CANCELLED"
          ? "REACTIVATED_AND_SCHEDULED"
          : "REASSIGNED"
        : "SCHEDULED";

      const savedTrip = existingTrip
        ? await tx.trip.update({
            where: { id: existingTrip.id },
            data: {
              vehicleId: vehicle.id,
              driverId: driver.id,
              scheduledStart,
              scheduledEnd,
              status: "SCHEDULED",
              deletedAt: null,
            },
            select: { id: true, notes: true },
          })
        : await tx.trip.create({
            data: {
              organizationId: ctx.organizationId,
              transportationRequestId: request.id,
              vehicleId: vehicle.id,
              driverId: driver.id,
              scheduledStart,
              scheduledEnd,
              status: "SCHEDULED",
              notes: null,
              distanceKm: request.estimatedDistanceKm,
              distanceSource: request.distanceSource,
              routeProvider: request.routeProvider,
              distanceCalculatedAt: request.routeCalculatedAt,
            },
            select: { id: true, notes: true },
          });

      const updatedNotes = await recordTripStatusHistory({
        tx,
        organizationId: ctx.organizationId,
        tripId: savedTrip.id,
        changedById: ctx.userId,
        actorName: ctx.actorName,
        previousStatus: existingTrip?.status ?? null,
        newStatus: "SCHEDULED",
        actionLabel,
        detail: `Vehicle ${vehicle.registrationNumber}, Driver ${driver.firstName} ${driver.lastName} (${formatAddisDateTime(scheduledStart)} -> ${formatAddisDateTime(scheduledEnd)})`,
        reason: dispatchNotes || undefined,
        existingNotes: existingTrip?.notes ?? savedTrip.notes,
        userNote: dispatchNotes,
      });

      await tx.trip.update({
        where: { id: savedTrip.id },
        data: { notes: updatedNotes },
      });

      // Recalculate availability for newly assigned vehicle (becomes ASSIGNED)
      // and previous vehicle if reassigned
      if (existingTrip && existingTrip.vehicleId !== vehicle.id) {
        await recalculateVehicleAvailabilityInTx(
          tx,
          ctx.organizationId,
          existingTrip.vehicleId,
          now,
        );
      }
      await recalculateVehicleAvailabilityInTx(
        tx,
        ctx.organizationId,
        vehicle.id,
        now,
      );

      // Clear any previous transportFlagReason / transportChangeReason on the request
      if (meta.transportFlagReason || meta.transportChangeReason) {
        await tx.transportationRequest.update({
          where: { id: request.id },
          data: {
            specialRequirements: encodeSpecialRequirements({
              ...meta,
              transportFlagReason: "",
              transportChangeReason: "",
            }),
          },
        });
      }

      // Notify requester and assigned driver (if linked active user)
      const driverUser = await tx.driver.findFirst({
        where: { id: driver.id, organizationId: ctx.organizationId },
        select: { userId: true },
      });

      const alertsToCreate: Prisma.AlertCreateManyInput[] = [
        {
          organizationId: ctx.organizationId,
          recipientUserId: request.requestedById,
          tripId: savedTrip.id,
          vehicleId: vehicle.id,
          driverId: driver.id,
          alertType: "TRIP_SCHEDULED",
          severity: "INFO",
          title: `Trip Scheduled: ${request.purpose}`.slice(0, 200),
          message: `${ctx.actorName} assigned ${vehicle.registrationNumber} and driver ${driver.firstName} ${driver.lastName} for ${request.department.name} (${request.origin} → ${request.destination}).`,
          entityType: "TRIP",
          entityId: savedTrip.id,
          actionUrl: `/department/requests/${request.id}`,
          idempotencyKey: `trip:${savedTrip.id}:sched:${now.getTime()}:req:${request.requestedById}`.slice(0, 255),
          status: "OPEN",
          occurredAt: now,
        },
      ];

      if (driverUser?.userId && driverUser.userId !== request.requestedById) {
        alertsToCreate.push({
          organizationId: ctx.organizationId,
          recipientUserId: driverUser.userId,
          tripId: savedTrip.id,
          vehicleId: vehicle.id,
          driverId: driver.id,
          alertType: "TRIP_ASSIGNED_TO_DRIVER",
          severity: "INFO",
          title: `New Trip Assignment: ${request.purpose}`.slice(0, 200),
          message: `${ctx.actorName} assigned you vehicle ${vehicle.registrationNumber} for ${request.origin} → ${request.destination} (${formatAddisDateTime(scheduledStart)} – ${formatAddisDateTime(scheduledEnd)}).`,
          entityType: "TRIP",
          entityId: savedTrip.id,
          actionUrl: `/driver/trips/${savedTrip.id}`,
          idempotencyKey: `trip:${savedTrip.id}:sched:${now.getTime()}:drv:${driverUser.userId}`.slice(0, 255),
          status: "OPEN",
          occurredAt: now,
        });
      }

      await tx.alert.createMany({
        data: alertsToCreate,
        skipDuplicates: true,
      });

      return { ok: true as const, tripId: savedTrip.id };
    });

    if (!outcome.ok) {
      return { error: outcome.error, staleConflict: outcome.staleConflict };
    }

    await dispatchRecentAlertsForTrip({
      organizationId: ctx.organizationId,
      tripId: outcome.tripId,
      alertTypes: ["TRIP_ASSIGNED_TO_DRIVER", "TRIP_SCHEDULED"],
      since: new Date(Date.now() - 60_000),
    });

    revalidateTripPaths(outcome.tripId, requestId);
    return {
      ok: true,
      tripId: outcome.tripId,
      message: "Trip scheduled and vehicle & driver assigned.",
    };
  } catch (err) {
    console.error("scheduleOrReassignTrip failed:", err);
    return {
      error:
        "Could not schedule trip due to a server or concurrency error. Please refresh and try again.",
    };
  }
}

export async function updateTripLifecycleStatus(
  _prev: TripActionState,
  formData: FormData,
): Promise<TripActionState> {
  try {
    const authContext = await getAuthorizationContext();
    if (!authContext?.userId) {
      return { error: "Session expired. Please sign in again." };
    }
    if (!authContext.organizationId) {
      return { error: "Unauthorized user account." };
    }

    const tripId = String(formData.get("tripId") ?? "").trim();
    const targetStatus = String(formData.get("targetStatus") ?? "").trim() as
      | "IN_PROGRESS"
      | "COMPLETED"
      | "CANCELLED";
    const rawOdometer = String(formData.get("odometer") ?? "").trim();
    const statusNote = String(formData.get("statusNote") ?? "")
      .trim()
      .slice(0, 500);

    if (!isUuid(tripId)) return { error: "Invalid trip ID." };
    if (!["IN_PROGRESS", "COMPLETED", "CANCELLED"].includes(targetStatus)) {
      return { error: "Invalid target trip status." };
    }

    const organizationId = authContext.organizationId;
    const actorName = authContext.userName;

    const outcome = await prisma.$transaction(async (tx) => {
      await lockTripRow(tx, organizationId, tripId);

      const trip = await tx.trip.findFirst({
        where: {
          id: tripId,
          organizationId,
          deletedAt: null,
        },
        include: {
          driver: {
            select: { id: true, userId: true, firstName: true, lastName: true },
          },
          vehicle: {
            select: {
              id: true,
              registrationNumber: true,
              currentOdometer: true,
            },
          },
          transportationRequest: {
            select: {
              id: true,
              departmentId: true,
              requestedById: true,
              purpose: true,
              origin: true,
              destination: true,
            },
          },
        },
      });

      if (!trip) return { ok: false as const, error: "Trip not found." };

      const departmentId = trip.transportationRequest.departmentId;
      const canDispatch = hasScopedTripPermission(
        authContext,
        PERMISSIONS.TRIPS_DISPATCH,
        organizationId,
        departmentId,
      );
      const canCancel =
        canDispatch ||
        hasScopedTripPermission(
          authContext,
          PERMISSIONS.TRIPS_CANCEL,
          organizationId,
          departmentId,
        );
      const isAssignedDriver =
        trip.driver.userId === authContext.userId &&
        hasScopedTripPermission(
          authContext,
          PERMISSIONS.TRIPS_EXECUTE,
          organizationId,
          departmentId,
        );

      const authorizedForTarget =
        targetStatus === "IN_PROGRESS"
          ? isAssignedDriver
          : targetStatus === "CANCELLED"
            ? canCancel || isAssignedDriver
            : canDispatch || isAssignedDriver;

      // Issue #10 Invariant: Only the assigned driver can start a trip
      if (targetStatus === "IN_PROGRESS" && !isAssignedDriver) {
        return {
          ok: false as const,
          error:
            "Only the assigned driver can start a scheduled trip. Managers cannot start trips on behalf of drivers.",
        };
      }

      if (!authorizedForTarget) {
        return {
          ok: false as const,
          error:
            "Only an authorized manager or the assigned driver can update this trip.",
        };
      }

      if (!canTransitionTripStatus(trip.status, targetStatus)) {
        return {
          ok: false as const,
          error: `Invalid transition from ${trip.status} to ${targetStatus}.`,
        };
      }

      await lockVehicleRows(tx, organizationId, [trip.vehicle.id]);
      await lockDriverRows(tx, organizationId, [trip.driver.id]);

      const now = new Date();

      if (targetStatus === "IN_PROGRESS") {
        const activeCheck = await assertNoOtherActiveTripInTx(tx, {
          organizationId,
          vehicleId: trip.vehicle.id,
          driverId: trip.driver.id,
          excludeTripId: trip.id,
        });
        if (!activeCheck.ok) {
          return { ok: false as const, error: activeCheck.error };
        }
        const startOdo = rawOdometer ? Number(rawOdometer) : null;
        if (
          startOdo !== null &&
          (Number.isNaN(startOdo) || startOdo < 0 || startOdo > 9_999_999)
        ) {
          return {
            ok: false as const,
            error: "Please enter a valid starting odometer reading.",
          };
        }

        const updatedNotes = await recordTripStatusHistory({
          tx,
          organizationId,
          tripId: trip.id,
          changedById: authContext.userId,
          actorName,
          previousStatus: trip.status,
          newStatus: "IN_PROGRESS",
          actionLabel: "STARTED_TRIP",
          detail: `Trip started${startOdo !== null ? ` (Start Odometer: ${startOdo} km)` : ""}${statusNote ? ` — ${statusNote}` : ""}`,
          reason: statusNote || undefined,
          existingNotes: trip.notes,
        });

        await tx.trip.update({
          where: { id: trip.id },
          data: {
            status: "IN_PROGRESS",
            actualStart: now,
            ...(startOdo !== null
              ? { startOdometer: new Prisma.Decimal(startOdo) }
              : {}),
            notes: updatedNotes,
          },
        });

        if (startOdo !== null) {
          await tx.vehicle.update({
            where: { id: trip.vehicle.id },
            data: { currentOdometer: new Prisma.Decimal(startOdo) },
          });
        }
        await recalculateVehicleAvailabilityInTx(
          tx,
          organizationId,
          trip.vehicle.id,
          now,
        );

        if (trip.driver.userId) {
          await ensureActiveSmartphoneSessionInTx(tx, {
            organizationId,
            tripId: trip.id,
            driverId: trip.driver.id,
            vehicleId: trip.vehicle.id,
            userId: trip.driver.userId,
            now,
          });
        }
        await syncVehicleTrackingActiveTripInTx(tx, {
          organizationId,
          vehicleId: trip.vehicle.id,
          activeTripId: trip.id,
        });

        return {
          ok: true as const,
          vehicleId: trip.vehicle.id,
          requestId: trip.transportationRequest.id,
          message: "Trip marked IN_PROGRESS and vehicle marked ASSIGNED.",
        };
      }

      if (targetStatus === "COMPLETED") {
        const endOdo = rawOdometer ? Number(rawOdometer) : null;
        const startOdo = trip.startOdometer ? Number(trip.startOdometer) : null;

        if (
          endOdo !== null &&
          (Number.isNaN(endOdo) || endOdo < 0 || endOdo > 9_999_999)
        ) {
          return {
            ok: false as const,
            error: "Please enter a valid ending odometer reading.",
          };
        }
        if (endOdo !== null && startOdo !== null && endOdo < startOdo) {
          return {
            ok: false as const,
            error: `Ending odometer (${endOdo} km) cannot be less than starting odometer (${startOdo} km).`,
          };
        }

        const distanceKm =
          endOdo !== null && startOdo !== null
            ? Math.max(0, Number((endOdo - startOdo).toFixed(2)))
            : null;

        const updatedNotes = await recordTripStatusHistory({
          tx,
          organizationId,
          tripId: trip.id,
          changedById: authContext.userId,
          actorName,
          previousStatus: trip.status,
          newStatus: "COMPLETED",
          actionLabel: "COMPLETED_TRIP",
          detail: `Trip completed${distanceKm !== null ? ` (${distanceKm} km)` : ""}${statusNote ? ` — ${statusNote}` : ""}`,
          reason: statusNote || undefined,
          existingNotes: trip.notes,
        });

        await tx.trip.update({
          where: { id: trip.id },
          data: {
            status: "COMPLETED",
            actualEnd: now,
            ...(endOdo !== null
              ? { endOdometer: new Prisma.Decimal(endOdo) }
              : {}),
            ...(distanceKm !== null
              ? { distanceKm: new Prisma.Decimal(distanceKm) }
              : {}),
            notes: updatedNotes,
          },
        });

        if (endOdo !== null) {
          await tx.vehicle.update({
            where: { id: trip.vehicle.id },
            data: { currentOdometer: new Prisma.Decimal(endOdo) },
          });
        }
        const nextAvailability = await recalculateVehicleAvailabilityInTx(
          tx,
          organizationId,
          trip.vehicle.id,
          now,
        );

        await closeSmartphoneSessionsForTripInTx(tx, {
          organizationId,
          tripId: trip.id,
          endReason: "TRIP_COMPLETED",
          now,
        });
        await syncVehicleTrackingActiveTripInTx(tx, {
          organizationId,
          vehicleId: trip.vehicle.id,
          activeTripId: null,
        });
        await finalizeTripTrackingSummary(tx, organizationId, trip.id, now);

        return {
          ok: true as const,
          vehicleId: trip.vehicle.id,
          requestId: trip.transportationRequest.id,
          message: `Trip marked COMPLETED and vehicle availability updated to ${nextAvailability ?? "recalculated"}.`,
        };
      }

      // CANCELLED (or breakdown during IN_PROGRESS)
      if (statusNote.length < 5) {
        return {
          ok: false as const,
          error:
            "Please provide a clear reason (at least 5 characters) when cancelling a trip or reporting a breakdown.",
        };
      }

      const wasInProgress = trip.status === "IN_PROGRESS";
      const updatedNotes = await recordTripStatusHistory({
        tx,
        organizationId,
        tripId: trip.id,
        changedById: authContext.userId,
        actorName,
        previousStatus: trip.status,
        newStatus: "CANCELLED",
        actionLabel: wasInProgress
          ? "BREAKDOWN_OR_ABORTED"
          : "CANCELLED_TRIP",
        detail: statusNote,
        reason: statusNote,
        existingNotes: trip.notes,
      });

      await tx.trip.update({
        where: { id: trip.id },
        data: {
          status: "CANCELLED",
          ...(wasInProgress && !trip.actualEnd ? { actualEnd: now } : {}),
          notes: updatedNotes,
        },
      });

      const nextAvailability = await recalculateVehicleAvailabilityInTx(
        tx,
        organizationId,
        trip.vehicle.id,
        now,
      );

      await closeSmartphoneSessionsForTripInTx(tx, {
        organizationId,
        tripId: trip.id,
        endReason: "TRIP_CANCELLED",
        now,
      });
      if (wasInProgress) {
        await syncVehicleTrackingActiveTripInTx(tx, {
          organizationId,
          vehicleId: trip.vehicle.id,
          activeTripId: null,
        });
        await finalizeTripTrackingSummary(tx, organizationId, trip.id, now);
      }

      const driverAlertUser = trip.driver.userId;
      const cancelAlerts: Prisma.AlertCreateManyInput[] = [
        {
          organizationId,
          recipientUserId: trip.transportationRequest.requestedById,
          tripId: trip.id,
          vehicleId: trip.vehicle.id,
          driverId: trip.driver.id,
          alertType: wasInProgress
            ? "TRIP_BREAKDOWN_REPORTED"
            : "TRIP_DISPATCH_CANCELLED",
          severity: wasInProgress ? "CRITICAL" : "WARNING",
          title: `${wasInProgress ? "[BREAKDOWN] " : ""}Trip Cancelled: ${trip.transportationRequest.purpose}`.slice(
            0,
            200,
          ),
          message: `${actorName} cancelled trip for ${trip.transportationRequest.origin} → ${trip.transportationRequest.destination} (Vehicle ${trip.vehicle.registrationNumber}). Reason: ${statusNote}. Request returned to Awaiting Dispatch (vehicle: ${nextAvailability ?? "updated"}).`,
          entityType: "TRANSPORTATION_REQUEST",
          entityId: trip.transportationRequest.id,
          actionUrl: `/department/requests/${trip.transportationRequest.id}`,
          idempotencyKey: `trip:${trip.id}:cancel:${now.getTime()}:req`.slice(0, 255),
          status: "OPEN",
          occurredAt: now,
        },
      ];

      if (
        driverAlertUser &&
        driverAlertUser !== trip.transportationRequest.requestedById
      ) {
        cancelAlerts.push({
          organizationId,
          recipientUserId: driverAlertUser,
          tripId: trip.id,
          vehicleId: trip.vehicle.id,
          driverId: trip.driver.id,
          alertType: "TRIP_CANCELLED",
          severity: wasInProgress ? "CRITICAL" : "WARNING",
          title: `Trip Cancelled: ${trip.transportationRequest.purpose}`.slice(
            0,
            200,
          ),
          message: `${actorName} cancelled your assigned trip (${trip.transportationRequest.origin} → ${trip.transportationRequest.destination}). Reason: ${statusNote}.`,
          entityType: "TRIP",
          entityId: trip.id,
          actionUrl: `/driver/trips/${trip.id}`,
          idempotencyKey: `trip:${trip.id}:cancel:${now.getTime()}:drv`.slice(0, 255),
          status: "OPEN",
          occurredAt: now,
        });
      }

      await tx.alert.createMany({
        data: cancelAlerts,
        skipDuplicates: true,
      });

      return {
        ok: true as const,
        vehicleId: trip.vehicle.id,
        requestId: trip.transportationRequest.id,
        message:
          "Trip cancelled, vehicle availability recalculated, and request returned to Awaiting Dispatch.",
      };
    });

    if (!outcome.ok) return { error: outcome.error };

    if (outcome.vehicleId) {
      await publishVehicleTrackingUpdate({
        organizationId,
        vehicleId: outcome.vehicleId,
        updatedAt: new Date().toISOString(),
      });
    }

    await dispatchRecentAlertsForTrip({
      organizationId,
      tripId,
      alertTypes: [
        "TRIP_CANCELLED",
        "TRIP_DISPATCH_CANCELLED",
        "TRIP_BREAKDOWN_REPORTED",
      ],
      since: new Date(Date.now() - 60_000),
    });

    revalidateTripPaths(tripId, outcome.requestId);
    return {
      ok: true,
      tripId,
      message: outcome.message,
    };
  } catch (err) {
    console.error("updateTripLifecycleStatus failed:", err);
    return { error: "Failed to update trip status. Please try again." };
  }
}

/**
 * Phase 6: Allows an authorized Transport Manager to request changes on an APPROVED
 * transportation request when no IN_PROGRESS or COMPLETED trip exists.
 * If a SCHEDULED trip exists, it is cancelled cleanly while preserving all trip and approval history.
 */
export async function requestChangesOnApprovedRequest(
  _prev: TripActionState,
  formData: FormData,
): Promise<TripActionState> {
  try {
    const authRes = await requireTransportManagerContext(
      PERMISSIONS.TRIPS_DISPATCH,
    );
    if (!authRes.ok) return { error: authRes.error };
    const { ctx } = authRes;

    const requestId = String(formData.get("requestId") ?? "").trim();
    const reason = String(formData.get("reason") ?? "").trim().slice(0, 500);
    const expectedUpdatedAt = String(
      formData.get("expectedUpdatedAt") ?? "",
    ).trim();

    if (!isUuid(requestId)) {
      return { error: "Invalid transportation request ID." };
    }
    if (reason.length < 5) {
      return {
        error:
          "Please provide a clear explanation of the requested changes (at least 5 characters).",
      };
    }

    const now = new Date();
    const outcome = await prisma.$transaction(async (tx) => {
      await lockTransportationRequestRow(tx, ctx.organizationId, requestId);

      const request = await tx.transportationRequest.findFirst({
        where: {
          id: requestId,
          organizationId: ctx.organizationId,
          deletedAt: null,
        },
        include: {
          trip: {
            select: {
              id: true,
              status: true,
              vehicleId: true,
              notes: true,
            },
          },
        },
      });

      if (!request) {
        return { ok: false as const, error: "Transportation request not found." };
      }

      if (
        !hasScopedTripPermission(
          ctx.authContext,
          PERMISSIONS.TRIPS_DISPATCH,
          ctx.organizationId,
          request.departmentId,
        )
      ) {
        return {
          ok: false as const,
          error:
            "You are not authorized to request changes for this department's requests.",
        };
      }

      if (
        expectedUpdatedAt &&
        request.updatedAt.toISOString() !== expectedUpdatedAt
      ) {
        return {
          ok: false as const,
          staleConflict: true,
          error:
            "This request was updated since you loaded the page. Please refresh and try again.",
        };
      }

      if (request.status !== "APPROVED") {
        return {
          ok: false as const,
          error: `Only APPROVED requests can be returned for changes (current status: ${request.status}).`,
        };
      }

      if (
        request.trip &&
        (request.trip.status === "IN_PROGRESS" ||
          request.trip.status === "COMPLETED")
      ) {
        return {
          ok: false as const,
          error: `Cannot request changes because the trip is already ${request.trip.status}.`,
        };
      }

      // Lock workflow instance BEFORE trip/vehicle (global lock order)
      const workflowInstance = await tx.approvalWorkflowInstance.findFirst({
        where: {
          organizationId: ctx.organizationId,
          entityType: "TRANSPORTATION_REQUEST",
          entityId: request.id,
        },
      });

      if (workflowInstance) {
        await requestChangesFromApprovedWorkflowInstance({
          organizationId: ctx.organizationId,
          instanceId: workflowInstance.id,
          actorId: ctx.userId,
          actorName: ctx.actorName,
          reason,
          tx,
        });
      }

      let cancelledTripId: string | undefined;
      if (request.trip && request.trip.status === "SCHEDULED") {
        await lockTripRow(tx, ctx.organizationId, request.trip.id);
        await lockVehicleRows(tx, ctx.organizationId, [request.trip.vehicleId]);

        const updatedNotes = await recordTripStatusHistory({
          tx,
          organizationId: ctx.organizationId,
          tripId: request.trip.id,
          changedById: ctx.userId,
          actorName: ctx.actorName,
          previousStatus: "SCHEDULED",
          newStatus: "CANCELLED",
          actionLabel: "CANCELLED_FOR_CHANGES",
          detail: `Scheduled assignment cancelled because Transport Manager (${ctx.actorName}) requested changes: ${reason}`,
          reason,
          existingNotes: request.trip.notes,
        });

        await tx.trip.update({
          where: { id: request.trip.id },
          data: {
            status: "CANCELLED",
            notes: updatedNotes,
          },
        });

        await recalculateVehicleAvailabilityInTx(
          tx,
          ctx.organizationId,
          request.trip.vehicleId,
          now,
        );
        cancelledTripId = request.trip.id;
      }

      const currentMeta = decodeSpecialRequirements(
        request.specialRequirements,
      );
      const updatedMeta = encodeSpecialRequirements({
        ...currentMeta,
        transportFlagReason: "",
        transportChangeReason: `${reason} (by ${ctx.actorName})`,
      });

      const updatedReq = await tx.transportationRequest.updateMany({
        where: {
          id: request.id,
          organizationId: ctx.organizationId,
          status: "APPROVED",
          deletedAt: null,
        },
        data: {
          status: "CHANGES_REQUESTED",
          specialRequirements: updatedMeta,
        },
      });

      if (updatedReq.count !== 1) {
        return {
          ok: false as const,
          staleConflict: true,
          error: "Request state changed concurrently. Please refresh.",
        };
      }

      await notifyTransportManagerChangesRequested({
        tx,
        organizationId: ctx.organizationId,
        requestId: request.id,
        requestPurpose: request.purpose,
        requesterId: request.requestedById,
        actorId: ctx.userId,
        actorName: ctx.actorName,
        reason,
        cycleNumber: workflowInstance?.currentCycleNumber ?? null,
        instanceId: workflowInstance?.id ?? null,
      });

      return { ok: true as const, tripId: cancelledTripId };
    });

    if (!outcome.ok) {
      return { error: outcome.error, staleConflict: outcome.staleConflict };
    }

    revalidateTripPaths(outcome.tripId, requestId);
    return {
      ok: true,
      tripId: outcome.tripId,
      message:
        "Changes requested. The requester has been notified and any scheduled trip assignment has been safely released.",
    };
  } catch (err) {
    console.error("requestChangesOnApprovedRequest failed:", err);
    return {
      error:
        err instanceof Error && err.message
          ? err.message
          : "Failed to request changes on this request. Please try again.",
    };
  }
}

/**
 * Phase 7: Allows an authorized Transport Manager (holding trips:cancel in scope)
 * to cancel an APPROVED request (with no trip or a SCHEDULED trip).
 * Blocks cancellation if a trip is IN_PROGRESS or COMPLETED.
 */
export async function cancelApprovedRequestByManager(
  _prev: TripActionState,
  formData: FormData,
): Promise<TripActionState> {
  try {
    const authRes = await requireTransportManagerContext(
      PERMISSIONS.TRIPS_CANCEL,
    );
    if (!authRes.ok) return { error: authRes.error };
    const { ctx } = authRes;

    const requestId = String(formData.get("requestId") ?? "").trim();
    const cancellationReason = String(
      formData.get("cancellationReason") ?? "",
    )
      .trim()
      .slice(0, 500);
    const expectedUpdatedAt = String(
      formData.get("expectedUpdatedAt") ?? "",
    ).trim();

    if (!isUuid(requestId)) {
      return { error: "Invalid transportation request ID." };
    }
    if (cancellationReason.length < 5) {
      return {
        error:
          "Please provide a cancellation reason (at least 5 characters) for audit records.",
      };
    }

    const now = new Date();
    const outcome = await prisma.$transaction(async (tx) => {
      await lockTransportationRequestRow(tx, ctx.organizationId, requestId);

      const request = await tx.transportationRequest.findFirst({
        where: {
          id: requestId,
          organizationId: ctx.organizationId,
          deletedAt: null,
        },
        include: {
          trip: {
            select: {
              id: true,
              status: true,
              vehicleId: true,
              notes: true,
            },
          },
        },
      });

      if (!request) {
        return { ok: false as const, error: "Transportation request not found." };
      }

      if (
        !hasScopedTripPermission(
          ctx.authContext,
          PERMISSIONS.TRIPS_CANCEL,
          ctx.organizationId,
          request.departmentId,
        )
      ) {
        return {
          ok: false as const,
          error:
            "You are not authorized to cancel requests for this department.",
        };
      }

      if (
        expectedUpdatedAt &&
        request.updatedAt.toISOString() !== expectedUpdatedAt
      ) {
        return {
          ok: false as const,
          staleConflict: true,
          error:
            "This request was updated since you loaded the page. Please refresh and try again.",
        };
      }

      if (request.status !== "APPROVED") {
        return {
          ok: false as const,
          error: `Only APPROVED requests can be cancelled here (current status: ${request.status}).`,
        };
      }

      if (request.trip?.status === "IN_PROGRESS") {
        return {
          ok: false as const,
          error:
            "Cannot cancel an in-progress trip request directly. Use the interruption review or trip abort process instead.",
        };
      }

      if (request.trip?.status === "COMPLETED") {
        return {
          ok: false as const,
          error: "Cannot cancel a request whose trip has already been completed.",
        };
      }

      let cancelledTripId: string | undefined;
      let hadScheduledTrip = false;

      if (request.trip && request.trip.status === "SCHEDULED") {
        await lockTripRow(tx, ctx.organizationId, request.trip.id);
        await lockVehicleRows(tx, ctx.organizationId, [request.trip.vehicleId]);

        const updatedNotes = await recordTripStatusHistory({
          tx,
          organizationId: ctx.organizationId,
          tripId: request.trip.id,
          changedById: ctx.userId,
          actorName: ctx.actorName,
          previousStatus: "SCHEDULED",
          newStatus: "CANCELLED",
          actionLabel: "CANCELLED_BY_TRANSPORT_MANAGER",
          detail: `Request and scheduled trip cancelled by Transport Manager (${ctx.actorName}): ${cancellationReason}`,
          reason: cancellationReason,
          existingNotes: request.trip.notes,
        });

        await tx.trip.update({
          where: { id: request.trip.id },
          data: {
            status: "CANCELLED",
            notes: updatedNotes,
          },
        });

        await recalculateVehicleAvailabilityInTx(
          tx,
          ctx.organizationId,
          request.trip.vehicleId,
          now,
        );

        cancelledTripId = request.trip.id;
        hadScheduledTrip = true;
      }

      const updatedReq = await tx.transportationRequest.updateMany({
        where: {
          id: request.id,
          organizationId: ctx.organizationId,
          status: "APPROVED",
          deletedAt: null,
        },
        data: {
          status: "CANCELLED",
          cancellationReason: `[Cancelled by Transport Manager (${ctx.actorName})] ${cancellationReason}`,
        },
      });

      if (updatedReq.count !== 1) {
        return {
          ok: false as const,
          staleConflict: true,
          error: "Request state changed concurrently. Please refresh.",
        };
      }

      // Preserve workflow instance, cycles, and approval decisions, while recording an audit event if present
      const workflowInstance = await tx.approvalWorkflowInstance.findFirst({
        where: {
          organizationId: ctx.organizationId,
          entityType: "TRANSPORTATION_REQUEST",
          entityId: request.id,
        },
        select: { id: true, status: true, currentCycleNumber: true },
      });

      if (workflowInstance) {
        await tx.approvalWorkflowEvent.create({
          data: {
            organizationId: ctx.organizationId,
            instanceId: workflowInstance.id,
            eventType: "INSTANCE_CANCELLED",
            actorId: ctx.userId,
            fromStatus: workflowInstance.status,
            toStatus: "CANCELLED",
            details: {
              source: "TRANSPORT_MANAGER",
              actorName: ctx.actorName,
              reason: cancellationReason,
              cycleNumber: workflowInstance.currentCycleNumber,
              hadScheduledTrip,
            },
          },
        });
      }

      await notifyTransportManagerCancelledRequest({
        tx,
        organizationId: ctx.organizationId,
        requestId: request.id,
        requestPurpose: request.purpose,
        origin: request.origin,
        destination: request.destination,
        requesterId: request.requestedById,
        reviewedById: request.reviewedById,
        actorId: ctx.userId,
        actorName: ctx.actorName,
        reason: cancellationReason,
        hadScheduledTrip,
      });

      return { ok: true as const, tripId: cancelledTripId };
    });

    if (!outcome.ok) {
      return { error: outcome.error, staleConflict: outcome.staleConflict };
    }

    revalidateTripPaths(outcome.tripId, requestId);
    return {
      ok: true,
      tripId: outcome.tripId,
      message:
        "Transportation request cancelled, any scheduled trip released, and requester notified.",
    };
  } catch (err) {
    console.error("cancelApprovedRequestByManager failed:", err);
    return {
      error: "Failed to cancel transportation request. Please try again.",
    };
  }
}
