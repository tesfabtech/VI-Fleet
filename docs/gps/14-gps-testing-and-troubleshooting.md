# 14 — GPS Testing and Troubleshooting

> **Implementation Status:** **IMPLEMENTED** (Diagnostic procedures mapped directly to existing VI-Fleet logs, API status codes, scripts, and `/admin/gps-diagnostics` / Prisma views)

Use this runbook to diagnose end-to-end GPS ingestion, authentication, Moveet simulator, bridge, failover, trip linkage, and live map issues.

---

## Diagnostic Quick Matrix

| Symptom | Most Likely Cause | Where to Verify |
| :--- | :--- | :--- |
| Device shows **Never seen** | No successful `POST /api/v1/gps/ingest` yet, wrong token, or wrong VI-Fleet URL | Simulator stdout, device `authTokenPrefix`, network reachability |
| **HTTP 401 Unauthorized** | Wrong token, rotated token, missing `Bearer ` prefix, device `INACTIVE`/`OFFLINE`, or unbound device (`vehicleId: null`) | Device status & binding on `/transport/vehicles/[id]` or `/transport/gps` |
| **HTTP 403 Forbidden** | User lacking `gps:view` / `gps:manage` / `gps:override`, or cross-org access | User role permissions in [lib/rbac/permissions.ts](../../lib/rbac/permissions.ts) |
| **HTTP 422 Unprocessable** | Coordinate bounds invalid, timestamp unparseable, future skew `> 5m`, or timestamp older than `35` days | JSON error details in `response.errors` |
| **HTTP 429 Rate Limited** | Exceeding 120 ingestion HTTP requests per 60 seconds per device | Increase `--interval` / `MOVEET_MIN_INTERVAL_MS` or batch pings (`{ pings: [...] }`) |
| Vehicle status **UNTRACKED** | Valid device bound, zero accepted GPS fixes recorded yet | Check `vehicle_tracking_states.latitude` or send a test ping via [scripts/gps-simulator.mjs](../../scripts/gps-simulator.mjs) |
| Vehicle status **STALE** | `lastLocationAt` older than `staleThresholdSeconds` (default `180s`) | Check if simulator is paused/stopped or hardware cellular link dropped |
| Moveet WS connects, **forwards nothing** | Moveet simulation is paused, OR `moveet-tokens.local.json` key doesn't match Moveet vehicle `id` or `name` | Moveet `/status` (`running: true`), vehicle list, bridge log warnings |
| **Map coordinates in wrong country** (e.g., Nairobi) | Moveet `state.json` still set to `demo` instead of `addis-ababa` | `GET http://localhost:5010/maps/active` and restart `dev:sim` |
| **Live map not updating** in browser | Worker failed to load, SSE disconnected and polling slow, or wrong org | Browser DevTools Console + Network tab (`/api/v1/transport/tracking/stream`) |
| **Duplicate / out-of-order ignored** | Same `(gpsDeviceId, recordedAt)` or identical `externalEventId`, or older timestamp than `lastRecordedAt` | HTTP 200 response reports `duplicates` vs `rejected` counts |

---

## Detailed Troubleshooting Playbooks

### 1. Device Shows "Never seen" / "Position unavailable"

1. Confirm device `status` is `ACTIVE` and `vehicleId` is bound (not `Unbound`).
2. Test direct ingestion using [scripts/gps-simulator.mjs](../../scripts/gps-simulator.mjs):
   ```powershell
   $env:VI_FLEET_BASE_URL = "http://localhost:3000"
   $env:GPS_SIMULATOR_TOKEN = "vf_gps_<your-token>"
   node .\scripts\gps-simulator.mjs --lat 9.0192 --lng 38.7525 --count 1
   ```
3. Check output:
   - If exit code is `0` and `accepted=1`, the backend pipeline works; the problem lies in Moveet or hardware forwarding.
   - If `401` is returned, verify the `authTokenPrefix` shown in VI-Fleet matches the first 14 characters of your token; if lost or mismatched, **Rotate Token** and update your simulator/device config.

### 2. Moveet Connects on WebSocket (`ws://localhost:5010`), Bridge Forwards Nothing

