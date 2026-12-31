-- Migration: 20261227132000_phase_5_rbac_overrides_and_audit
-- Issue #81 Phase 5: Built-in Role Permission Policy, Overrides, Append-Only Audit,
-- and Database-Enforced Effective-Permission Synchronization.
--
-- Security design & threat-model boundary:
--   - `built_in_role_permission_policies` is the immutable DB-side canonical policy
--     table representing all 148 policy pairs:
--       * 41 protected defaults (is_default = TRUE, is_customizable = FALSE)
--       * 104 customizable defaults (is_default = TRUE, is_customizable = TRUE)
--       * 3 default-off customizable pairs (is_default = FALSE, is_customizable = TRUE)
--         for vice-org-admin: org:archive:view, org:archive:restore, org:archive:delete
--   - `role_permissions` remains the SOLE effective authorization table.
--   - Direct writes to `role_permissions` for BUILT_IN roles remain blocked for
--     every DB user except `vifleet_rbac_provisioner` (NO client-controlled GUC).
--   - `trg_role_permission_overrides_validate` enforces at the database level that
--     every INSERT/UPDATE to `role_permission_overrides` targets a valid, active,
--     non-deleted BUILT_IN role in the matching organization, a non-platform permission,
--     and a policy pair explicitly marked `is_customizable = TRUE`.
--   - `sync_built_in_role_effective_permissions(UUID, UUID)` reconciles strictly from
--     `built_in_role_permission_policies` + eligible `role_permission_overrides`:
--       * Never removes a protected default (is_default = TRUE, is_customizable = FALSE).
--       * Never adds a permission outside the role's policy or marked platform-only.
--   - NOTE ON SHARED DB CONNECTION: Full actor-level `org:roles:manage` authorization
--     cannot be independently verified inside SQL when the application connects via
--     the same DB role as the migration runner. We intentionally do NOT trust any
--     caller-controlled GUC as proof of actor authority. Actor-level authorization
--     is enforced in the server layer (`lib/rbac/role-customization.ts`), while the
--     database independently enforces policy eligibility, protected-pair immutability,
--     platform-permission exclusion, tenant integrity, and append-only auditing.

-- ============================================================
-- 1. ENUMS
-- ============================================================

CREATE TYPE "PermissionOverrideAction" AS ENUM ('GRANT', 'REVOKE');
CREATE TYPE "RolePermissionAuditAction" AS ENUM ('GRANT', 'REVOKE', 'RESTORE_DEFAULT');

-- ============================================================
-- 2. DATABASE-BACKED CANONICAL POLICY TABLE (148 ROWS)
-- ============================================================

CREATE TABLE "built_in_role_permission_policies" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "role_slug" VARCHAR(100) NOT NULL,
  "permission_id" UUID NOT NULL,
  "is_default" BOOLEAN NOT NULL,
  "is_customizable" BOOLEAN NOT NULL,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "built_in_role_permission_policies_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "built_in_role_permission_policies_role_slug_check" CHECK (
    "role_slug" IN (
      'org-admin',
      'vice-org-admin',
      'transport-manager',
      'vice-transport-manager',
      'department-user',
      'driver'
    )
  ),
  CONSTRAINT "built_in_role_permission_policies_meaningful_check" CHECK (
    "is_default" = TRUE OR "is_customizable" = TRUE
  ),
  CONSTRAINT "built_in_role_permission_policies_permission_id_fkey"
    FOREIGN KEY ("permission_id") REFERENCES "permissions"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "built_in_role_permission_policies_role_slug_permission_id_key"
  ON "built_in_role_permission_policies" ("role_slug", "permission_id");

CREATE INDEX "built_in_role_permission_policies_role_slug_idx"
  ON "built_in_role_permission_policies" ("role_slug");

CREATE INDEX "built_in_role_permission_policies_permission_id_idx"
  ON "built_in_role_permission_policies" ("permission_id");

REVOKE INSERT, UPDATE, DELETE ON "built_in_role_permission_policies" FROM PUBLIC;
GRANT SELECT ON "built_in_role_permission_policies" TO vifleet_rbac_provisioner;

