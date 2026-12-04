-- Phase 2 of Issue #58 additive schema migration:
-- Category-based configurable workflows, protected system default, initiating roles,
-- approval cycles, stage/workflow trash lifecycle, targeted alerts, and config audit trail.
-- Preserves all existing organizations, requests, workflows, versions, instances, and decisions.

-- 1. TransportationRequest.category
ALTER TABLE "transportation_requests"
  ADD COLUMN IF NOT EXISTS "category" "TransportationRequestCategory" NOT NULL DEFAULT 'NORMAL';

CREATE INDEX IF NOT EXISTS "transportation_requests_organization_id_category_idx"
  ON "transportation_requests"("organization_id", "category");

-- 2. Alert recipient targeting, idempotency, and read tracking
ALTER TABLE "alerts"
  ADD COLUMN IF NOT EXISTS "recipient_user_id" UUID,
  ADD COLUMN IF NOT EXISTS "entity_type" VARCHAR(100),
  ADD COLUMN IF NOT EXISTS "entity_id" VARCHAR(100),
  ADD COLUMN IF NOT EXISTS "action_url" VARCHAR(500),
  ADD COLUMN IF NOT EXISTS "idempotency_key" VARCHAR(255),
  ADD COLUMN IF NOT EXISTS "read_at" TIMESTAMPTZ(6);

ALTER TABLE "alerts"
  ADD CONSTRAINT "alerts_recipient_user_id_fkey"
  FOREIGN KEY ("recipient_user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE UNIQUE INDEX IF NOT EXISTS "alerts_organization_id_idempotency_key_key"
  ON "alerts"("organization_id", "idempotency_key");

CREATE INDEX IF NOT EXISTS "alerts_organization_id_recipient_user_id_read_at_occurred_idx"
  ON "alerts"("organization_id", "recipient_user_id", "read_at", "occurred_at" DESC);

-- 3. ApprovalWorkflow additions
ALTER TABLE "approval_workflows"
  ADD COLUMN IF NOT EXISTS "ownership_type" "WorkflowOwnershipType" NOT NULL DEFAULT 'ORGANIZATION',
  ADD COLUMN IF NOT EXISTS "is_system_default" BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS "category" "TransportationRequestCategory",
  ADD COLUMN IF NOT EXISTS "duplicated_from_workflow_id" UUID,
  ADD COLUMN IF NOT EXISTS "deleted_by_id" UUID;

ALTER TABLE "approval_workflows"
  ALTER COLUMN "status" SET DEFAULT 'DRAFT';

ALTER TABLE "approval_workflows"
  ADD CONSTRAINT "approval_workflows_deleted_by_id_fkey"
  FOREIGN KEY ("deleted_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "approval_workflows"
  ADD CONSTRAINT "approval_workflows_duplicated_from_workflow_id_fkey"
  FOREIGN KEY ("duplicated_from_workflow_id") REFERENCES "approval_workflows"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Safely normalize existing approval_workflows prior to installing new constraints & indexes:
-- a) Unpublished workflows (no current_version_id) cannot be ACTIVE -> move to DRAFT.
UPDATE "approval_workflows"
SET "status" = 'DRAFT'
WHERE "current_version_id" IS NULL
  AND "status" = 'ACTIVE';

-- b) Existing non-deleted TRANSPORTATION_REQUEST workflows: assign primary one per org to NORMAL;
--    if an org has stale extra legacy non-deleted rows from prior testing, archive them as deleted
--    while keeping all versions, instances, and decisions intact.
WITH ranked_legacy AS (
  SELECT
    id,
    organization_id,
    ROW_NUMBER() OVER (
      PARTITION BY organization_id
      ORDER BY
        CASE WHEN status = 'ACTIVE' THEN 0 ELSE 1 END,
        CASE WHEN current_version_id IS NOT NULL THEN 0 ELSE 1 END,
        updated_at DESC
    ) AS rn
  FROM "approval_workflows"
  WHERE "workflow_type" = 'TRANSPORTATION_REQUEST'
    AND "deleted_at" IS NULL
    AND "ownership_type" = 'ORGANIZATION'
)
UPDATE "approval_workflows" wf
SET
  "category" = 'NORMAL',
  "name" = CASE
    WHEN rl.rn = 1 AND wf."name" = 'Normal Transportation Request Workflow' THEN wf."name"
    WHEN rl.rn = 1 THEN 'Normal Transportation Request Workflow'
    ELSE wf."name"
  END,
  "deleted_at" = CASE WHEN rl.rn > 1 THEN NOW() ELSE wf."deleted_at" END,
  "status" = CASE WHEN rl.rn > 1 THEN 'INACTIVE'::"WorkflowStatus" ELSE wf."status" END
