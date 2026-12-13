-- Phase 2 of Issue #13 additive schema migration:
-- Extends gps_devices and gps_locations, adds smartphone_tracking_sessions,
-- vehicle_tracking_states, trip_tracking_summaries, gps_device_audit_events,
-- updates geofence_events.gps_location_id FK to ON DELETE SET NULL for 35-day raw retention,
-- and provisions GPS RBAC permissions with reports-only separation for org-admin / vice-org-admin.

-- ============================================================
-- 1. PRECONDITIONS FOR EXTENDING EXISTING GPS TABLES
-- ============================================================

DO $$
DECLARE
  v_dup_devices INT;
BEGIN
  SELECT COUNT(*) INTO v_dup_devices
  FROM (
    SELECT organization_id, lower(device_identifier)
    FROM gps_devices
    WHERE deleted_at IS NULL
    GROUP BY organization_id, lower(device_identifier)
    HAVING COUNT(*) > 1
  ) d;

  IF v_dup_devices > 0 THEN
    RAISE EXCEPTION 'Issue #13 migration precondition failed: % duplicate active device_identifier(s) exist in gps_devices.', v_dup_devices;
  END IF;
END $$;

-- ============================================================
-- 2. EXTEND gps_devices
-- ============================================================

ALTER TABLE "gps_devices"
  ADD COLUMN IF NOT EXISTS "source_type" "GPSSourceType" NOT NULL DEFAULT 'HARDWARE',
  ADD COLUMN IF NOT EXISTS "connection_status" "GPSConnectionStatus" NOT NULL DEFAULT 'UNKNOWN',
  ADD COLUMN IF NOT EXISTS "is_primary" BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS "priority" INTEGER NOT NULL DEFAULT 100,
  ADD COLUMN IF NOT EXISTS "auto_failover_enabled" BOOLEAN NOT NULL DEFAULT TRUE,
  ADD COLUMN IF NOT EXISTS "recovery_policy" "GPSSourceRecoveryPolicy" NOT NULL DEFAULT 'MANUAL',
  ADD COLUMN IF NOT EXISTS "stale_threshold_seconds" INTEGER NOT NULL DEFAULT 180,
  ADD COLUMN IF NOT EXISTS "consecutive_healthy_pings" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "auth_token_hash" VARCHAR(255),
  ADD COLUMN IF NOT EXISTS "auth_token_prefix" VARCHAR(16),
  ADD COLUMN IF NOT EXISTS "last_location_at" TIMESTAMPTZ(6),
  ADD COLUMN IF NOT EXISTS "last_disconnected_at" TIMESTAMPTZ(6),
  ADD COLUMN IF NOT EXISTS "last_latitude" DECIMAL(10, 7),
  ADD COLUMN IF NOT EXISTS "last_longitude" DECIMAL(10, 7);

ALTER TABLE "gps_devices"
  ADD CONSTRAINT "gps_devices_persistent_source_type_check"
  CHECK ("source_type" <> 'SMARTPHONE');

ALTER TABLE "gps_devices"
  ADD CONSTRAINT "gps_devices_stale_threshold_check"
  CHECK ("stale_threshold_seconds" >= 10 AND "stale_threshold_seconds" <= 86400);

CREATE INDEX IF NOT EXISTS "gps_devices_organization_id_vehicle_id_idx"
  ON "gps_devices"("organization_id", "vehicle_id");

CREATE INDEX IF NOT EXISTS "gps_devices_organization_id_deleted_at_idx"
  ON "gps_devices"("organization_id", "deleted_at");

CREATE UNIQUE INDEX "gps_devices_org_identifier_active_uidx"
  ON "gps_devices"("organization_id", lower("device_identifier"))
  WHERE "deleted_at" IS NULL;

CREATE UNIQUE INDEX "gps_devices_one_primary_per_vehicle_uidx"
  ON "gps_devices"("organization_id", "vehicle_id")
  WHERE "is_primary" = TRUE AND "deleted_at" IS NULL AND "vehicle_id" IS NOT NULL;

CREATE UNIQUE INDEX "gps_devices_auth_token_hash_uidx"
  ON "gps_devices"("auth_token_hash")
  WHERE "auth_token_hash" IS NOT NULL AND "deleted_at" IS NULL;

-- ============================================================
-- 3. CREATE smartphone_tracking_sessions
-- ============================================================