CREATE OR REPLACE FUNCTION trg_validate_built_in_role_permission_policy()
RETURNS TRIGGER AS $$
DECLARE
  v_is_platform_only BOOLEAN;
  v_allow_change BOOLEAN;
BEGIN
  v_allow_change := COALESCE(
    current_setting('vifleet.allow_canonical_baseline_change', true) = 'on',
    FALSE
  );

  IF TG_OP IN ('INSERT', 'UPDATE', 'DELETE') AND v_allow_change IS NOT TRUE THEN
    RAISE EXCEPTION 'Built-in role permission policies cannot be modified outside a controlled migration';
  END IF;

  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;

  SELECT is_platform_only INTO v_is_platform_only
  FROM permissions
  WHERE id = NEW.permission_id;

  IF v_is_platform_only IS NULL THEN
    RAISE EXCEPTION 'Permission % does not exist in catalog', NEW.permission_id;
  END IF;

  IF v_is_platform_only = TRUE THEN
    RAISE EXCEPTION 'Platform-only permissions cannot be added to built-in role policies';
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_built_in_role_permission_policies_validate
  BEFORE INSERT OR UPDATE OR DELETE ON "built_in_role_permission_policies"
  FOR EACH ROW
  EXECUTE FUNCTION trg_validate_built_in_role_permission_policy();

SET LOCAL vifleet.allow_canonical_baseline_change = 'on';

-- Seed all 145 canonical default policy rows from built_in_role_default_permissions
-- (marking the 41 approved protected pairs is_customizable = FALSE and 104 defaults is_customizable = TRUE).
INSERT INTO "built_in_role_permission_policies" ("id", "role_slug", "permission_id", "is_default", "is_customizable", "created_at")
SELECT
  gen_random_uuid(),
  d.role_slug,
  d.permission_id,
  TRUE,
  NOT EXISTS (
    SELECT 1
    FROM (
      VALUES
        -- org-admin protected (5)
        ('org-admin', 'org:view'),
        ('org-admin', 'org:update'),
        ('org-admin', 'org:roles:manage'),
        ('org-admin', 'org:roles:assign'),
        ('org-admin', 'org:users:manage'),
        -- vice-org-admin protected (3)
        ('vice-org-admin', 'org:view'),
        ('vice-org-admin', 'org:roles:assign'),
        ('vice-org-admin', 'org:users:manage'),
        -- transport-manager protected (16)
        ('transport-manager', 'vehicles:view'),
        ('transport-manager', 'vehicles:create'),
        ('transport-manager', 'vehicles:update'),
        ('transport-manager', 'drivers:view'),
        ('transport-manager', 'drivers:create'),
        ('transport-manager', 'drivers:update'),
        ('transport-manager', 'requests:view'),
        ('transport-manager', 'requests:approve'),
        ('transport-manager', 'requests:reject'),
        ('transport-manager', 'trips:view'),
        ('transport-manager', 'trips:dispatch'),
        ('transport-manager', 'trips:cancel'),
        ('transport-manager', 'gps:view'),
        ('transport-manager', 'gps:manage'),
        ('transport-manager', 'gps:override'),
        ('transport-manager', 'gps:reports:view'),
        -- vice-transport-manager protected (12)
        ('vice-transport-manager', 'vehicles:view'),
        ('vice-transport-manager', 'vehicles:create'),
        ('vice-transport-manager', 'vehicles:update'),
        ('vice-transport-manager', 'drivers:view'),
        ('vice-transport-manager', 'drivers:create'),
        ('vice-transport-manager', 'drivers:update'),
        ('vice-transport-manager', 'requests:view'),
        ('vice-transport-manager', 'requests:approve'),
        ('vice-transport-manager', 'requests:reject'),
        ('vice-transport-manager', 'trips:view'),
        ('vice-transport-manager', 'trips:dispatch'),
        ('vice-transport-manager', 'trips:cancel'),
        -- department-user protected (3)
        ('department-user', 'requests:view'),
        ('department-user', 'requests:create'),
        ('department-user', 'requests:cancel'),
        -- driver protected (2)
        ('driver', 'trips:view'),
        ('driver', 'trips:execute')
    ) AS prot(role_slug, code)
    WHERE prot.role_slug = d.role_slug
      AND prot.code = perm.code
  ),
  NOW()