FROM ranked_legacy rl
WHERE wf."id" = rl."id";

-- Replace old single-workflow-per-type unique index with category-aware & system-default indexes
DROP INDEX IF EXISTS "unique_active_workflow_per_type";

CREATE UNIQUE INDEX IF NOT EXISTS "unique_org_category_workflow"
  ON "approval_workflows"("organization_id", "workflow_type", "category")
  WHERE "ownership_type" = 'ORGANIZATION' AND "category" IS NOT NULL AND "deleted_at" IS NULL;

CREATE UNIQUE INDEX IF NOT EXISTS "unique_org_system_default_workflow"
  ON "approval_workflows"("organization_id", "workflow_type")
  WHERE "ownership_type" = 'SYSTEM_DEFAULT' AND "deleted_at" IS NULL;

CREATE UNIQUE INDEX IF NOT EXISTS "unique_active_non_transport_workflow_per_type"
  ON "approval_workflows"("organization_id", "workflow_type")
  WHERE "workflow_type" <> 'TRANSPORTATION_REQUEST' AND "status" = 'ACTIVE' AND "deleted_at" IS NULL;

ALTER TABLE "approval_workflows"
  ADD CONSTRAINT "approval_workflows_ownership_category_check" CHECK (
    ("ownership_type" = 'SYSTEM_DEFAULT' AND "is_system_default" = TRUE AND "category" IS NULL)
    OR
    ("ownership_type" = 'ORGANIZATION' AND "is_system_default" = FALSE)
  );

ALTER TABLE "approval_workflows"
  ADD CONSTRAINT "approval_workflows_active_requires_published_check" CHECK (
    "status" <> 'ACTIVE' OR "current_version_id" IS NOT NULL
  );

ALTER TABLE "approval_workflows"
  ADD CONSTRAINT "approval_workflows_transport_category_required_check" CHECK (
    "workflow_type" <> 'TRANSPORTATION_REQUEST'
    OR "ownership_type" = 'SYSTEM_DEFAULT'
    OR "category" IS NOT NULL
  );

CREATE INDEX IF NOT EXISTS "approval_workflows_organization_id_category_idx"
  ON "approval_workflows"("organization_id", "category");

CREATE INDEX IF NOT EXISTS "approval_workflows_organization_id_ownership_type_idx"
  ON "approval_workflows"("organization_id", "ownership_type");

CREATE INDEX IF NOT EXISTS "approval_workflows_organization_id_deleted_at_idx"
  ON "approval_workflows"("organization_id", "deleted_at");

-- 4. ApprovalWorkflowVersion + ApprovalWorkflowInitiatingRole
ALTER TABLE "approval_workflow_versions"
  ADD COLUMN IF NOT EXISTS "restrict_to_initiating_roles" BOOLEAN NOT NULL DEFAULT FALSE;

