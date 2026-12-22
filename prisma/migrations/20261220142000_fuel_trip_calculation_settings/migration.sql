ALTER TABLE "organizations"
  ADD COLUMN "small_vehicle_consumption_l_per_100km" DECIMAL(8,3),
  ADD COLUMN "large_vehicle_consumption_l_per_100km" DECIMAL(8,3),
  ADD COLUMN "fuel_reserve_percent" DECIMAL(5,2);
