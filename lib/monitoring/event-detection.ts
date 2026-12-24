import "server-only";

import { randomUUID } from "node:crypto";
import { Prisma, type VehicleEventType, VehicleEventSeverity } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { MONITORING_DEFAULTS } from "./constants";
import { getMonitoringConfig } from "./config-service";
import { detectVehicleOperationalState } from "./state-detection";
import type {
  ActiveEventSummary,
  CreateVehicleEventInput,
  EventDetectionResult,
} from "./types";

/**
 * Computes event severity based on event type.
 * Can be overridden via input parameter.
 */
function computeEventSeverity(eventType: VehicleEventType): VehicleEventSeverity {
  switch (eventType) {
    case 'GPS_OFFLINE_ALERT':
      return VehicleEventSeverity.HIGH;
    case 'SPEED_THRESHOLD_VIOLATION':
      return VehicleEventSeverity.CRITICAL;
    case 'PROLONGED_IDLE':
      return VehicleEventSeverity.MEDIUM;
    case 'UNUSUAL_STOP':
      return VehicleEventSeverity.MEDIUM;
    case 'EXTENDED_INACTIVITY':
      return VehicleEventSeverity.LOW;
    default:
      return VehicleEventSeverity.LOW;
  }
}

/**
 * Checks for an active event of the same type for a vehicle.
 * Used for deduplication - ensures only one active event per vehicle per type.
 */
async function getActiveEvent(
  tx: Prisma.TransactionClient,
  organizationId: string,
  vehicleId: string,
  eventType: VehicleEventType,
): Promise<ActiveEventSummary | null> {
  const event = await tx.vehicleEvent.findFirst({
    where: {
      organizationId,
      vehicleId,
      eventType,
      status: "ACTIVE",
    },
    orderBy: { startedAt: "desc" },
    select: {
      id: true,
      eventType: true,
      vehicleId: true,
      status: true,
      startedAt: true,
      detectedAt: true,
    },
  });

  return event;
}

/**
 * Creates a new vehicle event with concurrent-safe deduplication.
 * Returns existing active event if one exists, otherwise creates new.
 */
export async function createVehicleEvent(
  input: CreateVehicleEventInput,
): Promise<{ id: string; created: boolean }> {
  return prisma.$transaction(async (tx) => {
    // Check for existing active event
    const existing = await getActiveEvent(
      tx,
      input.organizationId,
      input.vehicleId,
      input.eventType,
    );

    if (existing) {
      // Update duration if provided
      if (input.durationMinutes !== undefined) {
        await tx.vehicleEvent.update({
          where: { id: existing.id },
          data: {
            durationMinutes: input.durationMinutes,
            maxIdleMinutes: input.maxIdleMinutes,
            maxSpeedKmh: input.maxSpeedKmh
              ? new Prisma.Decimal(input.maxSpeedKmh.toFixed(2))
              : undefined,
            evidenceSummary: input.evidenceSummary,
            metadata: input.metadata as Prisma.InputJsonValue,
            updatedAt: new Date(),
          },
        });
      }

      return { id: existing.id, created: false };
    }

    // Create new event
    const event = await tx.vehicleEvent.create({
      data: {
        id: randomUUID(),
        organizationId: input.organizationId,
        vehicleId: input.vehicleId,
        eventType: input.eventType,
        severity: input.severity ?? computeEventSeverity(input.eventType),
        status: "ACTIVE",
        startedAt: input.startedAt,
        detectedAt: input.detectedAt ?? new Date(),
        startLatitude: input.startLatitude
          ? new Prisma.Decimal(input.startLatitude.toFixed(7))
          : null,
        startLongitude: input.startLongitude
          ? new Prisma.Decimal(input.startLongitude.toFixed(7))
          : null,
        durationMinutes: input.durationMinutes ?? null,
        maxIdleMinutes: input.maxIdleMinutes ?? null,
        maxSpeedKmh: input.maxSpeedKmh
          ? new Prisma.Decimal(input.maxSpeedKmh.toFixed(2))
          : null,
        thresholdUsed: (input.thresholdUsed ?? null) as Prisma.InputJsonValue,
        tripId: input.tripId ?? null,
        gpsDeviceId: input.gpsDeviceId ?? null,
        sourceType: input.sourceType ?? null,
        evidenceSummary: input.evidenceSummary,
        metadata: (input.metadata ?? null) as Prisma.InputJsonValue,
        alertId: input.alertId ?? null,
      },
      select: { id: true },
    });

    return { id: event.id, created: true };
  });
}