FROM "built_in_role_default_permissions" d
JOIN "permissions" perm ON perm.id = d.permission_id
WHERE perm.is_platform_only = FALSE
ON CONFLICT ("role_slug", "permission_id") DO NOTHING;

-- Seed the 3 default-off customizable pairs for vice-org-admin (archive permissions).
INSERT INTO "built_in_role_permission_policies" ("id", "role_slug", "permission_id", "is_default", "is_customizable", "created_at")
SELECT gen_random_uuid(), req.role_slug, perm.id, FALSE, TRUE, NOW()
FROM (
  VALUES
    ('vice-org-admin', 'org:archive:view'),
    ('vice-org-admin', 'org:archive:restore'),
    ('vice-org-admin', 'org:archive:delete')
) AS req(role_slug, code)
JOIN "permissions" perm ON perm.code = req.code AND perm.is_platform_only = FALSE
ON CONFLICT ("role_slug", "permission_id") DO NOTHING;

RESET vifleet.allow_canonical_baseline_change;

-- ============================================================
-- 3. ROLE PERMISSION OVERRIDES TABLE & VALIDATION TRIGGER
-- ============================================================

CREATE TABLE "role_permission_overrides" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "organization_id" UUID NOT NULL,
  "role_id" UUID NOT NULL,
  "permission_id" UUID NOT NULL,
  "action" "PermissionOverrideAction" NOT NULL,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "role_permission_overrides_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "role_permission_overrides_organization_id_fkey"
    FOREIGN KEY ("organization_id") REFERENCES "organizations"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "role_permission_overrides_organization_id_role_id_fkey"
    FOREIGN KEY ("organization_id", "role_id") REFERENCES "organization_roles"("organization_id", "id")
    ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "role_permission_overrides_permission_id_fkey"
    FOREIGN KEY ("permission_id") REFERENCES "permissions"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "role_permission_overrides_role_id_permission_id_key"
  ON "role_permission_overrides" ("role_id", "permission_id");

CREATE INDEX "role_permission_overrides_organization_id_role_id_idx"
  ON "role_permission_overrides" ("organization_id", "role_id");

CREATE INDEX "role_permission_overrides_permission_id_idx"
  ON "role_permission_overrides" ("permission_id");

GRANT SELECT ON "role_permission_overrides" TO vifleet_rbac_provisioner;

-- Database-level validation for every INSERT, UPDATE, and DELETE on role_permission_overrides.
CREATE OR REPLACE FUNCTION trg_validate_role_permission_override()
RETURNS TRIGGER AS $$
DECLARE
  v_role_type "RoleType";
  v_role_slug VARCHAR(100);
  v_role_org_id UUID;
  v_deleted_at TIMESTAMPTZ(6);
  v_is_platform_only BOOLEAN;
  v_is_customizable BOOLEAN;
