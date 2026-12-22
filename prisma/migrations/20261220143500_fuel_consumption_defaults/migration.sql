ALTER TABLE "organizations"
  ALTER COLUMN "small_vehicle_consumption_l_per_100km" SET DEFAULT 10,
  ALTER COLUMN "large_vehicle_consumption_l_per_100km" SET DEFAULT 16;

UPDATE "organizations"
SET "small_vehicle_consumption_l_per_100km" = 10
WHERE "small_vehicle_consumption_l_per_100km" IS NULL;

UPDATE "organizations"
SET "large_vehicle_consumption_l_per_100km" = 16
WHERE "large_vehicle_consumption_l_per_100km" IS NULL;

ALTER TABLE "organizations"
  ALTER COLUMN "small_vehicle_consumption_l_per_100km" SET NOT NULL,
  ALTER COLUMN "large_vehicle_consumption_l_per_100km" SET NOT NULL;
