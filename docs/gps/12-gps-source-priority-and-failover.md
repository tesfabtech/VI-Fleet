# 12 — GPS Source Priority and Failover

> **Implementation Status:** **IMPLEMENTED** (Multi-source persistence, primary selection, priority ordering, automatic stale failover, manual recovery vs auto-after-healthy recovery, manual override, and audit history in [lib/gps/failover-service.ts](../../lib/gps/failover-service.ts) and [lib/gps/device-service.ts](../../lib/gps/device-service.ts))

VI-Fleet allows multiple persistent GPS devices (`HARDWARE`, `OEM`, `SIMULATOR`) to be attached to the same vehicle simultaneously while maintaining a **single official vehicle position** in `VehicleTrackingState`.

For the state diagram, see [diagrams/gps-source-failover.mmd](diagrams/gps-source-failover.mmd).

---

## Core Authority Principles

1. **One official vehicle position**: `VehicleTrackingState` stores one latest authoritative fix per vehicle (`activeGpsDeviceId`, `activeSourceType`, `latitude`, `longitude`, `trackingStatus`).
2. **Maximum one primary per vehicle**: Enforced by partial unique index `gps_devices_one_primary_per_vehicle_idx` (`vehicle_id WHERE is_primary = true AND deleted_at IS NULL`) and row-level locking during primary assignment (`lockVehicleRows`).
3. **Secondary streams are preserved**: Non-authoritative devices still write every valid coordinate to `gps_locations` with their own `gpsDeviceId` and update their own `GPSDevice.lastSeenAt` / `lastLocationAt` / `lastLatitude` / `lastLongitude`, **without overwriting** `VehicleTrackingState`.
4. **Smartphones never hold primary authority**: In `evaluateSourceAuthorityInTx` ([lib/gps/failover-service.ts](../../lib/gps/failover-service.ts)), if a vehicle has persistent `GPSDevice` records or is evaluated normally, `SMARTPHONE` sessions return `authorizedToControlOfficialState: false` so driver mobile pings never silently overtake installed vehicle hardware (`TripTrackingSummary` still benefits from smartphone/device GPS records during trips).

---

## Device Configuration Fields Controlling Authority

Each persistent `GPSDevice` exposes:

| Field | Type / Default | Purpose |
| :--- | :--- | :--- |
| `isPrimary` | `Boolean` (`false`) | Marks the designated primary source for the vehicle (at most one active non-deleted device per vehicle) |
| `priority` | `Int` (`100`) | Tie-breaking priority among non-primary backup devices (lower integer = higher priority, matching `ORDER BY priority ASC`) |
| `autoFailoverEnabled` | `Boolean` (`true`) | Enables automatic failover when this primary becomes stale/inactive/offline and an eligible backup exists |
| `recoveryPolicy` | `GPSSourceRecoveryPolicy` (`MANUAL`) | Controls whether a recovered primary requires manager approval (`MANUAL`) or auto-reclaims after 3 healthy fixes (`AUTO_AFTER_HEALTHY`) |
| `staleThresholdSeconds` | `Int` (`180`) | Per-device staleness threshold in seconds (`10..86400`, clamped in `lib/gps/validation.ts`) |

---

## Freshness & Connection Status Calculation

`computeDeviceFreshness` evaluates each device against `now`:

- If `status === "INACTIVE"`: `effectiveStatus = "DISCONNECTED"`, `isStale = true`.
- Else if `status === "OFFLINE"`: `effectiveStatus = "DISCONNECTED"`, `isStale = true`.
- Else if `lastSeenAt` and `lastLocationAt` are both `null`: `effectiveStatus = "UNKNOWN"`, `isStale = true`.
- Else if `(now - lastLocationAt) / 1000 <= staleThresholdSeconds`: `effectiveStatus = "ONLINE"`, `isStale = false`.
- Else if `lastSeenAt` is fresh within `staleThresholdSeconds` (heartbeat alive, no recent GPS fix) **or** elapsed <= threshold: returns `STALE` vs `DISCONNECTED`. Specifically, `computeVehicleTrackingStatus` returns:
  - `"UNTRACKED"` if the vehicle has no GPS coordinates yet (`latitude === null || longitude === null`).
  - `"DISCONNECTED"` if the active device's `status` is not `"ACTIVE"` or connection status is `"DISCONNECTED"`.
  - `"LIVE"` if the age of `lastRecordedAt` is within the active threshold (`180s` default or device `staleThresholdSeconds`).
  - `"STALE"` otherwise.

---

## Failover Scenarios

