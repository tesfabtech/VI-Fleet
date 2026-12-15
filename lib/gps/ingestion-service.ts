import "server-only";

import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import {
  evaluateGeofencesForAcceptedFixes,
  type GeofenceFixInput,
} from "@/lib/geofences/evaluation-service";
import { lockVehicleRows } from "@/lib/trips/scheduling-service";
import {
  evaluateSourceAuthorityInTx,
  lockOrInitVehicleTrackingStateInTx,
} from "./failover-service";
import { publishVehicleTrackingUpdate } from "./realtime-hub";
import type {
  IngestBatchResult,
  PingItemOutcome,
  ResolvedGPSIngestionContext,
  ValidatedGPSPing,
} from "./types";
import {
  detectMovementStatus,
  GPS_CONFIG,
  validateRawPingInput,
  type RawPingValidationOptions,
} from "./validation";

async function resolveTripIdForPingInTx(
  tx: Prisma.TransactionClient,
  params: {
    organizationId: string;
    vehicleId: string;
    sourceType: ResolvedGPSIngestionContext["sourceType"];
    expectedTripId: string | null;
    recordedAt: Date;
  },
): Promise<{ tripId: string | null; smartphoneTripEnded: boolean }> {
  if (params.sourceType === "SMARTPHONE") {
    if (!params.expectedTripId) {
      return { tripId: null, smartphoneTripEnded: true };
    }
    const trip = await tx.trip.findFirst({
      where: {
        id: params.expectedTripId,
        organizationId: params.organizationId,
        vehicleId: params.vehicleId,
        deletedAt: null,
      },
      select: { id: true, status: true },
    });
    if (!trip || trip.status !== "IN_PROGRESS") {
      return { tripId: null, smartphoneTripEnded: true };
    }
    return { tripId: trip.id, smartphoneTripEnded: false };
  }

  // Persistent vehicle-level sources (HARDWARE, OEM, SIMULATOR):
  // 1. Check active IN_PROGRESS trip on this vehicle
  const activeTrip = await tx.trip.findFirst({
    where: {
      organizationId: params.organizationId,
      vehicleId: params.vehicleId,
      status: "IN_PROGRESS",
      deletedAt: null,
    },
    orderBy: { actualStart: "desc" },
    select: {
      id: true,
      actualStart: true,
      scheduledStart: true,
    },
  });

  if (activeTrip) {
    const startRef = activeTrip.actualStart ?? activeTrip.scheduledStart;
    // Allow 60s clock jitter before trip actualStart
    if (params.recordedAt.getTime() >= startRef.getTime() - 60_000) {
      return { tripId: activeTrip.id, smartphoneTripEnded: false };
    }
  }

  // 2. For delayed/out-of-order historical pings, match only if recordedAt falls
  // cleanly within a recorded actual trip execution window for this vehicle.
  const matchingHistoricalTrip = await tx.trip.findFirst({
    where: {
      organizationId: params.organizationId,
      vehicleId: params.vehicleId,
      deletedAt: null,
      actualStart: { lte: params.recordedAt },
      OR: [
        { actualEnd: { gte: params.recordedAt } },
        { status: "IN_PROGRESS", actualEnd: null },
      ],
    },
    orderBy: { actualStart: "desc" },
    select: { id: true },
  });

  return {
    tripId: matchingHistoricalTrip?.id ?? null,
    smartphoneTripEnded: false,
  };
}

/**
 * Unified GPS processing pipeline shared across ALL source adapters
 * (HARDWARE, OEM, SIMULATOR, and SMARTPHONE).
 */
