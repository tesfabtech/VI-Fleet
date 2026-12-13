# 03 — GPS Device Management

## Purpose

This guide explains how persistent GPS devices (`GPSDevice`) are registered, configured, assigned to vehicles during vehicle creation or editing, replaced, unassigned, deactivated, and audited in VI-Fleet.

> **Status:** **IMPLEMENTED** in [lib/gps/device-service.ts](../../lib/gps/device-service.ts), [lib/vehicles/vehicle-service.ts](../../lib/vehicles/vehicle-service.ts), [components/vehicles/vehicle-form.tsx](../../components/vehicles/vehicle-form.tsx), and [components/tracking/device-management-panel.tsx](../../components/tracking/device-management-panel.tsx).

---

## 1. Database Models & Integrity Rules

Relevant Prisma models in [prisma/schema.prisma](../../prisma/schema.prisma) and SQL constraints in [20261207120100_issue_13_gps_tracking_foundation](../../prisma/migrations/20261207120100_issue_13_gps_tracking_foundation/migration.sql):

| Model | Key Fields & Purpose |
| :--- | :--- |
| **`GPSDevice`** (`gps_devices`) | Persistent tracker identity (`deviceIdentifier`, `deviceModel`, `sourceType`: `HARDWARE` \| `OEM` \| `SIMULATOR`, `status`: `ACTIVE` \| `INACTIVE` \| `OFFLINE`), authority config (`isPrimary`, `priority`, `autoFailoverEnabled`, `recoveryPolicy`, `staleThresholdSeconds`), hashed credential (`authTokenHash`, `authTokenPrefix`), health (`connectionStatus`, `lastSeenAt`, `lastLocationAt`, `lastDisconnectedAt`, `lastLatitude`, `lastLongitude`), optional `notes`, and soft-delete `deletedAt`. |
| **`Vehicle`** (`vehicles`) | Has `0..N` `GPSDevice` rows (`gpsDevices`) and `0..1` `VehicleTrackingState`. Note: VI-Fleet's `Vehicle` uses `registrationNumber` and `vin` (there is no `fleetNumber` column). |
| **`GPSDeviceAuditEvent`** (`gps_device_audit_events`) | Append-only audit log for `DEVICE_REGISTERED`, `DEVICE_BOUND`, `DEVICE_UNBOUND`, `PRIMARY_CHANGED`, `MANUAL_OVERRIDE_SET`, `MANUAL_OVERRIDE_CLEARED`, `AUTO_FAILOVER`, `PRIMARY_RECOVERED`, `TOKEN_ROTATED`, `DEVICE_DEACTIVATED`, `DEVICE_ACTIVATED`, `CONFIG_UPDATED`, `DEVICE_SOFT_DELETED`, and `SUPPORT_DIAGNOSTIC_VIEWED`. |

### Enforced Constraints

1. **One Vehicle per Device**: `GPSDevice.vehicleId` is a single nullable foreign key (`(organization_id, vehicle_id) -> vehicles(organization_id, id)`). A single device can never belong to two vehicles at once, and cross-organization binding is impossible at both service and DB constraint levels.
2. **Multiple Devices per Vehicle**: A vehicle can have multiple persistent devices (e.g., primary `HARDWARE` + backup `OEM`/`SIMULATOR`), ordered by `isPrimary DESC`, `priority ASC`, `createdAt ASC`.
3. **At Most One Primary per Vehicle**: Partial unique index `gps_devices_one_primary_per_vehicle_uidx` enforces at most one non-deleted `isPrimary = TRUE` device per `(organization_id, vehicle_id)`.
4. **Org-Scoped Unique Device Identifier**: Partial unique index `gps_devices_org_identifier_active_uidx` enforces case-insensitive uniqueness on `(organization_id, lower(device_identifier)) WHERE deleted_at IS NULL`.
5. **ACTIVE Required for Assignment**: Both `registerGpsDeviceInTx` and `bindGpsDeviceToVehicleInTx` require `status === "ACTIVE"` when assigning a device to a vehicle.

---

## 2. Managing Devices via UI Workflows

