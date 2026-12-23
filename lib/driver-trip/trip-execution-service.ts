import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import {
  type AuthContext,
  type StartTripInput,
  type CompleteTripInput,
  NotFoundError,
  ForbiddenError,
  ConflictError,
  ValidationError,
  assertTripStartDateAllowed,
} from "./types";
import { requireDriverRole } from "./auth-context";
import { validateStartingOdometer, validateEndingOdometer } from "./odometer-service";
import { recordTripStatusHistory } from "./history-service";
import { serializeTripForClient, serializeCompletionReport } from "./serializer";
import {
  assertNoOtherActiveTripInTx,
  lockDriverRows,
  lockTripRow,
  lockVehicleRows,
  recalculateVehicleAvailabilityInTx,
  syncVehicleTrackingActiveTripInTx,
} from "@/lib/trips/scheduling-service";
import {
  closeSmartphoneSessionsForTripInTx,
  ensureActiveSmartphoneSessionInTx,
} from "@/lib/gps/smartphone-session-service";
import { finalizeTripTrackingSummary } from "@/lib/gps/trip-summary-service";
import { publishVehicleTrackingUpdate } from "@/lib/gps/realtime-hub";

export async function startTrip(
  tripId: string,
  input: StartTripInput,
  authContext: AuthContext,
) {
  const driver = requireDriverRole(authContext);

  const result = await prisma.$transaction(async (tx) => {
    // 1. Lock trip and fetch related entities
    await lockTripRow(tx, authContext.organizationId, tripId);

    const trip = await tx.trip.findFirst({
      where: {
        id: tripId,
        organizationId: authContext.organizationId,
        deletedAt: null,
      },
      include: {
        vehicle: {
          select: {
            id: true,
            registrationNumber: true,
            status: true,
            availability: true,
            currentOdometer: true,
          },
        },
        transportationRequest: {
          select: {
            id: true,
            purpose: true,
            origin: true,
            destination: true,
            department: { select: { name: true } },
          },
        },
      },
    });

    if (!trip) {
      throw new NotFoundError("Trip assignment not found.");
    }

    // 2. Ownership / Assignment check
    if (trip.driverId !== driver.id) {
      throw new ForbiddenError("You are not the assigned driver for this trip.");
    }

    // 3. Idempotency & state transition checks
    if (trip.status === "IN_PROGRESS") {
      const existingOdo = trip.startOdometer ? Number(trip.startOdometer) : null;
      if (existingOdo === input.startOdometer) {
        return {
          alreadyStarted: true,
          vehicleId: trip.vehicle.id,
          trip: serializeTripForClient(trip),
        };
      }
      throw new ConflictError("This trip is already in progress.");
    }

    if (trip.status === "COMPLETED" || trip.status === "CANCELLED") {
      throw new ConflictError(`Cannot start trip because it is already ${trip.status}.`);
    }

    if (trip.status !== "SCHEDULED") {
      throw new ConflictError(`Trip cannot be started from current status: ${trip.status}.`);
    }

    if (trip.vehicle.status !== "ACTIVE") {
      throw new ConflictError(`Vehicle ${trip.vehicle.registrationNumber} is not marked ACTIVE.`);
    }

    const now = new Date();
    // Enforce departure date restriction before acquiring extra locks or performing any side effects.
    assertTripStartDateAllowed(trip.scheduledStart, now);

    await lockVehicleRows(tx, authContext.organizationId, [trip.vehicle.id]);
    await lockDriverRows(tx, authContext.organizationId, [driver.id]);

    const activeCheck = await assertNoOtherActiveTripInTx(tx, {
      organizationId: authContext.organizationId,
      vehicleId: trip.vehicle.id,
      driverId: driver.id,
      excludeTripId: trip.id,
    });
    if (!activeCheck.ok) {
      throw new ConflictError(activeCheck.error);
    }

    // 4. Validate starting odometer
    const odoResult = validateStartingOdometer(
      trip.vehicle.currentOdometer ? Number(trip.vehicle.currentOdometer) : null,
      input.startOdometer,
    );

    const startOdoDecimal = new Prisma.Decimal(odoResult.odometer!);

    // 5. Dual-write structured history and legacy notes
    const updatedNotes = await recordTripStatusHistory({
      tx,
      organizationId: authContext.organizationId,
      tripId: trip.id,
      changedById: authContext.userId,
      actorName: authContext.userName,
      previousStatus: "SCHEDULED",
      newStatus: "IN_PROGRESS",
      actionLabel: "STARTED_TRIP",
      detail: `Started by ${authContext.userName}. Starting Odometer: ${odoResult.odometer} km${input.notes ? ` — ${input.notes}` : ""}`,
      reason: odoResult.suspiciousReason || undefined,
      existingNotes: trip.notes,
      userNote: input.notes,
    });

    // 6. Mutate Trip
    const updatedTrip = await tx.trip.update({
      where: { id: trip.id },
      data: {
        status: "IN_PROGRESS",
        actualStart: now,
        startOdometer: startOdoDecimal,
        notes: updatedNotes,
      },
      include: {
        vehicle: true,
        transportationRequest: true,
      },
    });

    // 7. Update odometer if forward and recalculate availability
    const vehicleCurrentOdo = trip.vehicle.currentOdometer
      ? Number(trip.vehicle.currentOdometer)
      : 0;
    const nextVehicleOdo = Math.max(vehicleCurrentOdo, odoResult.odometer!);

    // Fetch current vehicle data for mileage recalculation
    const vehicleData = await tx.vehicle.findFirst({
      where: { id: trip.vehicle.id, organizationId: authContext.organizationId, deletedAt: null },
      select: {
        nextServiceOdometer: true,
        serviceMileage: true,
      },
    });

    const newOdometer = new Prisma.Decimal(nextVehicleOdo);
    const updateData: Prisma.VehicleUpdateInput = {
      currentOdometer: newOdometer,
    };

    // Recalculate remaining mileage if service tracking is configured
    if (vehicleData?.nextServiceOdometer && vehicleData?.serviceMileage) {
      const { recalculateRemainingMileage } = await import("@/lib/vehicles/vehicle-service");
      const recalculated = recalculateRemainingMileage(
        newOdometer,
        vehicleData.nextServiceOdometer,
        vehicleData.serviceMileage,
      );

      updateData.remainingMileage = recalculated.remainingMileage;
      updateData.remainingMileagePercentage = recalculated.remainingMileagePercentage;
    }

    await tx.vehicle.update({
      where: { id: trip.vehicle.id },
      data: updateData,
    });
    await recalculateVehicleAvailabilityInTx(
      tx,
      authContext.organizationId,
      trip.vehicle.id,
      now,
    );

    // 7b. Open smartphone tracking session and attach activeTripId to VehicleTrackingState
    await ensureActiveSmartphoneSessionInTx(tx, {
      organizationId: authContext.organizationId,
      tripId: trip.id,
      driverId: driver.id,
      vehicleId: trip.vehicle.id,
      userId: authContext.userId,
      now,
    });
    await syncVehicleTrackingActiveTripInTx(tx, {
      organizationId: authContext.organizationId,
      vehicleId: trip.vehicle.id,
      activeTripId: trip.id,
    });

    // 8. Generate Alert
    await tx.alert.create({
      data: {
        organizationId: authContext.organizationId,
        tripId: trip.id,
        vehicleId: trip.vehicle.id,
        driverId: driver.id,
        alertType: "TRIP_STARTED",
        severity: odoResult.isSuspicious ? "WARNING" : "INFO",
        title: `Trip Started: ${trip.transportationRequest.purpose}`.slice(0, 200),
        message: `${authContext.userName} started trip for ${trip.transportationRequest.department.name} (${trip.transportationRequest.origin} → ${trip.transportationRequest.destination}). Vehicle ${trip.vehicle.registrationNumber} (Odometer: ${odoResult.odometer} km).${odoResult.suspiciousReason ? ` Warning: ${odoResult.suspiciousReason}` : ""}`,
        status: "OPEN",
        occurredAt: now,
      },
    });

    return {
      alreadyStarted: false,
      vehicleId: trip.vehicle.id,
      trip: serializeTripForClient(updatedTrip),
    };
  });

  if (!result.alreadyStarted) {
    await publishVehicleTrackingUpdate({
      organizationId: authContext.organizationId,
      vehicleId: result.vehicleId,
      updatedAt: new Date().toISOString(),
    });
  }

  return { alreadyStarted: result.alreadyStarted, trip: result.trip };
}