/**
 * Resolves an active vehicle event (marks as RESOLVED with end timestamp).
 */
export async function resolveVehicleEvent(
  eventId: string,
  endedAt?: Date,
): Promise<void> {
  const now = endedAt ?? new Date();

  await prisma.vehicleEvent.update({
    where: { id: eventId },
    data: {
      status: "RESOLVED",
      endedAt: now,
      updatedAt: now,
    },
  });
}

/**
 * Resolves all active events of a specific type for a vehicle.
 * Used when condition ends (e.g., vehicle starts moving, idle ends).
 */
async function resolveActiveEventsOfType(
  tx: Prisma.TransactionClient,
  organizationId: string,
  vehicleId: string,
  eventType: VehicleEventType,
  endedAt: Date,
): Promise<number> {
  // Find events that should be resolved (active + older than cooldown)
  const cooldownThreshold = new Date(
    endedAt.getTime() - MONITORING_DEFAULTS.EVENT_RESOLUTION_COOLDOWN_SECONDS * 1000,
  );

  const result = await tx.vehicleEvent.updateMany({
    where: {
      organizationId,
      vehicleId,
      eventType,
      status: "ACTIVE",
      startedAt: { lt: cooldownThreshold },
    },
    data: {
      status: "RESOLVED",
      endedAt,
      updatedAt: endedAt,
    },
  });

  return result.count;
}

/**
 * Detects prolonged idle events for a vehicle.
 */
async function detectProlongedIdle(
  tx: Prisma.TransactionClient,
  vehicleId: string,
  organizationId: string,
  now: Date,
): Promise<{ created: boolean; resolved: boolean }> {
  const config = await getMonitoringConfig(organizationId);
  const state = await detectVehicleOperationalState(vehicleId, organizationId, {
    now,
    config,
  });

  // If IDLE and duration exceeds threshold, create event
  if (
    state.state === "IDLE" &&
    state.idleDurationMinutes !== null &&
    state.idleDurationMinutes >= config.prolongedIdleThresholdMinutes
  ) {
    const idleStartedAt = new Date(
      now.getTime() - state.idleDurationMinutes * 60_000,
    );

    const result = await createVehicleEvent({
      organizationId,
      vehicleId,
      eventType: "PROLONGED_IDLE",
      startedAt: idleStartedAt,
      detectedAt: now,
      startLatitude: state.lastPosition?.lat ?? null,
      startLongitude: state.lastPosition?.lon ?? null,
      durationMinutes: state.idleDurationMinutes,
      maxIdleMinutes: state.idleDurationMinutes,
      thresholdUsed: {
        prolongedIdleThresholdMinutes: config.prolongedIdleThresholdMinutes,
      },
      tripId: state.activeTripId,
      sourceType: state.trackingStatus === "LIVE" ? "HARDWARE" : null,
      evidenceSummary: `Vehicle idle with ignition ON for ${state.idleDurationMinutes} minutes`,
      metadata: {
        ignitionStatus: state.ignitionStatus,
        confidence: state.confidence,
      },
    });

    return { created: result.created, resolved: false };
  }

  // If NOT idle, resolve active prolonged idle events
  if (state.state !== "IDLE") {
    const resolved = await resolveActiveEventsOfType(
      tx,
      organizationId,
      vehicleId,
      "PROLONGED_IDLE",
      now,
    );

    return { created: false, resolved: resolved > 0 };
  }

  return { created: false, resolved: false };
}

/**
 * Detects extended inactivity events for a vehicle.
 */
