# 05 — GPS Data Processing and Storage

## Purpose

This guide explains how VI-Fleet validates, deduplicates, classifies movement, associates trips, persists telemetry, updates official vehicle state, and enforces retention limits.

> **Status:** **IMPLEMENTED** in [lib/gps/validation.ts](../../lib/gps/validation.ts), [lib/gps/ingestion-service.ts](../../lib/gps/ingestion-service.ts), [lib/gps/retention-service.ts](../../lib/gps/retention-service.ts), and [lib/gps/trip-summary-service.ts](../../lib/gps/trip-summary-service.ts).

Diagram: [diagrams/gps-data-lifecycle.mmd](diagrams/gps-data-lifecycle.mmd)

---

## 1. Processing Pipeline (`processNormalizedGpsBatch`)

After boundary authentication succeeds, `processNormalizedGpsBatch()` in [lib/gps/ingestion-service.ts](../../lib/gps/ingestion-service.ts) executes:

1. **Per-Item Validation (`validateRawPingInput`)**:
   - Rejects out-of-range coordinates (`lat` outside `[-90, 90]`, `lon` outside `[-180, 180]`), missing timezone on ISO-8601 `timestamp`, timestamps `> 5m` in the future, timestamps `> 35 days` old, or invalid optional telemetry.
   - Sorts valid pings chronologically by `recordedAt` before transaction execution.
2. **Deterministic Row Locking**:
   - Inside `prisma.$transaction`: calls `lockVehicleRows(tx, organizationId, [vehicleId])` followed by `lockOrInitVehicleTrackingStateInTx(tx, organizationId, vehicleId)` so concurrent device streams and trip transitions never deadlock.
3. **Server-Side Trip Resolution (`resolveTripIdForPingInTx`)**:
   - Persistent sources (`HARDWARE`, `OEM`, `SIMULATOR`) link to the vehicle's `IN_PROGRESS` trip when `recordedAt >= actualStart - 60s`, or to a matching historical trip execution window (`[actualStart, actualEnd]`) for delayed/buffered pings; otherwise `tripId = null`.
   - `SMARTPHONE` pings are rejected if `expectedTripId` is no longer `IN_PROGRESS`.
4. **Movement Classification (`detectMovementStatus`)**:
   - Suppresses GPS jitter (`accuracyM > 150m` cannot flip stationary -> moving from coordinate jump alone).
   - Marks `MOVING` when `speedKmh >= 3`, or when coordinate displacement over `<= 900s` exceeds `max(25m, accuracyM * 2)` at realistic implied speed (`<= 260 km/h`).
   - Uses a `45s` hysteresis window (`HYSTERESIS_COOLDOWN_SECONDS`) when slowing briefly (`speedKmh >= 1`), and respects `ignitionStatus === false` unless speed `>= 10 km/h` or 2x displacement occurs.
5. **Raw Location Insert (`gps_locations`)**:
   - Executes `INSERT INTO "gps_locations" (...) VALUES (...) ON CONFLICT DO NOTHING RETURNING "id"`.
   - Duplicate timestamps for the same device/session or repeated `externalEventId` become `deduplicated` without throwing errors or overwriting another device's stream.
6. **Source Health & Official State Update**:
   - Updates `gps_devices.lastSeenAt`, `connectionStatus = 'ONLINE'`, and (when newer) `lastLocationAt`, `lastLatitude`, `lastLongitude`.
   - Calls `evaluateSourceAuthorityInTx()` ([lib/gps/failover-service.ts](../../lib/gps/failover-service.ts)).
   - Updates `vehicle_tracking_states` **only** when the source is authorized (`authorizedToControlOfficialState`), incoming `recordedAt >= lastRecordedAt` (prevents out-of-order regression), and accuracy `<= 150m` (unless no official position exists yet).
7. **Post-Commit Real-Time Notification**:
   - Calls `publishVehicleTrackingUpdate()` after the transaction commits.

---

## 2. Database Schema & Retention Policy

Defined in [prisma/schema.prisma](../../prisma/schema.prisma):

| Table / Model | Retention | Key Columns & Purpose |
| :--- | :--- | :--- |
| **`gps_devices`** (`GPSDevice`) | Retained (soft-delete `deletedAt`) | Registered `HARDWARE`/`OEM`/`SIMULATOR` devices, `authTokenHash`, `staleThresholdSeconds`, failover settings, last-seen metadata. |
| **`smartphone_tracking_sessions`** (`SmartphoneTrackingSession`) | Retained | Trip-scoped `ACTIVE` / `PAUSED` / `ENDED` mobile browser session linked to `(organizationId, tripId, driverId, vehicleId, userId)`. |
| **`gps_locations`** (`GPSLocation`) | **35 days** (`receivedAt` basis) | Append-only raw telemetry preserving `sourceType`, `gpsDeviceId`, `trackingSessionId`, `tripId`, `latitude`, `longitude`, `speed`, `heading`, `altitude`, `accuracy`, `odometer`, `ignitionStatus`, `isMoving`, `idempotencyKey`, `recordedAt`, `receivedAt`. |
| **`vehicle_tracking_states`** (`VehicleTrackingState`) | Retained until replaced | 1:1 fast read table per `vehicleId` storing `trackingStatus` (`UNTRACKED`\|`LIVE`\|`STALE`\|`DISCONNECTED`), `movementStatus`, `activeSourceType`, `activeGpsDeviceId`, `manualOverrideDeviceId`, coordinates, and `activeTripId`. |
| **`trip_tracking_summaries`** (`TripTrackingSummary`) | **70 days** (`expiresAt` basis) | Finalized per-trip metrics (`pointCount`, start/end coords, `gpsDistanceKm`, `maxSpeedKmh`, `avgSpeedKmh`, moving/stationary seconds, Ramer-Douglas-Peucker simplified GeoJSON `LineString` `routeGeometry`, `sourceTypesUsed`). |
| **`gps_device_audit_events`** (`GPSDeviceAuditEvent`) | Preserved (exempt from 35d purge) | Append-only device registration, binding, override, rotation, and support audit trail. |

### Retention Cleanup Execution

- Implemented in `runGpsRetentionCleanup()` ([lib/gps/retention-service.ts](../../lib/gps/retention-service.ts)) and exposed at `POST /api/internal/maintenance/gps-retention` ([route.ts](../../app/api/internal/maintenance/gps-retention/route.ts)) protected by `CRON_SECRET` (`>= 16` chars, constant-time SHA-256 comparison via `Authorization: Bearer` or `x-cron-secret`).
- **Safety Guarantees**:
  1. Calls `recoverUnfinalizedTripSummaries()` before deleting raw points.
  2. Deletes `gps_locations` in bounded batches (`default 2,000`), skipping active trips without finalized summaries.
  3. Preserves `geofence_events` via `ON DELETE SET NULL` on `gps_location_id`.

> [!NOTE]
> An external cron/scheduler (such as Vercel Cron, GitHub Actions, or host scheduler) must call `POST /api/internal/maintenance/gps-retention` periodically; no in-process background daemon runs it automatically.

---

## Related Documentation

- [06 — Live Tracking & Trip Integration](06-live-tracking-and-trip-integration.md)
- [12 — GPS Source Priority & Failover](12-gps-source-priority-and-failover.md)
