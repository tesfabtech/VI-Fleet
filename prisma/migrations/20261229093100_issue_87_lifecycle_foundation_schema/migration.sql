-- Issue #87 Task 1: Fuel & Maintenance operational lifecycle foundation schema
-- Forward-only additive schema changes. Preserves all existing records, classifications,
-- Issue #83 final responsibility columns, and Transportation workflow behavior.

-- 1. Optional evidence verification role configuration on workflow versions & in-flight snapshot on instances
ALTER TABLE "approval_workflow_versions"
  ADD COLUMN IF NOT EXISTS "evidence_verification_role_id" UUID;

ALTER TABLE "approval_workflow_instances"
  ADD COLUMN IF NOT EXISTS "evidence_verification_role_id" UUID;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'approval_workflow_versions_org_ev_role_fkey'
  ) THEN
    ALTER TABLE "approval_workflow_versions"
      ADD CONSTRAINT "approval_workflow_versions_org_ev_role_fkey"
      FOREIGN KEY ("organization_id", "evidence_verification_role_id")
      REFERENCES "organization_roles"("organization_id", "id")
      ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'approval_workflow_instances_org_ev_role_fkey'
  ) THEN
    ALTER TABLE "approval_workflow_instances"
      ADD CONSTRAINT "approval_workflow_instances_org_ev_role_fkey"
      FOREIGN KEY ("organization_id", "evidence_verification_role_id")
      REFERENCES "organization_roles"("organization_id", "id")
      ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS "wf_ver_org_ev_role_idx"
  ON "approval_workflow_versions"("organization_id", "evidence_verification_role_id");

CREATE INDEX IF NOT EXISTS "wf_inst_org_ev_role_idx"
  ON "approval_workflow_instances"("organization_id", "evidence_verification_role_id");

-- 2. Explicit operational lifecycle stage (separate from approval workflow status)
-- Nullable so historical legacy rows are preserved without fabricating states.
ALTER TABLE "fuel_requests"
  ADD COLUMN IF NOT EXISTS "lifecycle_stage" "OperationalLifecycleStage";

ALTER TABLE "maintenance_requests"
  ADD COLUMN IF NOT EXISTS "lifecycle_stage" "OperationalLifecycleStage";

