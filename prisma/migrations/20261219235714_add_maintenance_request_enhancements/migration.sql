-- Add MaintenanceUrgency enum type
CREATE TYPE "MaintenanceUrgency" AS ENUM ('LOW', 'MEDIUM', 'HIGH', 'URGENT');

-- Add new columns to maintenance_requests
ALTER TABLE "maintenance_requests" ADD COLUMN "issue_category" VARCHAR(100);
ALTER TABLE "maintenance_requests" ADD COLUMN "urgency" "MaintenanceUrgency" NOT NULL DEFAULT 'MEDIUM';
ALTER TABLE "maintenance_requests" ADD COLUMN "odometer" DECIMAL(12, 2);
ALTER TABLE "maintenance_requests" ADD COLUMN "scheduled_date" TIMESTAMPTZ(6);
ALTER TABLE "maintenance_requests" ADD COLUMN "workshop" VARCHAR(200);
ALTER TABLE "maintenance_requests" ADD COLUMN "assigned_personnel_id" UUID;
ALTER TABLE "maintenance_requests" ADD COLUMN "scheduling_notes" VARCHAR(1000);
ALTER TABLE "maintenance_requests" ADD COLUMN "beneficiary_id" UUID;

-- Add foreign key for beneficiary_id
ALTER TABLE "maintenance_requests"
  ADD CONSTRAINT "maintenance_requests_beneficiary_id_fkey"
  FOREIGN KEY ("organization_id", "beneficiary_id")
  REFERENCES "users"("organization_id", "id")
  ON DELETE SET NULL;

-- Add foreign key for assigned_personnel_id
ALTER TABLE "maintenance_requests"
  ADD CONSTRAINT "maintenance_requests_assigned_personnel_id_fkey"
  FOREIGN KEY ("organization_id", "assigned_personnel_id")
  REFERENCES "users"("organization_id", "id")
  ON DELETE SET NULL;

-- Add indexes for new columns
CREATE INDEX "maintenance_requests_beneficiary_id_idx" ON "maintenance_requests"("organization_id", "beneficiary_id");
CREATE INDEX "maintenance_requests_assigned_personnel_id_idx" ON "maintenance_requests"("organization_id", "assigned_personnel_id");

-- Add new columns to maintenance_records
ALTER TABLE "maintenance_records" ADD COLUMN "reported_by_id" UUID;
ALTER TABLE "maintenance_records" ADD COLUMN "reported_at" TIMESTAMPTZ(6);

-- Add foreign key for reported_by_id
ALTER TABLE "maintenance_records"
  ADD CONSTRAINT "maintenance_records_reported_by_id_fkey"
  FOREIGN KEY ("organization_id", "reported_by_id")
  REFERENCES "users"("organization_id", "id")
  ON DELETE SET NULL;

-- Add index for reported_by_id
CREATE INDEX "maintenance_records_reported_by_id_idx" ON "maintenance_records"("organization_id", "reported_by_id");
