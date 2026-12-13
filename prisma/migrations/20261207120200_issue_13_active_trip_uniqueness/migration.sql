-- Precondition checks: fail explicitly without mutating existing trip rows
-- if any organization already has multiple IN_PROGRESS trips on the same vehicle or driver.
DO $$
DECLARE
  v_vehicle_conflicts INT;
  v_driver_conflicts INT;
BEGIN
  SELECT COUNT(*) INTO v_vehicle_conflicts
  FROM (
    SELECT organization_id, vehicle_id
    FROM trips
    WHERE status = 'IN_PROGRESS' AND deleted_at IS NULL
    GROUP BY organization_id, vehicle_id
    HAVING COUNT(*) > 1
  ) vc;

  IF v_vehicle_conflicts > 0 THEN
    RAISE EXCEPTION
      'Cannot create trips_one_in_progress_per_vehicle_idx: found % vehicle(s) with multiple IN_PROGRESS trips. Resolve conflicting IN_PROGRESS trips explicitly before applying this migration.',
      v_vehicle_conflicts;
  END IF;

  SELECT COUNT(*) INTO v_driver_conflicts
  FROM (
    SELECT organization_id, driver_id
    FROM trips
    WHERE status = 'IN_PROGRESS' AND deleted_at IS NULL
    GROUP BY organization_id, driver_id
    HAVING COUNT(*) > 1
  ) dc;

  IF v_driver_conflicts > 0 THEN
    RAISE EXCEPTION
      'Cannot create trips_one_in_progress_per_driver_idx: found % driver(s) with multiple IN_PROGRESS trips. Resolve conflicting IN_PROGRESS trips explicitly before applying this migration.',
      v_driver_conflicts;
  END IF;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS "trips_one_in_progress_per_vehicle_idx"
  ON "trips" ("organization_id", "vehicle_id")
  WHERE "status" = 'IN_PROGRESS' AND "deleted_at" IS NULL;

CREATE UNIQUE INDEX IF NOT EXISTS "trips_one_in_progress_per_driver_idx"
  ON "trips" ("organization_id", "driver_id")
  WHERE "status" = 'IN_PROGRESS' AND "deleted_at" IS NULL;