CREATE TABLE "smartphone_tracking_sessions" (
  "id" UUID NOT NULL,
  "organization_id" UUID NOT NULL,
  "trip_id" UUID NOT NULL,
  "driver_id" UUID NOT NULL,
  "vehicle_id" UUID NOT NULL,
  "user_id" UUID NOT NULL,
  "client_device_label" VARCHAR(150),
  "client_session_key" VARCHAR(100),
  "status" "SmartphoneTrackingSessionStatus" NOT NULL DEFAULT 'ACTIVE',
  "started_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "last_ping_at" TIMESTAMPTZ(6),
  "ended_at" TIMESTAMPTZ(6),
  "end_reason" "SmartphoneTrackingEndReason",
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "smartphone_tracking_sessions_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "smartphone_tracking_sessions_organization_id_id_key"
  ON "smartphone_tracking_sessions"("organization_id", "id");

CREATE INDEX "smartphone_tracking_sessions_organization_id_trip_id_status_idx"
  ON "smartphone_tracking_sessions"("organization_id", "trip_id", "status");

CREATE INDEX "smartphone_tracking_sessions_organization_id_driver_id_statu_idx"
  ON "smartphone_tracking_sessions"("organization_id", "driver_id", "status");

CREATE INDEX "smartphone_tracking_sessions_organization_id_vehicle_id_stat_idx"
  ON "smartphone_tracking_sessions"("organization_id", "vehicle_id", "status");

CREATE UNIQUE INDEX "smartphone_tracking_sessions_one_active_per_trip_uidx"
  ON "smartphone_tracking_sessions"("organization_id", "trip_id")
  WHERE "status" = 'ACTIVE';

ALTER TABLE "smartphone_tracking_sessions"
  ADD CONSTRAINT "smartphone_tracking_sessions_organization_id_fkey"
  FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "smartphone_tracking_sessions"
  ADD CONSTRAINT "smartphone_tracking_sessions_organization_id_trip_id_fkey"
  FOREIGN KEY ("organization_id", "trip_id") REFERENCES "trips"("organization_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "smartphone_tracking_sessions"
  ADD CONSTRAINT "smartphone_tracking_sessions_organization_id_driver_id_fkey"
  FOREIGN KEY ("organization_id", "driver_id") REFERENCES "drivers"("organization_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "smartphone_tracking_sessions"
  ADD CONSTRAINT "smartphone_tracking_sessions_organization_id_vehicle_id_fkey"
  FOREIGN KEY ("organization_id", "vehicle_id") REFERENCES "vehicles"("organization_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "smartphone_tracking_sessions"
  ADD CONSTRAINT "smartphone_tracking_sessions_organization_id_user_id_fkey"
  FOREIGN KEY ("organization_id", "user_id") REFERENCES "users"("organization_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- ============================================================
-- 4. CREATE vehicle_tracking_states
-- ============================================================

CREATE TABLE "vehicle_tracking_states" (
  "id" UUID NOT NULL,
  "organization_id" UUID NOT NULL,
  "vehicle_id" UUID NOT NULL,
  "active_source_type" "GPSSourceType",
  "active_gps_device_id" UUID,
  "is_fallback_active" BOOLEAN NOT NULL DEFAULT FALSE,
  "manual_override_device_id" UUID,
  "manual_override_by_id" UUID,
  "manual_override_at" TIMESTAMPTZ(6),
  "manual_override_reason" TEXT,
  "primary_recovered_pending" BOOLEAN NOT NULL DEFAULT FALSE,
  "tracking_status" "VehicleTrackingStatus" NOT NULL DEFAULT 'UNTRACKED',
  "movement_status" "VehicleMovementStatus" NOT NULL DEFAULT 'UNKNOWN',
  "latitude" DECIMAL(10, 7),
  "longitude" DECIMAL(10, 7),
  "speed" DECIMAL(10, 2),
  "heading" DECIMAL(6, 2),
  "altitude" DECIMAL(10, 2),
  "accuracy" DECIMAL(10, 2),
  "ignition_status" BOOLEAN,
  "last_recorded_at" TIMESTAMPTZ(6),
  "last_received_at" TIMESTAMPTZ(6),
  "active_trip_id" UUID,
  "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "vehicle_tracking_states_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "vehicle_tracking_states_vehicle_id_key"
  ON "vehicle_tracking_states"("vehicle_id");

CREATE UNIQUE INDEX "vehicle_tracking_states_organization_id_vehicle_id_key"
  ON "vehicle_tracking_states"("organization_id", "vehicle_id");

CREATE INDEX "vehicle_tracking_states_organization_id_tracking_status_idx"
  ON "vehicle_tracking_states"("organization_id", "tracking_status");

CREATE INDEX "vehicle_tracking_states_organization_id_updated_at_idx"
  ON "vehicle_tracking_states"("organization_id", "updated_at");

ALTER TABLE "vehicle_tracking_states"
  ADD CONSTRAINT "vehicle_tracking_states_organization_id_fkey"
  FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "vehicle_tracking_states"
  ADD CONSTRAINT "vehicle_tracking_states_organization_id_vehicle_id_fkey"
  FOREIGN KEY ("organization_id", "vehicle_id") REFERENCES "vehicles"("organization_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "vehicle_tracking_states"
  ADD CONSTRAINT "vehicle_tracking_states_organization_id_active_gps_device__fkey"
  FOREIGN KEY ("organization_id", "active_gps_device_id") REFERENCES "gps_devices"("organization_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "vehicle_tracking_states"
  ADD CONSTRAINT "vehicle_tracking_states_organization_id_manual_override_de_fkey"
  FOREIGN KEY ("organization_id", "manual_override_device_id") REFERENCES "gps_devices"("organization_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "vehicle_tracking_states"
  ADD CONSTRAINT "vehicle_tracking_states_organization_id_manual_override_by_fkey"
  FOREIGN KEY ("organization_id", "manual_override_by_id") REFERENCES "users"("organization_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "vehicle_tracking_states"
  ADD CONSTRAINT "vehicle_tracking_states_organization_id_active_trip_id_fkey"
  FOREIGN KEY ("organization_id", "active_trip_id") REFERENCES "trips"("organization_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- ============================================================
-- 5. EXTEND gps_locations & UPDATE geofence_events FK FOR RETENTION
-- ============================================================

ALTER TABLE "gps_locations"
  ADD COLUMN IF NOT EXISTS "source_type" "GPSSourceType" NOT NULL DEFAULT 'HARDWARE',
  ADD COLUMN IF NOT EXISTS "trip_id" UUID,
  ADD COLUMN IF NOT EXISTS "tracking_session_id" UUID,
  ADD COLUMN IF NOT EXISTS "is_moving" BOOLEAN,
  ADD COLUMN IF NOT EXISTS "idempotency_key" VARCHAR(150);

CREATE INDEX IF NOT EXISTS "gps_locations_organization_id_trip_id_recorded_at_idx"
  ON "gps_locations"("organization_id", "trip_id", "recorded_at" ASC);

CREATE INDEX IF NOT EXISTS "gps_locations_organization_id_tracking_session_id_recorded_idx"
  ON "gps_locations"("organization_id", "tracking_session_id", "recorded_at" DESC);

CREATE INDEX IF NOT EXISTS "gps_locations_received_at_idx"
  ON "gps_locations"("received_at");

CREATE UNIQUE INDEX "gps_locations_device_recorded_at_uidx"
  ON "gps_locations"("organization_id", "gps_device_id", "recorded_at")
  WHERE "gps_device_id" IS NOT NULL;

CREATE UNIQUE INDEX "gps_locations_session_recorded_at_uidx"
  ON "gps_locations"("organization_id", "tracking_session_id", "recorded_at")
  WHERE "tracking_session_id" IS NOT NULL;

CREATE UNIQUE INDEX "gps_locations_device_idempotency_uidx"
  ON "gps_locations"("organization_id", "gps_device_id", "idempotency_key")
  WHERE "gps_device_id" IS NOT NULL AND "idempotency_key" IS NOT NULL;

CREATE UNIQUE INDEX "gps_locations_session_idempotency_uidx"
  ON "gps_locations"("organization_id", "tracking_session_id", "idempotency_key")
  WHERE "tracking_session_id" IS NOT NULL AND "idempotency_key" IS NOT NULL;

ALTER TABLE "gps_locations"
  ADD CONSTRAINT "gps_locations_organization_id_trip_id_fkey"
  FOREIGN KEY ("organization_id", "trip_id") REFERENCES "trips"("organization_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "gps_locations"
  ADD CONSTRAINT "gps_locations_organization_id_tracking_session_id_fkey"
  FOREIGN KEY ("organization_id", "tracking_session_id") REFERENCES "smartphone_tracking_sessions"("organization_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Allow 35-day raw GPS purge without deleting historical GeofenceEvent rows
ALTER TABLE "geofence_events"
  DROP CONSTRAINT IF EXISTS "geofence_events_gps_location_id_fkey";

ALTER TABLE "geofence_events"
  ADD CONSTRAINT "geofence_events_gps_location_id_fkey"
  FOREIGN KEY ("gps_location_id") REFERENCES "gps_locations"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- ============================================================
-- 6. CREATE trip_tracking_summaries (70-day retention)
-- ============================================================

CREATE TABLE "trip_tracking_summaries" (
  "id" UUID NOT NULL,
  "organization_id" UUID NOT NULL,
  "trip_id" UUID NOT NULL,
  "point_count" INTEGER NOT NULL DEFAULT 0,
  "first_recorded_at" TIMESTAMPTZ(6),
  "last_recorded_at" TIMESTAMPTZ(6),
  "start_latitude" DECIMAL(10, 7),
  "start_longitude" DECIMAL(10, 7),
  "end_latitude" DECIMAL(10, 7),
  "end_longitude" DECIMAL(10, 7),
  "gps_distance_km" DECIMAL(12, 2),
  "max_speed_kmh" DECIMAL(10, 2),
  "avg_speed_kmh" DECIMAL(10, 2),
  "moving_duration_seconds" INTEGER NOT NULL DEFAULT 0,
  "stationary_duration_seconds" INTEGER NOT NULL DEFAULT 0,
  "route_geometry" JSONB,
  "source_types_used" "GPSSourceType"[] NOT NULL DEFAULT ARRAY[]::"GPSSourceType"[],
  "finalized_at" TIMESTAMPTZ(6),
  "expires_at" TIMESTAMPTZ(6),
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "trip_tracking_summaries_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "trip_tracking_summaries_organization_id_trip_id_key"
  ON "trip_tracking_summaries"("organization_id", "trip_id");

CREATE INDEX "trip_tracking_summaries_organization_id_finalized_at_idx"
  ON "trip_tracking_summaries"("organization_id", "finalized_at" DESC);

CREATE INDEX "trip_tracking_summaries_expires_at_idx"
  ON "trip_tracking_summaries"("expires_at");

ALTER TABLE "trip_tracking_summaries"
  ADD CONSTRAINT "trip_tracking_summaries_organization_id_fkey"
  FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "trip_tracking_summaries"
  ADD CONSTRAINT "trip_tracking_summaries_organization_id_trip_id_fkey"
  FOREIGN KEY ("organization_id", "trip_id") REFERENCES "trips"("organization_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- ============================================================
-- 7. CREATE gps_device_audit_events (platform audit retention)
-- ============================================================

CREATE TABLE "gps_device_audit_events" (
  "id" UUID NOT NULL,
  "organization_id" UUID NOT NULL,
  "gps_device_id" UUID,
  "vehicle_id" UUID,
  "actor_id" UUID,
  "actor_label" VARCHAR(150) NOT NULL,
  "action" "GPSDeviceAuditAction" NOT NULL,
  "reason" TEXT,
  "metadata" JSONB,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "gps_device_audit_events_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "gps_device_audit_events_organization_id_created_at_idx"
  ON "gps_device_audit_events"("organization_id", "created_at" DESC);

CREATE INDEX "gps_device_audit_events_organization_id_gps_device_id_crea_idx"
  ON "gps_device_audit_events"("organization_id", "gps_device_id", "created_at" DESC);

CREATE INDEX "gps_device_audit_events_organization_id_vehicle_id_created_idx"
  ON "gps_device_audit_events"("organization_id", "vehicle_id", "created_at" DESC);

ALTER TABLE "gps_device_audit_events"
  ADD CONSTRAINT "gps_device_audit_events_organization_id_fkey"
  FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "gps_device_audit_events"
  ADD CONSTRAINT "gps_device_audit_events_gps_device_id_fkey"
  FOREIGN KEY ("gps_device_id") REFERENCES "gps_devices"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "gps_device_audit_events"
  ADD CONSTRAINT "gps_device_audit_events_vehicle_id_fkey"
  FOREIGN KEY ("vehicle_id") REFERENCES "vehicles"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "gps_device_audit_events"
  ADD CONSTRAINT "gps_device_audit_events_actor_id_fkey"
  FOREIGN KEY ("actor_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- ============================================================
-- 8. GPS RBAC PERMISSIONS & BUILT-IN ROLE PROVISIONING
-- ============================================================

INSERT INTO permissions (id, code, name, description, category, is_platform_only, created_at, updated_at)
VALUES
  (gen_random_uuid(), 'gps:view', 'View Live GPS Tracking', 'View live vehicle map, current tracking statuses, and GPS source health.', 'GPS & Live Tracking', FALSE, NOW(), NOW()),
  (gen_random_uuid(), 'gps:manage', 'Manage GPS Devices & Sources', 'Register GPS sources, bind/unbind vehicles, configure failover, and rotate tokens.', 'GPS & Live Tracking', FALSE, NOW(), NOW()),
  (gen_random_uuid(), 'gps:override', 'Override Active GPS Source', 'Apply or clear manual primary source overrides and approve recovered primaries.', 'GPS & Live Tracking', FALSE, NOW(), NOW()),
  (gen_random_uuid(), 'gps:reports:view', 'View GPS Tracking Reports', 'View aggregated trip tracking summaries, route distances, and compliance reports.', 'GPS & Live Tracking', FALSE, NOW(), NOW())
ON CONFLICT (code) DO UPDATE SET
  name = EXCLUDED.name,
  description = EXCLUDED.description,
  category = EXCLUDED.category,
  updated_at = NOW();

-- Update built-in role provisioning so org-admin and vice-org-admin receive ONLY gps:reports:view
-- among GPS permissions (excluding operational gps:view, gps:manage, gps:override).
CREATE OR REPLACE FUNCTION provision_organization_built_in_roles(p_organization_id UUID)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_missing_count INT;
  v_role_id UUID;
  rec_role RECORD;
  rec_perm RECORD;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM organizations WHERE id = p_organization_id) THEN
    RAISE EXCEPTION 'Organization % not found', p_organization_id;
  END IF;

  SELECT COUNT(*) INTO v_missing_count
  FROM (
    VALUES
      ('org:view'), ('org:update'), ('org:roles:manage'), ('org:roles:assign'),
      ('org:users:manage'), ('org:departments:manage'),
      ('vehicles:view'), ('vehicles:create'), ('vehicles:update'), ('vehicles:delete'),
      ('drivers:view'), ('drivers:create'), ('drivers:update'), ('drivers:delete'),
      ('requests:view'), ('requests:create'), ('requests:cancel'), ('requests:approve'), ('requests:reject'),
      ('trips:view'), ('trips:dispatch'), ('trips:cancel'), ('trips:execute'),
      ('maintenance:view'), ('maintenance:create'), ('maintenance:update'), ('maintenance:delete'),
      ('fuel:manage'),
      ('gps:view'), ('gps:manage'), ('gps:override'), ('gps:reports:view')
  ) AS req(code)
  WHERE NOT EXISTS (
    SELECT 1 FROM permissions perm WHERE perm.code = req.code AND perm.is_platform_only = FALSE
  );

  IF v_missing_count > 0 THEN
    RAISE EXCEPTION 'Cannot provision built-in roles: % required baseline permissions are missing from the catalog', v_missing_count;
  END IF;

  FOR rec_role IN
    SELECT * FROM (VALUES
      ('Organization Administrator', 'org-admin', 'Full administrative access to organization resources, settings, and role management.', 'ORGANIZATION_ONLY'::"RoleScopeAllowed"),
      ('Vice Organization Administrator', 'vice-org-admin', 'Administrative support with operational delegation, excluding role and permission management.', 'ORGANIZATION_ONLY'::"RoleScopeAllowed"),
      ('Transport Manager', 'transport-manager', 'Full management of fleet operations, vehicles, drivers, requests, trips, and maintenance.', 'ORGANIZATION_ONLY'::"RoleScopeAllowed"),
      ('Vice Transport Manager', 'vice-transport-manager', 'Operational fleet management assisting the Transport Manager with matching baseline operational access.', 'ORGANIZATION_ONLY'::"RoleScopeAllowed"),
      ('Department User', 'department-user', 'Department-scoped member who submits and tracks transportation requests.', 'DEPARTMENT_ONLY'::"RoleScopeAllowed"),
      ('Driver', 'driver', 'Assigned vehicle operator who views trips, records trip progress, and reports incidents.', 'ORGANIZATION_ONLY'::"RoleScopeAllowed")
    ) AS t(name, slug, description, scope_allowed)
  LOOP
    INSERT INTO organization_roles (
      id, organization_id, name, slug, description, role_type, status, scope_allowed, is_system_role, created_at, updated_at
    )
    VALUES (
      gen_random_uuid(), p_organization_id, rec_role.name, rec_role.slug, rec_role.description, 'BUILT_IN', 'ACTIVE', rec_role.scope_allowed, TRUE, NOW(), NOW()
    )
    ON CONFLICT (organization_id, lower(slug)) WHERE deleted_at IS NULL
    DO UPDATE SET
      description = EXCLUDED.description,
      updated_at = NOW()
    RETURNING id INTO v_role_id;

    IF v_role_id IS NULL THEN
      SELECT id INTO v_role_id FROM organization_roles
      WHERE organization_id = p_organization_id AND lower(slug) = lower(rec_role.slug) AND deleted_at IS NULL;
    END IF;

    FOR rec_perm IN
      SELECT perm.id
      FROM permissions perm
      WHERE (
        (rec_role.slug = 'org-admin' AND perm.is_platform_only = FALSE AND perm.code NOT IN ('gps:view', 'gps:manage', 'gps:override'))
        OR
        (rec_role.slug = 'vice-org-admin' AND perm.is_platform_only = FALSE AND perm.code NOT IN ('org:roles:manage', 'gps:view', 'gps:manage', 'gps:override'))
        OR
        (rec_role.slug = 'transport-manager' AND perm.code IN (
          'org:view',
          'vehicles:view', 'vehicles:create', 'vehicles:update', 'vehicles:delete',
          'drivers:view', 'drivers:create', 'drivers:update', 'drivers:delete',
          'requests:view', 'requests:approve', 'requests:reject',
          'trips:view', 'trips:dispatch', 'trips:cancel', 'trips:execute',
          'maintenance:view', 'maintenance:create', 'maintenance:update', 'maintenance:delete',
          'fuel:manage',
          'gps:view', 'gps:manage', 'gps:override', 'gps:reports:view'
        ))
        OR
        (rec_role.slug = 'vice-transport-manager' AND perm.code IN (
          'org:view',
          'vehicles:view', 'vehicles:create', 'vehicles:update', 'vehicles:delete',
          'drivers:view', 'drivers:create', 'drivers:update', 'drivers:delete',
          'requests:view', 'requests:approve', 'requests:reject',
          'trips:view', 'trips:dispatch', 'trips:cancel', 'trips:execute',
          'maintenance:view', 'maintenance:create', 'maintenance:update', 'maintenance:delete',
          'fuel:manage',
          'gps:view', 'gps:manage', 'gps:override', 'gps:reports:view'
        ))
        OR
        (rec_role.slug = 'department-user' AND perm.code IN (
          'requests:view', 'requests:create', 'requests:cancel'
        ))
        OR
        (rec_role.slug = 'driver' AND perm.code IN (
          'trips:view', 'trips:execute'
        ))
      )
    LOOP
      INSERT INTO role_permissions (id, organization_id, role_id, permission_id, is_baseline, created_at)
      VALUES (gen_random_uuid(), p_organization_id, v_role_id, rec_perm.id, TRUE, NOW())
      ON CONFLICT (role_id, permission_id) DO NOTHING;
    END LOOP;
  END LOOP;

  -- Provision protected VI-Fleet system default workflow cleanly
  PERFORM provision_organization_system_default_workflow(p_organization_id);
END;
$$;

ALTER FUNCTION provision_organization_built_in_roles(UUID) OWNER TO vifleet_rbac_provisioner;

DO $$
DECLARE
  rec_org RECORD;
BEGIN
  FOR rec_org IN
    SELECT id FROM organizations WHERE deleted_at IS NULL
  LOOP
    PERFORM provision_organization_built_in_roles(rec_org.id);
  END LOOP;
END $$;
