-- Add public application_number and applicant-facing rejection_reason without altering or removing existing rows.
ALTER TABLE "organization_applications"
  ADD COLUMN IF NOT EXISTS "application_number" VARCHAR(32),
  ADD COLUMN IF NOT EXISTS "rejection_reason" TEXT;

-- Backfill existing rows with unique VF-ORG-<YEAR>-<8_CHARS> using unambiguous alphabet ABCDEFGHJKMNPQRSTUVWXYZ23456789.
DO $$
DECLARE
  app_row RECORD;
  alphabet CONSTANT TEXT := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  year_part TEXT;
  code_suffix TEXT;
  candidate TEXT;
  seed_hex TEXT;
  i INT;
  idx INT;
  attempt INT;
BEGIN
  FOR app_row IN
    SELECT "id", COALESCE("submitted_at", NOW()) AS "ref_date"
    FROM "organization_applications"
    WHERE "application_number" IS NULL
    ORDER BY "submitted_at" ASC, "id" ASC
  LOOP
    year_part := TO_CHAR(app_row."ref_date" AT TIME ZONE 'UTC', 'YYYY');
    attempt := 0;

    LOOP
      attempt := attempt + 1;
      seed_hex := md5(app_row."id"::text || ':' || attempt::text || ':' || clock_timestamp()::text);
      code_suffix := '';

      FOR i IN 0..7 LOOP
        idx := (get_byte(decode(seed_hex, 'hex'), i) % 31) + 1;
        code_suffix := code_suffix || substr(alphabet, idx, 1);
      END LOOP;

      candidate := 'VF-ORG-' || year_part || '-' || code_suffix;

      EXIT WHEN NOT EXISTS (
        SELECT 1
        FROM "organization_applications"
        WHERE "application_number" = candidate
      );
    END LOOP;

    UPDATE "organization_applications"
    SET "application_number" = candidate
    WHERE "id" = app_row."id";
  END LOOP;
END $$;

-- Normalize existing contact emails safely (contact_email has no unique constraint).
UPDATE "organization_applications"
SET "contact_email" = LOWER(BTRIM("contact_email"))
WHERE "contact_email" <> LOWER(BTRIM("contact_email"));

ALTER TABLE "organization_applications"
  ALTER COLUMN "application_number" SET NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS "organization_applications_application_number_key"
  ON "organization_applications"("application_number");
