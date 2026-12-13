# 15 — GPS Development Workflows

> **Implementation Status:** **IMPLEMENTED** (Daily developer commands, safe migration rules, test suites, and documented extension pattern for adding future GPS provider adapters)

This guide summarizes everyday workflows for developers maintaining or extending VI-Fleet's GPS subsystem.

---

## 1. Local Development Startup Profiles

### Mode A: VI-Fleet App Only (Map + UI + Smartphone Browser GPS)

```powershell
cd C:\Users\Tesfa\vi-fleet
npm run dev
```

- Uses **Node.js 24 LTS** (do not switch `C:\Users\Tesfa\vi-fleet` to Node 26).
- Runs Next.js 16 + Turbopack on `http://localhost:3000`.

### Mode B: Lightweight Script GPS Testing (Recommended for Fast Iteration)

```powershell
# Terminal 1: VI-Fleet
cd C:\Users\Tesfa\vi-fleet
npm run dev

# Terminal 2: CLI Simulator
$env:VI_FLEET_BASE_URL = "http://localhost:3000"
$env:GPS_SIMULATOR_TOKEN = "vf_gps_<your-local-token>"
node .\scripts\gps-simulator.mjs --lat 9.0192 --lng 38.7525 --move --continuous
```

No Moveet installation or Node 26 runtime required.

### Mode C: Full Moveet Ethiopian Fleet Simulation

Run across 3 terminals (PowerShell execution-policy safe on Windows):

```powershell
# Terminal 1: Moveet Backend (Node 26 via npm.cmd)
cd C:\Users\Tesfa\moveet
& "C:\Tools\node26\npm.cmd" run dev:sim

# Terminal 2: Moveet UI (Node 26 via npm.cmd)
cd C:\Users\Tesfa\moveet
& "C:\Tools\node26\npm.cmd" run dev:ui

# Terminal 3: VI-Fleet + Moveet Bridge (Node 24)
cd C:\Users\Tesfa\vi-fleet
$env:MOVEET_WS_URL = "ws://localhost:5010"
$env:VI_FLEET_BASE_URL = "http://localhost:3000"
$env:MOVEET_TOKEN_MAP_PATH = ".\moveet-tokens.local.json"
node .\scripts\moveet-gps-bridge.mjs
```

Press **Start** in `http://localhost:5012` (or `POST http://localhost:5010/start` with `{}`) to start vehicle movement on the `addis-ababa` network.

---

## 2. Database & Prisma Migration Safety Rules

> [!CAUTION]
> **Never** run `prisma migrate reset` or `prisma db push` in shared/local development databases that preserve operational data or custom partial unique SQL indexes.

Always use explicit migrations with Prisma 7's configuration file:

```powershell
# Validate schema without changing database
npx prisma validate --config prisma7.config.ts

# Generate Prisma Client after schema changes
npx prisma generate --config prisma7.config.ts

# Create and apply a safe forward migration
npx prisma migrate dev --config prisma7.config.ts --name <descriptive_migration_name>
```

Note that several critical GPS constraints live as partial unique SQL indexes inside migration SQL files (for example: one primary `GPSDevice` per vehicle, one active `SmartphoneTrackingSession` per trip, one active trip per vehicle/driver). Inspect generated migrations before applying.

---

## 3. Adding a New GPS Provider Adapter (Hardware or OEM)

VI-Fleet intentionally isolates provider-specific protocols from core persistence and state logic. Follow this checklist whenever integrating a new hardware brand or OEM cloud API:

1. **Choose where the adapter runs**:
   - External lightweight service/worker (similar to [scripts/moveet-gps-bridge.mjs](../../scripts/moveet-gps-bridge.mjs)), **or**
   - A dedicated authenticated webhook/poll worker inside VI-Fleet that verifies the vendor's signature/API credentials first.
2. **Map vendor fields to VI-Fleet's normalized telemetry shape** (`NormalizedPingInput`):
   - `latitude`, `longitude`, `timestamp` (UTC/ISO-8601 with offset)
   - Optional `speedKmh`, `headingDeg`, `altitudeM`, `accuracyM`, `odometerKm`, `ignitionStatus`, `externalEventId`
   - Never convert missing numbers to `0` (`null` / `undefined` only).
3. **Authenticate per registered `GPSDevice`**:
   - External gateways send `Authorization: Bearer vf_gps_...` to `POST /api/v1/gps/ingest`.
   - Internal server-side provider adapters resolve the tenant's `GPSDevice` securely by vendor identifier (`externalId` / IMEI / VIN mapped inside `organizationId`) and call `processNormalizedGpsBatch()` directly — never bypassing device status checks or vehicle binding validation.
4. **Never duplicate core logic**:
   - Do **not** add separate `location` tables, separate tracking state updaters, or custom trip-matching SQL in the adapter.
   - Let [lib/gps/ingestion-service.ts](../../lib/gps/ingestion-service.ts) handle validation, trip lookup, movement classification, `gps_locations`, `vehicle_tracking_states`, failover, and SSE broadcast.
5. **Write adapter + isolation tests**:
   - Unit tests for coordinate/unit conversion (e.g., knots/m/s -> km/h, vendor timestamps -> ISO 8601, missing fields -> `null`).
   - Integration tests verifying invalid/unknown device IDs and cross-organization mismatches are rejected.

---

## 4. Standard Verification Checklist Before PR / Commit

```powershell
npx prisma validate --config prisma7.config.ts
npx tsc --noEmit
npm run test:gps
npm run test:vehicles
npm run test:trips
npx eslint lib/gps app/api/v1/gps components/tracking scripts/gps-simulator.mjs scripts/moveet-gps-bridge.mjs
npm run build
```

---

## Related Documentation

- [README — GPS Handbook Index](README.md)
- [02 — VI-Fleet GPS Architecture](02-vi-fleet-gps-architecture.md)
- [09 — Physical Hardware GPS Integration](09-physical-hardware-gps.md)
- [10 — OEM and Factory-Installed GPS](10-oem-and-factory-installed-gps.md)
