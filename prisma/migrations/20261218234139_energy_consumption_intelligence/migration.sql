-- Migration: 20261218234139_energy_consumption_intelligence
-- Adds expected consumption baselines, full-tank tracking, and deviation thresholds

-- Add expected consumption baseline columns to vehicles
ALTER TABLE vehicles
  ADD COLUMN expected_fuel_consumption_km_per_liter DECIMAL(6, 2),
  ADD COLUMN expected_electricity_kwh_per_100km DECIMAL(6, 2),
  ADD COLUMN consumption_deviation_threshold_percent INT NOT NULL DEFAULT 20;

-- Add full-tank tracking to energy_usage_records
ALTER TABLE energy_usage_records
  ADD COLUMN is_full_tank BOOLEAN NOT NULL DEFAULT FALSE;

-- Index for full-tank queries (consumption interval analysis)
CREATE INDEX IF NOT EXISTS idx_energy_usage_records_vehicle_full_tank_date
  ON energy_usage_records(organization_id, vehicle_id, is_full_tank, transaction_date);

-- Comment on columns for documentation
COMMENT ON COLUMN vehicles.expected_fuel_consumption_km_per_liter IS 'Expected fuel consumption baseline in km/L for this vehicle';
COMMENT ON COLUMN vehicles.expected_electricity_kwh_per_100km IS 'Expected electricity consumption baseline in kWh/100km for this vehicle';
COMMENT ON COLUMN vehicles.consumption_deviation_threshold_percent IS 'Configurable deviation threshold percent for abnormal consumption flagging';
COMMENT ON COLUMN energy_usage_records.is_full_tank IS 'Whether this refueling/charging was a full-to-full tank, used for consumption interval analysis';
