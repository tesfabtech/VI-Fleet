-- Migration: 20261219025336_seed_fuel_maintenance_permissions
-- Seeds fuel, maintenance, and expenditure evidence permissions into the
-- permissions catalog and updates provision_organization_built_in_roles()
-- to grant them to transport manager and vice transport manager roles.

-- ============================================================
-- 1. INSERT MISSING PERMISSIONS
-- ============================================================

INSERT INTO permissions (id, code, name, description, category, is_platform_only, created_at, updated_at)
VALUES
  -- Fuel Requests
  (gen_random_uuid(), 'fuel:request:create', 'Create Fuel Requests', 'Create and cancel vehicle fuel requests.', 'Fuel & Expenses', FALSE, NOW(), NOW()),
  (gen_random_uuid(), 'fuel:request:view', 'View Fuel Requests', 'View vehicle fuel requests and history.', 'Fuel & Expenses', FALSE, NOW(), NOW()),
  (gen_random_uuid(), 'fuel:request:approve', 'Approve Fuel Requests', 'Approve or reject pending vehicle fuel requests.', 'Fuel & Expenses', FALSE, NOW(), NOW()),
  (gen_random_uuid(), 'fuel:request:reject', 'Reject Fuel Requests', 'Reject pending vehicle fuel requests with a reason.', 'Fuel & Expenses', FALSE, NOW(), NOW()),

  -- Fuel Purchase Reports
  (gen_random_uuid(), 'fuel:purchase-report:create', 'Create Fuel Purchase Reports', 'Submit actual fuel purchase reports linked to approved fuel requests.', 'Fuel & Expenses', FALSE, NOW(), NOW()),
  (gen_random_uuid(), 'fuel:purchase-report:view', 'View Fuel Purchase Reports', 'View fuel purchase reports and verification status.', 'Fuel & Expenses', FALSE, NOW(), NOW()),
  (gen_random_uuid(), 'fuel:purchase-report:verify', 'Verify Fuel Purchase Reports', 'Verify, return, or reject submitted fuel purchase reports.', 'Fuel & Expenses', FALSE, NOW(), NOW()),

  -- Fuel Prices
  (gen_random_uuid(), 'fuel:price:view', 'View Fuel Prices', 'View current and historical fuel prices.', 'Fuel & Expenses', FALSE, NOW(), NOW()),
  (gen_random_uuid(), 'fuel:price:manage', 'Manage Fuel Prices', 'Create, update, and fetch fuel prices from external sources.', 'Fuel & Expenses', FALSE, NOW(), NOW()),

  -- Maintenance Requests
  (gen_random_uuid(), 'maintenance:request:create', 'Create Maintenance Requests', 'Create and cancel vehicle maintenance requests.', 'Maintenance & Service', FALSE, NOW(), NOW()),
  (gen_random_uuid(), 'maintenance:request:view', 'View Maintenance Requests', 'View vehicle maintenance requests and history.', 'Maintenance & Service', FALSE, NOW(), NOW()),
  (gen_random_uuid(), 'maintenance:request:approve', 'Approve Maintenance Requests', 'Approve or reject pending vehicle maintenance requests.', 'Maintenance & Service', FALSE, NOW(), NOW()),
  (gen_random_uuid(), 'maintenance:request:reject', 'Reject Maintenance Requests', 'Reject pending vehicle maintenance requests with a reason.', 'Maintenance & Service', FALSE, NOW(), NOW()),

  -- Maintenance Cost Reports
  (gen_random_uuid(), 'maintenance:cost-report:create', 'Create Maintenance Cost Reports', 'Submit actual maintenance cost reports linked to approved maintenance requests.', 'Maintenance & Service', FALSE, NOW(), NOW()),
  (gen_random_uuid(), 'maintenance:cost-report:view', 'View Maintenance Cost Reports', 'View maintenance cost reports and verification status.', 'Maintenance & Service', FALSE, NOW(), NOW()),
  (gen_random_uuid(), 'maintenance:cost-report:verify', 'Verify Maintenance Cost Reports', 'Verify, return, or reject submitted maintenance cost reports.', 'Maintenance & Service', FALSE, NOW(), NOW()),

  -- Expenditure Evidence
  (gen_random_uuid(), 'expenditure:evidence:view', 'View Expenditure Evidence', 'View and download expenditure evidence attachments.', 'Fuel & Expenses', FALSE, NOW(), NOW())
