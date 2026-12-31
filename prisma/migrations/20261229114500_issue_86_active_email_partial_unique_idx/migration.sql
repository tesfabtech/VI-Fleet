-- Forward-only migration: enforce single active (PENDING or UNDER_REVIEW) application per normalized contact_email.
-- Legacy APPROVED rows are intentionally excluded so historical records remain intact.
CREATE UNIQUE INDEX IF NOT EXISTS "org_apps_active_email_unique_idx"
  ON "organization_applications" (LOWER(BTRIM("contact_email")))
  WHERE "status" IN ('PENDING', 'UNDER_REVIEW');
