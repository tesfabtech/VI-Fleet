-- Phase 2 of Vehicle Fuel & Energy Management migration:
-- 1. Extends vehicles with powertrain_type, battery_capacity_kwh, tank_capacity_liters (with safe backfill from fuel_type).
-- 2. Creates energy_requests table with composite tenant-safe foreign keys and constraints.
-- 3. Evolves fuel_records into unified energy_usage_records (preserving existing data if any).
-- 4. Creates energy_audit_events table for immutable transaction & request history.
-- 5. Provisions granular energy RBAC permissions and updates provision_organization_built_in_roles().

-- ============================================================
-- 1. EXTEND vehicles
-- ============================================================

ALTER TABLE "vehicles"
  ADD COLUMN IF NOT EXISTS "powertrain_type" "VehiclePowertrainType",
  ADD COLUMN IF NOT EXISTS "battery_capacity_kwh" DECIMAL(10, 2),
  ADD COLUMN IF NOT EXISTS "tank_capacity_liters" DECIMAL(10, 2);

ALTER TABLE "vehicles"
  ADD CONSTRAINT "vehicles_battery_capacity_kwh_chk"
  CHECK ("battery_capacity_kwh" IS NULL OR "battery_capacity_kwh" > 0);

ALTER TABLE "vehicles"
  ADD CONSTRAINT "vehicles_tank_capacity_liters_chk"
  CHECK ("tank_capacity_liters" IS NULL OR "tank_capacity_liters" > 0);

UPDATE "vehicles"
SET "powertrain_type" = CASE
  WHEN "fuel_type" IS NULL OR btrim("fuel_type") = '' THEN NULL
  WHEN lower("fuel_type") ~ '(plug[- ]?in|phev)' THEN 'PLUGIN_HYBRID'::"VehiclePowertrainType"
  WHEN lower("fuel_type") ~ '(hybrid|hev)' THEN 'HYBRID'::"VehiclePowertrainType"
  WHEN lower("fuel_type") ~ '(electric|\bev\b|\bbev\b)' THEN 'ELECTRIC'::"VehiclePowertrainType"
  WHEN lower("fuel_type") ~ 'diesel' THEN 'DIESEL'::"VehiclePowertrainType"
  WHEN lower("fuel_type") ~ '(petrol|gasoline|gas|benzine)' THEN 'PETROL'::"VehiclePowertrainType"
  ELSE NULL
END
WHERE "powertrain_type" IS NULL;

-- ============================================================
-- 2. CREATE energy_requests
-- ============================================================

CREATE TABLE "energy_requests" (
  "id" UUID NOT NULL,
  "organization_id" UUID NOT NULL,
  "vehicle_id" UUID NOT NULL,
  "energy_category" "EnergyCategory" NOT NULL,
  "energy_type" "EnergyType" NOT NULL,
  "requested_quantity" DECIMAL(12, 3) NOT NULL,
  "measurement_unit" "EnergyMeasurementUnit" NOT NULL,
  "estimated_unit_price" DECIMAL(12, 4),
  "estimated_total_cost" DECIMAL(14, 2),
  "request_date" TIMESTAMPTZ(6) NOT NULL,
  "purpose" VARCHAR(300) NOT NULL,
  "charging_source_type" "ChargingSourceType",
  "notes" TEXT,
  "requested_by_id" UUID NOT NULL,
  "reviewed_by_id" UUID,
  "approval_date" TIMESTAMPTZ(6),
  "rejection_reason" TEXT,
  "cancellation_reason" TEXT,
  "status" "EnergyRequestStatus" NOT NULL DEFAULT 'PENDING',
  "idempotency_key" VARCHAR(150),
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "deleted_at" TIMESTAMPTZ(6),

  CONSTRAINT "energy_requests_pkey" PRIMARY KEY ("id")
);

ALTER TABLE "energy_requests"
  ADD CONSTRAINT "energy_requests_requested_quantity_chk"
  CHECK ("requested_quantity" > 0);

ALTER TABLE "energy_requests"
  ADD CONSTRAINT "energy_requests_estimated_unit_price_chk"
  CHECK ("estimated_unit_price" IS NULL OR "estimated_unit_price" >= 0);

ALTER TABLE "energy_requests"
  ADD CONSTRAINT "energy_requests_estimated_total_cost_chk"
  CHECK ("estimated_total_cost" IS NULL OR "estimated_total_cost" >= 0);

