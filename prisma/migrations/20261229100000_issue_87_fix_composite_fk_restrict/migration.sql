-- Issue #87 Task 1 corrective migration:
-- Replace broken composite ON DELETE SET NULL constraints (which attempted to null
-- non-nullable organization_id, raising SQLSTATE 23502) with ON DELETE RESTRICT to
-- preserve audit attribution, historical driver attribution, and work-order traceability.

ALTER TABLE "operational_responsibility_configs"
  DROP CONSTRAINT IF EXISTS "operational_responsibility_configs_org_updated_by_fkey";

ALTER TABLE "operational_responsibility_configs"
  ADD CONSTRAINT "operational_responsibility_configs_org_updated_by_fkey"
  FOREIGN KEY ("organization_id", "updated_by_id")
  REFERENCES "users"("organization_id", "id")
  ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "maintenance_schedule_occurrences"
  DROP CONSTRAINT IF EXISTS "maintenance_schedule_occurrences_org_driver_fkey";

ALTER TABLE "maintenance_schedule_occurrences"
  ADD CONSTRAINT "maintenance_schedule_occurrences_org_driver_fkey"
  FOREIGN KEY ("organization_id", "resolved_driver_id")
  REFERENCES "drivers"("organization_id", "id")
  ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "maintenance_schedule_occurrences"
  DROP CONSTRAINT IF EXISTS "maintenance_schedule_occurrences_org_request_fkey";

ALTER TABLE "maintenance_schedule_occurrences"
  ADD CONSTRAINT "maintenance_schedule_occurrences_org_request_fkey"
  FOREIGN KEY ("organization_id", "maintenance_request_id")
  REFERENCES "maintenance_requests"("organization_id", "id")
  ON DELETE RESTRICT ON UPDATE CASCADE;
