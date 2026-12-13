# 02 — VI-Fleet GPS Architecture

## Purpose

This guide explains VI-Fleet's end-to-end GPS architecture and maps every stage of telemetry processing to the exact files and functions in the codebase.

> **Overall Architecture Status:** **IMPLEMENTED** (persistent `HARDWARE`, `OEM`, `SIMULATOR` ingestion, `SMARTPHONE` trip-scoped ingestion, failover, retention, RBAC, and MapLibre live map). Vendor hardware TCP/MQTT gateways and manufacturer OEM cloud pollers are **FUTURE WORK** adapters that feed the same API.

---

## 1. Core Design Rule: Provider Independence

VI-Fleet decouples **how telemetry arrives** from **how vehicles and trips are tracked**:

- **Boundary adapters & authentication** differ by source (`POST /api/v1/gps/ingest` for `HARDWARE` / `OEM` / `SIMULATOR`, and `POST /api/v1/driver/tracking/locations` for `SMARTPHONE`).
- **Core processing is shared**: Every authenticated source normalizes pings into `NormalizedGPSPing` and calls `processNormalizedGpsBatch()` in [lib/gps/ingestion-service.ts](../../lib/gps/ingestion-service.ts).
- **Zero simulator-specific tables or logic**: The database and core pipeline treat `SIMULATOR` telemetry identically to `HARDWARE` and `OEM`.

Diagram: [diagrams/gps-system-architecture.mmd](diagrams/gps-system-architecture.mmd)

```mermaid
flowchart LR
    S["GPS Source<br/>(HARDWARE / OEM / SIMULATOR / SMARTPHONE)"] --> A["Adapter + Authentication<br/>(ingest route or driver tracking route)"]
    A --> V["Validation & Movement<br/>(lib/gps/validation.ts)"]
    V --> P["Unified Pipeline<br/>(processNormalizedGpsBatch)"]
    P --> F["Source Authority & Failover<br/>(evaluateSourceAuthorityInTx)"]
    P --> DB["PostgreSQL<br/>(gps_locations + vehicle_tracking_states)"]
    P --> HUB["publishVehicleTrackingUpdate<br/>(lib/gps/realtime-hub.ts)"]
    HUB --> SSE["SSE Stream / Polling<br/>(/api/v1/transport/tracking/stream)"]
    SSE --> UI["Live Map<br/>(/transport/tracking)"]
```

---

## 2. End-to-End File & Function Map

