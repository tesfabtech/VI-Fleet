-- Migration: 20261219120000_location_and_route_models
-- Creates Location (Ethiopian predefined catalogue), OrganizationLocation (tenant-scoped custom locations),
-- and RouteSnapshot (route calculation snapshots linked to trips) models.
-- Also adds new enums: LocationType, JourneyType, LocationDataSource.

-- ============================================================
-- 1. CREATE ENUMS
-- ============================================================

CREATE TYPE "LocationType" AS ENUM (
  'REGION',
  'ZONE',
  'CITY',
  'TOWN',
  'DESTINATION',
  'DEPOT',
  'OFFICE',
  'WAREHOUSE',
  'PROJECT_SITE',
  'OTHER'
);

CREATE TYPE "JourneyType" AS ENUM (
  'ONE_WAY',
  'ROUND_TRIP',
  'MULTI_STOP',
  'DIFFERENT_RETURN_LOCATION'
);

CREATE TYPE "LocationDataSource" AS ENUM (
  'PREDEFINED',
  'ORGANIZATION',
  'EXTERNAL'
);

-- ============================================================
-- 2. CREATE locations TABLE (Ethiopian predefined catalogue)
-- ============================================================

CREATE TABLE "locations" (
  "id" UUID NOT NULL,
  "organization_id" UUID,
  "name" VARCHAR(200) NOT NULL,
  "alternative_names" TEXT,
  "region" VARCHAR(100),
  "zone" VARCHAR(100),
  "country_code" VARCHAR(10) NOT NULL DEFAULT 'ET',
  "latitude" DECIMAL(10, 7),
  "longitude" DECIMAL(10, 7),
  "place_id" VARCHAR(200),
  "location_type" "LocationType" NOT NULL DEFAULT 'DESTINATION',
  "is_active" BOOLEAN NOT NULL DEFAULT TRUE,
  "data_source" "LocationDataSource" NOT NULL DEFAULT 'PREDEFINED',
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "locations_pkey" PRIMARY KEY ("id")
);

ALTER TABLE "locations"
  ADD CONSTRAINT "locations_organization_id_fkey"
  FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT;

CREATE INDEX "locations_country_code_is_active_idx" ON "locations"("country_code", "is_active");
CREATE INDEX "locations_region_zone_idx" ON "locations"("region", "zone");
CREATE INDEX "locations_organization_id_location_type_is_active_idx" ON "locations"("organization_id", "location_type", "is_active");
CREATE INDEX "locations_name_idx" ON "locations"("name");

-- ============================================================
-- 3. CREATE organization_locations TABLE (tenant-scoped custom locations)
-- ============================================================

CREATE TABLE "organization_locations" (
  "id" UUID NOT NULL,
  "organization_id" UUID NOT NULL,
  "name" VARCHAR(200) NOT NULL,
  "description" TEXT,
  "address" TEXT,
  "latitude" DECIMAL(10, 7),
  "longitude" DECIMAL(10, 7),
  "place_id" VARCHAR(200),
  "location_category" VARCHAR(100),
  "is_active" BOOLEAN NOT NULL DEFAULT TRUE,
  "created_by_id" UUID NOT NULL,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "organization_locations_pkey" PRIMARY KEY ("id")
);

ALTER TABLE "organization_locations"
  ADD CONSTRAINT "organization_locations_organization_id_fkey"
  FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT;

ALTER TABLE "organization_locations"
  ADD CONSTRAINT "organization_locations_created_by_id_fkey"
  FOREIGN KEY ("organization_id", "created_by_id") REFERENCES "users"("organization_id", "id") ON DELETE RESTRICT;

CREATE INDEX "organization_locations_organization_id_is_active_idx" ON "organization_locations"("organization_id", "is_active");
CREATE INDEX "organization_locations_organization_id_location_category_idx" ON "organization_locations"("organization_id", "location_category");

-- ============================================================
-- 4. CREATE route_snapshots TABLE (route calculation snapshots linked to trips)
-- ============================================================

CREATE TABLE "route_snapshots" (
  "id" UUID NOT NULL,
  "organization_id" UUID NOT NULL,
  "trip_id" UUID,
  "journey_type" "JourneyType" NOT NULL,
  "origin" VARCHAR(200) NOT NULL,
  "destination" VARCHAR(200) NOT NULL,
  "origin_place_id" VARCHAR(200),
  "destination_place_id" VARCHAR(200),
  "intermediate_stops" JSONB,
  "leg_distances" JSONB,
  "total_distance_km" DECIMAL(12, 2) NOT NULL,
  "coordinates" JSONB,
  "provider" VARCHAR(100) NOT NULL,
  "calculated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "is_superseded" BOOLEAN NOT NULL DEFAULT FALSE,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "route_snapshots_pkey" PRIMARY KEY ("id")
);

