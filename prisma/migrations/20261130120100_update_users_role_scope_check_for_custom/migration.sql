-- Update users_role_scope_check to support CUSTOM organization users (with or without department scope)
-- while preserving existing constraints for SYSTEM_ADMINISTRATOR, DEPARTMENT_USER, and other built-in roles.
ALTER TABLE "users"
DROP CONSTRAINT IF EXISTS "users_role_scope_check";

ALTER TABLE "users"
ADD CONSTRAINT "users_role_scope_check"
CHECK (
  (
    "role" = 'SYSTEM_ADMINISTRATOR'
    AND "organization_id" IS NULL
    AND "department_id" IS NULL
  )
  OR
  (
    "role" = 'DEPARTMENT_USER'
    AND "organization_id" IS NOT NULL
    AND "department_id" IS NOT NULL
  )
  OR
  (
    "role" = 'CUSTOM'
    AND "organization_id" IS NOT NULL
  )
  OR
  (
    "role" NOT IN ('SYSTEM_ADMINISTRATOR', 'DEPARTMENT_USER', 'CUSTOM')
    AND "organization_id" IS NOT NULL
    AND "department_id" IS NULL
  )
);

-- Enforce case-insensitive uniqueness on active pending_email values to protect against concurrent duplicate invitations.
CREATE UNIQUE INDEX IF NOT EXISTS "users_pending_email_lower_key"
ON "users" (LOWER("pending_email"))
WHERE "pending_email" IS NOT NULL AND "deleted_at" IS NULL;
