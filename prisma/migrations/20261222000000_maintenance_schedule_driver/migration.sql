-- Migration: 20261222000000_maintenance_schedule_driver
-- Adds optional driver_id FK to maintenance_schedules so a Transport Manager
-- can assign the responsible driver when scheduling preventive maintenance.
-- Existing schedules remain valid; the column defaults to NULL.

ALTER TABLE maintenance_schedules
  ADD COLUMN IF NOT EXISTS driver_id UUID REFERENCES drivers(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_maintenance_schedules_driver_id
  ON maintenance_schedules(organization_id, driver_id);