BEGIN
  IF TG_OP = 'DELETE' THEN
    -- Allow deleting overrides during restore-default or role cleanup,
    -- while keeping tenant/role integrity explicit.
    SELECT organization_id INTO v_role_org_id
    FROM organization_roles
    WHERE id = OLD.role_id;

    IF v_role_org_id IS NOT NULL AND v_role_org_id <> OLD.organization_id THEN
      RAISE EXCEPTION 'Override organization_id does not match OrganizationRole organization_id';
    END IF;
    RETURN OLD;
  END IF;

  -- Verify role exists, belongs to organization, is non-deleted, and is BUILT_IN.
  SELECT role_type, slug, organization_id, deleted_at
    INTO v_role_type, v_role_slug, v_role_org_id, v_deleted_at
  FROM organization_roles
  WHERE id = NEW.role_id;

  IF v_role_slug IS NULL THEN
    RAISE EXCEPTION 'Role % does not exist', NEW.role_id;
  END IF;

  IF v_role_org_id <> NEW.organization_id THEN
    RAISE EXCEPTION 'Override organization_id must match OrganizationRole organization_id';
  END IF;

  IF v_deleted_at IS NOT NULL THEN
    RAISE EXCEPTION 'Cannot create or update override for deleted role %', NEW.role_id;
  END IF;

  IF v_role_type <> 'BUILT_IN' THEN
    RAISE EXCEPTION 'Role permission overrides are only allowed for BUILT_IN roles';
  END IF;

  -- Verify permission exists and is NOT platform-only.
  SELECT is_platform_only INTO v_is_platform_only
  FROM permissions
  WHERE id = NEW.permission_id;

  IF v_is_platform_only IS NULL THEN
    RAISE EXCEPTION 'Permission % does not exist in catalog', NEW.permission_id;
  END IF;

  IF v_is_platform_only = TRUE THEN
    RAISE EXCEPTION 'Platform-only permissions cannot be overridden on organization roles';
  END IF;

  -- Verify (role_slug, permission_id) is explicitly eligible and customizable in DB policy.
  SELECT is_customizable INTO v_is_customizable
  FROM built_in_role_permission_policies
  WHERE role_slug = v_role_slug
    AND permission_id = NEW.permission_id;

  IF v_is_customizable IS NULL THEN
    RAISE EXCEPTION 'Permission % is not eligible for built-in role %', NEW.permission_id, v_role_slug;
  END IF;

  IF v_is_customizable <> TRUE THEN
    RAISE EXCEPTION 'Protected permission % cannot be overridden on built-in role %', NEW.permission_id, v_role_slug;
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_role_permission_overrides_validate
  BEFORE INSERT OR UPDATE OR DELETE ON "role_permission_overrides"
  FOR EACH ROW
  EXECUTE FUNCTION trg_validate_role_permission_override();

-- ============================================================
-- 4. APPEND-ONLY ROLE PERMISSION AUDIT EVENTS TABLE
-- ============================================================

CREATE TABLE "role_permission_audit_events" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "organization_id" UUID NOT NULL,
  "actor_id" UUID,
  "role_id" UUID NOT NULL,
  "role_slug" VARCHAR(100) NOT NULL,
  "permission_id" UUID,
  "permission_code" VARCHAR(100) NOT NULL,
  "action" "RolePermissionAuditAction" NOT NULL,
  "previous_effective" BOOLEAN NOT NULL,
  "new_effective" BOOLEAN NOT NULL,
  "batch_id" UUID,
  "metadata" JSONB,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "role_permission_audit_events_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "role_permission_audit_events_organization_id_fkey"
    FOREIGN KEY ("organization_id") REFERENCES "organizations"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "role_permission_audit_events_actor_id_fkey"
    FOREIGN KEY ("actor_id") REFERENCES "users"("id")
    ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT "role_permission_audit_events_organization_id_role_id_fkey"
    FOREIGN KEY ("organization_id", "role_id") REFERENCES "organization_roles"("organization_id", "id")
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "role_permission_audit_events_permission_id_fkey"
    FOREIGN KEY ("permission_id") REFERENCES "permissions"("id")
    ON DELETE SET NULL ON UPDATE CASCADE
);

CREATE INDEX "role_permission_audit_events_org_role_created_idx"
  ON "role_permission_audit_events" ("organization_id", "role_id", "created_at");

CREATE INDEX "role_permission_audit_events_batch_id_idx"
  ON "role_permission_audit_events" ("batch_id");

CREATE INDEX "role_permission_audit_events_actor_id_idx"
  ON "role_permission_audit_events" ("actor_id");

CREATE OR REPLACE FUNCTION trg_protect_role_permission_audit_events()
RETURNS TRIGGER AS $$
BEGIN
  RAISE EXCEPTION 'role_permission_audit_events is append-only; % operations are prohibited', TG_OP;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_role_permission_audit_events_append_only
  BEFORE UPDATE OR DELETE ON "role_permission_audit_events"
  FOR EACH ROW
  EXECUTE FUNCTION trg_protect_role_permission_audit_events();

-- ============================================================
-- 5. UPDATE trg_validate_role_permission_modifications()
--    Preserves strict `CURRENT_USER = 'vifleet_rbac_provisioner'` gate for
--    all BUILT_IN role_permissions writes (NO client-controlled GUC).
-- ============================================================