ALTER TABLE "energy_requests"
  ADD CONSTRAINT "energy_requests_category_type_unit_chk"
  CHECK (
    ("energy_category" = 'FUEL'::"EnergyCategory" AND "energy_type" IN ('PETROL'::"EnergyType", 'DIESEL'::"EnergyType") AND "measurement_unit" = 'LITERS'::"EnergyMeasurementUnit")
    OR
    ("energy_category" = 'ELECTRICITY'::"EnergyCategory" AND "energy_type" = 'ELECTRICITY'::"EnergyType" AND "measurement_unit" = 'KWH'::"EnergyMeasurementUnit")
  );

CREATE UNIQUE INDEX "energy_requests_organization_id_id_key"
  ON "energy_requests"("organization_id", "id");

CREATE UNIQUE INDEX "energy_requests_organization_id_idempotency_key_key"
  ON "energy_requests"("organization_id", "idempotency_key");

CREATE INDEX "energy_requests_organization_id_status_request_date_idx"
  ON "energy_requests"("organization_id", "status", "request_date" DESC);

CREATE INDEX "energy_requests_organization_id_vehicle_id_request_date_idx"
  ON "energy_requests"("organization_id", "vehicle_id", "request_date" DESC);

CREATE INDEX "energy_requests_organization_id_requested_by_id_idx"
  ON "energy_requests"("organization_id", "requested_by_id");

