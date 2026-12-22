-- Migration: 20261219220000_add_currency_to_organization_and_fuel_price
-- Adds currency field to organizations and fuel_prices tables.
-- Default currency is ETB (Ethiopian Birr) to match existing organization context.

-- ============================================================
-- 1. Add currency to organizations
-- ============================================================
ALTER TABLE organizations
ADD COLUMN currency VARCHAR(10) NOT NULL DEFAULT 'ETB';

-- ============================================================
-- 2. Add currency to fuel_prices
-- ============================================================
ALTER TABLE fuel_prices
ADD COLUMN currency VARCHAR(10) NOT NULL DEFAULT 'ETB';