CREATE OR REPLACE FUNCTION trg_validate_role_permission_modifications()
RETURNS TRIGGER AS $$
DECLARE
  v_role_type "RoleType";
  v_old_role_type "RoleType";
  v_is_platform_only BOOLEAN;
  v_role_org_id UUID;
BEGIN
  IF TG_OP = 'DELETE' THEN
    SELECT role_type INTO v_role_type FROM organization_roles WHERE id = OLD.role_id;
    IF v_role_type = 'BUILT_IN' AND CURRENT_USER <> 'vifleet_rbac_provisioner' THEN
      RAISE EXCEPTION 'Permissions of built-in roles cannot be removed or modified';
    END IF;
    RETURN OLD;
  END IF;

  IF TG_OP = 'UPDATE' THEN
    SELECT role_type INTO v_old_role_type FROM organization_roles WHERE id = OLD.role_id;
    SELECT role_type INTO v_role_type FROM organization_roles WHERE id = NEW.role_id;
    IF (v_old_role_type = 'BUILT_IN' OR v_role_type = 'BUILT_IN') AND CURRENT_USER <> 'vifleet_rbac_provisioner' THEN
      RAISE EXCEPTION 'Permissions of built-in roles cannot be modified';
    END IF;
  END IF;

  SELECT role_type, organization_id INTO v_role_type, v_role_org_id
  FROM organization_roles
  WHERE id = NEW.role_id;

  IF TG_OP = 'INSERT' AND v_role_type = 'BUILT_IN' AND CURRENT_USER <> 'vifleet_rbac_provisioner' THEN
    RAISE EXCEPTION 'Cannot add permissions to built-in roles outside trusted provisioning';
  END IF;

  IF NEW.organization_id <> v_role_org_id THEN
    RAISE EXCEPTION 'RolePermission organization_id must match OrganizationRole organization_id';
  END IF;

  SELECT is_platform_only INTO v_is_platform_only
  FROM permissions
  WHERE id = NEW.permission_id;

  IF v_is_platform_only = TRUE THEN
    RAISE EXCEPTION 'Platform-only permissions cannot be assigned to organization roles';
  END IF;

  IF v_role_type = 'CUSTOM' AND NEW.is_baseline = TRUE THEN
    RAISE EXCEPTION 'Custom role permission associations cannot have is_baseline = TRUE';
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- ============================================================
-- 6. POLICY-ENFORCED SECURITY DEFINER SYNC FUNCTION
--    Never removes protected defaults.
--    Never grants non-eligible or platform-only permissions.
-- ============================================================

