CREATE OR REPLACE FUNCTION public.remove_driver_fuel_permissions()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  DELETE FROM "role_permissions"
  WHERE "role_id" IN (
    SELECT "id" FROM "organization_roles" WHERE "slug" = 'driver'
  )
  AND "permission_id" IN (
    SELECT "id"
    FROM "permissions"
    WHERE "code" IN (
      'fuel:request:create',
      'fuel:request:view',
      'fuel:purchase-report:create',
      'fuel:purchase-report:view'
    )
  );
END;
$$;

ALTER FUNCTION public.remove_driver_fuel_permissions() OWNER TO vifleet_rbac_provisioner;
SELECT public.remove_driver_fuel_permissions();
DROP FUNCTION public.remove_driver_fuel_permissions();
