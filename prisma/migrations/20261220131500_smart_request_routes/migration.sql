ALTER TABLE "transportation_requests"
  ADD COLUMN "origin_country_name" TEXT,
  ADD COLUMN "origin_country_code" VARCHAR(2),
  ADD COLUMN "origin_place_id" TEXT,
  ADD COLUMN "origin_latitude" DECIMAL(10,7),
  ADD COLUMN "origin_longitude" DECIMAL(10,7),
  ADD COLUMN "destination_country_name" TEXT,
  ADD COLUMN "destination_country_code" VARCHAR(2),
  ADD COLUMN "destination_place_id" TEXT,
  ADD COLUMN "destination_latitude" DECIMAL(10,7),
  ADD COLUMN "destination_longitude" DECIMAL(10,7),
  ADD COLUMN "estimated_distance_km" DECIMAL(12,2),
  ADD COLUMN "distance_source" TEXT,
  ADD COLUMN "route_provider" TEXT,
  ADD COLUMN "route_calculated_at" TIMESTAMPTZ(6);

ALTER TABLE "trips"
  ADD COLUMN "distance_source" TEXT,
  ADD COLUMN "route_provider" TEXT,
  ADD COLUMN "distance_calculated_at" TIMESTAMPTZ(6);
