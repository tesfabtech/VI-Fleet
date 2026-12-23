-- Migration: 20261221000000_add_purchased_fuel_status
-- Adds PURCHASED as a distinct status to FuelRequestStatus enum.
-- Preserves all existing records. PURCHASED sits between APPROVED and REJECTED
-- in the enum definition. Existing FULFILLED records continue to work normally.

-- Add the new enum value safely (IF NOT EXISTS prevents errors on re-run)
ALTER TYPE "FuelRequestStatus" ADD VALUE IF NOT EXISTS 'PURCHASED' AFTER 'APPROVED';