async function detectExtendedInactivity(
  tx: Prisma.TransactionClient,
  vehicleId: string,
  organizationId: string,
  now: Date,
): Promise<{ created: boolean; resolved: boolean }> {
  const config = await getMonitoringConfig(organizationId);
  const state = await detectVehicleOperationalState(vehicleId, organizationId, {
    now,
    config,
  });

  const vehicle = await tx.vehicle.findUnique({
    where: { id: vehicleId },
    select: { status: true, deletedAt: true },
  });

  if (!vehicle || vehicle.deletedAt) {
    return { created: false, resolved: false };
  }

  // If INACTIVE and duration exceeds threshold, create event
  if (
    state.state === "INACTIVE" &&
    state.stationaryDurationMinutes !== null &&
    state.stationaryDurationMinutes >= config.inactiveThresholdHours * 60 &&
    vehicle.status === "ACTIVE" // Not in maintenance
  ) {
    const inactiveStartedAt = new Date(
      now.getTime() - state.stationaryDurationMinutes * 60_000,
    );

    const result = await createVehicleEvent({
      organizationId,
      vehicleId,
      eventType: "EXTENDED_INACTIVITY",
      startedAt: inactiveStartedAt,
      detectedAt: now,
      startLatitude: state.lastPosition?.lat ?? null,
      startLongitude: state.lastPosition?.lon ?? null,
      durationMinutes: state.stationaryDurationMinutes,
      thresholdUsed: {
        inactiveThresholdHours: config.inactiveThresholdHours,
      },
      sourceType: state.trackingStatus === "LIVE" ? "HARDWARE" : null,
      evidenceSummary: `Vehicle inactive for ${(state.stationaryDurationMinutes / 60).toFixed(1)} hours`,
      metadata: {
        ignitionStatus: state.ignitionStatus,
        confidence: state.confidence,
        trackingStatus: state.trackingStatus,
      },
    });

    return { created: result.created, resolved: false };
  }

  // If NOT inactive, resolve active extended inactivity events
  if (state.state !== "INACTIVE") {
    const resolved = await resolveActiveEventsOfType(
      tx,
      organizationId,
      vehicleId,
      "EXTENDED_INACTIVITY",
      now,
    );

    return { created: false, resolved: resolved > 0 };
  }

  return { created: false, resolved: false };
}

/**
 * Detects GPS offline alert events for a vehicle.
 */
async function detectGpsOfflineAlert(
  tx: Prisma.TransactionClient,
  vehicleId: string,
  organizationId: string,
  now: Date,
): Promise<{ created: boolean; resolved: boolean }> {
  const config = await getMonitoringConfig(organizationId);
  const state = await detectVehicleOperationalState(vehicleId, organizationId, {
    now,
    config,
  });

  // If OFFLINE and duration exceeds threshold, create event
  if (
    state.state === "OFFLINE" &&
    state.offlineDurationMinutes !== null &&
    state.offlineDurationMinutes >= config.offlineAlertThresholdMinutes
  ) {
    const offlineStartedAt = new Date(
      now.getTime() - state.offlineDurationMinutes * 60_000,
    );

    const gpsDevice = await tx.gPSDevice.findFirst({
      where: {
        organizationId,
        vehicleId,
        deletedAt: null,
      },
      orderBy: [{ isPrimary: "desc" }, { updatedAt: "desc" }],
      select: { id: true, deviceIdentifier: true, sourceType: true },
    });

    const result = await createVehicleEvent({
      organizationId,
      vehicleId,
      eventType: "GPS_OFFLINE_ALERT",
      startedAt: offlineStartedAt,
      detectedAt: now,
      durationMinutes: state.offlineDurationMinutes,
      thresholdUsed: {
        offlineAlertThresholdMinutes: config.offlineAlertThresholdMinutes,
      },
      gpsDeviceId: gpsDevice?.id ?? null,
      sourceType: gpsDevice?.sourceType ?? null,
      evidenceSummary: `GPS device ${gpsDevice?.deviceIdentifier ?? "unknown"} offline for ${state.offlineDurationMinutes} minutes`,
      metadata: {
        trackingStatus: state.trackingStatus,
        lastUpdate: state.lastUpdate?.toISOString(),
      },
    });

    return { created: result.created, resolved: false };
  }

  // If NOT offline, resolve active GPS offline events
  if (state.state !== "OFFLINE") {
    const resolved = await resolveActiveEventsOfType(
      tx,
      organizationId,
      vehicleId,
      "GPS_OFFLINE_ALERT",
      now,
    );

    return { created: false, resolved: resolved > 0 };
  }

  return { created: false, resolved: false };
}

