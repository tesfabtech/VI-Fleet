-- Forward-only migration: add resubmission link (previous_application_id) and document SHA-256 hash (official_document_hash).
ALTER TABLE "organization_applications"
  ADD COLUMN IF NOT EXISTS "previous_application_id" UUID,
  ADD COLUMN IF NOT EXISTS "official_document_hash" VARCHAR(64);

CREATE UNIQUE INDEX IF NOT EXISTS "organization_applications_previous_application_id_key"
  ON "organization_applications"("previous_application_id");

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'organization_applications_previous_application_id_fkey'
  ) THEN
    ALTER TABLE "organization_applications"
      ADD CONSTRAINT "organization_applications_previous_application_id_fkey"
      FOREIGN KEY ("previous_application_id")
      REFERENCES "organization_applications"("id")
      ON DELETE SET NULL
      ON UPDATE CASCADE;
  END IF;
END $$;
