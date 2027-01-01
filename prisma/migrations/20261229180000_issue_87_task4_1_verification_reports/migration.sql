-- Issue #87 Task 4.1: Immutable Verification Reports & Historical Approval Integrity
-- Forward-only additive migration. Do NOT deploy to production without explicit review.

-- 1. Preserve historical approver and role display identities on new approval decisions.
--    Nullable for compatibility with existing rows; never backfill fabricated names.
ALTER TABLE "approval_decisions"
  ADD COLUMN IF NOT EXISTS "approver_name_snapshot" VARCHAR(200),
  ADD COLUMN IF NOT EXISTS "matched_role_name_snapshot" VARCHAR(150);

-- 2. Database-level immutability on approval_decisions (reject UPDATE and DELETE).
DROP TRIGGER IF EXISTS trg_approval_decisions_immutable ON "approval_decisions";
CREATE TRIGGER trg_approval_decisions_immutable
  BEFORE UPDATE OR DELETE ON "approval_decisions"
  FOR EACH ROW
  EXECUTE FUNCTION reject_immutable_row_mutation();

-- 3. Selective immutability on maintenance_schedule_occurrences once work_order_snapshot is issued.
--    Leaves status transitions (AUTHORIZED -> IN_EXECUTION -> COMPLETED / CANCELLED) mutable.
CREATE OR REPLACE FUNCTION protect_issued_work_order_snapshot()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  IF OLD.work_order_snapshot IS NOT NULL THEN
    IF NEW.work_order_number IS DISTINCT FROM OLD.work_order_number
      OR NEW.work_order_snapshot IS DISTINCT FROM OLD.work_order_snapshot
      OR NEW.work_order_issued_at IS DISTINCT FROM OLD.work_order_issued_at
      OR NEW.work_order_issued_by_id IS DISTINCT FROM OLD.work_order_issued_by_id
      OR NEW.authorized_by_id IS DISTINCT FROM OLD.authorized_by_id
      OR NEW.authorized_by_role_id IS DISTINCT FROM OLD.authorized_by_role_id
      OR NEW.authorized_at IS DISTINCT FROM OLD.authorized_at THEN
      RAISE EXCEPTION 'Issued preventive work-order snapshot and authorization fields are immutable.'
        USING ERRCODE = '23514';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_maintenance_occurrences_protect_work_order ON "maintenance_schedule_occurrences";
CREATE TRIGGER trg_maintenance_occurrences_protect_work_order
  BEFORE UPDATE ON "maintenance_schedule_occurrences"
  FOR EACH ROW
  EXECUTE FUNCTION protect_issued_work_order_snapshot();

-- 4. Selective immutability on approval_workflow_cycles.
--    Freezes identity and request_snapshot (once populated) while keeping status, completed_at,
--    and updated_at mutable. Intentionally NO DELETE trigger so lib/requests/request-deletion.ts
--    can still remove un-acted transportation request cycles.
CREATE OR REPLACE FUNCTION protect_approval_workflow_cycle_identity()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  IF NEW.id IS DISTINCT FROM OLD.id
    OR NEW.organization_id IS DISTINCT FROM OLD.organization_id
    OR NEW.instance_id IS DISTINCT FROM OLD.instance_id
    OR NEW.workflow_version_id IS DISTINCT FROM OLD.workflow_version_id
    OR NEW.cycle_number IS DISTINCT FROM OLD.cycle_number
    OR NEW.started_by_id IS DISTINCT FROM OLD.started_by_id
    OR NEW.started_at IS DISTINCT FROM OLD.started_at
    OR NEW.resubmission_comment IS DISTINCT FROM OLD.resubmission_comment THEN
    RAISE EXCEPTION 'Approval workflow cycle identity fields are immutable.'
      USING ERRCODE = '23514';
  END IF;

  IF OLD.request_snapshot IS NOT NULL
    AND NEW.request_snapshot IS DISTINCT FROM OLD.request_snapshot THEN
    RAISE EXCEPTION 'Approval workflow cycle request_snapshot is immutable once populated.'
      USING ERRCODE = '23514';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_approval_workflow_cycles_protect_identity ON "approval_workflow_cycles";
