import "server-only";

import { prisma } from "@/lib/prisma";
import { GPS_CONFIG } from "./validation";
import { recoverUnfinalizedTripSummaries } from "./trip-summary-service";

export interface RetentionCleanupResult {
  recoveredSummaries: number;
  rawLocationsDeleted: number;
  expiredSummariesDeleted: number;
  rawCutoffIso: string;
  summaryCutoffIso: string;
}

/**
 * Enforces the Issue #13 retention policy:
 * - Raw GPSLocation history: 35 days (based on `received_at`)
 * - Aggregated TripTrackingSummary: 70 days (`expires_at`)
 * - VehicleTrackingState & GPSDeviceAuditEvent: preserved indefinitely
 *
 * Uses bounded chunk deletes to avoid long locks, preserves active/unfinalized trip
 * data until TripTrackingSummary exists, and leaves GeofenceEvent rows intact
 * (`gps_location_id` becomes NULL via ON DELETE SET NULL).
 */
export async function runGpsRetentionCleanup(options?: {
  now?: Date;
  rawRetentionDays?: number;
  batchSize?: number;
  maxBatches?: number;
  organizationId?: string;
}): Promise<RetentionCleanupResult> {
  const now = options?.now ?? new Date();
  const rawRetentionDays =
    options?.rawRetentionDays ?? GPS_CONFIG.DEFAULT_RAW_RETENTION_DAYS;
  const batchSize = Math.min(Math.max(options?.batchSize ?? 2000, 10), 10_000);
  const maxBatches = Math.min(Math.max(options?.maxBatches ?? 25, 1), 200);
  const rawCutoff = new Date(now.getTime() - rawRetentionDays * 86_400_000);

  // 1. Recover any missed trip summaries before deleting raw GPS points
  const recoveredSummaries = await recoverUnfinalizedTripSummaries(100, now);

  // 2. Delete eligible raw gps_locations in bounded chunks
  let rawLocationsDeleted = 0;
  for (let i = 0; i < maxBatches; i++) {
    const deletedCount = options?.organizationId
      ? await prisma.$executeRaw`
          WITH eligible AS (
            SELECT gl.id
            FROM gps_locations gl
            LEFT JOIN trips t
              ON t.id = gl.trip_id AND t.organization_id = gl.organization_id
            LEFT JOIN trip_tracking_summaries tts
              ON tts.trip_id = gl.trip_id AND tts.organization_id = gl.organization_id
            WHERE gl.organization_id = ${options.organizationId}::uuid
              AND gl.received_at < ${rawCutoff}
              AND (
                gl.trip_id IS NULL
                OR (
                  t.status IN ('COMPLETED', 'CANCELLED')
                  AND (tts.finalized_at IS NOT NULL OR t.updated_at < ${rawCutoff})
                )
              )
            ORDER BY gl.received_at ASC
            LIMIT ${batchSize}
          )
          DELETE FROM gps_locations gl
          USING eligible e
          WHERE gl.id = e.id
        `
      : await prisma.$executeRaw`
          WITH eligible AS (
            SELECT gl.id
            FROM gps_locations gl
            LEFT JOIN trips t
              ON t.id = gl.trip_id AND t.organization_id = gl.organization_id
            LEFT JOIN trip_tracking_summaries tts
              ON tts.trip_id = gl.trip_id AND tts.organization_id = gl.organization_id
            WHERE gl.received_at < ${rawCutoff}
              AND (
                gl.trip_id IS NULL
                OR (
                  t.status IN ('COMPLETED', 'CANCELLED')
                  AND (tts.finalized_at IS NOT NULL OR t.updated_at < ${rawCutoff})
                )
              )
            ORDER BY gl.received_at ASC
            LIMIT ${batchSize}
          )
          DELETE FROM gps_locations gl
          USING eligible e
          WHERE gl.id = e.id
        `;

    const count = Number(deletedCount);
    rawLocationsDeleted += count;
    if (count < batchSize) break;
  }

  // 3. Delete expired TripTrackingSummary rows (70 days) in bounded chunks
  let expiredSummariesDeleted = 0;
  for (let i = 0; i < maxBatches; i++) {
    const deletedCount = options?.organizationId
      ? await prisma.$executeRaw`
          WITH eligible AS (
            SELECT id FROM trip_tracking_summaries
            WHERE organization_id = ${options.organizationId}::uuid
              AND expires_at IS NOT NULL
              AND expires_at < ${now}
            ORDER BY expires_at ASC
            LIMIT ${batchSize}
          )
          DELETE FROM trip_tracking_summaries tts
          USING eligible e
          WHERE tts.id = e.id
        `
      : await prisma.$executeRaw`
          WITH eligible AS (
            SELECT id FROM trip_tracking_summaries
            WHERE expires_at IS NOT NULL
              AND expires_at < ${now}
            ORDER BY expires_at ASC
            LIMIT ${batchSize}
          )
          DELETE FROM trip_tracking_summaries tts
          USING eligible e
          WHERE tts.id = e.id
        `;

    const count = Number(deletedCount);
    expiredSummariesDeleted += count;
    if (count < batchSize) break;
  }

  return {
    recoveredSummaries,
    rawLocationsDeleted,
    expiredSummariesDeleted,
    rawCutoffIso: rawCutoff.toISOString(),
    summaryCutoffIso: now.toISOString(),
  };
}