ON CONFLICT (code) DO UPDATE SET
  name = EXCLUDED.name,
  description = EXCLUDED.description,
  category = EXCLUDED.category,
  updated_at = NOW();

-- ============================================================
-- 2. UPDATE provision_organization_built_in_roles()
-- ============================================================

-- Add the new permissions to the required baseline check so the function
-- validates they exist before provisioning roles.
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
      ('fuel:manage'),
      ('energy:view'), ('energy:record'), ('energy:request'), ('energy:approve'),
      ('gps:view'), ('gps:manage'), ('gps:override'), ('gps:reports:view'),
      ('fuel:request:create'), ('fuel:request:view'), ('fuel:request:approve'), ('fuel:request:reject'),
      ('fuel:purchase-report:create'), ('fuel:purchase-report:view'), ('fuel:purchase-report:verify'),
      ('fuel:price:view'), ('fuel:price:manage'),
      ('maintenance:request:create'), ('maintenance:request:view'), ('maintenance:request:approve'), ('maintenance:request:reject'),
      ('maintenance:cost-report:create'), ('maintenance:cost-report:view'), ('maintenance:cost-report:verify'),
      ('expenditure:evidence:view')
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
        (rec_role.slug = 'org-admin' AND perm.is_platform_only = FALSE AND perm.code NOT IN ('gps:view', 'gps:manage', 'gps:override'))
        OR
        (rec_role.slug = 'vice-org-admin' AND perm.is_platform_only = FALSE AND perm.code NOT IN ('org:roles:manage', 'gps:view', 'gps:manage', 'gps:override'))
        OR
        (rec_role.slug = 'transport-manager' AND perm.code IN (
          'org:view',
          'vehicles:view', 'vehicles:create', 'vehicles:update', 'vehicles:delete',
          'drivers:view', 'drivers:create', 'drivers:update', 'drivers:delete',
          'requests:view', 'requests:approve', 'requests:reject',
          'trips:view', 'trips:dispatch', 'trips:cancel', 'trips:execute',
          'maintenance:view', 'maintenance:create', 'maintenance:update', 'maintenance:delete',
          'fuel:manage', 'energy:view', 'energy:record', 'energy:request', 'energy:approve',
          'gps:view', 'gps:manage', 'gps:override', 'gps:reports:view',
          'fuel:request:create', 'fuel:request:view', 'fuel:request:approve', 'fuel:request:reject',
          'fuel:purchase-report:create', 'fuel:purchase-report:view', 'fuel:purchase-report:verify',
          'fuel:price:view', 'fuel:price:manage',
          'maintenance:request:create', 'maintenance:request:view', 'maintenance:request:approve', 'maintenance:request:reject',
          'maintenance:cost-report:create', 'maintenance:cost-report:view', 'maintenance:cost-report:verify',
          'expenditure:evidence:view'
        ))
        OR
        (rec_role.slug = 'vice-transport-manager' AND perm.code IN (
          'org:view',
          'vehicles:view', 'vehicles:create', 'vehicles:update', 'vehicles:delete',
          'drivers:view', 'drivers:create', 'drivers:update', 'drivers:delete',
          'requests:view', 'requests:approve', 'requests:reject',
          'trips:view', 'trips:dispatch', 'trips:cancel', 'trips:execute',
          'maintenance:view', 'maintenance:create', 'maintenance:update', 'maintenance:delete',
          'fuel:manage', 'energy:view', 'energy:record', 'energy:request', 'energy:approve',
          'gps:view', 'gps:manage', 'gps:override', 'gps:reports:view',
          'fuel:request:create', 'fuel:request:view', 'fuel:request:approve', 'fuel:request:reject',
          'fuel:purchase-report:create', 'fuel:purchase-report:view', 'fuel:purchase-report:verify',
          'fuel:price:view', 'fuel:price:manage',
          'maintenance:request:create', 'maintenance:request:view', 'maintenance:request:approve', 'maintenance:request:reject',
          'maintenance:cost-report:create', 'maintenance:cost-report:view', 'maintenance:cost-report:verify',
          'expenditure:evidence:view'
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

-- Re-provision for all existing organizations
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
