-- Migration: 20261226212000_built_in_role_default_permissions
-- Issue #81: Canonical Built-in Role Defaults (Exact 142-Row Target Baseline)
--
-- 1. Creates the global `built_in_role_default_permissions` table.
-- 2. Adds a trigger prohibiting platform-only permissions and unauthorized writes.
-- 3. Explicitly backfills all six built-in role baselines from the approved 142-row
--    specification (no implicit broad grants, no inference from mutable RolePermission rows).
-- 4. Refactors `provision_organization_built_in_roles(UUID)` to read exclusively from
--    `built_in_role_default_permissions`, preserving SECURITY DEFINER ownership,
--    existing RolePermission rows, and system-default workflow provisioning.
--
-- Approved target counts:
--   org-admin:              27 (5 protected, 22 customizable)
--   vice-org-admin:         22 (3 protected, 19 customizable defaults; 3 default-off customizable in policy)
--   transport-manager:      42 (16 protected, 26 customizable)
--   vice-transport-manager: 42 (12 protected, 30 customizable)
--   department-user:         3 (3 protected, 0 customizable)
--   driver:                  9 (2 protected, 7 customizable)
--   Total:                 145 baseline rows (52 unique organization permissions)

-- ============================================================
-- 1. CREATE TABLE, CONSTRAINTS & INDEXES
-- ============================================================

CREATE TABLE "built_in_role_default_permissions" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "role_slug" VARCHAR(100) NOT NULL,
  "permission_id" UUID NOT NULL,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "built_in_role_default_permissions_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "built_in_role_default_permissions_role_slug_check" CHECK (
    "role_slug" IN (
      'org-admin',
      'vice-org-admin',
      'transport-manager',
      'vice-transport-manager',
      'department-user',
      'driver'
    )
  ),
  CONSTRAINT "built_in_role_default_permissions_permission_id_fkey"
    FOREIGN KEY ("permission_id") REFERENCES "permissions"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "built_in_role_default_permissions_role_slug_permission_id_key"
  ON "built_in_role_default_permissions" ("role_slug", "permission_id");

CREATE INDEX "built_in_role_default_permissions_role_slug_idx"
  ON "built_in_role_default_permissions" ("role_slug");

CREATE INDEX "built_in_role_default_permissions_permission_id_idx"
  ON "built_in_role_default_permissions" ("permission_id");

-- Least-privilege access: provisioner may only read canonical defaults
REVOKE INSERT, UPDATE, DELETE ON "built_in_role_default_permissions" FROM PUBLIC;
GRANT SELECT ON "built_in_role_default_permissions" TO vifleet_rbac_provisioner;

-- ============================================================
-- 2. TRIGGER: PROTECT CANONICAL DEFAULTS & BLOCK PLATFORM PERMS
-- ============================================================

CREATE OR REPLACE FUNCTION trg_validate_built_in_role_default_permission()
RETURNS TRIGGER AS $$
DECLARE
  v_is_platform_only BOOLEAN;
  v_allow_change BOOLEAN;
BEGIN
  v_allow_change := COALESCE(
    current_setting('vifleet.allow_canonical_baseline_change', true) = 'on',
    FALSE
  );

  IF TG_OP = 'DELETE' THEN
    IF v_allow_change IS NOT TRUE THEN
      RAISE EXCEPTION 'Built-in role canonical defaults cannot be deleted outside a controlled migration';
    END IF;
    RETURN OLD;
  END IF;

  IF TG_OP = 'UPDATE' THEN
    IF v_allow_change IS NOT TRUE THEN
      RAISE EXCEPTION 'Built-in role canonical defaults cannot be modified outside a controlled migration';
    END IF;
  END IF;

  IF TG_OP = 'INSERT' THEN
    IF v_allow_change IS NOT TRUE THEN
      RAISE EXCEPTION 'Built-in role canonical defaults cannot be inserted outside a controlled migration';
    END IF;
  END IF;

  SELECT is_platform_only INTO v_is_platform_only
  FROM permissions
  WHERE id = NEW.permission_id;

  IF v_is_platform_only IS NULL THEN
    RAISE EXCEPTION 'Permission % does not exist in catalog', NEW.permission_id;
  END IF;

  IF v_is_platform_only = TRUE THEN
    RAISE EXCEPTION 'Platform-only permissions cannot be added to built-in role defaults';
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_built_in_role_default_permissions_validate
  BEFORE INSERT OR UPDATE OR DELETE ON "built_in_role_default_permissions"
  FOR EACH ROW
  EXECUTE FUNCTION trg_validate_built_in_role_default_permission();

