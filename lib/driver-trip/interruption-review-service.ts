import { prisma } from "@/lib/prisma";
import {
  type AuthContext,
  type InterruptionDecisionInput,
  NotFoundError,
  ValidationError,
  ConflictError,
} from "./types";
import { requireTransportManagerRole } from "./auth-context";
import { recordTripStatusHistory } from "./history-service";
import { decodeSpecialRequirements, isUuid } from "@/lib/department-auth";
import {
  assertNoOtherActiveTripInTx,
  lockDriverRows,
  lockInterruptionReportRow,
  lockTripRow,
  lockVehicleRows,
  recalculateVehicleAvailabilityInTx,
  syncVehicleTrackingActiveTripInTx,
  validateTripAssignmentInTx,
} from "@/lib/trips/scheduling-service";
import { closeSmartphoneSessionsForTripInTx } from "@/lib/gps/smartphone-session-service";
import { finalizeTripTrackingSummary } from "@/lib/gps/trip-summary-service";
import { publishVehicleTrackingUpdate } from "@/lib/gps/realtime-hub";
import { dispatchPushForAlertsSafely } from "@/lib/notifications/push-dispatch-service";

export async function decideInterruptionReport(
  reportId: string,
  input: InterruptionDecisionInput,
  authContext: AuthContext,
) {
  requireTransportManagerRole(authContext, "dispatch");

  if (!input.decision || !["RESUME", "REASSIGN", "CANCEL", "COMPLETE"].includes(input.decision)) {
    throw new ValidationError(`Invalid decision: ${input.decision}. Valid decisions: RESUME, REASSIGN, CANCEL, COMPLETE.`);
  }

  const vehicleIdsToNotify = new Set<string>();
  const alertIdsToPush: string[] = [];

  const result = await prisma.$transaction(async (tx) => {
    if (!isUuid(reportId)) {
      throw new ValidationError("Invalid interruption report ID.");
    }

    // 1. Acquire row lock on interruption report first (deterministic global lock order)
    const locked = await lockInterruptionReportRow(
      tx,
      authContext.organizationId,
      reportId,
    );
    if (!locked) {
      throw new NotFoundError("Interruption report not found.");
    }

    const report = await tx.tripInterruptionReport.findFirst({
      where: {
        id: reportId,
        organizationId: authContext.organizationId,
      },
      include: {
        trip: {
          include: {
            vehicle: true,
            driver: true,
            transportationRequest: {
              include: { department: { select: { name: true } } },
            },
          },
        },
      },
    });

    if (!report) {
      throw new NotFoundError("Interruption report not found.");
    }

    requireTransportManagerRole(
      authContext,
      "dispatch",
      report.trip.transportationRequest.departmentId,
    );

    if (report.status === "RESOLVED") {
      throw new ConflictError("This interruption report has already been resolved.");
    }

    const now = new Date();
    const trip = report.trip;

    if (trip.status === "COMPLETED" || trip.status === "CANCELLED") {
      throw new ConflictError(
        `Cannot apply decision ${input.decision} because the trip is already ${trip.status}.`,
      );
    }

    await lockTripRow(tx, authContext.organizationId, trip.id);

    // 2. Execute Decision
    if (input.decision === "RESUME") {
      // Mark report resolved; trip stays IN_PROGRESS
      const updatedReport = await tx.tripInterruptionReport.update({
        where: { id: report.id },
        data: {
          status: "RESOLVED",
          managerDecision: "RESUME",
          resolutionNotes: input.resolutionNotes?.trim() || null,
          reviewedById: authContext.userId,
          reviewedAt: now,
          resolvedAt: now,
        },
      });

      const updatedNotes = await recordTripStatusHistory({
        tx,
        organizationId: authContext.organizationId,
        tripId: trip.id,
        changedById: authContext.userId,
        actorName: authContext.userName,
        previousStatus: trip.status,
        newStatus: trip.status,
        actionLabel: "INTERRUPTION_RESUMED",
        detail: `Trip resumed by manager ${authContext.userName}.${input.resolutionNotes ? ` Note: ${input.resolutionNotes}` : ""}`,
        reason: input.resolutionNotes || "Trip resumed after interruption review",
        existingNotes: trip.notes,
      });

      await tx.trip.update({
        where: { id: trip.id },
        data: { notes: updatedNotes },
      });

      return { report: updatedReport, trip };
    }

    if (input.decision === "CANCEL") {
      const reason = (input.cancellationReason || input.resolutionNotes || "").trim();
      if (reason.length < 5) {
        throw new ValidationError("A cancellation reason of at least 5 characters is required to cancel this trip.");
      }

      await lockVehicleRows(tx, authContext.organizationId, [trip.vehicle.id]);

      // Conditional update prevents double resolution under concurrency
      const claimed = await tx.tripInterruptionReport.updateMany({
        where: {
          id: report.id,
          organizationId: authContext.organizationId,
          status: { not: "RESOLVED" },
        },
        data: {
          status: "RESOLVED",
          managerDecision: "CANCEL",
          resolutionNotes: reason,
          reviewedById: authContext.userId,
          reviewedAt: now,
          resolvedAt: now,
        },
      });
      if (claimed.count === 0) {
        throw new ConflictError("This interruption report was already resolved concurrently.");
      }
      const updatedReport = await tx.tripInterruptionReport.findUniqueOrThrow({
        where: { id: report.id },
      });

      // Update Trip to CANCELLED and recalculate vehicle availability
      const updatedNotes = await recordTripStatusHistory({
        tx,
        organizationId: authContext.organizationId,
        tripId: trip.id,
        changedById: authContext.userId,
        actorName: authContext.userName,
        previousStatus: trip.status,
        newStatus: "CANCELLED",
        actionLabel: "CANCELLED_AFTER_INTERRUPTION",
        detail: `Trip aborted and cancelled by manager ${authContext.userName}. Reason: ${reason}`,
        reason,
        existingNotes: trip.notes,
      });

      const wasInProgress = trip.status === "IN_PROGRESS";
      const updatedTrip = await tx.trip.update({
        where: { id: trip.id },
        data: {
          status: "CANCELLED",
          ...(wasInProgress && !trip.actualEnd ? { actualEnd: now } : {}),
          notes: updatedNotes,
        },
      });

      const nextAvailability = await recalculateVehicleAvailabilityInTx(
        tx,
        authContext.organizationId,
        trip.vehicle.id,
        now,
      );

      await closeSmartphoneSessionsForTripInTx(tx, {
        organizationId: authContext.organizationId,
        tripId: trip.id,
        endReason: "TRIP_CANCELLED",
        now,
      });
      if (wasInProgress) {
        await syncVehicleTrackingActiveTripInTx(tx, {
          organizationId: authContext.organizationId,
          vehicleId: trip.vehicle.id,
          activeTripId: null,
        });
        await finalizeTripTrackingSummary(tx, authContext.organizationId, trip.id, now);
      }
      vehicleIdsToNotify.add(trip.vehicle.id);

      const cancelledAlert = await tx.alert.create({
        data: {
          organizationId: authContext.organizationId,
          tripId: trip.id,
          vehicleId: trip.vehicle.id,
          driverId: trip.driver.id,
          recipientUserId: trip.driver.userId ?? null,
          alertType: "TRIP_CANCELLED",
          severity: "CRITICAL",
          title: `Trip Cancelled: ${trip.transportationRequest.purpose}`.slice(0, 200),
          message: `Manager ${authContext.userName} cancelled trip for ${trip.transportationRequest.department.name} following an interruption (${report.category}). Reason: ${reason}. Vehicle availability: ${nextAvailability ?? "updated"}.`,
          entityType: "TRIP",
          entityId: trip.id,
          actionUrl: `/driver/trips/${trip.id}`,
          status: "OPEN",
          occurredAt: now,
        },
        select: { id: true },
      });
      if (trip.driver.userId) {
        alertIdsToPush.push(cancelledAlert.id);
      }

      return { report: updatedReport, trip: updatedTrip };
    }

    if (input.decision === "COMPLETE") {
      await lockVehicleRows(tx, authContext.organizationId, [trip.vehicle.id]);

      const notes = (input.resolutionNotes || "").trim();
      const claimed = await tx.tripInterruptionReport.updateMany({
        where: {
          id: report.id,
          organizationId: authContext.organizationId,
          status: { not: "RESOLVED" },
        },
        data: {
          status: "RESOLVED",
          managerDecision: "COMPLETE",
          resolutionNotes: notes,
          reviewedById: authContext.userId,
          reviewedAt: now,
          resolvedAt: now,
        },
      });
      if (claimed.count === 0) {
        throw new ConflictError("This interruption report was already resolved concurrently.");
      }
      const updatedReport = await tx.tripInterruptionReport.findUniqueOrThrow({
        where: { id: report.id },
      });

      const updatedNotes = await recordTripStatusHistory({
        tx,
        organizationId: authContext.organizationId,
        tripId: trip.id,
        changedById: authContext.userId,
        actorName: authContext.userName,
        previousStatus: trip.status,
        newStatus: "COMPLETED",
        actionLabel: "COMPLETED_BY_MANAGER",
        detail: `Trip operationally marked completed by manager ${authContext.userName}.${notes ? ` Detail: ${notes}` : ""}`,
        reason: notes || "Resolved and completed by manager",
        existingNotes: trip.notes,
      });

      const updatedTrip = await tx.trip.update({
        where: { id: trip.id },
        data: {
          status: "COMPLETED",
          actualEnd: now,
          notes: updatedNotes,
        },
      });

      await recalculateVehicleAvailabilityInTx(
        tx,
        authContext.organizationId,
        trip.vehicle.id,
        now,
      );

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
      vehicleIdsToNotify.add(trip.vehicle.id);

      return { report: updatedReport, trip: updatedTrip };
    }

    if (input.decision === "REASSIGN") {
      const newVehicleId = input.newVehicleId?.trim();
      const newDriverId = input.newDriverId?.trim();

      if (!newVehicleId && !newDriverId) {
        throw new ValidationError("Please specify a new vehicle, a new driver, or both for reassignment.");
      }
      if (newVehicleId && !isUuid(newVehicleId)) {
        throw new ValidationError("Invalid new vehicle ID.");
      }
      if (newDriverId && !isUuid(newDriverId)) {
        throw new ValidationError("Invalid new driver ID.");
      }

      const targetVehicleId = newVehicleId || trip.vehicleId;
      const targetDriverId = newDriverId || trip.driverId;

      if (targetVehicleId === trip.vehicleId && targetDriverId === trip.driverId) {
        throw new ValidationError("Please choose a different replacement vehicle or driver.");
      }

      // Deterministic locking: vehicles sorted by UUID, then drivers sorted by UUID
      await lockVehicleRows(tx, authContext.organizationId, [
        trip.vehicleId,
        targetVehicleId,
      ]);
      await lockDriverRows(tx, authContext.organizationId, [
        trip.driverId,
        targetDriverId,
      ]);

      const meta = decodeSpecialRequirements(
        trip.transportationRequest.specialRequirements,
      );
      const effectiveTripEnd = new Date(
        Math.max(trip.scheduledEnd.getTime(), now.getTime()),
      );

      const validation = await validateTripAssignmentInTx(tx, {
        organizationId: authContext.organizationId,
        vehicleId: targetVehicleId,
        driverId: targetDriverId,
        scheduledStart: trip.scheduledStart,
        scheduledEnd: effectiveTripEnd,
        passengerCount: trip.transportationRequest.passengerCount,
        vehiclePreference: meta.vehiclePreference,
        excludeTripId: trip.id,
        now,
      });

      if (!validation.ok) {
        if (validation.code === "NOT_FOUND") {
          throw new NotFoundError(validation.error);
        }
        throw new ConflictError(validation.error);
      }

      if (trip.status === "IN_PROGRESS") {
        const activeCheck = await assertNoOtherActiveTripInTx(tx, {
          organizationId: authContext.organizationId,
          vehicleId: targetVehicleId,
          driverId: targetDriverId,
          excludeTripId: trip.id,
        });
        if (!activeCheck.ok) {
          throw new ConflictError(activeCheck.error);
        }
      }

      const claimed = await tx.tripInterruptionReport.updateMany({
        where: {
          id: report.id,
          organizationId: authContext.organizationId,
          status: { not: "RESOLVED" },
        },
        data: {
          status: "RESOLVED",
          managerDecision: "REASSIGN",
          resolutionNotes: input.resolutionNotes?.trim() || null,
          reviewedById: authContext.userId,
          reviewedAt: now,
          resolvedAt: now,
        },
      });
      if (claimed.count === 0) {
        throw new ConflictError("This interruption report was already resolved concurrently.");
      }
      const updatedReport = await tx.tripInterruptionReport.findUniqueOrThrow({
        where: { id: report.id },
      });

      const updatedNotes = await recordTripStatusHistory({
        tx,
        organizationId: authContext.organizationId,
        tripId: trip.id,
        changedById: authContext.userId,
        actorName: authContext.userName,
        previousStatus: trip.status,
        newStatus: trip.status,
        actionLabel: "REASSIGNED_AFTER_INTERRUPTION",
        detail: `Reassigned by manager ${authContext.userName}. Vehicle: ${validation.vehicle.registrationNumber}, Driver: ${validation.driver.firstName} ${validation.driver.lastName}.${input.resolutionNotes ? ` Detail: ${input.resolutionNotes}` : ""}`,
        reason: input.resolutionNotes || "Reassigned after interruption",
        existingNotes: trip.notes,
      });

      const updatedTrip = await tx.trip.update({
        where: { id: trip.id },
        data: {
          vehicleId: targetVehicleId,
          driverId: targetDriverId,
          notes: updatedNotes,
        },
      });

      // Recalculate availability for both previous and replacement vehicles
      if (targetVehicleId !== trip.vehicleId) {
        await recalculateVehicleAvailabilityInTx(
          tx,
          authContext.organizationId,
          trip.vehicleId,
          now,
        );
      }
      await recalculateVehicleAvailabilityInTx(
        tx,
        authContext.organizationId,
        targetVehicleId,
        now,
      );

      if (trip.status === "IN_PROGRESS") {
        if (targetDriverId !== trip.driverId || targetVehicleId !== trip.vehicleId) {
          await closeSmartphoneSessionsForTripInTx(tx, {
            organizationId: authContext.organizationId,
            tripId: trip.id,
            endReason: "TRIP_REASSIGNED",
            now,
          });
        }
        if (targetVehicleId !== trip.vehicleId) {
          await syncVehicleTrackingActiveTripInTx(tx, {
            organizationId: authContext.organizationId,
            vehicleId: trip.vehicleId,
            activeTripId: null,
          });
          await syncVehicleTrackingActiveTripInTx(tx, {
            organizationId: authContext.organizationId,
            vehicleId: targetVehicleId,
            activeTripId: trip.id,
          });
        }
      }
      vehicleIdsToNotify.add(trip.vehicleId);
      vehicleIdsToNotify.add(targetVehicleId);

      return { report: updatedReport, trip: updatedTrip };
    }

    throw new ValidationError(`Unhandled decision: ${input.decision}`);
  });

  for (const vid of vehicleIdsToNotify) {
    await publishVehicleTrackingUpdate({
      organizationId: authContext.organizationId,
      vehicleId: vid,
      updatedAt: new Date().toISOString(),
    });
  }

  if (alertIdsToPush.length > 0) {
    await dispatchPushForAlertsSafely(alertIdsToPush);
  }

  return result;
}
