-- Allow the existing built-in DRIVER role to submit and track fuel requests
-- and submit purchase reports from the driver workspace.
CREATE OR REPLACE FUNCTION public.add_driver_fuel_permissions()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  INSERT INTO "role_permissions" (
    "id",
    "organization_id",
    "role_id",
    "permission_id",
    "is_baseline",
    "created_at"
  )
  SELECT
    gen_random_uuid(),
    r."organization_id",
    r."id",
    p."id",
    TRUE,
    NOW()
  FROM "organization_roles" r
  CROSS JOIN "permissions" p
  WHERE r."slug" = 'driver'
    AND p."code" IN (
      'fuel:request:create',
      'fuel:request:view',
      'fuel:purchase-report:create',
      'fuel:purchase-report:view'
    )
    AND NOT EXISTS (
      SELECT 1
      FROM "role_permissions" rp
      WHERE rp."role_id" = r."id"
        AND rp."permission_id" = p."id"
    );
END;
$$;

ALTER FUNCTION public.add_driver_fuel_permissions() OWNER TO vifleet_rbac_provisioner;
SELECT public.add_driver_fuel_permissions();
DROP FUNCTION public.add_driver_fuel_permissions();