export async function completeTrip(
  tripId: string,
  input: CompleteTripInput,
  authContext: AuthContext,
) {
  const driver = requireDriverRole(authContext);

  if (!input.outcome || !["SUCCESSFUL", "COMPLETED_WITH_ISSUES", "NOT_COMPLETED"].includes(input.outcome)) {
    throw new ValidationError("Valid completion outcome (SUCCESSFUL, COMPLETED_WITH_ISSUES, NOT_COMPLETED) is required.");
  }

  if (input.outcome !== "SUCCESSFUL" && (!input.description || input.description.trim().length < 5)) {
    throw new ValidationError("Please provide a description (at least 5 characters) explaining the issues or reason for non-completion.");
  }

  const result = await prisma.$transaction(async (tx) => {
    // 1. Lock & Fetch Trip
    await lockTripRow(tx, authContext.organizationId, tripId);

    const trip = await tx.trip.findFirst({
      where: {
        id: tripId,
        organizationId: authContext.organizationId,
        deletedAt: null,
      },
      include: {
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
            purpose: true,
            origin: true,
            destination: true,
            department: { select: { name: true } },
          },
        },
        completionReport: true,
      },
    });

    if (!trip) {
      throw new NotFoundError("Trip assignment not found.");
    }

    // 2. Authorization check
    if (trip.driverId !== driver.id) {
      throw new ForbiddenError("You are not the assigned driver for this trip.");
    }

    // 3. Idempotency check
    if (trip.status === "COMPLETED") {
      if (trip.completionReport) {
        return {
          alreadyCompleted: true,
          vehicleId: trip.vehicle.id,
          trip: serializeTripForClient(trip),
          completionReport: serializeCompletionReport(trip.completionReport),
        };
      }
      throw new ConflictError("This trip is already marked completed.");
    }

    if (trip.status !== "IN_PROGRESS") {
      throw new ConflictError(`Trip cannot be completed from status: ${trip.status}. Trip must be IN_PROGRESS.`);
    }

    // 4. Validate ending odometer and distance
    const startOdo = trip.startOdometer
      ? Number(trip.startOdometer)
      : trip.vehicle.currentOdometer
        ? Number(trip.vehicle.currentOdometer)
        : null;

    const odoResult = validateEndingOdometer(
      startOdo,
      input.endOdometer,
      input.odometerUnavailableReason,
    );

    const now = new Date();
    const endOdoDecimal = odoResult.odometer !== null ? new Prisma.Decimal(odoResult.odometer) : null;
    const distanceDecimal = odoResult.distanceKm !== null ? new Prisma.Decimal(odoResult.distanceKm) : null;

    // 5. Dual-write structured history and legacy notes
    const detailMsg = `Completed by ${authContext.userName} (${input.outcome}).${odoResult.odometer !== null ? ` Ending Odo: ${odoResult.odometer} km, Distance: ${odoResult.distanceKm} km.` : ` Odometer Unavailable (${input.odometerUnavailableReason}).`}${input.description ? ` Notes: ${input.description}` : ""}`;

    const updatedNotes = await recordTripStatusHistory({
      tx,
      organizationId: authContext.organizationId,
      tripId: trip.id,
      changedById: authContext.userId,
      actorName: authContext.userName,
      previousStatus: "IN_PROGRESS",
      newStatus: "COMPLETED",
      actionLabel: "COMPLETED_TRIP",
      detail: detailMsg,
      reason: odoResult.suspiciousReason || undefined,
      existingNotes: trip.notes,
      userNote: input.description,
    });

    // 6. Mutate Trip: Immediately becomes COMPLETED operationally
    const updatedTrip = await tx.trip.update({
      where: { id: trip.id },
      data: {
        status: "COMPLETED",
        actualEnd: now,
        endOdometer: endOdoDecimal,
        distanceKm: distanceDecimal,
        notes: updatedNotes,
      },
    });

    // 7. Mutate Vehicle: update odometer and recalculate availability consistently
    await lockVehicleRows(tx, authContext.organizationId, [trip.vehicle.id]);

    const vehicleCurrentOdo = trip.vehicle.currentOdometer
      ? Number(trip.vehicle.currentOdometer)
      : 0;
    const nextVehicleOdo = odoResult.odometer !== null
      ? Math.max(vehicleCurrentOdo, odoResult.odometer)
      : vehicleCurrentOdo;

    if (odoResult.odometer !== null) {
      // Fetch current vehicle data for mileage recalculation
      const vehicleData = await tx.vehicle.findFirst({
        where: { id: trip.vehicle.id, organizationId: authContext.organizationId, deletedAt: null },
        select: {
          lastServiceOdometer: true,
          serviceMileage: true,
          nextServiceOdometer: true,
        },
      });

      const newOdometer = new Prisma.Decimal(nextVehicleOdo);
      const updateData: Prisma.VehicleUpdateInput = {
        currentOdometer: newOdometer,
      };

      // Recalculate remaining mileage if service tracking is configured
      // IMPORTANT: Preserve the service cycle (lastServiceOdometer, nextServiceOdometer)
      if (
        vehicleData?.nextServiceOdometer &&
        vehicleData?.serviceMileage
      ) {
        const { recalculateRemainingMileage } = await import("@/lib/vehicles/vehicle-service");
        const recalculated = recalculateRemainingMileage(
          newOdometer,
          vehicleData.nextServiceOdometer,
          vehicleData.serviceMileage,
        );

        updateData.remainingMileage = recalculated.remainingMileage;
        updateData.remainingMileagePercentage = recalculated.remainingMileagePercentage;
      }

      await tx.vehicle.update({
        where: { id: trip.vehicle.id },
        data: updateData,
      });
    }
    await recalculateVehicleAvailabilityInTx(
      tx,
      authContext.organizationId,
      trip.vehicle.id,
      now,
    );

    // 7b. Close smartphone tracking sessions, clear activeTripId, and finalize 70-day summary
    await closeSmartphoneSessionsForTripInTx(tx, {
      organizationId: authContext.organizationId,
      tripId: trip.id,
      endReason: "TRIP_COMPLETED",
      now,
    });
    await syncVehicleTrackingActiveTripInTx(tx, {
      organizationId: authContext.organizationId,
      vehicleId: trip.vehicle.id,
      activeTripId: null,
    });
    await finalizeTripTrackingSummary(tx, authContext.organizationId, trip.id, now);

    // 8. Create TripCompletionReport (reviewStatus = PENDING_REVIEW)
    const completionReport = await tx.tripCompletionReport.create({
      data: {
        organizationId: authContext.organizationId,
        tripId: trip.id,
        submittedByDriverId: driver.id,
        outcome: input.outcome,
        description: input.description?.trim() || null,
        submittedEndOdometer: endOdoDecimal,
        odometerUnavailableReason: input.odometerUnavailableReason?.trim() || null,
        reviewStatus: "PENDING_REVIEW",
        submittedAt: now,
      },
    });

    // 9. Create Alert for Transport Managers
    const isWarning =
      input.outcome !== "SUCCESSFUL" ||
      odoResult.isSuspicious ||
      Boolean(input.odometerUnavailableReason);

    await tx.alert.create({
      data: {
        organizationId: authContext.organizationId,
        tripId: trip.id,
        vehicleId: trip.vehicle.id,
        driverId: driver.id,
        alertType: "TRIP_COMPLETED",
        severity: isWarning ? "WARNING" : "INFO",
        title: `Trip Completed (${input.outcome}): ${trip.transportationRequest.purpose}`.slice(0, 200),
        message: `${authContext.userName} completed trip for ${trip.transportationRequest.department.name}. Operational status: COMPLETED. Completion report submitted and awaiting manager review.${odoResult.suspiciousReason ? ` Note: ${odoResult.suspiciousReason}` : ""}`,
        status: "OPEN",
        occurredAt: now,
      },
    });

    return {
      alreadyCompleted: false,
      vehicleId: trip.vehicle.id,
      trip: serializeTripForClient(updatedTrip),
      completionReport: serializeCompletionReport(completionReport),
    };
  });

  if (!result.alreadyCompleted) {
    await publishVehicleTrackingUpdate({
      organizationId: authContext.organizationId,
      vehicleId: result.vehicleId,
      updatedAt: new Date().toISOString(),
    });
  }

  return {
    alreadyCompleted: result.alreadyCompleted,
    trip: result.trip,
    completionReport: result.completionReport,
  };
}
