ALTER TYPE "FuelType" ADD VALUE IF NOT EXISTS 'ELECTRICITY';

ALTER TABLE "fuel_requests"
  ADD COLUMN "current_odometer" DECIMAL(12,2),
  ADD COLUMN "distance_km" DECIMAL(12,2),
  ADD COLUMN "consumption_rate" DECIMAL(12,4),
  ADD COLUMN "consumption_rate_source" VARCHAR(100),
  ADD COLUMN "calculation_snapshot" JSONB;