export async function processNormalizedGpsBatch(
  context: ResolvedGPSIngestionContext,
  rawPings: unknown[],
  options?: RawPingValidationOptions,
): Promise<IngestBatchResult> {
  const now = options?.now ?? context.receivedAt;
  const outcomes: PingItemOutcome[] = new Array(rawPings.length);
  const validItems: Array<{ index: number; ping: ValidatedGPSPing }> = [];

  for (let i = 0; i < rawPings.length; i++) {
    const res = validateRawPingInput(
      rawPings[i],
      { sourceId: context.sourceId, sourceType: context.sourceType },
      { ...options, now },
    );
    if (!res.ok) {
      outcomes[i] = {
        index: i,
        status: "rejected",
        reason: res.reason,
      };
    } else {
      validItems.push({ index: i, ping: res.ping });
    }
  }

  // Process valid items chronologically so movement detection and state updates behave consistently
  validItems.sort(
    (a, b) => a.ping.recordedAt.getTime() - b.ping.recordedAt.getTime(),
  );

  let accepted = 0;
  let deduplicated = 0;
  let outOfOrder = 0;
  let rejected = outcomes.filter((o) => o?.status === "rejected").length;
  let stateMutated = false;
  const geofenceCandidateFixes: GeofenceFixInput[] = [];

  if (validItems.length > 0) {
    await prisma.$transaction(async (tx) => {
      // Deterministic lock order: vehicles -> vehicle_tracking_states
      await lockVehicleRows(tx, context.organizationId, [context.vehicleId]);
      let trackingState = await lockOrInitVehicleTrackingStateInTx(
        tx,
        context.organizationId,
        context.vehicleId,
      );

      let deviceRecord = context.gpsDeviceId
        ? await tx.gPSDevice.findFirst({
            where: {
              id: context.gpsDeviceId,
              organizationId: context.organizationId,
              deletedAt: null,
            },
          })
        : null;

      let prevCoords: {
        latitude: number;
        longitude: number;
        recordedAt: Date;
        movementStatus: typeof trackingState.movementStatus;
      } | null =
        deviceRecord?.lastLatitude !== null &&
        deviceRecord?.lastLatitude !== undefined &&
        deviceRecord?.lastLongitude !== null &&
        deviceRecord?.lastLongitude !== undefined &&
        deviceRecord?.lastLocationAt
          ? {
              latitude: Number(deviceRecord.lastLatitude),
              longitude: Number(deviceRecord.lastLongitude),
              recordedAt: deviceRecord.lastLocationAt,
              movementStatus: trackingState.movementStatus,
            }
          : trackingState.latitude !== null &&
              trackingState.longitude !== null &&
              trackingState.lastRecordedAt
            ? {
                latitude: Number(trackingState.latitude),
                longitude: Number(trackingState.longitude),
                recordedAt: trackingState.lastRecordedAt,
                movementStatus: trackingState.movementStatus,
              }
            : null;

      for (const item of validItems) {
        const { index, ping } = item;

        const { tripId, smartphoneTripEnded } = await resolveTripIdForPingInTx(
          tx,
          {
            organizationId: context.organizationId,
            vehicleId: context.vehicleId,
            sourceType: context.sourceType,
            expectedTripId: context.expectedTripId,
            recordedAt: ping.recordedAt,
          },
        );

        if (smartphoneTripEnded) {
          outcomes[index] = {
            index,
            status: "rejected",
            reason: "Trip is no longer IN_PROGRESS.",
          };
          rejected++;
          continue;
        }

        const movement = detectMovementStatus({
          latitude: ping.latitude,
          longitude: ping.longitude,
          recordedAt: ping.recordedAt,
          speedKmh: ping.speedKmh ?? null,
          accuracyM: ping.accuracyM ?? null,
          ignitionStatus: ping.ignitionStatus ?? null,
          previous: prevCoords,
        });

        // Concurrency-safe duplicate-tolerant insert across all partial unique indexes
        const insertedRows = await tx.$queryRaw<{ id: bigint }[]>`
          INSERT INTO "gps_locations" (
            "organization_id",
            "vehicle_id",
            "gps_device_id",
            "tracking_session_id",
            "trip_id",
            "source_type",
            "latitude",
            "longitude",
            "altitude",
            "accuracy",
            "speed",
            "heading",
            "odometer",
            "ignition_status",
            "is_moving",
            "idempotency_key",
            "recorded_at",
            "received_at"
          )
          VALUES (
            ${context.organizationId}::uuid,
            ${context.vehicleId}::uuid,
            ${context.gpsDeviceId}::uuid,
            ${context.trackingSessionId}::uuid,
            ${tripId}::uuid,
            ${context.sourceType}::"GPSSourceType",
            ${new Prisma.Decimal(ping.latitude.toFixed(7))},
            ${new Prisma.Decimal(ping.longitude.toFixed(7))},
            ${ping.altitudeM !== null && ping.altitudeM !== undefined ? new Prisma.Decimal(ping.altitudeM.toFixed(2)) : null},
            ${ping.accuracyM !== null && ping.accuracyM !== undefined ? new Prisma.Decimal(ping.accuracyM.toFixed(2)) : null},
            ${ping.speedKmh !== null && ping.speedKmh !== undefined ? new Prisma.Decimal(ping.speedKmh.toFixed(2)) : null},
            ${ping.headingDeg !== null && ping.headingDeg !== undefined ? new Prisma.Decimal(ping.headingDeg.toFixed(2)) : null},
            ${ping.odometerKm !== null && ping.odometerKm !== undefined ? new Prisma.Decimal(ping.odometerKm.toFixed(2)) : null},
            ${ping.ignitionStatus ?? null},
            ${movement.isMoving},
            ${ping.externalEventId ?? null},
            ${ping.recordedAt},
            ${now}
          )
          ON CONFLICT DO NOTHING
          RETURNING "id"
        `;

        if (insertedRows.length === 0) {
          outcomes[index] = {
            index,
            status: "deduplicated",
          };
          deduplicated++;
          continue;
        }

        const locationId = insertedRows[0].id.toString();
        accepted++;

        const isNewerForDevice =
          !deviceRecord?.lastLocationAt ||
          ping.recordedAt.getTime() >= deviceRecord.lastLocationAt.getTime();

        if (deviceRecord) {
          deviceRecord = await tx.gPSDevice.update({
            where: { id: deviceRecord.id },
            data: {
              lastSeenAt: now,
              connectionStatus: "ONLINE",
              lastDisconnectedAt: null,
              ...(isNewerForDevice
                ? {
                    lastLocationAt: ping.recordedAt,
                    lastLatitude: new Prisma.Decimal(ping.latitude.toFixed(7)),
                    lastLongitude: new Prisma.Decimal(ping.longitude.toFixed(7)),
                  }
                : {}),
            },
          });
          stateMutated = true;
        } else if (context.trackingSessionId) {
          await tx.smartphoneTrackingSession.update({
            where: { id: context.trackingSessionId },
            data: {
              lastPingAt: now,
              status: "ACTIVE",
            },
          });
        }

        if (isNewerForDevice) {
          prevCoords = {
            latitude: ping.latitude,
            longitude: ping.longitude,
            recordedAt: ping.recordedAt,
            movementStatus: movement.movementStatus,
          };
        }

        const isOutOfOrderForOfficial =
          trackingState.lastRecordedAt !== null &&
          ping.recordedAt.getTime() < trackingState.lastRecordedAt.getTime();

        if (isOutOfOrderForOfficial) {
          outOfOrder++;
        }

        const authority = await evaluateSourceAuthorityInTx(tx, {
          organizationId: context.organizationId,
          vehicleId: context.vehicleId,
          state: trackingState,
          incomingSourceType: context.sourceType,
          incomingGpsDeviceId: context.gpsDeviceId,
          incomingRecordedAt: ping.recordedAt,
          now,
        });

        let officialUpdated = false;
        const shouldUpdateAuthorityMeta =
          authority.nextActiveGpsDeviceId !== trackingState.activeGpsDeviceId ||
          authority.nextIsFallbackActive !== trackingState.isFallbackActive ||
          authority.nextPrimaryRecoveredPending !==
            trackingState.primaryRecoveredPending;

        const isNewerOrEqualOfficial =
          trackingState.lastRecordedAt === null ||
          ping.recordedAt.getTime() >= trackingState.lastRecordedAt.getTime();

        const isLowAccuracyForOfficial =
          ping.accuracyM !== null &&
          ping.accuracyM !== undefined &&
          ping.accuracyM > GPS_CONFIG.MAX_CREDIBLE_ACCURACY_METERS &&
          trackingState.latitude !== null;

        const hasCredibleAccuracyForGeofence =
          ping.accuracyM === null ||
          ping.accuracyM === undefined ||
          ping.accuracyM <= GPS_CONFIG.MAX_CREDIBLE_ACCURACY_METERS;

        if (authority.authorizedToControlOfficialState && hasCredibleAccuracyForGeofence) {
          geofenceCandidateFixes.push({
            gpsLocationId: BigInt(locationId),
            latitude: ping.latitude,
            longitude: ping.longitude,
            accuracyM: ping.accuracyM ?? null,
            recordedAt: ping.recordedAt,
          });
        }

        if (
          authority.authorizedToControlOfficialState &&
          isNewerOrEqualOfficial &&
          !isLowAccuracyForOfficial
        ) {
          trackingState = await tx.vehicleTrackingState.update({
            where: { id: trackingState.id },
            data: {
              activeSourceType: authority.nextActiveSourceType,
              activeGpsDeviceId: authority.nextActiveGpsDeviceId,
              isFallbackActive: authority.nextIsFallbackActive,
              primaryRecoveredPending: authority.nextPrimaryRecoveredPending,
              trackingStatus: "LIVE",
              movementStatus: movement.movementStatus,
              latitude: new Prisma.Decimal(ping.latitude.toFixed(7)),
              longitude: new Prisma.Decimal(ping.longitude.toFixed(7)),
              speed:
                ping.speedKmh !== null && ping.speedKmh !== undefined
                  ? new Prisma.Decimal(ping.speedKmh.toFixed(2))
                  : null,
              heading:
                ping.headingDeg !== null && ping.headingDeg !== undefined
                  ? new Prisma.Decimal(ping.headingDeg.toFixed(2))
                  : null,
              altitude:
                ping.altitudeM !== null && ping.altitudeM !== undefined
                  ? new Prisma.Decimal(ping.altitudeM.toFixed(2))
                  : null,
              accuracy:
                ping.accuracyM !== null && ping.accuracyM !== undefined
                  ? new Prisma.Decimal(ping.accuracyM.toFixed(2))
                  : null,
              ignitionStatus: ping.ignitionStatus ?? null,
              lastRecordedAt: ping.recordedAt,
              lastReceivedAt: now,
              activeTripId: tripId,
            },
          });
          officialUpdated = true;
          stateMutated = true;
        } else if (shouldUpdateAuthorityMeta) {
          trackingState = await tx.vehicleTrackingState.update({
            where: { id: trackingState.id },
            data: {
              activeSourceType: authority.nextActiveSourceType,
              activeGpsDeviceId: authority.nextActiveGpsDeviceId,
              isFallbackActive: authority.nextIsFallbackActive,
              primaryRecoveredPending: authority.nextPrimaryRecoveredPending,
              activeTripId: tripId ?? trackingState.activeTripId,
            },
          });
          stateMutated = true;
        }

        outcomes[index] = {
          index,
          status: "accepted",
          locationId,
          outOfOrder: isOutOfOrderForOfficial,
          tripId,
          officialStateUpdated: officialUpdated,
        };
      }
    });
  }

  if (geofenceCandidateFixes.length > 0) {
    try {
      await evaluateGeofencesForAcceptedFixes(
        context.organizationId,
        context.vehicleId,
        geofenceCandidateFixes,
      );
    } catch (err) {
      // Never roll back persisted GPSLocation or VehicleTrackingState on geofence failure
      console.error("Geofence evaluation error (GPS fix preserved):", err);
    }
  }

  if (stateMutated) {
    await publishVehicleTrackingUpdate({
      organizationId: context.organizationId,
      vehicleId: context.vehicleId,
      updatedAt: new Date().toISOString(),
    });
  }

  return {
    total: rawPings.length,
    accepted,
    deduplicated,
    outOfOrder,
    rejected,
    results: outcomes,
  };
}
