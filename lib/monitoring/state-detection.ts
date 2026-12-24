import "server-only";

import type { Prisma } from "@prisma/client";
import {
  computeDeviceFreshness,
  computeVehicleTrackingStatus,
} from "@/lib/gps/failover-service";
import { GPS_CONFIG } from "@/lib/gps/validation";
import { prisma } from "@/lib/prisma";
import type { StateConfidence, VehicleOperationalState } from "./constants";
import { getMonitoringConfig } from "./config-service";
import type { MonitoringConfig, VehicleOperationalStateResult } from "./types";

function toNum(val: unknown): number | null {
  if (val === null || val === undefined) return null;
  const num = Number(val);
  return Number.isFinite(num) ? num : null;
}

/**
 * Determines vehicle operational state using existing GPS infrastructure
 * and trip context, applying approved business logic from Part 2.
 */
export async function detectVehicleOperationalState(
  vehicleId: string,
  organizationId: string,
  options?: { now?: Date; config?: MonitoringConfig },
): Promise<VehicleOperationalStateResult> {
  const now = options?.now ?? new Date();
  const config =
    options?.config ?? (await getMonitoringConfig(organizationId));

  // Load vehicle with tracking state, devices, and active trip
  const vehicle = await prisma.vehicle.findUnique({
    where: { id: vehicleId },
    select: {
      id: true,
      registrationNumber: true,
      status: true,
      createdAt: true,
      trackingState: {
        include: {
          activeGpsDevice: true,
        },
      },
      gpsDevices: {
        select: {
          id: true,
          deviceIdentifier: true,
          status: true,
          deletedAt: true,
          isPrimary: true,
          priority: true,
        },
      },
      trips: {
        select: {
          id: true,
          status: true,
          actualStart: true,
          deletedAt: true,
        },
      },
    },
  });

  if (!vehicle) {
    throw new Error(`Vehicle ${vehicleId} not found`);
  }

  const state = vehicle.trackingState;
  
  // Handle one-to-one gpsDevices relation - filter for active device
  const gpsDevice = vehicle.gpsDevices;
  const activeDevice =
    state?.activeGpsDevice ?? 
    (gpsDevice && gpsDevice.deletedAt === null && gpsDevice.status === "ACTIVE" ? gpsDevice : null);
  
  // Handle one-to-one trips relation - filter for in-progress trip
  const trip = vehicle.trips;
  const activeTrip = 
    trip && trip.status === "IN_PROGRESS" && trip.deletedAt === null ? trip : null;

  // === STEP 1: Check GPS Tracking Status ===

  const { trackingStatus, isStale } = computeVehicleTrackingStatus({
    state,
    activeDevice,
    now,
  });

  // UNTRACKED: No GPS device registered or no position ever recorded
  if (trackingStatus === "UNTRACKED") {
    return {
      vehicleId: vehicle.id,
      registrationNumber: vehicle.registrationNumber,
      state: "UNKNOWN",
      confidence: "HIGH",
      trackingStatus,
      movementStatus: state?.movementStatus ?? "UNKNOWN",
      hasIgnition: false,
      ignitionStatus: null,
      lastSpeed: null,
      lastPosition: null,
      lastUpdate: null,
      staleForSeconds: null,
      activeTripId: null,
      activeTripStatus: null,
      currentStateSince: null,
      idleDurationMinutes: null,
      stationaryDurationMinutes: null,
      offlineDurationMinutes: null,
      reason: "No GPS device registered or no tracking history",
      computedAt: now,
    };
  }

  // DISCONNECTED or STALE: GPS offline
  if (trackingStatus === "DISCONNECTED" || trackingStatus === "STALE") {
    const lastUpdate = state?.lastReceivedAt ?? state?.lastRecordedAt;
    const offlineDurationMinutes = lastUpdate
      ? Math.floor((now.getTime() - lastUpdate.getTime()) / 60_000)
      : null;

    // If trip is IN_PROGRESS, infer ACTIVE despite offline GPS
    if (activeTrip && activeTrip.status === "IN_PROGRESS") {
      return {
        vehicleId: vehicle.id,
        registrationNumber: vehicle.registrationNumber,
        state: "ACTIVE",
        confidence: "LOW",
        trackingStatus,
        movementStatus: "UNKNOWN",
        hasIgnition: false,
        ignitionStatus: null,
        lastSpeed: null,
        lastPosition:
          state?.latitude && state?.longitude
            ? {
                lat: toNum(state.latitude)!,
                lon: toNum(state.longitude)!,
              }
            : null,
        lastUpdate,
        staleForSeconds: offlineDurationMinutes ? offlineDurationMinutes * 60 : null,
        activeTripId: activeTrip.id,
        activeTripStatus: activeTrip.status,
        currentStateSince: activeTrip.actualStart ?? lastUpdate,
        idleDurationMinutes: null,
        stationaryDurationMinutes: null,
        offlineDurationMinutes,
        reason: "Trip in progress, GPS offline (inferred from trip context)",
        computedAt: now,
      };
    }

    // No active trip + offline >= inactive threshold → INACTIVE (inferred)
    if (
      offlineDurationMinutes &&
      offlineDurationMinutes >= config.inactiveThresholdHours * 60
    ) {
      return {
        vehicleId: vehicle.id,
        registrationNumber: vehicle.registrationNumber,
        state: "INACTIVE",
        confidence: "LOW",
        trackingStatus,
        movementStatus: "UNKNOWN",
        hasIgnition: false,
        ignitionStatus: null,
        lastSpeed: null,
        lastPosition:
          state?.latitude && state?.longitude
            ? {
                lat: toNum(state.latitude)!,
                lon: toNum(state.longitude)!,
              }
            : null,
        lastUpdate,
        staleForSeconds: offlineDurationMinutes * 60,
        activeTripId: null,
        activeTripStatus: null,
        currentStateSince: lastUpdate,
        idleDurationMinutes: null,
        stationaryDurationMinutes: null,
        offlineDurationMinutes,
        reason: `GPS offline > ${config.inactiveThresholdHours}h, no active trip (inferred)`,
        computedAt: now,
      };
    }

    // Default: OFFLINE
    return {
      vehicleId: vehicle.id,
      registrationNumber: vehicle.registrationNumber,
      state: "OFFLINE",
      confidence: "HIGH",
      trackingStatus,
      movementStatus: state?.movementStatus ?? "UNKNOWN",
      hasIgnition: state?.ignitionStatus !== null,
      ignitionStatus: state?.ignitionStatus ?? null,
      lastSpeed: toNum(state?.speed),
      lastPosition:
        state?.latitude && state?.longitude
          ? {
              lat: toNum(state.latitude)!,
              lon: toNum(state.longitude)!,
            }
          : null,
      lastUpdate,
      staleForSeconds: offlineDurationMinutes ? offlineDurationMinutes * 60 : null,
      activeTripId: activeTrip?.id ?? null,
      activeTripStatus: activeTrip?.status ?? null,
      currentStateSince: lastUpdate,
      idleDurationMinutes: null,
      stationaryDurationMinutes: null,
      offlineDurationMinutes,
      reason:
        trackingStatus === "STALE"
          ? "GPS data stale"
          : "GPS device disconnected",
      computedAt: now,
    };
  }

  // === STEP 2: GPS is LIVE - Evaluate Movement Status ===

  const movementStatus = state?.movementStatus ?? "UNKNOWN";
  const ignitionStatus = state?.ignitionStatus ?? null;
  const speedKmh = toNum(state?.speed);
  const lastRecordedAt = state?.lastRecordedAt ?? null;
  const lastPosition =
    state?.latitude && state?.longitude
      ? { lat: toNum(state.latitude)!, lon: toNum(state.longitude)! }
      : null;

  // MOVING: Vehicle is actively moving
  if (movementStatus === "MOVING") {
    return {
      vehicleId: vehicle.id,
      registrationNumber: vehicle.registrationNumber,
      state: "ACTIVE",
      confidence: "HIGH",
      trackingStatus,
      movementStatus,
      hasIgnition: ignitionStatus !== null,
      ignitionStatus,
      lastSpeed: speedKmh,
      lastPosition,
      lastUpdate: lastRecordedAt,
      staleForSeconds: null,
      activeTripId: activeTrip?.id ?? null,
      activeTripStatus: activeTrip?.status ?? null,
      currentStateSince: lastRecordedAt,
      idleDurationMinutes: null,
      stationaryDurationMinutes: null,
      offlineDurationMinutes: null,
      reason: "Vehicle is moving",
      computedAt: now,
    };
  }

  // STATIONARY: Evaluate ignition and duration
  if (movementStatus === "STATIONARY") {
    const stationaryDuration = lastRecordedAt
      ? Math.floor((now.getTime() - lastRecordedAt.getTime()) / 60_000)
      : 0;

    // Ignition ON → IDLE
    if (ignitionStatus === true) {
      const idleDuration = stationaryDuration;

      // Prolonged idle without trip → might be inactive
      if (
        idleDuration >= config.maxIdleDurationBeforeInactiveHours * 60 &&
        !activeTrip
      ) {
        return {
          vehicleId: vehicle.id,
          registrationNumber: vehicle.registrationNumber,
          state: "INACTIVE",
          confidence: "MEDIUM",
          trackingStatus,
          movementStatus,
          hasIgnition: true,
          ignitionStatus: true,
          lastSpeed: speedKmh,
          lastPosition,
          lastUpdate: lastRecordedAt,
          staleForSeconds: null,
          activeTripId: null,
          activeTripStatus: null,
          currentStateSince: lastRecordedAt,
          idleDurationMinutes: idleDuration,
          stationaryDurationMinutes: stationaryDuration,
          offlineDurationMinutes: null,
          reason: `Idle > ${config.maxIdleDurationBeforeInactiveHours}h without trip`,
          computedAt: now,
        };
      }

      return {
        vehicleId: vehicle.id,
        registrationNumber: vehicle.registrationNumber,
        state: "IDLE",
        confidence: "HIGH",
        trackingStatus,
        movementStatus,
        hasIgnition: true,
        ignitionStatus: true,
        lastSpeed: speedKmh,
        lastPosition,
        lastUpdate: lastRecordedAt,
        staleForSeconds: null,
        activeTripId: activeTrip?.id ?? null,
        activeTripStatus: activeTrip?.status ?? null,
        currentStateSince: lastRecordedAt,
        idleDurationMinutes: idleDuration,
        stationaryDurationMinutes: stationaryDuration,
        offlineDurationMinutes: null,
        reason: "Stationary with ignition ON",
        computedAt: now,
      };
    }

    // Ignition OFF or unknown + stationary >= inactive threshold
    if (stationaryDuration >= config.inactiveThresholdHours * 60) {
      return {
        vehicleId: vehicle.id,
        registrationNumber: vehicle.registrationNumber,
        state: "INACTIVE",
        confidence: ignitionStatus === false ? "HIGH" : "MEDIUM",
        trackingStatus,
        movementStatus,
        hasIgnition: ignitionStatus !== null,
        ignitionStatus,
        lastSpeed: speedKmh,
        lastPosition,
        lastUpdate: lastRecordedAt,
        staleForSeconds: null,
        activeTripId: null,
        activeTripStatus: null,
        currentStateSince: lastRecordedAt,
        idleDurationMinutes: null,
        stationaryDurationMinutes: stationaryDuration,
        offlineDurationMinutes: null,
        reason: `Stationary > ${config.inactiveThresholdHours}h, ignition ${ignitionStatus === false ? "off" : "unknown"}`,
        computedAt: now,
      };
    }

    // Ignition unknown + recent movement (within continuity window)
    if (
      ignitionStatus === null &&
      stationaryDuration < config.maxIdleBeforeStopMinutes
    ) {
      // Check if recently active (simplified - in production, check state history)
      const wasRecentlyActive =
        activeTrip &&
        activeTrip.actualStart &&
        now.getTime() - activeTrip.actualStart.getTime() <
          config.idleContinuityWindowMinutes * 60_000;

      if (wasRecentlyActive) {
        return {
          vehicleId: vehicle.id,
          registrationNumber: vehicle.registrationNumber,
          state: "IDLE",
          confidence: "LOW",
          trackingStatus,
          movementStatus,
          hasIgnition: false,
          ignitionStatus: null,
          lastSpeed: speedKmh,
          lastPosition,
          lastUpdate: lastRecordedAt,
          staleForSeconds: null,
          activeTripId: activeTrip.id,
          activeTripStatus: activeTrip.status,
          currentStateSince: lastRecordedAt,
          idleDurationMinutes: stationaryDuration,
          stationaryDurationMinutes: stationaryDuration,
          offlineDurationMinutes: null,
          reason: `Stationary < ${config.maxIdleBeforeStopMinutes}min after movement, ignition unknown`,
          computedAt: now,
        };
      }
    }

    // Default stationary with ignition off → INACTIVE
    return {
      vehicleId: vehicle.id,
      registrationNumber: vehicle.registrationNumber,
      state: "INACTIVE",
      confidence: ignitionStatus === false ? "HIGH" : "MEDIUM",
      trackingStatus,
      movementStatus,
      hasIgnition: ignitionStatus !== null,
      ignitionStatus,
      lastSpeed: speedKmh,
      lastPosition,
      lastUpdate: lastRecordedAt,
      staleForSeconds: null,
      activeTripId: null,
      activeTripStatus: null,
      currentStateSince: lastRecordedAt,
      idleDurationMinutes: null,
      stationaryDurationMinutes: stationaryDuration,
      offlineDurationMinutes: null,
      reason: "Stationary with ignition off or unknown",
      computedAt: now,
    };
  }

  // UNKNOWN movement status
  return {
    vehicleId: vehicle.id,
    registrationNumber: vehicle.registrationNumber,
    state: "UNKNOWN",
    confidence: "MEDIUM",
    trackingStatus,
    movementStatus: "UNKNOWN",
    hasIgnition: ignitionStatus !== null,
    ignitionStatus,
    lastSpeed: speedKmh,
    lastPosition,
    lastUpdate: lastRecordedAt,
    staleForSeconds: null,
    activeTripId: activeTrip?.id ?? null,
    activeTripStatus: activeTrip?.status ?? null,
    currentStateSince: lastRecordedAt,
    idleDurationMinutes: null,
    stationaryDurationMinutes: null,
    offlineDurationMinutes: null,
    reason: "Movement status uncertain",
    computedAt: now,
  };
}

/**
 * Batch detection for multiple vehicles in an organization
 */
export async function detectFleetOperationalStates(
  organizationId: string,
  options?: {
    vehicleIds?: string[];
    now?: Date;
  },
): Promise<VehicleOperationalStateResult[]> {
  const config = await getMonitoringConfig(organizationId);
  const now = options?.now ?? new Date();

  const vehicles = await prisma.vehicle.findMany({
    where: {
      organizationId,
      deletedAt: null,
      ...(options?.vehicleIds ? { id: { in: options.vehicleIds } } : {}),
    },
    select: { id: true },
  });

  const results: VehicleOperationalStateResult[] = [];

  for (const vehicle of vehicles) {
    try {
      const state = await detectVehicleOperationalState(
        vehicle.id,
        organizationId,
        { now, config },
      );
      results.push(state);
    } catch (err) {
      console.error(
        `Failed to detect state for vehicle ${vehicle.id}:`,
        err,
      );
    }
  }

  return results;
}