1. Check Moveet simulation state:
   ```powershell
   Invoke-RestMethod http://localhost:5010/status
   ```
   If `"running": false`, click **Start** in the Moveet UI (`http://localhost:5012`) or run:
   ```powershell
   Invoke-RestMethod -Method Post -Uri http://localhost:5010/start -ContentType "application/json" -Body "{}"
   ```
2. Verify vehicle names/IDs emitted by Moveet match your token map keys in `moveet-tokens.local.json`:
   ```powershell
   Invoke-RestMethod http://localhost:5010/vehicles | Select-Object -First 5 id, name, position
   ```
   Remember: `scripts/moveet-gps-bridge.mjs` matches either `vehicle.id` **or** `vehicle.name` against keys in `MOVEET_TOKEN_MAP_PATH` (`./moveet-tokens.local.json`) or `MOVEET_TOKEN_MAP_JSON`. If none match, nothing is forwarded.

### 3. Map Coordinates Still Show Nairobi Instead of Addis Ababa

1. Query Moveet's active map:
   ```powershell
   Invoke-RestMethod http://localhost:5010/maps/active
   ```
2. Expected Ethiopian output:
   - `id`: `"addis-ababa"`
   - `bbox`: `[38.7189357, 8.9803927, 38.8108824, 9.04983]`
   - Coordinates from `/vehicles` should be near **Latitude `8.98..9.05` N, Longitude `38.72..38.81` E** (not Nairobi ~`-1.29, 36.82`).
3. If active map is `"demo"`, verify `C:\Users\Tesfa\moveet\apps\simulator\data\maps\state.json` contains `{"activeId":"addis-ababa"}` (or POST to `/maps/addis-ababa/activate`) and restart Moveet (`& "C:\Tools\node26\npm.cmd" run dev:sim`).

### 4. Wrong Vehicle Receives Updates

- Cause: The device token in `moveet-tokens.local.json` or `$env:GPS_SIMULATOR_TOKEN` belongs to a different vehicle's `GPSDevice` row.
- Fix: Match `authTokenPrefix` (first 14 chars of your token) against each vehicle's assigned GPS device in `/transport/vehicles` or `/api/v1/transport/gps/devices`. Reassign or rotate as needed.

### 5. Trip Does Not Associate With GPS Updates

- Verify the trip's `status` is `IN_PROGRESS` (`actualStart` set, `actualEnd` null) and `trip.vehicleId === device.vehicleId`.
- Scheduled (`SCHEDULED`) or completed (`COMPLETED`) trips do **not** receive `tripId` tags on `gps_locations` rows.
- Also confirm timestamp order: out-of-order pings recorded *before* the trip started may resolve trip context differently or skip current trip association depending on transaction lookup.

### 6. Multiple GPS Sources Conflict / Primary Not Reclaiming

- Open `/transport/tracking` and inspect **Active source**, **Primary**, and **Fallback/Override** badges.
- If **Manual Override** is locked, automatic failover is disabled until cleared (`DELETE /api/v1/transport/gps/overrides?vehicleId=...`).
- If `recoveryPolicy === "MANUAL"` and **Primary Recovered Pending** is true, a user with `gps:override` must click **Approve Primary Recovery** after the primary logs 3 healthy updates.

### 7. System Admin Cross-Tenant Diagnostics

Authorized `SYSTEM_ADMIN` users can inspect organization device/tracking health read-only at `/admin/gps-diagnostics` using an explicit support organization cookie (`vi-fleet-gps-support-organization`).

---

## Automated Verification Suites

Run inside `c:\Users\Tesfa\vi-fleet`:

```powershell
# Schema validation
npx prisma validate --config prisma7.config.ts

# TypeScript compilation check
npx tsc --noEmit

# Core GPS unit + DB integration tests (failover, ingestion, validation, RBAC, summary, retention)
npm run test:gps

# Vehicle + GPS assignment unit + DB integration tests
npm run test:vehicles
```

> [!WARNING]
> Ensure `test:gps` and `test:vehicles` run only against your local development/test database (`DATABASE_URL` in `.env`), never production. Test suites create synthetic test organizations and clean them up in `try/finally` blocks.

---

## Related Documentation

- [07 — Moveet Simulator Integration](07-gps-simulator-moveet.md)
- [08 — Script-Based GPS Simulation](08-script-based-gps-simulation.md)
- [15 — GPS Development Workflows](15-gps-development-workflows.md)
