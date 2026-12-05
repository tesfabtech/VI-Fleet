-- Additive migration for Issue #62: Add dedicated requests:delete permission
-- Grants baseline access ONLY to Organization Administrator and Vice Organization Administrator
-- via provision_organization_built_in_roles(). Department User, Transport Manager, Driver,
-- and existing Custom Roles are NOT automatically granted this permission.

INSERT INTO permissions (id, code, name, description, category, is_platform_only, created_at, updated_at)
VALUES (
  gen_random_uuid(),
  'requests:delete',
  'Delete Transportation Requests',
  'Permanently delete eligible archived transportation requests within authorized scope when no approval action has been recorded.',
  'Transportation Requests',
  FALSE,
  NOW(),
  NOW()
)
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
