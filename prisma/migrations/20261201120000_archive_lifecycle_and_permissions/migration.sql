-- Additive Archive lifecycle tracking & RBAC archive permissions migration.
-- Preserves all existing data cleanly without resetting or altering historical records.

CREATE TYPE "ArchiveEntityType" AS ENUM ('USER', 'DEPARTMENT', 'CUSTOM_ROLE');
CREATE TYPE "ArchiveAction" AS ENUM ('SOFT_DELETE', 'RESTORE', 'HARD_DELETE');

-- Track deleted_by_id on archivable entities with safe ON DELETE SET NULL
ALTER TABLE "departments"
  ADD COLUMN IF NOT EXISTS "deleted_by_id" UUID;

ALTER TABLE "users"
  ADD COLUMN IF NOT EXISTS "deleted_by_id" UUID;

ALTER TABLE "organization_roles"
  ADD COLUMN IF NOT EXISTS "deleted_by_id" UUID;

ALTER TABLE "departments"
  ADD CONSTRAINT "departments_deleted_by_id_fkey"
  FOREIGN KEY ("deleted_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "users"
  ADD CONSTRAINT "users_deleted_by_id_fkey"
  FOREIGN KEY ("deleted_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "organization_roles"
  ADD CONSTRAINT "organization_roles_deleted_by_id_fkey"
  FOREIGN KEY ("deleted_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE INDEX IF NOT EXISTS "departments_organization_id_deleted_at_idx"
  ON "departments"("organization_id", "deleted_at");

CREATE INDEX IF NOT EXISTS "users_organization_id_deleted_at_idx"
  ON "users"("organization_id", "deleted_at");

CREATE INDEX IF NOT EXISTS "organization_roles_organization_id_deleted_at_idx"
  ON "organization_roles"("organization_id", "deleted_at");

-- Centralized archive audit trail (preserves non-PII permanent deletion events cleanly)
CREATE TABLE "archive_audit_events" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "organization_id" UUID NOT NULL,
  "entity_type" "ArchiveEntityType" NOT NULL,
  "entity_id" UUID NOT NULL,
  "action" "ArchiveAction" NOT NULL,
  "actor_id" UUID,
  "actor_label" VARCHAR(150) NOT NULL,
  "entity_label" VARCHAR(200) NOT NULL,
  "reason" TEXT,
  "metadata" JSONB,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT NOW(),

  CONSTRAINT "archive_audit_events_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "archive_audit_events_organization_id_created_at_idx"
  ON "archive_audit_events"("organization_id", "created_at");

CREATE INDEX "archive_audit_events_organization_id_entity_type_entity_id_idx"
  ON "archive_audit_events"("organization_id", "entity_type", "entity_id");

CREATE INDEX "archive_audit_events_actor_id_idx"
  ON "archive_audit_events"("actor_id");

ALTER TABLE "archive_audit_events"
  ADD CONSTRAINT "archive_audit_events_organization_id_fkey"
  FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "archive_audit_events"
  ADD CONSTRAINT "archive_audit_events_actor_id_fkey"
  FOREIGN KEY ("actor_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Seed archive permissions into catalog and provision existing built-in Org Admin roles
INSERT INTO permissions (id, code, name, description, category, is_platform_only, created_at, updated_at)
VALUES
  (gen_random_uuid(), 'org:archive:view', 'View Organization Archive', 'View soft-deleted organization users, departments, and custom roles in the centralized Archive.', 'Archive & Lifecycle Management', FALSE, NOW(), NOW()),
  (gen_random_uuid(), 'org:archive:restore', 'Restore Archived Records', 'Restore eligible soft-deleted users, departments, and custom roles from the Archive.', 'Archive & Lifecycle Management', FALSE, NOW(), NOW()),
  (gen_random_uuid(), 'org:archive:delete', 'Permanently Delete Archived Records', 'Permanently remove eligible archived records when all safety and dependency checks pass.', 'Archive & Lifecycle Management', FALSE, NOW(), NOW())
ON CONFLICT (code) DO UPDATE SET
  name = EXCLUDED.name,
  description = EXCLUDED.description,
  category = EXCLUDED.category,
  updated_at = NOW();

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
