ALTER TABLE "vehicles"
  ADD COLUMN "last_service_odometer" DECIMAL(12, 2),
  ADD COLUMN "service_mileage" DECIMAL(12, 2),
  ADD COLUMN "next_service_odometer" DECIMAL(12, 2),
  ADD COLUMN "remaining_mileage" DECIMAL(12, 2),
  ADD COLUMN "remaining_mileage_percentage" DECIMAL(6, 2);