-- 3. Operational responsibility configuration (non-approval-workflow responsibilities)
-- NOTE: FINAL_APPROVAL remains exclusively on approval_workflow_versions.final_responsible_role_id (Issue #83).
CREATE TABLE IF NOT EXISTS "operational_responsibility_configs" (
  "id" UUID NOT NULL,
  "organization_id" UUID NOT NULL,
  "responsibility_type" "OperationalResponsibilityType" NOT NULL,
  "role_id" UUID NOT NULL,
  "is_active" BOOLEAN NOT NULL DEFAULT true,
  "updated_by_id" UUID,
  "notes" VARCHAR(500),
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL,

  CONSTRAINT "operational_responsibility_configs_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "operational_responsibility_configs_org_id_key" UNIQUE ("organization_id", "id"),
  CONSTRAINT "operational_responsibility_configs_org_type_key" UNIQUE ("organization_id", "responsibility_type"),
  CONSTRAINT "operational_responsibility_configs_org_fkey"
    FOREIGN KEY ("organization_id") REFERENCES "organizations"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "operational_responsibility_configs_org_role_fkey"
    FOREIGN KEY ("organization_id", "role_id") REFERENCES "organization_roles"("organization_id", "id")
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "operational_responsibility_configs_org_updated_by_fkey"
    FOREIGN KEY ("organization_id", "updated_by_id") REFERENCES "users"("organization_id", "id")
    ON DELETE SET NULL ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS "operational_responsibility_configs_organization_id_role_id_idx"
  ON "operational_responsibility_configs"("organization_id", "role_id");

-- 4. Preventive maintenance schedule occurrence foundation
CREATE TABLE IF NOT EXISTS "maintenance_schedule_occurrences" (
  "id" UUID NOT NULL,
  "organization_id" UUID NOT NULL,
  "schedule_id" UUID NOT NULL,
  "vehicle_id" UUID NOT NULL,
  "maintenance_type" "MaintenanceType" NOT NULL,
  "cycle_key" VARCHAR(120) NOT NULL,
  "cycle_sequence" INTEGER NOT NULL DEFAULT 1,
  "status" "PreventiveOccurrenceStatus" NOT NULL DEFAULT 'DUE',
  "due_date" DATE,
  "due_odometer" DECIMAL(12, 2),
  "detected_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "resolved_driver_id" UUID,
  "driver_resolved_at" TIMESTAMPTZ(6),
  "authorized_by_role_id" UUID,
  "authorized_by_id" UUID,
  "authorized_at" TIMESTAMPTZ(6),
  "authorization_notes" TEXT,
  "deferred_reason" TEXT,
  "maintenance_request_id" UUID,
  "schedule_snapshot" JSONB,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL,

  CONSTRAINT "maintenance_schedule_occurrences_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "maintenance_schedule_occurrences_org_id_key" UNIQUE ("organization_id", "id"),
  CONSTRAINT "maintenance_schedule_occurrences_org_sched_cycle_key" UNIQUE ("organization_id", "schedule_id", "cycle_key"),
  CONSTRAINT "maintenance_schedule_occurrences_org_request_key" UNIQUE ("organization_id", "maintenance_request_id"),
  CONSTRAINT "mso_cycle_key_nonempty_chk" CHECK (btrim("cycle_key") <> ''),
  CONSTRAINT "mso_cycle_sequence_positive_chk" CHECK ("cycle_sequence" >= 1),
  CONSTRAINT "mso_driver_resolved_chk" CHECK ("resolved_driver_id" IS NULL OR "driver_resolved_at" IS NOT NULL),
  CONSTRAINT "mso_auth_consistency_chk" CHECK (
    ("authorized_at" IS NULL AND "authorized_by_id" IS NULL)
    OR ("authorized_at" IS NOT NULL AND "authorized_by_id" IS NOT NULL)
  ),
  CONSTRAINT "maintenance_schedule_occurrences_org_fkey"
    FOREIGN KEY ("organization_id") REFERENCES "organizations"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "maintenance_schedule_occurrences_org_schedule_fkey"
    FOREIGN KEY ("organization_id", "schedule_id") REFERENCES "maintenance_schedules"("organization_id", "id")
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "maintenance_schedule_occurrences_org_vehicle_fkey"
    FOREIGN KEY ("organization_id", "vehicle_id") REFERENCES "vehicles"("organization_id", "id")
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "maintenance_schedule_occurrences_org_driver_fkey"
    FOREIGN KEY ("organization_id", "resolved_driver_id") REFERENCES "drivers"("organization_id", "id")
    ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT "maintenance_schedule_occurrences_org_auth_role_fkey"
    FOREIGN KEY ("organization_id", "authorized_by_role_id") REFERENCES "organization_roles"("organization_id", "id")
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "maintenance_schedule_occurrences_org_auth_by_fkey"
    FOREIGN KEY ("organization_id", "authorized_by_id") REFERENCES "users"("organization_id", "id")
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "maintenance_schedule_occurrences_org_request_fkey"
    FOREIGN KEY ("organization_id", "maintenance_request_id") REFERENCES "maintenance_requests"("organization_id", "id")
    ON DELETE SET NULL ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS "maintenance_schedule_occurrences_organization_id_status_idx"
  ON "maintenance_schedule_occurrences"("organization_id", "status");
CREATE INDEX IF NOT EXISTS "maintenance_schedule_occurrences_organization_id_vehicle_id_idx"
  ON "maintenance_schedule_occurrences"("organization_id", "vehicle_id");
CREATE INDEX IF NOT EXISTS "maintenance_schedule_occurrences_organization_id_schedule_id_idx"
  ON "maintenance_schedule_occurrences"("organization_id", "schedule_id");
CREATE INDEX IF NOT EXISTS "maintenance_schedule_occurrences_org_resolved_driver_idx"
  ON "maintenance_schedule_occurrences"("organization_id", "resolved_driver_id");