ALTER TABLE "energy_requests"
  ADD CONSTRAINT "energy_requests_organization_id_fkey"
  FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "energy_requests"
  ADD CONSTRAINT "energy_requests_organization_id_vehicle_id_fkey"
  FOREIGN KEY ("organization_id", "vehicle_id") REFERENCES "vehicles"("organization_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "energy_requests"
  ADD CONSTRAINT "energy_requests_organization_id_requested_by_id_fkey"
  FOREIGN KEY ("organization_id", "requested_by_id") REFERENCES "users"("organization_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "energy_requests"
  ADD CONSTRAINT "energy_requests_organization_id_reviewed_by_id_fkey"
  FOREIGN KEY ("organization_id", "reviewed_by_id") REFERENCES "users"("organization_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- ============================================================
-- 3. EVOLVE fuel_records INTO energy_usage_records
-- ============================================================

ALTER TABLE "fuel_records" RENAME TO "energy_usage_records";
ALTER TABLE "energy_usage_records" RENAME CONSTRAINT "fuel_records_pkey" TO "energy_usage_records_pkey";
ALTER TABLE "energy_usage_records" RENAME CONSTRAINT "fuel_records_organization_id_fkey" TO "energy_usage_records_organization_id_fkey";
ALTER TABLE "energy_usage_records" RENAME CONSTRAINT "fuel_records_organization_id_vehicle_id_fkey" TO "energy_usage_records_organization_id_vehicle_id_fkey";

DROP INDEX IF EXISTS "fuel_records_organization_id_vehicle_id_fuel_date_idx";
DROP INDEX IF EXISTS "fuel_records_organization_id_vehicle_id_idx";

ALTER TABLE "energy_usage_records" RENAME COLUMN "fuel_date" TO "transaction_date";
ALTER TABLE "energy_usage_records" RENAME COLUMN "quantity_liters" TO "quantity";
ALTER TABLE "energy_usage_records" RENAME COLUMN "price_per_liter" TO "unit_price";
ALTER TABLE "energy_usage_records" RENAME COLUMN "station_name" TO "station_provider";

ALTER TABLE "energy_usage_records"
  ADD COLUMN "energy_request_id" UUID,
  ADD COLUMN "trip_id" UUID,
  ADD COLUMN "energy_category" "EnergyCategory",
  ADD COLUMN "energy_type" "EnergyType",
  ADD COLUMN "measurement_unit" "EnergyMeasurementUnit",
  ADD COLUMN "is_zero_cost" BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN "odometer_correction_reason" TEXT,
  ADD COLUMN "charging_source_type" "ChargingSourceType",
  ADD COLUMN "charging_session_duration_minutes" INTEGER,
  ADD COLUMN "payment_reference" VARCHAR(150),
  ADD COLUMN "receipt_storage_key" VARCHAR(500),
  ADD COLUMN "receipt_file_name" VARCHAR(255),
  ADD COLUMN "receipt_mime_type" VARCHAR(100),
  ADD COLUMN "receipt_size_bytes" INTEGER,
  ADD COLUMN "recorded_by_id" UUID,
  ADD COLUMN "updated_by_id" UUID,
  ADD COLUMN "idempotency_key" VARCHAR(150);

-- Safe backfill if any rows existed in fuel_records
UPDATE "energy_usage_records"
SET
  "energy_category" = CASE
    WHEN lower(COALESCE("fuel_type", '')) ~ '(elec|kwh|ev)' THEN 'ELECTRICITY'::"EnergyCategory"
    ELSE 'FUEL'::"EnergyCategory"
  END,
  "energy_type" = CASE
    WHEN lower(COALESCE("fuel_type", '')) ~ '(elec|kwh|ev)' THEN 'ELECTRICITY'::"EnergyType"
    WHEN lower(COALESCE("fuel_type", '')) ~ 'diesel' THEN 'DIESEL'::"EnergyType"
    ELSE 'PETROL'::"EnergyType"
  END,
  "measurement_unit" = CASE
    WHEN lower(COALESCE("fuel_type", '')) ~ '(elec|kwh|ev)' THEN 'KWH'::"EnergyMeasurementUnit"
    ELSE 'LITERS'::"EnergyMeasurementUnit"
  END,
  "unit_price" = COALESCE("unit_price", 0),
  "total_cost" = COALESCE("total_cost", ROUND("quantity" * COALESCE("unit_price", 0), 2)),
  "is_zero_cost" = (COALESCE("total_cost", ROUND("quantity" * COALESCE("unit_price", 0), 2)) = 0);

ALTER TABLE "energy_usage_records"
  ALTER COLUMN "energy_category" SET NOT NULL,
  ALTER COLUMN "energy_type" SET NOT NULL,
  ALTER COLUMN "measurement_unit" SET NOT NULL,
  ALTER COLUMN "unit_price" TYPE DECIMAL(12, 4),
  ALTER COLUMN "unit_price" SET DEFAULT 0,
  ALTER COLUMN "unit_price" SET NOT NULL,
  ALTER COLUMN "total_cost" TYPE DECIMAL(14, 2),
  ALTER COLUMN "total_cost" SET DEFAULT 0,
  ALTER COLUMN "total_cost" SET NOT NULL,
  ALTER COLUMN "updated_at" SET DEFAULT CURRENT_TIMESTAMP;

ALTER TABLE "energy_usage_records" DROP COLUMN "fuel_type";

ALTER TABLE "energy_usage_records"
  ADD CONSTRAINT "energy_usage_records_quantity_chk"
  CHECK ("quantity" > 0);

ALTER TABLE "energy_usage_records"
  ADD CONSTRAINT "energy_usage_records_unit_price_chk"
  CHECK ("unit_price" >= 0);

ALTER TABLE "energy_usage_records"
  ADD CONSTRAINT "energy_usage_records_total_cost_chk"
  CHECK ("total_cost" >= 0);

ALTER TABLE "energy_usage_records"
  ADD CONSTRAINT "energy_usage_records_duration_chk"
  CHECK ("charging_session_duration_minutes" IS NULL OR "charging_session_duration_minutes" >= 0);

ALTER TABLE "energy_usage_records"
  ADD CONSTRAINT "energy_usage_records_category_type_unit_chk"
  CHECK (
    ("energy_category" = 'FUEL'::"EnergyCategory" AND "energy_type" IN ('PETROL'::"EnergyType", 'DIESEL'::"EnergyType") AND "measurement_unit" = 'LITERS'::"EnergyMeasurementUnit")
    OR
    ("energy_category" = 'ELECTRICITY'::"EnergyCategory" AND "energy_type" = 'ELECTRICITY'::"EnergyType" AND "measurement_unit" = 'KWH'::"EnergyMeasurementUnit")
  );

CREATE UNIQUE INDEX "energy_usage_records_organization_id_id_key"
  ON "energy_usage_records"("organization_id", "id");

CREATE UNIQUE INDEX "energy_usage_records_organization_id_idempotency_key_key"
  ON "energy_usage_records"("organization_id", "idempotency_key");

CREATE UNIQUE INDEX "energy_usage_records_one_active_per_request_uidx"
  ON "energy_usage_records"("organization_id", "energy_request_id")
  WHERE "energy_request_id" IS NOT NULL AND "deleted_at" IS NULL;

CREATE INDEX "energy_usage_records_organization_id_vehicle_id_transaction_d_idx"
  ON "energy_usage_records"("organization_id", "vehicle_id", "transaction_date" DESC);

CREATE INDEX "energy_usage_records_organization_id_energy_category_transact_idx"
  ON "energy_usage_records"("organization_id", "energy_category", "transaction_date" DESC);

CREATE INDEX "energy_usage_records_organization_id_energy_type_transaction__idx"
  ON "energy_usage_records"("organization_id", "energy_type", "transaction_date" DESC);

CREATE INDEX "energy_usage_records_organization_id_transaction_date_idx"
  ON "energy_usage_records"("organization_id", "transaction_date" DESC);

CREATE INDEX "energy_usage_records_organization_id_energy_request_id_idx"
  ON "energy_usage_records"("organization_id", "energy_request_id");

ALTER TABLE "energy_usage_records"
  ADD CONSTRAINT "energy_usage_records_organization_id_energy_request_id_fkey"
  FOREIGN KEY ("organization_id", "energy_request_id") REFERENCES "energy_requests"("organization_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "energy_usage_records"
  ADD CONSTRAINT "energy_usage_records_organization_id_trip_id_fkey"
  FOREIGN KEY ("organization_id", "trip_id") REFERENCES "trips"("organization_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "energy_usage_records"
  ADD CONSTRAINT "energy_usage_records_organization_id_recorded_by_id_fkey"
  FOREIGN KEY ("organization_id", "recorded_by_id") REFERENCES "users"("organization_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "energy_usage_records"
  ADD CONSTRAINT "energy_usage_records_organization_id_updated_by_id_fkey"
  FOREIGN KEY ("organization_id", "updated_by_id") REFERENCES "users"("organization_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- ============================================================
-- 4. CREATE energy_audit_events
-- ============================================================

CREATE TABLE "energy_audit_events" (
  "id" UUID NOT NULL,
  "organization_id" UUID NOT NULL,
  "entity_type" VARCHAR(50) NOT NULL,
  "usage_record_id" UUID,
  "energy_request_id" UUID,
  "action" "EnergyAuditAction" NOT NULL,
  "actor_id" UUID,
  "actor_label" VARCHAR(150) NOT NULL,
  "reason" TEXT,
  "previous_values" JSONB,
  "new_values" JSONB,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "energy_audit_events_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "energy_audit_events_organization_id_created_at_idx"
  ON "energy_audit_events"("organization_id", "created_at" DESC);

CREATE INDEX "energy_audit_events_organization_id_usage_record_id_created_idx"
  ON "energy_audit_events"("organization_id", "usage_record_id", "created_at" DESC);

CREATE INDEX "energy_audit_events_organization_id_energy_request_id_creat_idx"
  ON "energy_audit_events"("organization_id", "energy_request_id", "created_at" DESC);

ALTER TABLE "energy_audit_events"
  ADD CONSTRAINT "energy_audit_events_organization_id_fkey"
  FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "energy_audit_events"
  ADD CONSTRAINT "energy_audit_events_organization_id_usage_record_id_fkey"
  FOREIGN KEY ("organization_id", "usage_record_id") REFERENCES "energy_usage_records"("organization_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "energy_audit_events"
  ADD CONSTRAINT "energy_audit_events_organization_id_energy_request_id_fkey"
  FOREIGN KEY ("organization_id", "energy_request_id") REFERENCES "energy_requests"("organization_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "energy_audit_events"
  ADD CONSTRAINT "energy_audit_events_organization_id_actor_id_fkey"
  FOREIGN KEY ("organization_id", "actor_id") REFERENCES "users"("organization_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- ============================================================
-- 5. ENERGY RBAC PERMISSIONS & BUILT-IN ROLE PROVISIONING
-- ============================================================

INSERT INTO permissions (id, code, name, description, category, is_platform_only, created_at, updated_at)
VALUES
  (gen_random_uuid(), 'energy:view', 'View Energy Management', 'View vehicle fuel and electricity usage history, requests, and energy overview.', 'Fuel & Expenses', FALSE, NOW(), NOW()),
  (gen_random_uuid(), 'energy:record', 'Record Energy Usage', 'Record and update fuel purchases and EV charging transactions for compatible vehicles.', 'Fuel & Expenses', FALSE, NOW(), NOW()),
  (gen_random_uuid(), 'energy:request', 'Submit Energy Requests', 'Create and cancel vehicle fuel or electricity charging requests.', 'Fuel & Expenses', FALSE, NOW(), NOW()),
  (gen_random_uuid(), 'energy:approve', 'Approve Energy Requests', 'Approve or reject pending vehicle fuel and electricity requests.', 'Fuel & Expenses', FALSE, NOW(), NOW())
ON CONFLICT (code) DO UPDATE SET
  name = EXCLUDED.name,
  description = EXCLUDED.description,
  category = EXCLUDED.category,
  updated_at = NOW();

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
      ('energy:view'), ('energy:record'), ('energy:request'), ('energy:approve'),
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
          'fuel:manage', 'energy:view', 'energy:record', 'energy:request', 'energy:approve',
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
          'fuel:manage', 'energy:view', 'energy:record', 'energy:request', 'energy:approve',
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