| Stage | Responsibility | Key Files & Symbols | Status |
| :--- | :--- | :--- | :--- |
| **1. Persistent Ingestion API** | Authenticates device Bearer token (`HARDWARE`/`OEM`/`SIMULATOR`), rate limits (120 req/min/device), parses single or batch (`<= 100`) payloads | [app/api/v1/gps/ingest/route.ts](../../app/api/v1/gps/ingest/route.ts) (`POST`), [lib/gps/device-service.ts](../../lib/gps/device-service.ts) (`authenticatePersistentGpsDevice`), [lib/gps/rate-limit.ts](../../lib/gps/rate-limit.ts) | **IMPLEMENTED** |
| **2. Smartphone Ingestion API** | Derives authenticated driver, active `IN_PROGRESS` trip, vehicle, and `SmartphoneTrackingSession`; rate limits (60 req/min/driver, max 50 pings) | [app/api/v1/driver/tracking/locations/route.ts](../../app/api/v1/driver/tracking/locations/route.ts), [app/api/v1/driver/tracking/heartbeat/route.ts](../../app/api/v1/driver/tracking/heartbeat/route.ts), [lib/gps/smartphone-session-service.ts](../../lib/gps/smartphone-session-service.ts) | **IMPLEMENTED** |
| **3. Validation & Movement** | WGS84 bounds, ISO 8601 TZ, 5m future skew, 35d age limit, Haversine displacement, jitter/hysteresis movement classification | [lib/gps/validation.ts](../../lib/gps/validation.ts) (`validateRawPingInput`, `detectMovementStatus`, `GPS_CONFIG`) | **IMPLEMENTED** |
| **4. Unified Processing** | Deterministic lock order (`vehicles -> vehicle_tracking_states`), trip association, deduplicated insert, device health & state updates | [lib/gps/ingestion-service.ts](../../lib/gps/ingestion-service.ts) (`processNormalizedGpsBatch`) | **IMPLEMENTED** |
| **5. Failover & Authority** | Primary vs. backup evaluation, dynamic freshness (`ONLINE`/`STALE`/`DISCONNECTED`), auto-failover, manual override, alerts | [lib/gps/failover-service.ts](../../lib/gps/failover-service.ts) (`evaluateSourceAuthorityInTx`, `computeDeviceFreshness`, `computeVehicleTrackingStatus`) | **IMPLEMENTED** |
| **6. Device & Vehicle Assignment** | Device lifecycle, token generation/rotation, transactional create/bind/unbind during vehicle create/edit | [lib/gps/device-service.ts](../../lib/gps/device-service.ts), [lib/vehicles/gps-assignment.ts](../../lib/vehicles/gps-assignment.ts), [lib/vehicles/vehicle-service.ts](../../lib/vehicles/vehicle-service.ts) | **IMPLEMENTED** |
| **7. Trip Lifecycle Integration** | Opens/closes smartphone sessions on trip start/complete/cancel/reassign; finalizes 70d `TripTrackingSummary` | [lib/driver-trip/trip-execution-service.ts](../../lib/driver-trip/trip-execution-service.ts), [app/transport/trips/actions.ts](../../app/transport/trips/actions.ts), [lib/driver-trip/interruption-review-service.ts](../../lib/driver-trip/interruption-review-service.ts), [lib/gps/trip-summary-service.ts](../../lib/gps/trip-summary-service.ts) | **IMPLEMENTED** |
| **8. Real-Time & Live Map** | Snapshot API, SSE stream with auth revalidation & 2.5s DB poll + in-process hub, worker route, MapLibre full-screen UI | [app/api/v1/transport/tracking/vehicles/route.ts](../../app/api/v1/transport/tracking/vehicles/route.ts), [stream/route.ts](../../app/api/v1/transport/tracking/stream/route.ts), [worker/route.ts](../../app/api/v1/transport/tracking/worker/route.ts), [components/tracking/](../../components/tracking/live-tracking-workspace.tsx) | **IMPLEMENTED** |
| **9. Reporting & Diagnostics** | Read-only org tracking reports (`gps:reports:view`) and System Admin org-selected diagnostics (audited) | [app/organization/reports/page.tsx](../../app/organization/reports/page.tsx), [app/admin/gps-diagnostics/page.tsx](../../app/admin/gps-diagnostics/page.tsx), [lib/gps/query-service.ts](../../lib/gps/query-service.ts) | **IMPLEMENTED** |
| **10. Retention Cleanup** | Recover missed summaries, delete raw locations > 35d, purge expired summaries > 70d via `CRON_SECRET` endpoint | [lib/gps/retention-service.ts](../../lib/gps/retention-service.ts), [app/api/internal/maintenance/gps-retention/route.ts](../../app/api/internal/maintenance/gps-retention/route.ts) | **IMPLEMENTED** *(requires external cron trigger)* |
| **11. Moveet External Bridge** | Subscribes to external Moveet WS (`:5010`) and forwards mapped vehicles to `/api/v1/gps/ingest` | [scripts/moveet-gps-bridge.mjs](../../scripts/moveet-gps-bridge.mjs) | **IMPLEMENTED** / **EXTERNAL DEPENDENCY** |
| **12. Standalone CLI Simulator** | Sends configurable synthetic pings directly to `/api/v1/gps/ingest` | [scripts/gps-simulator.mjs](../../scripts/gps-simulator.mjs) | **IMPLEMENTED** |

---

## 3. RBAC & Organization Scoping Model

Defined in [lib/rbac/permissions.ts](../../lib/rbac/permissions.ts), [lib/rbac/permission-eval.ts](../../lib/rbac/permission-eval.ts), and [lib/gps/access.ts](../../lib/gps/access.ts):

- **Vehicles are organization-wide pool assets** (no department filter is applied on live fleet tracking).
- **`gps:view` / `gps:manage` / `gps:override`**: Operational permissions checked via `hasOperationalGpsAuthority()`, which requires `ORGANIZATION` scope and explicitly excludes built-in `org-admin` and `vice-org-admin` roles (`NON_DISPATCH_ORG_ADMIN_SLUGS`).
- **`gps:reports:view`**: Checked via `hasGpsReportsAuthority()` for `/organization/reports` and `/api/v1/organization/reports/tracking` (read-only trip summaries).
- **Drivers**: Access only their own active trip via `/driver/trips/[tripId]` and `/api/v1/driver/tracking/*`.
- **System Administrators**: Denied operational fleet tracking (`hasOperationalGpsAuthority` returns `false`), but have read-only, organization-selected diagnostics at `/admin/gps-diagnostics`, where every view inserts a `SUPPORT_DIAGNOSTIC_VIEWED` audit event.

---

## Related Documentation

- [03 — GPS Device Management](03-gps-device-management.md)
- [04 — GPS Ingestion API](04-gps-ingestion-api.md)
- [05 — GPS Data Processing & Storage](05-gps-data-processing-and-storage.md)
