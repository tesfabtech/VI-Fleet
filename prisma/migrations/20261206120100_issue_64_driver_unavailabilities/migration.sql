-- Phase 2 of Issue #64 additive schema migration:
-- Driver leave and unavailability management table with composite tenant isolation FKs,
-- date-range check constraint, and query indexes.

CREATE TABLE "driver_unavailabilities" (
  "id" UUID NOT NULL,
  "organization_id" UUID NOT NULL,
  "driver_id" UUID NOT NULL,
  "start_at" TIMESTAMPTZ(6) NOT NULL,
  "end_at" TIMESTAMPTZ(6) NOT NULL,
  "type" "DriverUnavailabilityType" NOT NULL DEFAULT 'LEAVE',
  "reason" TEXT NOT NULL,
  "created_by_id" UUID,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "deleted_at" TIMESTAMPTZ(6),

  CONSTRAINT "driver_unavailabilities_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "driver_unavailabilities_end_after_start_check" CHECK ("end_at" > "start_at")
);

CREATE UNIQUE INDEX "driver_unavailabilities_organization_id_id_key"
  ON "driver_unavailabilities"("organization_id", "id");

CREATE INDEX "driver_unavailabilities_organization_id_driver_id_start_at_e_idx"
  ON "driver_unavailabilities"("organization_id", "driver_id", "start_at", "end_at");

CREATE INDEX "driver_unavailabilities_organization_id_driver_id_deleted_at_idx"
  ON "driver_unavailabilities"("organization_id", "driver_id", "deleted_at");

CREATE INDEX "driver_unavailabilities_created_by_id_idx"
  ON "driver_unavailabilities"("created_by_id");

ALTER TABLE "driver_unavailabilities"
  ADD CONSTRAINT "driver_unavailabilities_organization_id_fkey"
  FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "driver_unavailabilities"
  ADD CONSTRAINT "driver_unavailabilities_organization_id_driver_id_fkey"
  FOREIGN KEY ("organization_id", "driver_id") REFERENCES "drivers"("organization_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "driver_unavailabilities"
  ADD CONSTRAINT "driver_unavailabilities_organization_id_created_by_id_fkey"
  FOREIGN KEY ("organization_id", "created_by_id") REFERENCES "users"("organization_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