/**
 * Runs event detection for a single vehicle.
 * Returns counts of events created and resolved.
 */
export async function detectEventsForVehicle(
  vehicleId: string,
  organizationId: string,
  now?: Date,
): Promise<{ created: number; resolved: number; errors: number }> {
  const detectionTime = now ?? new Date();
  let created = 0;
  let resolved = 0;
  let errors = 0;

  try {
    await prisma.$transaction(async (tx) => {
      // Detect prolonged idle
      try {
        const idle = await detectProlongedIdle(
          tx,
          vehicleId,
          organizationId,
          detectionTime,
        );
        if (idle.created) created++;
        if (idle.resolved) resolved++;
      } catch (err) {
        console.error(`Prolonged idle detection failed for ${vehicleId}:`, err);
        errors++;
      }

      // Detect extended inactivity
      try {
        const inactivity = await detectExtendedInactivity(
          tx,
          vehicleId,
          organizationId,
          detectionTime,
        );
        if (inactivity.created) created++;
        if (inactivity.resolved) resolved++;
      } catch (err) {
        console.error(`Inactivity detection failed for ${vehicleId}:`, err);
        errors++;
      }

      // Detect GPS offline
      try {
        const offline = await detectGpsOfflineAlert(
          tx,
          vehicleId,
          organizationId,
          detectionTime,
        );
        if (offline.created) created++;
        if (offline.resolved) resolved++;
      } catch (err) {
        console.error(`GPS offline detection failed for ${vehicleId}:`, err);
        errors++;
      }

      // TODO: Unusual stops (requires trip context and location analysis)
      // TODO: Speed violations (requires org config + speed tracking)
    });
  } catch (err) {
    console.error(`Event detection transaction failed for ${vehicleId}:`, err);
    errors++;
  }

  return { created, resolved, errors };
}

/**
 * Runs event detection for all vehicles in an organization.
 * Processes in batches to avoid memory issues and long transactions.
 */
export async function detectEventsForOrganization(
  organizationId: string,
  options?: {
    batchSize?: number;
    maxBatches?: number;
    now?: Date;
  },
): Promise<EventDetectionResult> {
  const startTime = Date.now();
  const now = options?.now ?? new Date();
  const batchSize = Math.min(Math.max(options?.batchSize ?? 100, 10), 500);
  const maxBatches = Math.min(Math.max(options?.maxBatches ?? 50, 1), 200);

  let vehiclesProcessed = 0;
  let eventsCreated = 0;
  let eventsResolved = 0;
  let eventsUpdated = 0;
  let errors = 0;

  // Get eligible vehicles (active, with GPS history)
  const vehicles = await prisma.vehicle.findMany({
    where: {
      organizationId,
      deletedAt: null,
      trackingState: {
        isNot: null,
      },
    },
    select: { id: true },
    take: batchSize * maxBatches,
  });

  // Process in batches
  for (let i = 0; i < vehicles.length; i += batchSize) {
    const batch = vehicles.slice(i, i + batchSize);

    await Promise.all(
      batch.map(async (vehicle) => {
        try {
          const result = await detectEventsForVehicle(
            vehicle.id,
            organizationId,
            now,
          );
          vehiclesProcessed++;
          eventsCreated += result.created;
          eventsResolved += result.resolved;
          errors += result.errors;
        } catch (err) {
          console.error(`Failed to process vehicle ${vehicle.id}:`, err);
          errors++;
        }
      }),
    );

    // Break if we've hit max batches
    if (i / batchSize >= maxBatches - 1) break;
  }

  const durationMs = Date.now() - startTime;

  return {
    organizationId,
    vehiclesProcessed,
    eventsCreated,
    eventsResolved,
    eventsUpdated,
    errors,
    durationMs,
  };
}