-- ============================================================
-- 3. EXPLICIT, DETERMINISTIC BACKFILL OF SIX CANONICAL BASELINES
--    Total: 145 baseline rows
-- ============================================================

DO $$
DECLARE
  v_missing_count INT;
BEGIN
  SELECT COUNT(*) INTO v_missing_count
  FROM (
    VALUES
      -- org-admin (27)
      ('org-admin', 'org:view'),
      ('org-admin', 'org:update'),
      ('org-admin', 'org:roles:manage'),
      ('org-admin', 'org:roles:assign'),
      ('org-admin', 'org:users:manage'),
      ('org-admin', 'org:departments:manage'),
      ('org-admin', 'org:archive:view'),
      ('org-admin', 'org:archive:restore'),
      ('org-admin', 'org:archive:delete'),
      ('org-admin', 'vehicles:view'),
      ('org-admin', 'drivers:view'),
      ('org-admin', 'requests:view'),
      ('org-admin', 'requests:approve'),
      ('org-admin', 'requests:reject'),
      ('org-admin', 'trips:view'),
      ('org-admin', 'maintenance:view'),
      ('org-admin', 'fuel:request:view'),
      ('org-admin', 'fuel:request:approve'),
      ('org-admin', 'fuel:request:reject'),
      ('org-admin', 'fuel:purchase-report:view'),
      ('org-admin', 'fuel:price:view'),
      ('org-admin', 'maintenance:request:view'),
      ('org-admin', 'maintenance:request:approve'),
      ('org-admin', 'maintenance:request:reject'),
      ('org-admin', 'maintenance:cost-report:view'),
      ('org-admin', 'expenditure:evidence:view'),
      ('org-admin', 'gps:reports:view'),

      -- vice-org-admin (22)
      ('vice-org-admin', 'org:view'),
      ('vice-org-admin', 'org:roles:assign'),
      ('vice-org-admin', 'org:users:manage'),
      ('vice-org-admin', 'org:departments:manage'),
      ('vice-org-admin', 'vehicles:view'),
      ('vice-org-admin', 'drivers:view'),
      ('vice-org-admin', 'requests:view'),
      ('vice-org-admin', 'requests:approve'),
      ('vice-org-admin', 'requests:reject'),
      ('vice-org-admin', 'trips:view'),
      ('vice-org-admin', 'maintenance:view'),
      ('vice-org-admin', 'fuel:request:view'),
      ('vice-org-admin', 'fuel:request:approve'),
      ('vice-org-admin', 'fuel:request:reject'),
      ('vice-org-admin', 'fuel:purchase-report:view'),
      ('vice-org-admin', 'fuel:price:view'),
      ('vice-org-admin', 'maintenance:request:view'),
      ('vice-org-admin', 'maintenance:request:approve'),
      ('vice-org-admin', 'maintenance:request:reject'),
      ('vice-org-admin', 'maintenance:cost-report:view'),
      ('vice-org-admin', 'expenditure:evidence:view'),
      ('vice-org-admin', 'gps:reports:view'),

      -- transport-manager (42)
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
      ('transport-manager', 'org:view'),
      ('transport-manager', 'vehicles:delete'),
      ('transport-manager', 'drivers:delete'),
      ('transport-manager', 'trips:execute'),
      ('transport-manager', 'maintenance:view'),
      ('transport-manager', 'maintenance:create'),
      ('transport-manager', 'maintenance:update'),
      ('transport-manager', 'maintenance:delete'),
      ('transport-manager', 'fuel:manage'),
      ('transport-manager', 'fuel:request:create'),
      ('transport-manager', 'fuel:request:view'),
      ('transport-manager', 'fuel:request:approve'),
      ('transport-manager', 'fuel:request:reject'),
      ('transport-manager', 'fuel:purchase-report:create'),
      ('transport-manager', 'fuel:purchase-report:view'),
      ('transport-manager', 'fuel:purchase-report:verify'),
      ('transport-manager', 'fuel:price:view'),
      ('transport-manager', 'fuel:price:manage'),
      ('transport-manager', 'maintenance:request:create'),
      ('transport-manager', 'maintenance:request:view'),
      ('transport-manager', 'maintenance:request:approve'),
      ('transport-manager', 'maintenance:request:reject'),
      ('transport-manager', 'maintenance:cost-report:create'),
      ('transport-manager', 'maintenance:cost-report:view'),
      ('transport-manager', 'maintenance:cost-report:verify'),
      ('transport-manager', 'expenditure:evidence:view'),

      -- vice-transport-manager (42)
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
      ('vice-transport-manager', 'gps:view'),
      ('vice-transport-manager', 'gps:manage'),
      ('vice-transport-manager', 'gps:override'),
      ('vice-transport-manager', 'gps:reports:view'),
      ('vice-transport-manager', 'org:view'),
      ('vice-transport-manager', 'vehicles:delete'),
      ('vice-transport-manager', 'drivers:delete'),
      ('vice-transport-manager', 'trips:execute'),
      ('vice-transport-manager', 'maintenance:view'),
      ('vice-transport-manager', 'maintenance:create'),
      ('vice-transport-manager', 'maintenance:update'),
      ('vice-transport-manager', 'maintenance:delete'),
      ('vice-transport-manager', 'fuel:manage'),
      ('vice-transport-manager', 'fuel:request:create'),
      ('vice-transport-manager', 'fuel:request:view'),
      ('vice-transport-manager', 'fuel:request:approve'),
      ('vice-transport-manager', 'fuel:request:reject'),
      ('vice-transport-manager', 'fuel:purchase-report:create'),
      ('vice-transport-manager', 'fuel:purchase-report:view'),
      ('vice-transport-manager', 'fuel:purchase-report:verify'),
      ('vice-transport-manager', 'fuel:price:view'),
      ('vice-transport-manager', 'fuel:price:manage'),
      ('vice-transport-manager', 'maintenance:request:create'),
      ('vice-transport-manager', 'maintenance:request:view'),
      ('vice-transport-manager', 'maintenance:request:approve'),
      ('vice-transport-manager', 'maintenance:request:reject'),
      ('vice-transport-manager', 'maintenance:cost-report:create'),
      ('vice-transport-manager', 'maintenance:cost-report:view'),
      ('vice-transport-manager', 'maintenance:cost-report:verify'),
      ('vice-transport-manager', 'expenditure:evidence:view'),

      -- department-user (3)
      ('department-user', 'requests:view'),
      ('department-user', 'requests:create'),
      ('department-user', 'requests:cancel'),

      -- driver (9)
      ('driver', 'trips:view'),
      ('driver', 'trips:execute'),
      ('driver', 'fuel:request:create'),
      ('driver', 'fuel:request:view'),
      ('driver', 'fuel:purchase-report:create'),
      ('driver', 'fuel:purchase-report:view'),
      ('driver', 'maintenance:request:create'),
      ('driver', 'maintenance:request:view'),
      ('driver', 'maintenance:cost-report:create')
  ) AS req(role_slug, code)
  WHERE NOT EXISTS (
    SELECT 1 FROM permissions perm
    WHERE perm.code = req.code AND perm.is_platform_only = FALSE
  );

  IF v_missing_count > 0 THEN
    RAISE EXCEPTION 'Cannot backfill built_in_role_default_permissions: % required organization permissions are missing or platform-only', v_missing_count;
  END IF;
