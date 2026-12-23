import "server-only";

import { randomUUID } from "node:crypto";
import type {
  AlertSeverity,
  GeofenceEventType,
  GeofencePositionStatus,
  GeofencePurpose,
  GeofenceRestrictionRule,
  Prisma,
} from "@prisma/client";
import { GPS_CONFIG } from "@/lib/gps/validation";
import { buildTrackLiveUrl } from "@/lib/gps/deep-link";
import { prisma } from "@/lib/prisma";
import {
  createIdempotentAlert,
  getEligibleGpsAlertRecipientUserIds,
} from "@/lib/workflow/notifications";
import {
  classifyPointInPolygon,
  detectSparseSegmentCrossing,
  interpolateCrossingTimestamp,
  validateGeofencePolygon,
  type GeoJsonPolygonGeometry,
} from "./geometry";

export interface GeofenceFixInput {
  gpsLocationId: bigint;
  latitude: number;
  longitude: number;
  accuracyM?: number | null;
  recordedAt: Date;
}

export interface GeofenceEvaluationSummary {
  evaluatedGeofences: number;
  createdEvents: number;
  createdAlerts: number;
  skippedLowAccuracy: number;
  skippedOutOfOrder: number;
}

interface LockedGeofenceRow {
  id: string;
  organization_id: string;
  name: string;
  geometry: Prisma.JsonValue;
  purpose: GeofencePurpose;
  restriction_rule: GeofenceRestrictionRule | null;
  alert_on_entry: boolean;
  alert_on_exit: boolean;
  violation_alert_enabled: boolean;
  violation_alert_severity: AlertSeverity;
}

interface LockedGeofenceStateRow {
  id: string;
  geofence_id: string;
  position_status: GeofencePositionStatus;
  last_evaluated_at: Date | null;
  last_evaluated_lat: Prisma.Decimal | null;
  last_evaluated_lng: Prisma.Decimal | null;
}

function buildGeofenceAlertContent(params: {
  geofenceName: string;
  vehicleRegistrationNumber: string;
  purpose: GeofencePurpose;
  eventType: GeofenceEventType;
  violationType: GeofenceRestrictionRule | null;
  isInferredPassThrough: boolean;
  violationAlertSeverity: AlertSeverity;
}): {
  alertType: string;
  severity: AlertSeverity;
  title: string;
  message: string;
} {
  const {
    geofenceName,
    vehicleRegistrationNumber,
    eventType,
    violationType,
    isInferredPassThrough,
    violationAlertSeverity,
  } = params;

  if (violationType === "NO_ENTRY") {
    return {
      alertType: "GEOFENCE_RESTRICTED_ENTRY_VIOLATION",
      severity: violationAlertSeverity,
      title: `Restricted zone entry: ${vehicleRegistrationNumber}`,
      message: isInferredPassThrough
        ? `Vehicle ${vehicleRegistrationNumber} crossed through restricted No-Entry zone "${geofenceName}" between GPS samples.`
        : `Vehicle ${vehicleRegistrationNumber} entered restricted No-Entry zone "${geofenceName}".`,
    };
  }

  if (violationType === "NO_EXIT") {
    return {
      alertType: "GEOFENCE_RESTRICTED_EXIT_VIOLATION",
      severity: violationAlertSeverity,
      title: `Restricted zone exit: ${vehicleRegistrationNumber}`,
      message: `Vehicle ${vehicleRegistrationNumber} exited restricted No-Exit zone "${geofenceName}".`,
    };
  }

  if (eventType === "ENTRY") {
    return {
      alertType: "GEOFENCE_ENTRY",
      severity: "INFO",
      title: `Geofence entry: ${vehicleRegistrationNumber}`,
      message: `Vehicle ${vehicleRegistrationNumber} entered operational zone "${geofenceName}".`,
    };
  }

  return {
    alertType: "GEOFENCE_EXIT",
    severity: "INFO",
    title: `Geofence exit: ${vehicleRegistrationNumber}`,
    message: `Vehicle ${vehicleRegistrationNumber} exited operational zone "${geofenceName}".`,
  };
}

/**
 * Concurrency-safe geofence evaluator for accepted, reliable, non-deduplicated GPS fixes.
 * Should be invoked AFTER the GPS ingestion transaction commits (never rolling back GPSLocation).
 */
