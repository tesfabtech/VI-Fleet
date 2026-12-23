ALTER TABLE "organizations"
  ALTER COLUMN "small_vehicle_consumption_l_per_100km" SET DEFAULT 10,
  ALTER COLUMN "large_vehicle_consumption_l_per_100km" SET DEFAULT 15,
  ALTER COLUMN "fuel_reserve_percent" SET DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "fuel_settings_updated_by_id" UUID;

UPDATE "organizations"
SET "large_vehicle_consumption_l_per_100km" = 15
WHERE "large_vehicle_consumption_l_per_100km" IS NULL OR "large_vehicle_consumption_l_per_100km" = 16;

UPDATE "organizations"
SET "fuel_reserve_percent" = 0
WHERE "fuel_reserve_percent" IS NULL;

ALTER TABLE "organizations"
  ALTER COLUMN "small_vehicle_consumption_l_per_100km" SET NOT NULL,
  ALTER COLUMN "large_vehicle_consumption_l_per_100km" SET NOT NULL,
  ALTER COLUMN "fuel_reserve_percent" SET NOT NULL;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'organizations_fuel_settings_updated_by_id_fkey'
  ) THEN
    ALTER TABLE "organizations"
      ADD CONSTRAINT "organizations_fuel_settings_updated_by_id_fkey"
      FOREIGN KEY ("fuel_settings_updated_by_id") REFERENCES "users"("id")
      ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;
