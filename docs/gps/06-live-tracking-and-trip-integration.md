# 06 — Live Tracking and Trip Integration

## Purpose

This guide explains how live vehicle tracking works on `/transport/tracking`, how Server-Sent Events (SSE) and polling keep the MapLibre map updated, how full-screen mode works, and how GPS records automatically associate with VI-Fleet trips.

> **Status:** **IMPLEMENTED** across [app/transport/tracking/page.tsx](../../app/transport/tracking/page.tsx), [components/tracking/live-tracking-workspace.tsx](../../components/tracking/live-tracking-workspace.tsx), [components/tracking/live-fleet-map.tsx](../../components/tracking/live-fleet-map.tsx), [app/api/v1/transport/tracking/](../../app/api/v1/transport/tracking/stream/route.ts), and trip lifecycle services.

---

## 1. Live Map & Real-Time Streaming

### Snapshot & Streaming Endpoints

- **`GET /api/v1/transport/tracking/vehicles`**: Enforces `gps:view` (`resolveOperationalGpsContext`), returns `getLiveFleetSnapshot()` with optional filters (`search`, `trackingStatus`, `movement`, `activeTrip`, `sourceType`). Never applies a department filter.
- **`GET /api/v1/transport/tracking/stream`**: Server-Sent Events endpoint (`runtime = "nodejs"`):
  - Sends initial `snapshot` event (or `vehicles_delta` if `Last-Event-ID` / `?since=` is provided).
  - Subscribes to in-process `publishVehicleTrackingUpdate` notifications (`lib/gps/realtime-hub.ts`) AND performs incremental DB polling every **2.5s** (`DB_POLL_INTERVAL_MS`) so peer processes/writes are picked up reliably.
  - Emits `: heartbeat` comments and fresh `snapshot` frames every **15s** (`HEARTBEAT_INTERVAL_MS`) so dynamic `STALE` transitions appear without background workers.
  - Revalidates user permissions every **30s** (`AUTH_REVALIDATE_INTERVAL_MS`) and closes with an `unauthorized` event if access is revoked.
- **`GET /api/v1/transport/tracking/worker`**: Serves MapLibre GL JS v6.21.0's self-contained worker bundle (`application/javascript`) for Next.js 16 + Turbopack compatibility (`setWorkerUrl`).
- **Polling Fallback**: If `EventSource` fails or emits `onerror` / `unauthorized`, `LiveTrackingWorkspace` falls back to polling `/api/v1/transport/tracking/vehicles` every **10 seconds** (`Polling Fallback` status pill).

### Dynamic Freshness (`UNTRACKED`, `LIVE`, `STALE`, `DISCONNECTED`)

Computed dynamically on every read and stream push by `computeVehicleTrackingStatus()` ([lib/gps/failover-service.ts](../../lib/gps/failover-service.ts)):
- **UNTRACKED**: No valid `latitude`/`longitude` on `VehicleTrackingState` (never appears on the map with fake `(0, 0)` markers; stays visible in the fleet list).
- **LIVE**: Active device (or recent state) within `staleThresholdSeconds` (default **180s**).
- **STALE**: No update within `staleThresholdSeconds`; last known position stays visible on the map with an orange indicator.
- **DISCONNECTED**: Active device is `INACTIVE` or `lastDisconnectedAt >= lastUpdate`.

### Full-Screen Tracking Mode & Vehicle Selection

- Accessible via **Full Screen** in the top header or on the map canvas (`components/tracking/live-fleet-map.tsx`).
- Renders in a stable DOM slot (`fullscreenContainerRef`) switching between the embedded grid and `fixed inset-0 z-50` full-viewport layout without unmounting `LiveFleetMap` (so MapLibre worker, GeoJSON layers, pan/zoom, and SSE subscription stay intact), synced with `requestFullscreen()`, `fullscreenchange`, `Escape` exit, and unmount cleanup.
- `ResizeObserver` + `map.resize()` effect ensure clean canvas resizing across desktop (`lg:w-96` persistent right panel with `Vehicle Info` & `Fleet List` tabs) and mobile/tablet (collapsible bottom sheet drawer).
- Deep link support: `/transport/tracking?vehicleId=<uuid>` pre-selects and centers on a specific vehicle (e.g., from `/transport/vehicles/[id]`).

---

## 2. Trip Lifecycle Integration

### Vehicle-Level Tracking (Independent of Trips)

- `HARDWARE`, `OEM`, and `SIMULATOR` GPS devices track the vehicle continuously whether or not a trip is active.
- Database partial unique index ([20261207120200_issue_13_active_trip_uniqueness](../../prisma/migrations/20261207120200_issue_13_active_trip_uniqueness/migration.sql)) and transactional checks (`assertNoOtherActiveTripInTx`) ensure a vehicle cannot have ambiguous multiple `IN_PROGRESS` trips at once.
- When a trip is `IN_PROGRESS`, incoming vehicle pings with `recordedAt >= actualStart - 60s` automatically receive `tripId` inside `gps_locations` and `activeTripId` on `vehicle_tracking_states`.
- When a trip ends, new pings stop receiving that `tripId`, while vehicle-level tracking continues cleanly.

### Trip Completion, Cancellation, Interruption & Reassignment Hooks

All lifecycle transitions in [lib/driver-trip/trip-execution-service.ts](../../lib/driver-trip/trip-execution-service.ts), [app/transport/trips/actions.ts](../../app/transport/trips/actions.ts), and [lib/driver-trip/interruption-review-service.ts](../../lib/driver-trip/interruption-review-service.ts) call:
1. `ensureActiveSmartphoneSessionInTx()` when starting a trip (`IN_PROGRESS`).
2. `closeSmartphoneSessionsForTripInTx()` on completion (`TRIP_COMPLETED`), cancellation (`TRIP_CANCELLED`), or driver/vehicle reassignment (`TRIP_REASSIGNED`).
3. `finalizeTripTrackingSummary()` to compute distance, speeds, duration, and simplified GeoJSON `routeGeometry` (`TripTrackingSummary`, retained 70 days).
4. `publishVehicleTrackingUpdate()` after transaction commit so `/transport/tracking` clears/updates `activeTrip` immediately.

---

## Related Documentation

- [05 — GPS Data Processing & Storage](05-gps-data-processing-and-storage.md)
- [11 — Smartphone GPS Integration](11-smartphone-gps-integration.md)
- [14 — GPS Testing & Troubleshooting](14-gps-testing-and-troubleshooting.md)
