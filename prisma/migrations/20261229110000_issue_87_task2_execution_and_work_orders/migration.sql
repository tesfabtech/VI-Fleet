-- Issue #87 Task 2: Maintenance execution authorization, preventive recurrence,
-- work-order snapshots, and execution event history.
-- Forward-only additive migration; preserves all existing records and Task 1 constraints.

-- 1. New enums for execution events and confirmation state
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'MaintenanceExecutionEventType') THEN
    CREATE TYPE "MaintenanceExecutionEventType" AS ENUM ('STARTED', 'FINISHED');
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'MaintenanceEventConfirmationStatus') THEN
    CREATE TYPE "MaintenanceEventConfirmationStatus" AS ENUM (
      'PENDING_CONFIRMATION',
      'CONFIRMED',
      'REJECTED'
    );
  END IF;
END $$;

-- 2. Deterministic recurrence tracking on maintenance_schedules
ALTER TABLE "maintenance_schedules"
  ADD COLUMN IF NOT EXISTS "is_recurring" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "current_cycle_sequence" INTEGER NOT NULL DEFAULT 1;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'ms_current_cycle_sequence_positive_chk'
  ) THEN
    ALTER TABLE "maintenance_schedules"
      ADD CONSTRAINT "ms_current_cycle_sequence_positive_chk"
      CHECK ("current_cycle_sequence" >= 1);
  END IF;
END $$;

-- 3. Driver resolution audit, deferral audit, and immutable work-order snapshot on occurrences
ALTER TABLE "maintenance_schedule_occurrences"
  ADD COLUMN IF NOT EXISTS "driver_resolution_status" VARCHAR(40),
  ADD COLUMN IF NOT EXISTS "driver_resolution_note" VARCHAR(500),
  ADD COLUMN IF NOT EXISTS "deferred_by_id" UUID,
  ADD COLUMN IF NOT EXISTS "deferred_at" TIMESTAMPTZ(6),
  ADD COLUMN IF NOT EXISTS "postponed_due_date" DATE,
  ADD COLUMN IF NOT EXISTS "work_order_number" VARCHAR(60),
  ADD COLUMN IF NOT EXISTS "work_order_snapshot" JSONB,
  ADD COLUMN IF NOT EXISTS "work_order_issued_at" TIMESTAMPTZ(6),
  ADD COLUMN IF NOT EXISTS "work_order_issued_by_id" UUID;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'maintenance_schedule_occurrences_org_deferred_by_fkey'
  ) THEN
    ALTER TABLE "maintenance_schedule_occurrences"
      ADD CONSTRAINT "maintenance_schedule_occurrences_org_deferred_by_fkey"
      FOREIGN KEY ("organization_id", "deferred_by_id")
      REFERENCES "users"("organization_id", "id")
      ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'maintenance_schedule_occurrences_org_wo_issued_by_fkey'
  ) THEN
    ALTER TABLE "maintenance_schedule_occurrences"
      ADD CONSTRAINT "maintenance_schedule_occurrences_org_wo_issued_by_fkey"
      FOREIGN KEY ("organization_id", "work_order_issued_by_id")
      REFERENCES "users"("organization_id", "id")
      ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'mso_work_order_consistency_chk'
  ) THEN
    ALTER TABLE "maintenance_schedule_occurrences"
      ADD CONSTRAINT "mso_work_order_consistency_chk"
      CHECK (
        ("work_order_number" IS NULL AND "work_order_issued_at" IS NULL AND "work_order_issued_by_id" IS NULL)
        OR ("work_order_number" IS NOT NULL AND "work_order_issued_at" IS NOT NULL AND "work_order_issued_by_id" IS NOT NULL)
      );
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'mso_deferral_consistency_chk'
  ) THEN
    ALTER TABLE "maintenance_schedule_occurrences"
      ADD CONSTRAINT "mso_deferral_consistency_chk"
      CHECK (
        ("deferred_at" IS NULL AND "deferred_by_id" IS NULL)
        OR ("deferred_at" IS NOT NULL AND "deferred_by_id" IS NOT NULL)
      );
  END IF;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS "maintenance_schedule_occurrences_org_work_order_number_key"
  ON "maintenance_schedule_occurrences"("organization_id", "work_order_number");

-- 4. Maintenance execution events (STARTED / FINISHED + TM confirmation / rejection)
CREATE TABLE IF NOT EXISTS "maintenance_execution_events" (
  "id" UUID NOT NULL,
  "organization_id" UUID NOT NULL,
  "maintenance_request_id" UUID NOT NULL,
  "occurrence_id" UUID,
  "event_type" "MaintenanceExecutionEventType" NOT NULL,
  "confirmation_status" "MaintenanceEventConfirmationStatus" NOT NULL DEFAULT 'PENDING_CONFIRMATION',
  "reported_by_id" UUID NOT NULL,
  "reported_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "confirmed_by_id" UUID,
  "confirmed_at" TIMESTAMPTZ(6),
  "rejection_reason" TEXT,
  "odometer" DECIMAL(12, 2),
  "notes" TEXT,
  "idempotency_key" VARCHAR(255),
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL,

  CONSTRAINT "maintenance_execution_events_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "maintenance_execution_events_org_id_key" UNIQUE ("organization_id", "id"),
  CONSTRAINT "maintenance_execution_events_org_idem_key" UNIQUE ("organization_id", "idempotency_key"),
  CONSTRAINT "mee_confirmation_consistency_chk" CHECK (
    ("confirmation_status" = 'PENDING_CONFIRMATION' AND "confirmed_at" IS NULL AND "confirmed_by_id" IS NULL)
    OR ("confirmation_status" IN ('CONFIRMED', 'REJECTED') AND "confirmed_at" IS NOT NULL AND "confirmed_by_id" IS NOT NULL)
  ),
  CONSTRAINT "mee_rejection_reason_chk" CHECK (
    "confirmation_status" <> 'REJECTED'
    OR ("rejection_reason" IS NOT NULL AND btrim("rejection_reason") <> '')
  ),
  CONSTRAINT "maintenance_exec_events_org_fkey"
    FOREIGN KEY ("organization_id") REFERENCES "organizations"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "maintenance_exec_events_org_request_fkey"
    FOREIGN KEY ("organization_id", "maintenance_request_id") REFERENCES "maintenance_requests"("organization_id", "id")
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "maintenance_exec_events_org_occurrence_fkey"
    FOREIGN KEY ("organization_id", "occurrence_id") REFERENCES "maintenance_schedule_occurrences"("organization_id", "id")
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "maintenance_exec_events_org_reported_by_fkey"
    FOREIGN KEY ("organization_id", "reported_by_id") REFERENCES "users"("organization_id", "id")
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "maintenance_exec_events_org_confirmed_by_fkey"
    FOREIGN KEY ("organization_id", "confirmed_by_id") REFERENCES "users"("organization_id", "id")
    ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS "maintenance_execution_events_org_req_created_idx"
  ON "maintenance_execution_events"("organization_id", "maintenance_request_id", "created_at");
CREATE INDEX IF NOT EXISTS "maintenance_execution_events_org_status_idx"
  ON "maintenance_execution_events"("organization_id", "confirmation_status");
CREATE INDEX IF NOT EXISTS "maintenance_execution_events_org_occurrence_idx"
  ON "maintenance_execution_events"("organization_id", "occurrence_id");