CREATE TRIGGER trg_approval_workflow_cycles_protect_identity
  BEFORE UPDATE ON "approval_workflow_cycles"
  FOR EACH ROW
  EXECUTE FUNCTION protect_approval_workflow_cycle_identity();

-- 5. Immutable expenditure_verification_reports table
CREATE TABLE IF NOT EXISTS "expenditure_verification_reports" (
  "id" UUID NOT NULL,
  "organization_id" UUID NOT NULL,
  "domain" "ExpenditureReportDomain" NOT NULL,
  "decision_id" UUID NOT NULL,
  "revision_id" UUID NOT NULL,
  "fuel_purchase_report_id" UUID,
  "maintenance_cost_report_id" UUID,
  "report_number" VARCHAR(80) NOT NULL,
  "report_snapshot" JSONB NOT NULL,
  "generated_by_id" UUID NOT NULL,
  "generated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "expenditure_verification_reports_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "expenditure_verification_reports_org_id_key" UNIQUE ("organization_id", "id"),
  CONSTRAINT "exp_ver_reports_org_decision_key" UNIQUE ("organization_id", "decision_id"),
  CONSTRAINT "exp_ver_reports_report_number_key" UNIQUE ("report_number"),
  CONSTRAINT "exp_ver_reports_domain_parent_chk" CHECK (
    ("domain" = 'FUEL_PURCHASE_REPORT' AND "fuel_purchase_report_id" IS NOT NULL AND "maintenance_cost_report_id" IS NULL)
    OR ("domain" = 'MAINTENANCE_COST_REPORT' AND "maintenance_cost_report_id" IS NOT NULL AND "fuel_purchase_report_id" IS NULL)
  ),
  CONSTRAINT "exp_ver_reports_org_fkey"
    FOREIGN KEY ("organization_id") REFERENCES "organizations"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "exp_ver_reports_org_decision_fkey"
    FOREIGN KEY ("organization_id", "decision_id") REFERENCES "expenditure_verification_decisions"("organization_id", "id")
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "exp_ver_reports_org_revision_fkey"
    FOREIGN KEY ("organization_id", "revision_id") REFERENCES "expenditure_report_revisions"("organization_id", "id")
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "exp_ver_reports_org_fuel_fkey"
    FOREIGN KEY ("organization_id", "fuel_purchase_report_id") REFERENCES "fuel_purchase_reports"("organization_id", "id")
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "exp_ver_reports_org_maint_fkey"
    FOREIGN KEY ("organization_id", "maintenance_cost_report_id") REFERENCES "maintenance_cost_reports"("organization_id", "id")
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "exp_ver_reports_org_generated_by_fkey"
    FOREIGN KEY ("organization_id", "generated_by_id") REFERENCES "users"("organization_id", "id")
    ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS "expenditure_verification_reports_organization_id_domain_idx"
  ON "expenditure_verification_reports"("organization_id", "domain");
CREATE INDEX IF NOT EXISTS "expenditure_verification_reports_organization_id_generated_at_idx"
  ON "expenditure_verification_reports"("organization_id", "generated_at");
CREATE INDEX IF NOT EXISTS "expenditure_verification_reports_organization_id_revision_id_idx"
  ON "expenditure_verification_reports"("organization_id", "revision_id");

DROP TRIGGER IF EXISTS trg_exp_ver_reports_immutable ON "expenditure_verification_reports";
CREATE TRIGGER trg_exp_ver_reports_immutable
  BEFORE UPDATE OR DELETE ON "expenditure_verification_reports"
  FOR EACH ROW
  EXECUTE FUNCTION reject_immutable_row_mutation();