ALTER TABLE "route_snapshots"
  ADD CONSTRAINT "route_snapshots_organization_id_fkey"
  FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT;

ALTER TABLE "route_snapshots"
  ADD CONSTRAINT "route_snapshots_trip_id_fkey"
  FOREIGN KEY ("organization_id", "trip_id") REFERENCES "trips"("organization_id", "id") ON DELETE SET NULL;

CREATE INDEX "route_snapshots_organization_id_trip_id_idx" ON "route_snapshots"("organization_id", "trip_id");
CREATE INDEX "route_snapshots_organization_id_calculated_at_idx" ON "route_snapshots"("organization_id", "calculated_at" DESC);
CREATE INDEX "route_snapshots_organization_id_is_superseded_idx" ON "route_snapshots"("organization_id", "is_superseded");

-- ============================================================
-- 5. SEED ETHIOPIAN PREDEFINED LOCATIONS
-- ============================================================

-- Major Ethiopian cities and transportation destinations with coordinates
-- Source: Open geographical data for Ethiopia (country code: ET)
INSERT INTO "locations" (
  "id", "organization_id", "name", "alternative_names", "region", "zone",
  "country_code", "latitude", "longitude", "place_id", "location_type",
  "is_active", "data_source", "created_at", "updated_at"
) VALUES
  (gen_random_uuid(), NULL, 'Addis Ababa', 'Finfinne, Addis Abeba', 'Addis Ababa', NULL, 'ET', 9.03, 38.74, NULL, 'CITY', TRUE, 'PREDEFINED', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  (gen_random_uuid(), NULL, 'Adama', 'Nazret, Nazreth', 'Oromia', 'East Shewa', 'ET', 8.54, 39.27, NULL, 'CITY', TRUE, 'PREDEFINED', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  (gen_random_uuid(), NULL, 'Bahir Dar', 'Bahirdar', 'Amhara', 'West Gojjam', 'ET', 11.59, 37.39, NULL, 'CITY', TRUE, 'PREDEFINED', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  (gen_random_uuid(), NULL, 'Gondar', 'Gonder', 'Amhara', 'North Gondar', 'ET', 12.60, 37.46, NULL, 'CITY', TRUE, 'PREDEFINED', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  (gen_random_uuid(), NULL, 'Mekelle', 'Mekele', 'Tigray', 'Southern Tigray', 'ET', 13.50, 39.47, NULL, 'CITY', TRUE, 'PREDEFINED', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  (gen_random_uuid(), NULL, 'Hawassa', 'Awasa', 'Sidama', NULL, 'ET', 7.06, 38.48, NULL, 'CITY', TRUE, 'PREDEFINED', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  (gen_random_uuid(), NULL, 'Dire Direwa', 'Dire Dawa', 'Dire Dawa', NULL, 'ET', 9.59, 41.86, NULL, 'CITY', TRUE, 'PREDEFINED', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  (gen_random_uuid(), NULL, 'Jimma', 'Jimma', 'Oromia', 'Jimma Zone', 'ET', 7.67, 36.83, NULL, 'CITY', TRUE, 'PREDEFINED', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  (gen_random_uuid(), NULL, 'Debre Berhan', 'Debrebirhan', 'Amhara', 'North Shewa', 'ET', 9.68, 39.52, NULL, 'TOWN', TRUE, 'PREDEFINED', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  (gen_random_uuid(), NULL, 'Debre Markos', 'Debremarkos', 'Amhara', 'East Gojjam', 'ET', 10.33, 37.72, NULL, 'TOWN', TRUE, 'PREDEFINED', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  (gen_random_uuid(), NULL, 'Dessie', 'Desse', 'Amhara', 'South Wollo', 'ET', 11.13, 39.64, NULL, 'CITY', TRUE, 'PREDEFINED', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  (gen_random_uuid(), NULL, 'Harar', 'Harar', 'Harari', NULL, 'ET', 9.31, 42.12, NULL, 'CITY', TRUE, 'PREDEFINED', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  (gen_random_uuid(), NULL, 'Shashemene', 'Shashemene', 'Oromia', 'West Arsi', 'ET', 7.20, 38.60, NULL, 'TOWN', TRUE, 'PREDEFINED', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  (gen_random_uuid(), NULL, 'Sodo', 'Wolaita Sodo', 'South Ethiopia', 'Wolaita Zone', 'ET', 6.91, 37.76, NULL, 'CITY', TRUE, 'PREDEFINED', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  (gen_random_uuid(), NULL, 'Jijiga', 'Jigjiga', 'Somali', 'Fafan Zone', 'ET', 9.35, 42.78, NULL, 'CITY', TRUE, 'PREDEFINED', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  (gen_random_uuid(), NULL, 'Arba Minch', 'Arbaminch', 'South Ethiopia', 'Gamo Zone', 'ET', 6.03, 37.55, NULL, 'CITY', TRUE, 'PREDEFINED', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  (gen_random_uuid(), NULL, 'Moyale', 'Moyale', 'Oromia', 'Borana Zone', 'ET', 5.54, 39.05, NULL, 'TOWN', TRUE, 'PREDEFINED', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  (gen_random_uuid(), NULL, 'Gambela', 'Gambella', 'Gambela', NULL, 'ET', 8.25, 34.58, NULL, 'CITY', TRUE, 'PREDEFINED', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  (gen_random_uuid(), NULL, 'Asosa', 'Assosa', 'Benishangul-Gumuz', NULL, 'ET', 10.07, 34.54, NULL, 'CITY', TRUE, 'PREDEFINED', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  (gen_random_uuid(), NULL, 'Bure', 'Bure', 'Amhara', 'West Gojjam', 'ET', 10.84, 37.08, NULL, 'TOWN', TRUE, 'PREDEFINED', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP);

-- Add major regions
INSERT INTO "locations" (
  "id", "organization_id", "name", "alternative_names", "region", "zone",
  "country_code", "latitude", "longitude", "place_id", "location_type",
  "is_active", "data_source", "created_at", "updated_at"
) VALUES
  (gen_random_uuid(), NULL, 'Addis Ababa Region', 'Addis Ababa', 'Addis Ababa', NULL, 'ET', 9.03, 38.74, NULL, 'REGION', TRUE, 'PREDEFINED', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  (gen_random_uuid(), NULL, 'Oromia Region', 'Oromiya', 'Oromia', NULL, 'ET', 8.00, 39.00, NULL, 'REGION', TRUE, 'PREDEFINED', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  (gen_random_uuid(), NULL, 'Amhara Region', 'Amara', 'Amhara', NULL, 'ET', 11.50, 37.50, NULL, 'REGION', TRUE, 'PREDEFINED', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  (gen_random_uuid(), NULL, 'Tigray Region', 'Killil Tigray', 'Tigray', NULL, 'ET', 13.50, 39.00, NULL, 'REGION', TRUE, 'PREDEFINED', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  (gen_random_uuid(), NULL, 'Sidama Region', 'Sidama', 'Sidama', NULL, 'ET', 6.50, 38.50, NULL, 'REGION', TRUE, 'PREDEFINED', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  (gen_random_uuid(), NULL, 'Somali Region', 'Soomaali Galbeed', 'Somali', NULL, 'ET', 7.00, 42.00, NULL, 'REGION', TRUE, 'PREDEFINED', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  (gen_random_uuid(), NULL, 'Afar Region', 'Afar', 'Afar', NULL, 'ET', 11.00, 41.00, NULL, 'REGION', TRUE, 'PREDEFINED', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  (gen_random_uuid(), NULL, 'Southern Nations Region', 'SNNPR', 'South Ethiopia', NULL, 'ET', 6.00, 37.00, NULL, 'REGION', TRUE, 'PREDEFINED', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  (gen_random_uuid(), NULL, 'Benishangul-Gumuz Region', 'Benshangul Gumuz', 'Benishangul-Gumuz', NULL, 'ET', 10.00, 35.00, NULL, 'REGION', TRUE, 'PREDEFINED', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  (gen_random_uuid(), NULL, 'Gambela Region', 'Gambella', 'Gambela', NULL, 'ET', 8.00, 34.00, NULL, 'REGION', TRUE, 'PREDEFINED', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  (gen_random_uuid(), NULL, 'Harari Region', 'Harari', 'Harari', NULL, 'ET', 9.31, 42.12, NULL, 'REGION', TRUE, 'PREDEFINED', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  (gen_random_uuid(), NULL, 'Dire Dawa Region', 'Dire Dawa', 'Dire Dawa', NULL, 'ET', 9.59, 41.86, NULL, 'REGION', TRUE, 'PREDEFINED', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP);