CREATE TABLE IF NOT EXISTS "approval_workflow_initiating_roles" (
  "id" UUID NOT NULL,
  "organization_id" UUID NOT NULL,
  "version_id" UUID NOT NULL,
  "role_id" UUID NOT NULL,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "approval_workflow_initiating_roles_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "approval_workflow_initiating_roles_organization_id_id_key"
  ON "approval_workflow_initiating_roles"("organization_id", "id");

CREATE UNIQUE INDEX IF NOT EXISTS "approval_workflow_initiating_roles_version_id_role_id_key"
  ON "approval_workflow_initiating_roles"("version_id", "role_id");

CREATE INDEX IF NOT EXISTS "approval_workflow_initiating_roles_organization_id_role_id_idx"
  ON "approval_workflow_initiating_roles"("organization_id", "role_id");

ALTER TABLE "approval_workflow_initiating_roles"
  ADD CONSTRAINT "approval_workflow_initiating_roles_organization_id_fkey"
  FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "approval_workflow_initiating_roles"
  ADD CONSTRAINT "approval_workflow_initiating_roles_org_version_id_fkey"
  FOREIGN KEY ("organization_id", "version_id") REFERENCES "approval_workflow_versions"("organization_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "approval_workflow_initiating_roles"
  ADD CONSTRAINT "approval_workflow_initiating_roles_org_role_id_fkey"
  FOREIGN KEY ("organization_id", "role_id") REFERENCES "organization_roles"("organization_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- 5. ApprovalWorkflowStage soft-delete & Trash support
ALTER TABLE "approval_workflow_stages"
  ADD COLUMN IF NOT EXISTS "deleted_by_id" UUID,
  ADD COLUMN IF NOT EXISTS "deleted_at" TIMESTAMPTZ(6);

ALTER TABLE "approval_workflow_stages"
  ADD CONSTRAINT "approval_workflow_stages_deleted_by_id_fkey"
  FOREIGN KEY ("deleted_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

DROP INDEX IF EXISTS "approval_workflow_stages_version_id_stage_order_key";

CREATE UNIQUE INDEX IF NOT EXISTS "approval_workflow_stages_version_order_active_key"
  ON "approval_workflow_stages"("version_id", "stage_order")
  WHERE "deleted_at" IS NULL;

CREATE INDEX IF NOT EXISTS "approval_workflow_stages_version_id_deleted_at_idx"
  ON "approval_workflow_stages"("version_id", "deleted_at");

CREATE INDEX IF NOT EXISTS "approval_workflow_stages_organization_id_deleted_at_idx"
  ON "approval_workflow_stages"("organization_id", "deleted_at");

-- 6. ApprovalWorkflowInstance additions
ALTER TABLE "approval_workflow_instances"
  ADD COLUMN IF NOT EXISTS "category" "TransportationRequestCategory",
  ADD COLUMN IF NOT EXISTS "initiating_role_id" UUID,
  ADD COLUMN IF NOT EXISTS "current_cycle_number" INTEGER NOT NULL DEFAULT 1;

ALTER TABLE "approval_workflow_instances"
  ADD CONSTRAINT "approval_workflow_instances_org_initiating_role_id_fkey"
  FOREIGN KEY ("organization_id", "initiating_role_id") REFERENCES "organization_roles"("organization_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE INDEX IF NOT EXISTS "approval_workflow_instances_organization_id_category_idx"
  ON "approval_workflow_instances"("organization_id", "category");

UPDATE "approval_workflow_instances"
SET "category" = 'NORMAL'
WHERE "entity_type" = 'TRANSPORTATION_REQUEST' AND "category" IS NULL;

-- 7. ApprovalWorkflowCycle
CREATE TABLE IF NOT EXISTS "approval_workflow_cycles" (
  "id" UUID NOT NULL,
  "organization_id" UUID NOT NULL,
  "instance_id" UUID NOT NULL,
  "workflow_version_id" UUID NOT NULL,
  "cycle_number" INTEGER NOT NULL,
  "status" "WorkflowInstanceStatus" NOT NULL DEFAULT 'IN_PROGRESS',
  "started_by_id" UUID NOT NULL,
  "started_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "completed_at" TIMESTAMPTZ(6),
  "resubmission_comment" TEXT,
  "request_snapshot" JSONB,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "approval_workflow_cycles_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "approval_workflow_cycles_organization_id_id_key"
  ON "approval_workflow_cycles"("organization_id", "id");

CREATE UNIQUE INDEX IF NOT EXISTS "approval_workflow_cycles_instance_id_cycle_number_key"
  ON "approval_workflow_cycles"("instance_id", "cycle_number");

CREATE INDEX IF NOT EXISTS "approval_workflow_cycles_organization_id_instance_id_idx"
  ON "approval_workflow_cycles"("organization_id", "instance_id");

ALTER TABLE "approval_workflow_cycles"
  ADD CONSTRAINT "approval_workflow_cycles_organization_id_fkey"
  FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "approval_workflow_cycles"
  ADD CONSTRAINT "approval_workflow_cycles_org_instance_id_fkey"
  FOREIGN KEY ("organization_id", "instance_id") REFERENCES "approval_workflow_instances"("organization_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "approval_workflow_cycles"
  ADD CONSTRAINT "approval_workflow_cycles_org_version_id_fkey"
  FOREIGN KEY ("organization_id", "workflow_version_id") REFERENCES "approval_workflow_versions"("organization_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "approval_workflow_cycles"
  ADD CONSTRAINT "approval_workflow_cycles_org_started_by_id_fkey"
  FOREIGN KEY ("organization_id", "started_by_id") REFERENCES "users"("organization_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- 8. ApprovalStageInstance & ApprovalDecision cycle/role attribution
ALTER TABLE "approval_stage_instances"
  ADD COLUMN IF NOT EXISTS "cycle_id" UUID,
  ADD COLUMN IF NOT EXISTS "cycle_number" INTEGER NOT NULL DEFAULT 1;

-- Backfill Cycle 1 for all existing workflow instances and link stage instances cleanly
INSERT INTO "approval_workflow_cycles" (
  "id",
  "organization_id",
  "instance_id",
  "workflow_version_id",
  "cycle_number",
  "status",
  "started_by_id",
  "started_at",
  "completed_at",
  "created_at",
  "updated_at"
)
SELECT
  gen_random_uuid(),
  inst."organization_id",
  inst."id",
  inst."workflow_version_id",
  1,
  inst."status",
  inst."requester_id",
  inst."started_at",
  inst."completed_at",
  inst."created_at",
  inst."updated_at"
FROM "approval_workflow_instances" inst
WHERE NOT EXISTS (
  SELECT 1 FROM "approval_workflow_cycles" c
  WHERE c."instance_id" = inst."id" AND c."cycle_number" = 1
);

-- Ensure trg_validate_stage_instance_version validates on INSERT or whenever instance_id/stage_id/organization_id changes
CREATE OR REPLACE FUNCTION trg_validate_stage_instance_version()
RETURNS TRIGGER
SECURITY DEFINER
SET search_path = public, pg_catalog
LANGUAGE plpgsql AS $$
DECLARE
  v_instance_version_id UUID;
  v_instance_org_id UUID;
  v_stage_version_id UUID;
  v_stage_org_id UUID;
BEGIN
  IF TG_OP = 'UPDATE'
     AND NEW.instance_id IS NOT DISTINCT FROM OLD.instance_id
     AND NEW.stage_id IS NOT DISTINCT FROM OLD.stage_id
     AND NEW.organization_id IS NOT DISTINCT FROM OLD.organization_id THEN
    RETURN NEW;
  END IF;

  SELECT workflow_version_id, organization_id
    INTO v_instance_version_id, v_instance_org_id
  FROM approval_workflow_instances
  WHERE id = NEW.instance_id AND organization_id = NEW.organization_id
  FOR SHARE;

  IF v_instance_version_id IS NULL THEN
    RAISE EXCEPTION 'Parent workflow instance % does not exist in organization %',
      NEW.instance_id, NEW.organization_id
      USING ERRCODE = '23503';
  END IF;

  SELECT version_id, organization_id
    INTO v_stage_version_id, v_stage_org_id
  FROM approval_workflow_stages
  WHERE id = NEW.stage_id AND organization_id = NEW.organization_id;

  IF v_stage_version_id IS NULL THEN
    RAISE EXCEPTION 'Referenced stage % does not exist in organization %',
      NEW.stage_id, NEW.organization_id
      USING ERRCODE = '23503';
  END IF;

  IF v_instance_version_id != v_stage_version_id THEN
    RAISE EXCEPTION 'Stage version mismatch: stage % belongs to version %, but parent instance % is pinned to version %',
      NEW.stage_id, v_stage_version_id, NEW.instance_id, v_instance_version_id
      USING ERRCODE = '23514';
  END IF;

  RETURN NEW;
END;
$$;

REVOKE EXECUTE ON FUNCTION trg_validate_stage_instance_version() FROM PUBLIC;

UPDATE "approval_stage_instances" si
SET
  "cycle_id" = c."id",
  "cycle_number" = 1
FROM "approval_workflow_cycles" c
WHERE c."instance_id" = si."instance_id"
  AND c."cycle_number" = 1
  AND si."cycle_id" IS NULL;

DROP INDEX IF EXISTS "approval_stage_instances_instance_id_stage_id_iteration_key";

CREATE UNIQUE INDEX IF NOT EXISTS "approval_stage_instances_instance_cycle_stage_iter_key"
  ON "approval_stage_instances"("instance_id", "cycle_number", "stage_id", "iteration");

CREATE INDEX IF NOT EXISTS "approval_stage_instances_cycle_id_idx"
  ON "approval_stage_instances"("cycle_id");

ALTER TABLE "approval_stage_instances"
  ADD CONSTRAINT "approval_stage_instances_org_cycle_id_fkey"
  FOREIGN KEY ("organization_id", "cycle_id") REFERENCES "approval_workflow_cycles"("organization_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "approval_decisions"
  ADD COLUMN IF NOT EXISTS "cycle_number" INTEGER NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS "matched_role_id" UUID;

ALTER TABLE "approval_decisions"
  ADD CONSTRAINT "approval_decisions_org_matched_role_id_fkey"
  FOREIGN KEY ("organization_id", "matched_role_id") REFERENCES "organization_roles"("organization_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- 9. Workflow Config Audit Events
CREATE TABLE IF NOT EXISTS "workflow_config_audit_events" (
  "id" UUID NOT NULL,
  "organization_id" UUID NOT NULL,
  "workflow_id" UUID,
  "version_id" UUID,
  "stage_id" UUID,
  "action" "WorkflowConfigAuditAction" NOT NULL,
  "actor_id" UUID,
  "actor_label" VARCHAR(150) NOT NULL,
  "entity_label" VARCHAR(200) NOT NULL,
  "reason" TEXT,
  "metadata" JSONB,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "workflow_config_audit_events_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "workflow_config_audit_events_organization_id_created_at_idx"
  ON "workflow_config_audit_events"("organization_id", "created_at");

CREATE INDEX IF NOT EXISTS "workflow_config_audit_events_organization_id_workflow_id_idx"
  ON "workflow_config_audit_events"("organization_id", "workflow_id");

CREATE INDEX IF NOT EXISTS "workflow_config_audit_events_actor_id_idx"
  ON "workflow_config_audit_events"("actor_id");

ALTER TABLE "workflow_config_audit_events"
  ADD CONSTRAINT "workflow_config_audit_events_organization_id_fkey"
  FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "workflow_config_audit_events"
  ADD CONSTRAINT "workflow_config_audit_events_workflow_id_fkey"
  FOREIGN KEY ("workflow_id") REFERENCES "approval_workflows"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "workflow_config_audit_events"
  ADD CONSTRAINT "workflow_config_audit_events_version_id_fkey"
  FOREIGN KEY ("version_id") REFERENCES "approval_workflow_versions"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "workflow_config_audit_events"
  ADD CONSTRAINT "workflow_config_audit_events_actor_id_fkey"
  FOREIGN KEY ("actor_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- 10. Privileges for trusted provisioning role + System Default Protection Triggers
GRANT SELECT, INSERT, UPDATE, DELETE ON
  approval_workflows,
  approval_workflow_versions,
  approval_workflow_stages,
  approval_stage_approvers,
  approval_workflow_initiating_roles
TO vifleet_rbac_provisioner;

-- Protect SYSTEM_DEFAULT workflows and prevent category mutation once published/instanced
CREATE OR REPLACE FUNCTION trg_protect_approval_workflow_integrity()
RETURNS TRIGGER AS $$
DECLARE
  v_has_published_or_instances BOOLEAN;
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF (NEW.ownership_type = 'SYSTEM_DEFAULT' OR NEW.is_system_default = TRUE)
       AND CURRENT_USER <> 'vifleet_rbac_provisioner' THEN
      RAISE EXCEPTION 'System default workflows can only be provisioned by VI-Fleet system provisioning'
        USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
  END IF;

  IF TG_OP = 'DELETE' THEN
    IF (OLD.ownership_type = 'SYSTEM_DEFAULT' OR OLD.is_system_default = TRUE)
       AND CURRENT_USER <> 'vifleet_rbac_provisioner' THEN
      RAISE EXCEPTION 'Protected system default workflow cannot be deleted'
        USING ERRCODE = '23514';
    END IF;
    RETURN OLD;
  END IF;

  IF TG_OP = 'UPDATE' THEN
    IF OLD.ownership_type <> NEW.ownership_type OR OLD.is_system_default <> NEW.is_system_default THEN
      RAISE EXCEPTION 'Cannot convert workflow ownership between SYSTEM_DEFAULT and ORGANIZATION'
        USING ERRCODE = '23514';
    END IF;

    IF (OLD.ownership_type = 'SYSTEM_DEFAULT' OR OLD.is_system_default = TRUE)
       AND CURRENT_USER <> 'vifleet_rbac_provisioner' THEN
      IF NEW.organization_id <> OLD.organization_id
         OR NEW.name <> OLD.name
         OR (NEW.description IS DISTINCT FROM OLD.description)
         OR NEW.workflow_type <> OLD.workflow_type
         OR (NEW.category IS DISTINCT FROM OLD.category)
         OR NEW.status <> OLD.status
         OR (NEW.current_version_id IS DISTINCT FROM OLD.current_version_id)
         OR (NEW.deleted_at IS DISTINCT FROM OLD.deleted_at)
         OR (NEW.deleted_by_id IS DISTINCT FROM OLD.deleted_by_id) THEN
        RAISE EXCEPTION 'Protected system default workflow cannot be modified, deactivated, or deleted'
          USING ERRCODE = '23514';
      END IF;
    END IF;

    IF (NEW.category IS DISTINCT FROM OLD.category OR NEW.workflow_type <> OLD.workflow_type) THEN
      SELECT (
        EXISTS (
          SELECT 1 FROM approval_workflow_versions
          WHERE workflow_id = OLD.id AND status IN ('PUBLISHED', 'ARCHIVED')
        )
        OR EXISTS (
          SELECT 1 FROM approval_workflow_instances
          WHERE workflow_id = OLD.id
        )
      ) INTO v_has_published_or_instances;

      IF v_has_published_or_instances THEN
        RAISE EXCEPTION 'Cannot change category or workflow type once a workflow has published versions or instances'
          USING ERRCODE = '23514';
      END IF;
    END IF;

    RETURN NEW;
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_approval_workflows_protect_integrity ON "approval_workflows";
CREATE TRIGGER trg_approval_workflows_protect_integrity
  BEFORE INSERT OR UPDATE OR DELETE ON "approval_workflows"
  FOR EACH ROW
  EXECUTE FUNCTION trg_protect_approval_workflow_integrity();

-- Update version immutability trigger to protect restrict_to_initiating_roles and SYSTEM_DEFAULT versions
CREATE OR REPLACE FUNCTION trg_protect_workflow_version_immutability()
RETURNS TRIGGER AS $$
DECLARE
  v_ownership "WorkflowOwnershipType";
BEGIN
  SELECT ownership_type INTO v_ownership
  FROM "approval_workflows"
  WHERE id = OLD.workflow_id;

  IF v_ownership = 'SYSTEM_DEFAULT' AND CURRENT_USER <> 'vifleet_rbac_provisioner' THEN
    RAISE EXCEPTION 'Protected system default workflow versions cannot be modified'
      USING ERRCODE = '23514';
  END IF;

  IF OLD.status IN ('PUBLISHED', 'ARCHIVED') AND NEW.status = 'DRAFT' THEN
    RAISE EXCEPTION 'Immutable workflow version: Cannot revert a % version back to DRAFT', OLD.status
      USING ERRCODE = '23514';
  END IF;

  IF OLD.status = 'ARCHIVED' THEN
    RAISE EXCEPTION 'Immutable workflow version: Cannot modify an ARCHIVED workflow version'
      USING ERRCODE = '23514';
  END IF;

  IF OLD.status = 'PUBLISHED' AND NEW.status = 'PUBLISHED' THEN
    IF OLD.version_number != NEW.version_number
       OR OLD.workflow_id != NEW.workflow_id
       OR OLD.organization_id != NEW.organization_id
       OR OLD.restrict_to_initiating_roles != NEW.restrict_to_initiating_roles THEN
      RAISE EXCEPTION 'Immutable workflow version: Cannot modify version configuration of a PUBLISHED version'
        USING ERRCODE = '23514';
    END IF;
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Protect initiating roles on PUBLISHED / ARCHIVED / SYSTEM_DEFAULT versions
CREATE OR REPLACE FUNCTION trg_protect_published_initiating_role_modifications()
RETURNS TRIGGER AS $$
DECLARE
  v_version_status "WorkflowVersionStatus";
  v_ownership "WorkflowOwnershipType";
  v_version_id UUID;
BEGIN
  IF TG_OP = 'DELETE' THEN
    v_version_id := OLD.version_id;
  ELSE
    v_version_id := NEW.version_id;
  END IF;

  SELECT v."status", w."ownership_type"
    INTO v_version_status, v_ownership
  FROM "approval_workflow_versions" v
  JOIN "approval_workflows" w ON w."id" = v."workflow_id"
  WHERE v."id" = v_version_id;

  IF v_ownership = 'SYSTEM_DEFAULT' AND CURRENT_USER <> 'vifleet_rbac_provisioner' THEN
    RAISE EXCEPTION 'Protected system default initiating roles cannot be modified'
      USING ERRCODE = '23514';
  END IF;

  IF v_version_status IS NOT NULL AND v_version_status != 'DRAFT' THEN
    RAISE EXCEPTION 'Immutable workflow: Cannot % initiating roles on a % workflow version', TG_OP, v_version_status
      USING ERRCODE = '23514';
  END IF;

  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  ELSE
    RETURN NEW;
  END IF;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_initiating_roles_protect_published ON "approval_workflow_initiating_roles";
CREATE TRIGGER trg_initiating_roles_protect_published
  BEFORE INSERT OR UPDATE OR DELETE ON "approval_workflow_initiating_roles"
  FOR EACH ROW
  EXECUTE FUNCTION trg_protect_published_initiating_role_modifications();

-- Also guard stages & approvers against SYSTEM_DEFAULT edits outside trusted provisioning
CREATE OR REPLACE FUNCTION trg_protect_published_stage_modifications()
RETURNS TRIGGER AS $$
DECLARE
  v_version_status "WorkflowVersionStatus";
  v_ownership "WorkflowOwnershipType";
  v_version_id UUID;
BEGIN
  IF TG_OP = 'DELETE' THEN
    v_version_id := OLD.version_id;
  ELSE
    v_version_id := NEW.version_id;
  END IF;

  SELECT v."status", w."ownership_type"
    INTO v_version_status, v_ownership
  FROM "approval_workflow_versions" v
  JOIN "approval_workflows" w ON w."id" = v."workflow_id"
  WHERE v."id" = v_version_id;

  IF v_ownership = 'SYSTEM_DEFAULT' AND CURRENT_USER <> 'vifleet_rbac_provisioner' THEN
    RAISE EXCEPTION 'Protected system default stages cannot be modified'
      USING ERRCODE = '23514';
  END IF;

  IF v_version_status IS NOT NULL AND v_version_status != 'DRAFT' THEN
    RAISE EXCEPTION 'Immutable workflow: Cannot % stages on a % workflow version', TG_OP, v_version_status
      USING ERRCODE = '23514';
  END IF;

  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  ELSE
    RETURN NEW;
  END IF;
END;
$$ LANGUAGE plpgsql;

CREATE OR REPLACE FUNCTION trg_protect_published_approver_modifications()
RETURNS TRIGGER AS $$
DECLARE
  v_version_status "WorkflowVersionStatus";
  v_ownership "WorkflowOwnershipType";
  v_stage_id UUID;
BEGIN
  IF TG_OP = 'DELETE' THEN
    v_stage_id := OLD.stage_id;
  ELSE
    v_stage_id := NEW.stage_id;
  END IF;

  SELECT v."status", w."ownership_type"
    INTO v_version_status, v_ownership
  FROM "approval_workflow_stages" s
  JOIN "approval_workflow_versions" v ON v."id" = s."version_id"
  JOIN "approval_workflows" w ON w."id" = v."workflow_id"
  WHERE s."id" = v_stage_id;

  IF v_ownership = 'SYSTEM_DEFAULT' AND CURRENT_USER <> 'vifleet_rbac_provisioner' THEN
    RAISE EXCEPTION 'Protected system default stage approvers cannot be modified'
      USING ERRCODE = '23514';
  END IF;

  IF v_version_status IS NOT NULL AND v_version_status != 'DRAFT' THEN
    RAISE EXCEPTION 'Immutable workflow: Cannot % approvers on a % workflow version', TG_OP, v_version_status
      USING ERRCODE = '23514';
  END IF;

  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  ELSE
    RETURN NEW;
  END IF;
END;
$$ LANGUAGE plpgsql;

-- 11. Trusted System Default Workflow Provisioning Function
CREATE OR REPLACE FUNCTION provision_organization_system_default_workflow(p_organization_id UUID)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_existing_id UUID;
  v_workflow_id UUID;
  v_version_id UUID;
  v_stage_id UUID;
  v_org_admin_role_id UUID;
  v_vice_admin_role_id UUID;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('sys_default_wf:' || p_organization_id::text));

  IF NOT EXISTS (SELECT 1 FROM organizations WHERE id = p_organization_id) THEN
    RAISE EXCEPTION 'Organization % not found', p_organization_id;
  END IF;

  SELECT id INTO v_existing_id
  FROM approval_workflows
  WHERE organization_id = p_organization_id
    AND workflow_type = 'TRANSPORTATION_REQUEST'
    AND ownership_type = 'SYSTEM_DEFAULT'
    AND deleted_at IS NULL;

  IF v_existing_id IS NOT NULL THEN
    RETURN;
  END IF;

  SELECT id INTO v_org_admin_role_id
  FROM organization_roles
  WHERE organization_id = p_organization_id
    AND lower(slug) = 'org-admin'
    AND deleted_at IS NULL
  LIMIT 1;

  SELECT id INTO v_vice_admin_role_id
  FROM organization_roles
  WHERE organization_id = p_organization_id
    AND lower(slug) = 'vice-org-admin'
    AND deleted_at IS NULL
  LIMIT 1;

  IF v_org_admin_role_id IS NULL THEN
    RAISE EXCEPTION 'Built-in org-admin role must exist before provisioning system default workflow for organization %', p_organization_id;
  END IF;

  v_workflow_id := gen_random_uuid();
  v_version_id := gen_random_uuid();
  v_stage_id := gen_random_uuid();

  INSERT INTO approval_workflows (
    id,
    organization_id,
    name,
    description,
    workflow_type,
    ownership_type,
    is_system_default,
    category,
    status,
    current_version_id,
    created_at,
    updated_at
  )
  VALUES (
    v_workflow_id,
    p_organization_id,
    'VI-Fleet System Default Workflow',
    'Protected baseline workflow maintained by VI-Fleet. Active automatically when no customized NORMAL workflow is active.',
    'TRANSPORTATION_REQUEST',
    'SYSTEM_DEFAULT',
    TRUE,
    NULL,
    'DRAFT',
    NULL,
    NOW(),
    NOW()
  );

  INSERT INTO approval_workflow_versions (
    id,
    organization_id,
    workflow_id,
    version_number,
    status,
    restrict_to_initiating_roles,
    published_at,
    created_at,
    updated_at
  )
  VALUES (
    v_version_id,
    p_organization_id,
    v_workflow_id,
    1,
    'DRAFT',
    FALSE,
    NULL,
    NOW(),
    NOW()
  );

  INSERT INTO approval_workflow_stages (
    id,
    organization_id,
    version_id,
    name,
    description,
    stage_order,
    is_optional,
    approval_policy,
    required_permission_code,
    created_at,
    updated_at
  )
  VALUES (
    v_stage_id,
    p_organization_id,
    v_version_id,
    'Organization Approval',
    'Protected system default review stage prior to Transport Manager dispatch handover.',
    1,
    FALSE,
    'ANY_ONE',
    'requests:approve',
    NOW(),
    NOW()
  );

  INSERT INTO approval_stage_approvers (
    id,
    organization_id,
    stage_id,
    approver_type,
    role_id,
    created_at
  )
  VALUES (
    gen_random_uuid(),
    p_organization_id,
    v_stage_id,
    'ROLE',
    v_org_admin_role_id,
    NOW()
  );

  IF v_vice_admin_role_id IS NOT NULL THEN
    INSERT INTO approval_stage_approvers (
      id,
      organization_id,
      stage_id,
      approver_type,
      role_id,
      created_at
    )
    VALUES (
      gen_random_uuid(),
      p_organization_id,
      v_stage_id,
      'ROLE',
      v_vice_admin_role_id,
      NOW()
    );
  END IF;

  UPDATE approval_workflow_versions
  SET status = 'PUBLISHED',
      published_at = NOW(),
      updated_at = NOW()
  WHERE id = v_version_id;

  UPDATE approval_workflows
  SET current_version_id = v_version_id,
      status = 'ACTIVE',
      updated_at = NOW()
  WHERE id = v_workflow_id;
END;
$$;

ALTER FUNCTION provision_organization_system_default_workflow(UUID) OWNER TO vifleet_rbac_provisioner;
REVOKE ALL ON FUNCTION provision_organization_system_default_workflow(UUID) FROM PUBLIC;

DO $$
BEGIN
  EXECUTE format('GRANT EXECUTE ON FUNCTION provision_organization_system_default_workflow(UUID) TO %I', CURRENT_USER);
END $$;

-- Update provision_organization_built_in_roles so new orgs & tests get system default workflow automatically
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
      ('fuel:manage')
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
        (rec_role.slug = 'org-admin' AND perm.is_platform_only = FALSE)
        OR
        (rec_role.slug = 'vice-org-admin' AND perm.is_platform_only = FALSE AND perm.code <> 'org:roles:manage')
        OR
        (rec_role.slug = 'transport-manager' AND perm.code IN (
          'org:view',
          'vehicles:view', 'vehicles:create', 'vehicles:update', 'vehicles:delete',
          'drivers:view', 'drivers:create', 'drivers:update', 'drivers:delete',
          'requests:view', 'requests:approve', 'requests:reject',
          'trips:view', 'trips:dispatch', 'trips:cancel', 'trips:execute',
          'maintenance:view', 'maintenance:create', 'maintenance:update', 'maintenance:delete',
          'fuel:manage'
        ))
        OR
        (rec_role.slug = 'vice-transport-manager' AND perm.code IN (
          'org:view',
          'vehicles:view', 'vehicles:create', 'vehicles:update', 'vehicles:delete',
          'drivers:view', 'drivers:create', 'drivers:update', 'drivers:delete',
          'requests:view', 'requests:approve', 'requests:reject',
          'trips:view', 'trips:dispatch', 'trips:cancel', 'trips:execute',
          'maintenance:view', 'maintenance:create', 'maintenance:update', 'maintenance:delete',
          'fuel:manage'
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

-- Provision system default workflow for all existing active/non-deleted organizations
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