### Option A: During Vehicle Creation & Editing

Users with both vehicle write permission (`vehicles:create` / `vehicles:update`) and `gps:manage` see the **GPS device assignment** section in [VehicleForm](../../components/vehicles/vehicle-form.tsx):

- **On Create** (`/transport/vehicles/new`):
  - `Do not assign a GPS device now` (`gpsMode=none`)
  - `Select an existing GPS device` (`gpsMode=assign_existing`): shows unbound `ACTIVE` devices in the organization, displays selected device metadata, and provides an expandable read-only inventory showing why already-assigned or inactive devices cannot be selected.
  - `Register a new GPS device & assign` (`gpsMode=register_new`): creates the vehicle, creates and binds the device, writes audit events, and updates `VehicleTrackingState` atomically inside one PostgreSQL transaction (`createVehicleWithGps`). On success, displays the one-time `vf_gps_...` Bearer token with a Copy button (and manual-select fallback) before navigating to the details page.
- **On Edit** (`/transport/vehicles/[id]/edit`):
  - Shows currently assigned device(s) (`PRIMARY`/`BACKUP`, health, `lastSeenAt`).
  - Supports `Keep current GPS assignment unchanged` (`keep`), `assign_existing` (add or replace), `register_new` (add or replace), or `unassign`.
  - **Confirmation Required**: Replacing or unassigning requires explicit `gpsConfirmChange` confirmation on both client and server (`validateVehicleGpsForm`) and **preserves all historical `gps_locations` and `trip_tracking_summaries`**.

### Option B: On Vehicle Details & Live Tracking Panels

Users with `gps:manage` (and `gps:override` for force overrides) can also manage devices directly from:
- `/transport/vehicles/[id]` -> **GPS device information** (`DeviceManagementPanel`)
- `/transport/tracking` -> bottom **GPS Sources & Failover** panel for the selected vehicle

---

## 3. Device Configuration Fields & Management API

REST endpoints implemented in [app/api/v1/transport/gps/devices/route.ts](../../app/api/v1/transport/gps/devices/route.ts) and [devices/[deviceId]/route.ts](../../app/api/v1/transport/gps/devices/[deviceId]/route.ts):

- `GET /api/v1/transport/gps/devices?vehicleId=<uuid>&includeAudits=1` (`gps:view`)
- `POST /api/v1/transport/gps/devices` (`gps:manage`) — registers a persistent device and returns `{ device, rawToken }` once.
- `PATCH /api/v1/transport/gps/devices/[deviceId]` (`gps:manage`) — supports `action`:
  - `"bind"`: binds an unbound `ACTIVE` device (`vehicleId`, `setPrimary`)
  - `"unbind"`: detaches device (`reason`), clears active/override pointers on `VehicleTrackingState`, preserves GPS history
  - `"setPrimary"`: promotes an `ACTIVE` bound device to primary
  - `"rotateToken"`: generates a new `vf_gps_...` token and invalidates the old hash immediately
  - `"updateConfig"`: updates `status` (`ACTIVE` | `INACTIVE` | `OFFLINE`), `priority` (`1..1000`), `autoFailoverEnabled`, `recoveryPolicy` (`MANUAL` | `AUTO_AFTER_HEALTHY`), `staleThresholdSeconds` (`10..86400`), `notes`

---

## 4. Authorization Boundaries

- Users with `vehicles:create`/`vehicles:update` who lack `gps:manage` (such as `SYSTEM_ADMINISTRATOR` or limited custom roles) can still manage vehicle fields (`gpsMode` stays `none`/`keep`), while server actions and `vehicle-service.ts` reject any GPS mutation attempt.
- Organization Admins (`org-admin`, `vice-org-admin`) do not hold operational GPS permissions (`gps:view`, `gps:manage`, `gps:override`) and only see tracking reports.

---

## Related Documentation

- [04 — GPS Ingestion API](04-gps-ingestion-api.md)
- [12 — GPS Source Priority & Failover](12-gps-source-priority-and-failover.md)
- [13 — GPS Security & Authentication](13-gps-security-and-authentication.md)
