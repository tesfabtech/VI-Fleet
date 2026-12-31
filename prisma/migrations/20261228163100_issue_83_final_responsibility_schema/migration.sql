-- Issue #83 Phase 1: Configurable final responsibility for Fuel and Maintenance workflows
-- Forward-only additive schema changes. All new columns are nullable to preserve existing records
-- and keep Transportation workflows and legacy Fuel/Maintenance records unaffected.

ALTER TABLE "approval_workflow_versions"
  ADD COLUMN IF NOT EXISTS "final_responsible_role_id" UUID;

ALTER TABLE "approval_workflow_instances"
  ADD COLUMN IF NOT EXISTS "final_responsible_role_id" UUID,
  ADD COLUMN IF NOT EXISTS "final_responsibility_entered_at" TIMESTAMPTZ(6),
  ADD COLUMN IF NOT EXISTS "final_decision_by_id" UUID,
  ADD COLUMN IF NOT EXISTS "final_decision_type" "ApprovalDecisionType",
  ADD COLUMN IF NOT EXISTS "final_decision_comment" TEXT,
  ADD COLUMN IF NOT EXISTS "final_decision_at" TIMESTAMPTZ(6),
  ADD COLUMN IF NOT EXISTS "final_responsibility_blocked_reason" TEXT;

-- Composite organization-scoped foreign keys enforce tenant isolation at the database level
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'approval_workflow_versions_org_final_responsible_role_fkey'
  ) THEN
    ALTER TABLE "approval_workflow_versions"
      ADD CONSTRAINT "approval_workflow_versions_org_final_responsible_role_fkey"
      FOREIGN KEY ("organization_id", "final_responsible_role_id")
      REFERENCES "organization_roles"("organization_id", "id")
      ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'approval_workflow_instances_org_final_responsible_role_fkey'
  ) THEN
    ALTER TABLE "approval_workflow_instances"
      ADD CONSTRAINT "approval_workflow_instances_org_final_responsible_role_fkey"
      FOREIGN KEY ("organization_id", "final_responsible_role_id")
      REFERENCES "organization_roles"("organization_id", "id")
      ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'approval_workflow_instances_org_final_decision_by_fkey'
  ) THEN
    ALTER TABLE "approval_workflow_instances"
      ADD CONSTRAINT "approval_workflow_instances_org_final_decision_by_fkey"
      FOREIGN KEY ("organization_id", "final_decision_by_id")
      REFERENCES "users"("organization_id", "id")
      ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'wf_inst_final_decision_consistency_chk'
  ) THEN
    ALTER TABLE "approval_workflow_instances"
      ADD CONSTRAINT "wf_inst_final_decision_consistency_chk"
      CHECK (
        ("final_decision_at" IS NULL AND "final_decision_by_id" IS NULL AND "final_decision_type" IS NULL)
        OR
        ("final_decision_at" IS NOT NULL AND "final_decision_by_id" IS NOT NULL AND "final_decision_type" IS NOT NULL AND "final_decision_type" IN ('APPROVE', 'REJECT'))
      );
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS "wf_ver_org_final_role_idx"
  ON "approval_workflow_versions"("organization_id", "final_responsible_role_id");

CREATE INDEX IF NOT EXISTS "wf_inst_org_final_role_idx"
  ON "approval_workflow_instances"("organization_id", "final_responsible_role_id");
