-- Issue #3 Task 2: Add SUSPENDED organization status and append-only status audit history
-- Forward-only additive migration. Preserves all existing organizations and ACTIVE/INACTIVE values.

ALTER TYPE "OrganizationStatus" ADD VALUE IF NOT EXISTS 'SUSPENDED';

-- CreateTable: organization_status_history (append-only audit log)
CREATE TABLE IF NOT EXISTS "organization_status_history" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "previous_status" "OrganizationStatus" NOT NULL,
    "new_status" "OrganizationStatus" NOT NULL,
    "changed_by_id" UUID NOT NULL,
    "reason" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "organization_status_history_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "organization_status_history_status_changed_chk" CHECK ("previous_status" <> "new_status")
);

-- CreateIndex
CREATE INDEX IF NOT EXISTS "organization_status_history_organization_id_created_at_idx"
    ON "organization_status_history"("organization_id", "created_at");

CREATE INDEX IF NOT EXISTS "organization_status_history_changed_by_id_created_at_idx"
    ON "organization_status_history"("changed_by_id", "created_at");

-- AddForeignKey
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conname = 'organization_status_history_organization_id_fkey'
    ) THEN
        ALTER TABLE "organization_status_history"
            ADD CONSTRAINT "organization_status_history_organization_id_fkey"
            FOREIGN KEY ("organization_id") REFERENCES "organizations"("id")
            ON DELETE RESTRICT ON UPDATE CASCADE;
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conname = 'organization_status_history_changed_by_id_fkey'
    ) THEN
        ALTER TABLE "organization_status_history"
            ADD CONSTRAINT "organization_status_history_changed_by_id_fkey"
            FOREIGN KEY ("changed_by_id") REFERENCES "users"("id")
            ON DELETE RESTRICT ON UPDATE CASCADE;
    END IF;
END $$;