### 1. Normal Primary Operation

- Primary sends valid ping -> Primary stays active (`isFallbackActive = false`, `primaryRecoveredPending = false`).
- `VehicleTrackingState` is updated when incoming `recordedAt >= state.lastRecordedAt` (monotonically non-regressing).

### 2. Primary Loses Connectivity & Healthy Backup Exists

When an `ACTIVE` non-primary backup sends a valid ping while:

- No manual override is locked, **and**
- Either no primary exists, **or** the primary's `autoFailoverEnabled` is `true` and the primary is `INACTIVE`/`OFFLINE`/stale (or offline/stale threshold exceeded):

`evaluateSourceAuthorityInTx` performs **automatic failover**:

1. Selects this highest-priority eligible active backup (comparing `priority ASC`).
2. Updates `VehicleTrackingState` with:
   - `activeGpsDeviceId = backup.id`
   - `activeSourceType = backup.sourceType`
   - `isFallbackActive = true`
   - `primaryRecoveredPending = false`
3. Records an audit event `AUTO_FAILOVER` in `gps_device_audit_events`.
4. Creates/emits an operational alert (`GPS_AUTO_FAILOVER`) so managers see why the active source switched.

### 3. Primary Recovers After Failover

While `isFallbackActive === true` (or while a backup currently holds active state), when the primary begins sending fresh pings again:

- **If primary `recoveryPolicy === "MANUAL"` (default):**
  - The primary updates its own health and `gps_locations` stream, **but does not immediately overwrite the fallback source**.
  - Once it reaches **3 consecutive healthy updates** (`HEALTHY_PINGS_FOR_RECOVERY = 3` in [lib/gps/failover-service.ts](../../lib/gps/failover-service.ts)), VI-Fleet sets `VehicleTrackingState.primaryRecoveredPending = true` and raises a `GPS_PRIMARY_RECOVERED_PENDING` alert.
  - A user with `gps:override` permission approves recovery via `POST /api/v1/transport/gps/overrides` (`{ action: "approveRecovery", vehicleId }`), logging `PRIMARY_RECOVERED` in `gps_device_audit_events`.
- **If primary `recoveryPolicy === "AUTO_AFTER_HEALTHY"`:**
  - After **3 consecutive healthy updates** without regressive timestamps, the primary automatically reclaims `VehicleTrackingState` (`isFallbackActive = false`, `primaryRecoveredPending = false`) and logs `PRIMARY_RECOVERED`.

> **Protection against flapping:** Requiring 3 healthy pings before reclaiming or prompting recovery prevents rapid source ping-ponging on intermittent cellular connections.

### 4. Manual Source Override (Force Switch)

Users with `PERMISSIONS.GPS_OVERRIDE` (`gps:override`) can lock a vehicle to a specific bound `ACTIVE` device:

- **Set override**: `POST /api/v1/transport/gps/overrides` with `{ action: "setOverride", vehicleId, deviceId, reason }`
  - Records `manualOverrideDeviceId`, `manualOverrideById`, `manualOverrideAt`, `manualOverrideReason`, and sets `activeGpsDeviceId = device.id`, `isFallbackActive = device.id !== primaryDeviceId`.
  - Appends `MANUAL_OVERRIDE_SET` to `gps_device_audit_events`.
  - While override is set, automatic failover **never** switches away from `manualOverrideDeviceId`.
- **Clear override**: `DELETE /api/v1/transport/gps/overrides?vehicleId=...&reason=...`
  - Clears override fields and logs `MANUAL_OVERRIDE_CLEARED`.

### 5. Both Sources Fail or Primary Deactivated / Unbound

- If all sources go silent past `staleThresholdSeconds`, no synthetic coordinates are inserted; the vehicle keeps its last known coordinates and displays `STALE` in [LiveTrackingWorkspace](../../components/tracking/live-tracking-workspace.tsx).
- If the active device is set to `INACTIVE`/`OFFLINE` or unbound (`unbindGpsDeviceFromVehicle`), `VehicleTrackingState` disconnects cleanly (or clears active source reference) rather than allowing stale tokens to keep pushing fixes.
- Reassigning primary (`setPrimaryGpsDevice`) clears stale primary flags across sibling devices inside a locked transaction (`lockVehicleRows`) and logs `PRIMARY_CHANGED`.

---

## Related Documentation

- [03 — GPS Device Management](03-gps-device-management.md)
- [13 — GPS Security and Authentication](13-gps-security-and-authentication.md)
- [diagrams/gps-source-failover.mmd](diagrams/gps-source-failover.mmd)