CREATE OR REPLACE FUNCTION sync_built_in_role_effective_permissions(
  p_organization_id UUID,
  p_role_id UUID
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_role_slug VARCHAR(100);
  v_role_type "RoleType";
BEGIN
  SELECT slug, role_type
    INTO v_role_slug, v_role_type
  FROM organization_roles
  WHERE id = p_role_id
    AND organization_id = p_organization_id
    AND deleted_at IS NULL;

  IF v_role_slug IS NULL THEN
    RAISE EXCEPTION 'Role % not found in organization %', p_role_id, p_organization_id;
  END IF;

  IF v_role_type <> 'BUILT_IN' THEN
    RAISE EXCEPTION 'sync_built_in_role_effective_permissions only supports BUILT_IN roles';
  END IF;

  -- Remove any row that is NOT authorized by canonical policy + eligible override.
  DELETE FROM role_permissions rp
  WHERE rp.organization_id = p_organization_id
    AND rp.role_id = p_role_id
    AND NOT EXISTS (
      SELECT 1
      FROM (
        -- Protected defaults (ALWAYS effective, cannot be revoked)
        SELECT p.permission_id
        FROM built_in_role_permission_policies p
        JOIN permissions perm ON perm.id = p.permission_id
        WHERE p.role_slug = v_role_slug
          AND p.is_default = TRUE
          AND p.is_customizable = FALSE
          AND perm.is_platform_only = FALSE
        UNION
        -- Customizable defaults without an explicit REVOKE override
        SELECT p.permission_id
        FROM built_in_role_permission_policies p
        JOIN permissions perm ON perm.id = p.permission_id
        WHERE p.role_slug = v_role_slug
          AND p.is_default = TRUE
          AND p.is_customizable = TRUE
          AND perm.is_platform_only = FALSE
          AND NOT EXISTS (
            SELECT 1 FROM role_permission_overrides o
            WHERE o.organization_id = p_organization_id
              AND o.role_id = p_role_id
              AND o.permission_id = p.permission_id
              AND o.action = 'REVOKE'
          )
        UNION
        -- Eligible default-off permissions with an explicit GRANT override
        SELECT p.permission_id
        FROM built_in_role_permission_policies p
        JOIN permissions perm ON perm.id = p.permission_id
        JOIN role_permission_overrides o
          ON o.organization_id = p_organization_id
         AND o.role_id = p_role_id
         AND o.permission_id = p.permission_id
         AND o.action = 'GRANT'
        WHERE p.role_slug = v_role_slug
          AND p.is_default = FALSE
          AND p.is_customizable = TRUE
          AND perm.is_platform_only = FALSE
      ) desired
      WHERE desired.permission_id = rp.permission_id
    );

  -- Ensure protected and non-revoked customizable defaults are present (is_baseline = TRUE).
  INSERT INTO role_permissions (id, organization_id, role_id, permission_id, is_baseline, created_at)
  SELECT gen_random_uuid(), p_organization_id, p_role_id, p.permission_id, TRUE, NOW()
  FROM built_in_role_permission_policies p
  JOIN permissions perm ON perm.id = p.permission_id
  WHERE p.role_slug = v_role_slug
    AND p.is_default = TRUE
    AND perm.is_platform_only = FALSE
    AND (
      p.is_customizable = FALSE
      OR NOT EXISTS (
        SELECT 1 FROM role_permission_overrides o
        WHERE o.organization_id = p_organization_id
          AND o.role_id = p_role_id
          AND o.permission_id = p.permission_id
          AND o.action = 'REVOKE'
      )
    )
  ON CONFLICT (role_id, permission_id)
  DO UPDATE SET is_baseline = TRUE
  WHERE role_permissions.is_baseline IS DISTINCT FROM TRUE;

  -- Ensure eligible default-off permissions with GRANT override are present (is_baseline = FALSE).
  INSERT INTO role_permissions (id, organization_id, role_id, permission_id, is_baseline, created_at)
  SELECT gen_random_uuid(), p_organization_id, p_role_id, p.permission_id, FALSE, NOW()
  FROM built_in_role_permission_policies p
  JOIN permissions perm ON perm.id = p.permission_id
  JOIN role_permission_overrides o
    ON o.organization_id = p_organization_id
   AND o.role_id = p_role_id
   AND o.permission_id = p.permission_id
   AND o.action = 'GRANT'
  WHERE p.role_slug = v_role_slug
    AND p.is_default = FALSE
    AND p.is_customizable = TRUE
    AND perm.is_platform_only = FALSE
  ON CONFLICT (role_id, permission_id)
  DO UPDATE SET is_baseline = FALSE
  WHERE role_permissions.is_baseline IS DISTINCT FROM FALSE;
END;
$$;

ALTER FUNCTION sync_built_in_role_effective_permissions(UUID, UUID) OWNER TO vifleet_rbac_provisioner;
REVOKE ALL ON FUNCTION sync_built_in_role_effective_permissions(UUID, UUID) FROM PUBLIC;

DO $$
BEGIN
  EXECUTE format('GRANT EXECUTE ON FUNCTION sync_built_in_role_effective_permissions(UUID, UUID) TO %I', CURRENT_USER);
END $$;

-- ============================================================
-- 7. UPDATE provision_organization_built_in_roles(UUID)
--    Validates exact 145 defaults and 148 policies before writes.
--    Honors only policy-eligible overrides; preserves existing rows.
-- ============================================================

CREATE OR REPLACE FUNCTION provision_organization_built_in_roles(p_organization_id UUID)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_role_id UUID;
  v_default_count INT;
  v_policy_protected INT;
  v_policy_customizable INT;
  rec_check RECORD;
  rec_role RECORD;
  rec_perm RECORD;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM organizations WHERE id = p_organization_id) THEN
    RAISE EXCEPTION 'Organization % not found', p_organization_id;
  END IF;

  -- Validate exact canonical default counts (145) before any writes.
  FOR rec_check IN
    SELECT * FROM (VALUES
      ('org-admin', 27),
      ('vice-org-admin', 22),
      ('transport-manager', 42),
      ('vice-transport-manager', 42),
      ('department-user', 3),
      ('driver', 9)
    ) AS expected(slug, expected_count)
  LOOP
    SELECT COUNT(*) INTO v_default_count
    FROM built_in_role_default_permissions d
    JOIN permissions perm ON perm.id = d.permission_id
    WHERE d.role_slug = rec_check.slug
      AND perm.is_platform_only = FALSE;

    IF v_default_count <> rec_check.expected_count THEN
      RAISE EXCEPTION
        'Cannot provision built-in roles: canonical baseline for % has % permissions, expected %',
        rec_check.slug, v_default_count, rec_check.expected_count;
    END IF;
  END LOOP;

  -- Validate aggregate policy table counts (41 protected / 107 customizable).
  SELECT
    COUNT(*) FILTER (WHERE p.is_default = TRUE AND p.is_customizable = FALSE),
    COUNT(*) FILTER (WHERE p.is_customizable = TRUE)
    INTO v_policy_protected, v_policy_customizable
  FROM built_in_role_permission_policies p
  JOIN permissions perm ON perm.id = p.permission_id
  WHERE perm.is_platform_only = FALSE;

  IF v_policy_protected <> 41 OR v_policy_customizable <> 107 THEN
    RAISE EXCEPTION
      'Cannot provision built-in roles: policy table has % protected / % customizable, expected 41 / 107',
      v_policy_protected, v_policy_customizable;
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

    -- Insert canonical defaults unless customizable and explicitly REVOKEd.
    FOR rec_perm IN
      SELECT p.permission_id AS id
      FROM built_in_role_permission_policies p
      JOIN permissions perm ON perm.id = p.permission_id
      WHERE p.role_slug = rec_role.slug
        AND p.is_default = TRUE
        AND perm.is_platform_only = FALSE
        AND (
          p.is_customizable = FALSE
          OR NOT EXISTS (
            SELECT 1 FROM role_permission_overrides o
            WHERE o.organization_id = p_organization_id
              AND o.role_id = v_role_id
              AND o.permission_id = p.permission_id
              AND o.action = 'REVOKE'
          )
        )
    LOOP
      INSERT INTO role_permissions (id, organization_id, role_id, permission_id, is_baseline, created_at)
      VALUES (gen_random_uuid(), p_organization_id, v_role_id, rec_perm.id, TRUE, NOW())
      ON CONFLICT (role_id, permission_id) DO NOTHING;
    END LOOP;

    -- Insert policy-eligible default-off permissions that have an explicit GRANT override.
    FOR rec_perm IN
      SELECT p.permission_id AS id
      FROM built_in_role_permission_policies p
      JOIN permissions perm ON perm.id = p.permission_id
      JOIN role_permission_overrides o
        ON o.organization_id = p_organization_id
       AND o.role_id = v_role_id
       AND o.permission_id = p.permission_id
       AND o.action = 'GRANT'
      WHERE p.role_slug = rec_role.slug
        AND p.is_default = FALSE
        AND p.is_customizable = TRUE
        AND perm.is_platform_only = FALSE
    LOOP
      INSERT INTO role_permissions (id, organization_id, role_id, permission_id, is_baseline, created_at)
      VALUES (gen_random_uuid(), p_organization_id, v_role_id, rec_perm.id, FALSE, NOW())
      ON CONFLICT (role_id, permission_id) DO NOTHING;
    END LOOP;
  END LOOP;

  PERFORM provision_organization_system_default_workflow(p_organization_id);
END;
$$;

ALTER FUNCTION provision_organization_built_in_roles(UUID) OWNER TO vifleet_rbac_provisioner;
REVOKE ALL ON FUNCTION provision_organization_built_in_roles(UUID) FROM PUBLIC;

DO $$
BEGIN
  EXECUTE format('GRANT EXECUTE ON FUNCTION provision_organization_built_in_roles(UUID) TO %I', CURRENT_USER);
END $$;