export async function evaluateGeofencesForAcceptedFixes(
  organizationId: string,
  vehicleId: string,
  fixes: GeofenceFixInput[],
): Promise<GeofenceEvaluationSummary> {
  if (fixes.length === 0) {
    return {
      evaluatedGeofences: 0,
      createdEvents: 0,
      createdAlerts: 0,
      skippedLowAccuracy: 0,
      skippedOutOfOrder: 0,
    };
  }

  let skippedLowAccuracy = 0;
  const reliableFixes = fixes.filter((fix) => {
    if (
      fix.accuracyM !== null &&
      fix.accuracyM !== undefined &&
      fix.accuracyM > GPS_CONFIG.MAX_CREDIBLE_ACCURACY_METERS
    ) {
      skippedLowAccuracy++;
      return false;
    }
    return Number.isFinite(fix.latitude) && Number.isFinite(fix.longitude);
  });

  if (reliableFixes.length === 0) {
    return {
      evaluatedGeofences: 0,
      createdEvents: 0,
      createdAlerts: 0,
      skippedLowAccuracy,
      skippedOutOfOrder: 0,
    };
  }

  // Sort chronologically so batch fixes evaluate in strict time order
  const sortedFixes = [...reliableFixes].sort((a, b) => {
    const dt = a.recordedAt.getTime() - b.recordedAt.getTime();
    if (dt !== 0) return dt;
    return a.gpsLocationId < b.gpsLocationId
      ? -1
      : a.gpsLocationId > b.gpsLocationId
        ? 1
        : 0;
  });

  return prisma.$transaction(async (tx) => {
    const vehicle = await tx.vehicle.findFirst({
      where: {
        id: vehicleId,
        organizationId,
        deletedAt: null,
      },
      select: {
        id: true,
        registrationNumber: true,
      },
    });

    if (!vehicle) {
      return {
        evaluatedGeofences: 0,
        createdEvents: 0,
        createdAlerts: 0,
        skippedLowAccuracy,
        skippedOutOfOrder: 0,
      };
    }

    // Verify all referenced GPSLocation IDs belong to this (organizationId, vehicleId)
    const locationIds = sortedFixes.map((f) => f.gpsLocationId);
    const verifiedLocs = await tx.gPSLocation.findMany({
      where: {
        id: { in: locationIds },
        organizationId,
        vehicleId,
      },
      select: { id: true },
    });
    const verifiedLocSet = new Set(verifiedLocs.map((l) => l.id.toString()));

    // Lock active applicable geofences with FOR SHARE before locking geofence_vehicle_states
    // (matches geofences -> geofence_vehicle_states lock hierarchy without blocking parallel readers)
    const geofences = await tx.$queryRaw<LockedGeofenceRow[]>`
      SELECT
        g."id",
        g."organization_id",
        g."name",
        g."geometry",
        g."purpose",
        g."restriction_rule",
        g."alert_on_entry",
        g."alert_on_exit",
        g."violation_alert_enabled",
        g."violation_alert_severity"
      FROM "geofences" g
      WHERE g."organization_id" = ${organizationId}::uuid
        AND g."status" = 'ACTIVE'::"GeofenceStatus"
        AND g."deleted_at" IS NULL
        AND (
          g."vehicle_scope" = 'ALL_ORGANIZATION_VEHICLES'::"GeofenceVehicleScope"
          OR EXISTS (
            SELECT 1
            FROM "geofence_vehicle_assignments" a
            WHERE a."organization_id" = g."organization_id"
              AND a."geofence_id" = g."id"
              AND a."vehicle_id" = ${vehicleId}::uuid
          )
        )
      ORDER BY g."organization_id" ASC, g."id" ASC
      FOR SHARE OF g
    `;

    if (geofences.length === 0) {
      return {
        evaluatedGeofences: 0,
        createdEvents: 0,
        createdAlerts: 0,
        skippedLowAccuracy,
        skippedOutOfOrder: 0,
      };
    }

    const parsedPolygons = new Map<string, GeoJsonPolygonGeometry>();
    const validGeofences: LockedGeofenceRow[] = [];
    for (const g of geofences) {
      const check = validateGeofencePolygon(g.geometry);
      if (check.ok) {
        parsedPolygons.set(g.id, check.geometry);
        validGeofences.push(g);
      }
    }

    if (validGeofences.length === 0) {
      return {
        evaluatedGeofences: 0,
        createdEvents: 0,
        createdAlerts: 0,
        skippedLowAccuracy,
        skippedOutOfOrder: 0,
      };
    }

    const geofenceIds = validGeofences.map((g) => g.id);

    // Ensure GeofenceVehicleState rows exist idempotently in deterministic order
    for (const gId of geofenceIds) {
      await tx.$executeRaw`
        INSERT INTO "geofence_vehicle_states" (
          "id",
          "organization_id",
          "geofence_id",
          "vehicle_id",
          "position_status",
          "updated_at"
        )
        VALUES (
          ${randomUUID()}::uuid,
          ${organizationId}::uuid,
          ${gId}::uuid,
          ${vehicleId}::uuid,
          'UNKNOWN'::"GeofencePositionStatus",
          NOW()
        )
        ON CONFLICT ("organization_id", "geofence_id", "vehicle_id") DO NOTHING
      `;
    }

    // Lock state rows in deterministic (organization_id, geofence_id, vehicle_id) order
    const stateRows = await tx.$queryRaw<LockedGeofenceStateRow[]>`
      SELECT
        "id",
        "geofence_id",
        "position_status",
        "last_evaluated_at",
        "last_evaluated_lat",
        "last_evaluated_lng"
      FROM "geofence_vehicle_states"
      WHERE "organization_id" = ${organizationId}::uuid
        AND "vehicle_id" = ${vehicleId}::uuid
        AND "geofence_id" = ANY(${geofenceIds}::uuid[])
      ORDER BY "organization_id" ASC, "geofence_id" ASC, "vehicle_id" ASC
      FOR UPDATE
    `;

    const stateMap = new Map<string, LockedGeofenceStateRow>();
    for (const row of stateRows) {
      stateMap.set(row.geofence_id, row);
    }

    let recipientUserIds: string[] | null = null;
    let createdEvents = 0;
    let createdAlerts = 0;
    let skippedOutOfOrder = 0;

    for (const geofence of validGeofences) {
      const polygon = parsedPolygons.get(geofence.id);
      const lockedState = stateMap.get(geofence.id);
      if (!polygon || !lockedState) continue;

      let curStatus: GeofencePositionStatus = lockedState.position_status;
      let curEvaluatedAt: Date | null = lockedState.last_evaluated_at;
      let curLat: number | null =
        lockedState.last_evaluated_lat !== null
          ? Number(lockedState.last_evaluated_lat)
          : null;
      let curLng: number | null =
        lockedState.last_evaluated_lng !== null
          ? Number(lockedState.last_evaluated_lng)
          : null;
      let stateChanged = false;

      for (const fix of sortedFixes) {
        if (
          curEvaluatedAt !== null &&
          fix.recordedAt.getTime() <= curEvaluatedAt.getTime()
        ) {
          skippedOutOfOrder++;
          continue;
        }

        const verifiedGpsLocationId = verifiedLocSet.has(fix.gpsLocationId.toString())
          ? fix.gpsLocationId
          : null;

        const point = { lng: fix.longitude, lat: fix.latitude };
        const observedStatus = classifyPointInPolygon(point, polygon);

        let eventToEmit: {
          eventType: GeofenceEventType;
          violationType: GeofenceRestrictionRule | null;
          isInferredPassThrough: boolean;
          occurredAt: Date;
          idempotencyKey: string;
        } | null = null;

        if (curStatus === "UNKNOWN") {
          // First observation initializes baseline silently without emitting an event
          curStatus = observedStatus;
          curEvaluatedAt = fix.recordedAt;
          curLat = fix.latitude;
          curLng = fix.longitude;
          stateChanged = true;
        } else if (curStatus === "OUTSIDE" && observedStatus === "INSIDE") {
          const violationType: GeofenceRestrictionRule | null =
            geofence.purpose === "RESTRICTED" && geofence.restriction_rule === "NO_ENTRY"
              ? "NO_ENTRY"
              : null;

          eventToEmit = {
            eventType: "ENTRY",
            violationType,
            isInferredPassThrough: false,
            occurredAt: fix.recordedAt,
            idempotencyKey: `gf-evt:${geofence.id}:${vehicleId}:${fix.gpsLocationId.toString()}:ENTRY`,
          };

          curStatus = "INSIDE";
          curEvaluatedAt = fix.recordedAt;
          curLat = fix.latitude;
          curLng = fix.longitude;
          stateChanged = true;
        } else if (curStatus === "INSIDE" && observedStatus === "OUTSIDE") {
          const violationType: GeofenceRestrictionRule | null =
            geofence.purpose === "RESTRICTED" && geofence.restriction_rule === "NO_EXIT"
              ? "NO_EXIT"
              : null;

          eventToEmit = {
            eventType: "EXIT",
            violationType,
            isInferredPassThrough: false,
            occurredAt: fix.recordedAt,
            idempotencyKey: `gf-evt:${geofence.id}:${vehicleId}:${fix.gpsLocationId.toString()}:EXIT`,
          };

          curStatus = "OUTSIDE";
          curEvaluatedAt = fix.recordedAt;
          curLat = fix.latitude;
          curLng = fix.longitude;
          stateChanged = true;
        } else if (
          curStatus === "OUTSIDE" &&
          observedStatus === "OUTSIDE" &&
          geofence.purpose === "RESTRICTED" &&
          geofence.restriction_rule === "NO_ENTRY" &&
          curEvaluatedAt !== null &&
          curLat !== null &&
          curLng !== null
        ) {
          // Sparse-sample segment crossing check (RESTRICTED NO_ENTRY only)
          const crossing = detectSparseSegmentCrossing(
            { lng: curLng, lat: curLat },
            point,
            polygon,
          );
          if (crossing) {
            const occurredAt = interpolateCrossingTimestamp(
              curEvaluatedAt,
              fix.recordedAt,
              crossing.t,
            );
            eventToEmit = {
              eventType: "ENTRY",
              violationType: "NO_ENTRY",
              isInferredPassThrough: true,
              occurredAt,
              idempotencyKey: `gf-evt:${geofence.id}:${vehicleId}:${fix.gpsLocationId.toString()}:INFERRED_ENTRY`,
            };
          }
          // Remain OUTSIDE
          curEvaluatedAt = fix.recordedAt;
          curLat = fix.latitude;
          curLng = fix.longitude;
          stateChanged = true;
        } else {
          // INSIDE -> INSIDE or normal OUTSIDE -> OUTSIDE
          curEvaluatedAt = fix.recordedAt;
          curLat = fix.latitude;
          curLng = fix.longitude;
          stateChanged = true;
        }

        if (eventToEmit) {
          const insertedEvents = await tx.$queryRaw<Array<{ id: bigint }>>`
            INSERT INTO "geofence_events" (
              "organization_id",
              "geofence_id",
              "vehicle_id",
              "gps_location_id",
              "event_type",
              "violation_type",
              "is_inferred_pass_through",
              "idempotency_key",
              "occurred_at"
            )
            VALUES (
              ${organizationId}::uuid,
              ${geofence.id}::uuid,
              ${vehicleId}::uuid,
              ${verifiedGpsLocationId},
              ${eventToEmit.eventType}::"GeofenceEventType",
              ${eventToEmit.violationType}::"GeofenceRestrictionRule",
              ${eventToEmit.isInferredPassThrough},
              ${eventToEmit.idempotencyKey},
              ${eventToEmit.occurredAt}
            )
            ON CONFLICT ("organization_id", "idempotency_key") DO NOTHING
            RETURNING "id"
          `;

          if (insertedEvents.length > 0) {
            createdEvents++;
            const eventIdStr = insertedEvents[0].id.toString();

            const shouldEmitAlert =
              (eventToEmit.violationType !== null && geofence.violation_alert_enabled) ||
              (geofence.purpose === "OPERATIONAL" &&
                ((eventToEmit.eventType === "ENTRY" && geofence.alert_on_entry) ||
                  (eventToEmit.eventType === "EXIT" && geofence.alert_on_exit)));

            if (shouldEmitAlert) {
              if (recipientUserIds === null) {
                recipientUserIds = await getEligibleGpsAlertRecipientUserIds(
                  tx,
                  organizationId,
                );
              }

              const alertContent = buildGeofenceAlertContent({
                geofenceName: geofence.name,
                vehicleRegistrationNumber: vehicle.registrationNumber,
                purpose: geofence.purpose,
                eventType: eventToEmit.eventType,
                violationType: eventToEmit.violationType,
                isInferredPassThrough: eventToEmit.isInferredPassThrough,
                violationAlertSeverity: geofence.violation_alert_severity,
              });

              const actionUrl = buildTrackLiveUrl({
                vehicleId,
                focusGeofenceId: geofence.id,
              });

              if (recipientUserIds.length > 0) {
                for (const recipientUserId of recipientUserIds) {
                  await createIdempotentAlert({
                    tx,
                    organizationId,
                    recipientUserId,
                    vehicleId,
                    geofenceId: geofence.id,
                    alertType: alertContent.alertType,
                    severity: alertContent.severity,
                    title: alertContent.title,
                    message: alertContent.message,
                    entityType: "GEOFENCE_EVENT",
                    entityId: eventIdStr,
                    actionUrl,
                    idempotencyKey: `gf-alert:${eventIdStr}:${recipientUserId}`,
                    occurredAt: eventToEmit.occurredAt,
                  });
                  createdAlerts++;
                }
              } else {
                await createIdempotentAlert({
                  tx,
                  organizationId,
                  recipientUserId: null,
                  vehicleId,
                  geofenceId: geofence.id,
                  alertType: alertContent.alertType,
                  severity: alertContent.severity,
                  title: alertContent.title,
                  message: alertContent.message,
                  entityType: "GEOFENCE_EVENT",
                  entityId: eventIdStr,
                  actionUrl,
                  idempotencyKey: `gf-alert:${eventIdStr}:org`,
                  occurredAt: eventToEmit.occurredAt,
                });
                createdAlerts++;
              }
            }
          }
        }
      }

      if (stateChanged) {
        await tx.geofenceVehicleState.update({
          where: { id: lockedState.id },
          data: {
            positionStatus: curStatus,
            lastEvaluatedAt: curEvaluatedAt,
            lastEvaluatedLat: curLat,
            lastEvaluatedLng: curLng,
          },
        });
      }
    }

    return {
      evaluatedGeofences: validGeofences.length,
      createdEvents,
      createdAlerts,
      skippedLowAccuracy,
      skippedOutOfOrder,
    };
  });
}
