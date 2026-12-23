ALTER TABLE "maintenance_requests"
  ADD COLUMN "driver_id" UUID;

ALTER TABLE "maintenance_requests"
  ADD CONSTRAINT "maintenance_requests_driver_id_fkey"
  FOREIGN KEY ("organization_id", "driver_id")
  REFERENCES "drivers"("organization_id", "id")
  ON DELETE SET NULL ON UPDATE CASCADE;

CREATE INDEX "maintenance_requests_organization_id_driver_id_idx"
  ON "maintenance_requests"("organization_id", "driver_id");
