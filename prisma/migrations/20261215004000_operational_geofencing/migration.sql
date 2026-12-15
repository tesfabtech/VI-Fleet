-- CreateEnum
CREATE TYPE "GeofencePurpose" AS ENUM ('OPERATIONAL', 'RESTRICTED');

-- CreateEnum
CREATE TYPE "GeofenceRestrictionRule" AS ENUM ('NO_ENTRY', 'NO_EXIT');

-- CreateEnum
CREATE TYPE "GeofenceVehicleScope" AS ENUM ('ALL_ORGANIZATION_VEHICLES', 'SELECTED_VEHICLES');

-- CreateEnum
CREATE TYPE "GeofencePositionStatus" AS ENUM ('UNKNOWN', 'INSIDE', 'OUTSIDE');

-- AlterTable: geofences
ALTER TABLE "geofences"
    ADD COLUMN "purpose" "GeofencePurpose" NOT NULL DEFAULT 'OPERATIONAL',
    ADD COLUMN "restriction_rule" "GeofenceRestrictionRule",
    ADD COLUMN "vehicle_scope" "GeofenceVehicleScope" NOT NULL DEFAULT 'ALL_ORGANIZATION_VEHICLES',
    ADD COLUMN "alert_on_entry" BOOLEAN NOT NULL DEFAULT true,
    ADD COLUMN "alert_on_exit" BOOLEAN NOT NULL DEFAULT true,
    ADD COLUMN "violation_alert_enabled" BOOLEAN NOT NULL DEFAULT true,
    ADD COLUMN "violation_alert_severity" "AlertSeverity" NOT NULL DEFAULT 'CRITICAL';

ALTER TABLE "geofences"
    ADD CONSTRAINT "geofences_purpose_restriction_rule_chk"
    CHECK (
        ("purpose" = 'RESTRICTED'::"GeofencePurpose" AND "restriction_rule" IS NOT NULL)
        OR ("purpose" = 'OPERATIONAL'::"GeofencePurpose" AND "restriction_rule" IS NULL)
    );

CREATE INDEX "geofences_organization_id_deleted_at_status_idx"
    ON "geofences"("organization_id", "deleted_at", "status");

-- CreateTable: geofence_vehicle_assignments
CREATE TABLE "geofence_vehicle_assignments" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "geofence_id" UUID NOT NULL,
    "vehicle_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "geofence_vehicle_assignments_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "geofence_vehicle_assignments_organization_id_vehicle_id_idx"
    ON "geofence_vehicle_assignments"("organization_id", "vehicle_id");

CREATE UNIQUE INDEX "geofence_vehicle_assignments_organization_id_geofence_id_ve_key"
    ON "geofence_vehicle_assignments"("organization_id", "geofence_id", "vehicle_id");

ALTER TABLE "geofence_vehicle_assignments"
    ADD CONSTRAINT "geofence_vehicle_assignments_organization_id_fkey"
    FOREIGN KEY ("organization_id") REFERENCES "organizations"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "geofence_vehicle_assignments"
    ADD CONSTRAINT "geofence_vehicle_assignments_organization_id_geofence_id_fkey"
    FOREIGN KEY ("organization_id", "geofence_id") REFERENCES "geofences"("organization_id", "id")
    ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "geofence_vehicle_assignments"
    ADD CONSTRAINT "geofence_vehicle_assignments_organization_id_vehicle_id_fkey"
    FOREIGN KEY ("organization_id", "vehicle_id") REFERENCES "vehicles"("organization_id", "id")
    ON DELETE RESTRICT ON UPDATE CASCADE;

-- CreateTable: geofence_vehicle_states
CREATE TABLE "geofence_vehicle_states" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "geofence_id" UUID NOT NULL,
    "vehicle_id" UUID NOT NULL,
    "position_status" "GeofencePositionStatus" NOT NULL DEFAULT 'UNKNOWN',
    "last_evaluated_at" TIMESTAMPTZ(6),
    "last_evaluated_lat" DECIMAL(10,7),
    "last_evaluated_lng" DECIMAL(10,7),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "geofence_vehicle_states_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "geofence_vehicle_states_organization_id_vehicle_id_idx"
    ON "geofence_vehicle_states"("organization_id", "vehicle_id");

CREATE INDEX "geofence_vehicle_states_organization_id_geofence_id_positio_idx"
    ON "geofence_vehicle_states"("organization_id", "geofence_id", "position_status");

CREATE UNIQUE INDEX "geofence_vehicle_states_organization_id_geofence_id_vehicle_key"
    ON "geofence_vehicle_states"("organization_id", "geofence_id", "vehicle_id");

ALTER TABLE "geofence_vehicle_states"
    ADD CONSTRAINT "geofence_vehicle_states_organization_id_fkey"
    FOREIGN KEY ("organization_id") REFERENCES "organizations"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "geofence_vehicle_states"
    ADD CONSTRAINT "geofence_vehicle_states_organization_id_geofence_id_fkey"
    FOREIGN KEY ("organization_id", "geofence_id") REFERENCES "geofences"("organization_id", "id")
    ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "geofence_vehicle_states"
    ADD CONSTRAINT "geofence_vehicle_states_organization_id_vehicle_id_fkey"
    FOREIGN KEY ("organization_id", "vehicle_id") REFERENCES "vehicles"("organization_id", "id")
    ON DELETE RESTRICT ON UPDATE CASCADE;

-- AlterTable: geofence_events
ALTER TABLE "geofence_events"
    ADD COLUMN "violation_type" "GeofenceRestrictionRule",
    ADD COLUMN "is_inferred_pass_through" BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN "idempotency_key" VARCHAR(255);

CREATE UNIQUE INDEX "geofence_events_organization_id_idempotency_key_key"
    ON "geofence_events"("organization_id", "idempotency_key");