END $$;

SET LOCAL vifleet.allow_canonical_baseline_change = 'on';

INSERT INTO "built_in_role_default_permissions" ("id", "role_slug", "permission_id", "created_at")
SELECT gen_random_uuid(), req.role_slug, perm.id, NOW()
FROM (
  VALUES
    -- org-admin (27)
    ('org-admin', 'org:view'),
    ('org-admin', 'org:update'),
    ('org-admin', 'org:roles:manage'),
    ('org-admin', 'org:roles:assign'),
    ('org-admin', 'org:users:manage'),
    ('org-admin', 'org:departments:manage'),
    ('org-admin', 'org:archive:view'),
    ('org-admin', 'org:archive:restore'),
    ('org-admin', 'org:archive:delete'),
    ('org-admin', 'vehicles:view'),
    ('org-admin', 'drivers:view'),
    ('org-admin', 'requests:view'),
    ('org-admin', 'requests:approve'),
    ('org-admin', 'requests:reject'),
    ('org-admin', 'trips:view'),
    ('org-admin', 'maintenance:view'),
    ('org-admin', 'fuel:request:view'),
    ('org-admin', 'fuel:request:approve'),
    ('org-admin', 'fuel:request:reject'),
    ('org-admin', 'fuel:purchase-report:view'),
    ('org-admin', 'fuel:price:view'),
    ('org-admin', 'maintenance:request:view'),
    ('org-admin', 'maintenance:request:approve'),
    ('org-admin', 'maintenance:request:reject'),
    ('org-admin', 'maintenance:cost-report:view'),
    ('org-admin', 'expenditure:evidence:view'),
    ('org-admin', 'gps:reports:view'),

    -- vice-org-admin (22)
    ('vice-org-admin', 'org:view'),
    ('vice-org-admin', 'org:roles:assign'),
    ('vice-org-admin', 'org:users:manage'),
    ('vice-org-admin', 'org:departments:manage'),
    ('vice-org-admin', 'vehicles:view'),
    ('vice-org-admin', 'drivers:view'),
    ('vice-org-admin', 'requests:view'),
    ('vice-org-admin', 'requests:approve'),
    ('vice-org-admin', 'requests:reject'),
    ('vice-org-admin', 'trips:view'),
    ('vice-org-admin', 'maintenance:view'),
    ('vice-org-admin', 'fuel:request:view'),
    ('vice-org-admin', 'fuel:request:approve'),
    ('vice-org-admin', 'fuel:request:reject'),
    ('vice-org-admin', 'fuel:purchase-report:view'),
    ('vice-org-admin', 'fuel:price:view'),
    ('vice-org-admin', 'maintenance:request:view'),
    ('vice-org-admin', 'maintenance:request:approve'),
    ('vice-org-admin', 'maintenance:request:reject'),
    ('vice-org-admin', 'maintenance:cost-report:view'),
    ('vice-org-admin', 'expenditure:evidence:view'),
    ('vice-org-admin', 'gps:reports:view'),

    -- transport-manager (42)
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
    ('transport-manager', 'org:view'),
    ('transport-manager', 'vehicles:delete'),
    ('transport-manager', 'drivers:delete'),
    ('transport-manager', 'trips:execute'),
    ('transport-manager', 'maintenance:view'),
    ('transport-manager', 'maintenance:create'),
    ('transport-manager', 'maintenance:update'),
    ('transport-manager', 'maintenance:delete'),
    ('transport-manager', 'fuel:manage'),
    ('transport-manager', 'fuel:request:create'),
    ('transport-manager', 'fuel:request:view'),
    ('transport-manager', 'fuel:request:approve'),
    ('transport-manager', 'fuel:request:reject'),
    ('transport-manager', 'fuel:purchase-report:create'),
    ('transport-manager', 'fuel:purchase-report:view'),
    ('transport-manager', 'fuel:purchase-report:verify'),
    ('transport-manager', 'fuel:price:view'),
    ('transport-manager', 'fuel:price:manage'),
    ('transport-manager', 'maintenance:request:create'),
    ('transport-manager', 'maintenance:request:view'),
    ('transport-manager', 'maintenance:request:approve'),
    ('transport-manager', 'maintenance:request:reject'),
    ('transport-manager', 'maintenance:cost-report:create'),
    ('transport-manager', 'maintenance:cost-report:view'),
    ('transport-manager', 'maintenance:cost-report:verify'),
    ('transport-manager', 'expenditure:evidence:view'),

    -- vice-transport-manager (42)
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
    ('vice-transport-manager', 'gps:view'),
    ('vice-transport-manager', 'gps:manage'),
    ('vice-transport-manager', 'gps:override'),
    ('vice-transport-manager', 'gps:reports:view'),
    ('vice-transport-manager', 'org:view'),
    ('vice-transport-manager', 'vehicles:delete'),
    ('vice-transport-manager', 'drivers:delete'),
    ('vice-transport-manager', 'trips:execute'),
    ('vice-transport-manager', 'maintenance:view'),
    ('vice-transport-manager', 'maintenance:create'),
    ('vice-transport-manager', 'maintenance:update'),
    ('vice-transport-manager', 'maintenance:delete'),
    ('vice-transport-manager', 'fuel:manage'),
    ('vice-transport-manager', 'fuel:request:create'),
    ('vice-transport-manager', 'fuel:request:view'),
    ('vice-transport-manager', 'fuel:request:approve'),
    ('vice-transport-manager', 'fuel:request:reject'),
    ('vice-transport-manager', 'fuel:purchase-report:create'),
    ('vice-transport-manager', 'fuel:purchase-report:view'),
    ('vice-transport-manager', 'fuel:purchase-report:verify'),
    ('vice-transport-manager', 'fuel:price:view'),
    ('vice-transport-manager', 'fuel:price:manage'),
    ('vice-transport-manager', 'maintenance:request:create'),
    ('vice-transport-manager', 'maintenance:request:view'),
    ('vice-transport-manager', 'maintenance:request:approve'),
    ('vice-transport-manager', 'maintenance:request:reject'),
    ('vice-transport-manager', 'maintenance:cost-report:create'),
    ('vice-transport-manager', 'maintenance:cost-report:view'),
    ('vice-transport-manager', 'maintenance:cost-report:verify'),
    ('vice-transport-manager', 'expenditure:evidence:view'),

    -- department-user (3)
    ('department-user', 'requests:view'),
    ('department-user', 'requests:create'),
    ('department-user', 'requests:cancel'),

    -- driver (9)
    ('driver', 'trips:view'),
    ('driver', 'trips:execute'),
    ('driver', 'fuel:request:create'),
    ('driver', 'fuel:request:view'),
    ('driver', 'fuel:purchase-report:create'),
    ('driver', 'fuel:purchase-report:view'),
    ('driver', 'maintenance:request:create'),
    ('driver', 'maintenance:request:view'),
    ('driver', 'maintenance:cost-report:create')
) AS req(role_slug, code)
JOIN "permissions" perm ON perm."code" = req.code AND perm."is_platform_only" = FALSE
ON CONFLICT ("role_slug", "permission_id") DO NOTHING;

RESET vifleet.allow_canonical_baseline_change;

-- ============================================================
-- 4. REFACTOR provision_organization_built_in_roles(UUID)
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
  rec_check RECORD;
  rec_role RECORD;
  rec_perm RECORD;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM organizations WHERE id = p_organization_id) THEN
    RAISE EXCEPTION 'Organization % not found', p_organization_id;
  END IF;

  -- Validate exact canonical baseline counts for ALL 6 built-in roles
  -- BEFORE inserting or updating any organization_roles or role_permissions rows.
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
      SELECT d.permission_id AS id
      FROM built_in_role_default_permissions d
      JOIN permissions perm ON perm.id = d.permission_id
      WHERE d.role_slug = rec_role.slug
        AND perm.is_platform_only = FALSE
    LOOP
      INSERT INTO role_permissions (id, organization_id, role_id, permission_id, is_baseline, created_at)
      VALUES (gen_random_uuid(), p_organization_id, v_role_id, rec_perm.id, TRUE, NOW())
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
