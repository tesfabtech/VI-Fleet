# 13 — GPS Security and Authentication

> **Implementation Status:** **IMPLEMENTED** (Token generation, SHA-256 hashing, timing-safe comparison, rate limiting, organization RBAC, and secrets hygiene across [lib/gps/device-service.ts](../../lib/gps/device-service.ts), [lib/gps/access.ts](../../lib/gps/access.ts), [app/api/v1/gps/ingest/route.ts](../../app/api/v1/gps/ingest/route.ts), and [.gitignore](../../.gitignore))

Because GPS endpoints accept continuous machine-to-machine location streams, VI-Fleet separates **device credentials** from **human user sessions** and enforces strict **organization isolation**.

---

## 1. Persistent Device Authentication (`HARDWARE` / `OEM` / `SIMULATOR`)

Implemented in [lib/gps/device-service.ts](../../lib/gps/device-service.ts) and [app/api/v1/gps/ingest/route.ts](../../app/api/v1/gps/ingest/route.ts):

### Token Generation & Storage

1. `generateDeviceToken()` generates 32 cryptographically random bytes via `node:crypto` `randomBytes(32).toString("base64url")`.
2. It prefixes the secret with `vf_gps_`:
   - `rawToken = "vf_gps_<base64url>"`
   - `tokenHash = sha256(rawToken)` (hex digest stored in `gps_devices.auth_token_hash`)
   - `tokenPrefix = rawToken.slice(0, 14)` (stored in `gps_devices.auth_token_prefix` for operator identification in UI tables without revealing the secret)
3. `gps_devices.auth_token_hash` is protected by a unique constraint; duplicate token hashes cannot exist.
4. **Raw tokens are returned ONCE** — immediately after `registerGpsDevice` or `rotateGpsDeviceToken`. Ordinary read endpoints (`GET /api/v1/transport/gps/devices`, `GET /api/v1/vehicles/[vehicleId]`) map devices through `toSafeDeviceDTO`, which exposes only `authTokenPrefix` and `hasToken: boolean`.

### Runtime Bearer Verification

On `POST /api/v1/gps/ingest`:

1. Extracts `Authorization: Bearer <token>`. Missing header -> `401 Unauthorized`.
2. Computes `hashDeviceToken(rawToken)` (SHA-256).
3. Looks up matching non-deleted `GPSDevice` (`deletedAt: null`) by `authTokenHash`.
4. Performs constant-time verification with `constantTimeHashEquals()` using `crypto.timingSafeEqual` so subtle byte-level timing differences cannot leak hash prefixes.
5. Enforces operational gates before accepting data:
   - Device must not be soft-deleted (`deletedAt === null`).
   - Device `status` must be `"ACTIVE"` (`INACTIVE` and `OFFLINE` tokens are rejected with `401`).
   - Device must be currently bound to a vehicle (`vehicleId !== null`) belonging to the same `organizationId`.
6. **Sender identity hints ignored**: Any `organizationId`, `vehicleId`, `deviceId`, `sourceId`, `sourceType`, or `tripId` inside the JSON body is ignored by the API route; authority comes strictly from the authenticated `GPSDevice` row.

### Token Rotation & Deactivation

- **Rotate**: `PATCH /api/v1/transport/gps/devices/[deviceId]` with `{ action: "rotateToken" }`:
  - Replaces `authTokenHash` and `authTokenPrefix` inside a transaction.
  - The old token becomes invalid immediately on the next ingestion request.
  - Records `TOKEN_ROTATED` in `gps_device_audit_events`.
- **Deactivate / Unbind / Soft-delete**:
  - Setting `status: "INACTIVE"` or unbinding (`vehicleId = null`) blocks ingestion immediately while preserving historical `gps_locations` rows and audit trail.

---

## 2. Smartphone Session Authentication (`SMARTPHONE`)

Driver smartphone endpoints (`POST /api/v1/driver/tracking/locations`, `POST /api/v1/driver/tracking/heartbeat`) do **not** use `vf_gps_...` device tokens:

1. They authenticate via the driver's **Auth.js v5 session cookie** (`PERMISSIONS.TRIPS_EXECUTE` or driver membership check).
2. `resolveDriverActiveTrackingSession` resolves the user -> active `Driver` profile -> active `IN_PROGRESS` `Trip` assigned to that driver -> bound `Vehicle`.
3. Cross-driver or arbitrary `vehicleId`/`tripId` payloads are ignored/rejected; a driver can only post coordinates for their own currently running trip.

---

## 3. Human API Authorization & Tenant Isolation

RBAC permission codes in [lib/rbac/permissions.ts](../../lib/rbac/permissions.ts):

| Permission | Scope | Capabilities |
| :--- | :--- | :--- |
| `gps:view` | Operational | View live tracking map, vehicle GPS state, and device lists |
| `gps:manage` | Operational | Register devices, bind/unbind, rotate tokens, update config, set primary |
| `gps:override` | Operational | Force manual source override, clear override, approve `MANUAL` recovery |
| `gps:reports:view` | Reporting | View aggregated `TripTrackingSummary` organization reports (Organization Admin) |
| `platform:organizations:manage` | Platform Support | Cross-tenant read-only diagnostics on `/admin/gps-diagnostics` when a target org cookie (`vi-fleet-gps-support-organization`) is explicitly selected |

Every tenant-level helper (`resolveOperationalGpsContext`, `resolveGpsReportsContext`, `bindGpsDeviceToVehicle`) enforces `organizationId` scoping on every Prisma query and uses composite foreign keys (`[id, organizationId]`) so a device or trip from Organization A can never be bound to a vehicle in Organization B.

---

## 4. Rate Limiting & Internal Maintenance Auth

- **Device ingestion rate limit** ([app/api/v1/gps/ingest/route.ts](../../app/api/v1/gps/ingest/route.ts)): Sliding window `120` requests per `60_000 ms` per device ID (`429 Too Many Requests` + `Retry-After` header). Each request may carry up to `100` pings (`DEFAULT_MAX_BATCH_SIZE`).
- **Driver smartphone rate limit**: Separate sliding window per driver/trip session (`app/api/v1/driver/tracking/`).
- **Retention cleanup endpoint** (`POST /api/internal/maintenance/gps-retention`): Protected by `CRON_SECRET` Bearer comparison (`timingSafeEqual`, minimum 16 characters required).

---

## 5. Secrets Hygiene & Local Development Rules

1. **Production transport**: Always terminate TLS (`https://`) in front of `/api/v1/gps/ingest` so Bearer device tokens are encrypted in transit.
2. **Never commit secrets**: [.gitignore](../../.gitignore) already excludes:
   - `.env*`
   - `moveet-tokens.local.json`
3. **Never log raw tokens**:
   - Application logs never write `Authorization` headers or `rawToken`.
   - Local CLI tools ([scripts/gps-simulator.mjs](../../scripts/gps-simulator.mjs), [scripts/moveet-gps-bridge.mjs](../../scripts/moveet-gps-bridge.mjs)) mask tokens when printing status lines (for example `vf_gps_abcd...`).
4. **Documentation placeholders**: Always use placeholders such as `vf_gps_your-secret-token` or `<GPS_DEVICE_TOKEN>` in docs, PR descriptions, and issue comments.

---

## Related Documentation

- [03 — GPS Device Management](03-gps-device-management.md)
- [04 — GPS Ingestion API](04-gps-ingestion-api.md)
- [14 — GPS Testing and Troubleshooting](14-gps-testing-and-troubleshooting.md)
