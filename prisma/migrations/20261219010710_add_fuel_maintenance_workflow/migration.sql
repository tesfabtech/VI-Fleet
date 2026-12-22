-- Migration: 20261219010710_add_fuel_maintenance_workflow
-- Adds Fuel Request, Maintenance Request, Fuel Purchase Report, Maintenance Cost Report,
-- Fuel Price, and Expenditure Evidence models plus new enum types.

-- Create new enum types
CREATE TYPE "FuelType" AS ENUM ('PETROL', 'DIESEL');
CREATE TYPE "FuelRequestType" AS ENUM ('TRIP_BASED', 'DAILY_OPERATION');
CREATE TYPE "FuelRequestStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED', 'FULFILLED', 'CANCELLED');
CREATE TYPE "PurchaseReportStatus" AS ENUM ('SUBMITTED', 'VERIFIED', 'RETURNED', 'REJECTED');
CREATE TYPE "VerificationStatus" AS ENUM ('PENDING', 'VERIFIED', 'RETURNED');
CREATE TYPE "MaintenanceRequestStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED', 'COMPLETED', 'CANCELLED');
CREATE TYPE "CostReportStatus" AS ENUM ('SUBMITTED', 'VERIFIED', 'RETURNED', 'REJECTED');

-- Add new values to TransportationRequestCategory enum
ALTER TYPE "TransportationRequestCategory" ADD VALUE IF NOT EXISTS 'FUEL_REQUEST';
ALTER TYPE "TransportationRequestCategory" ADD VALUE IF NOT EXISTS 'MAINTENANCE_REQUEST';

-- Add unique constraints to existing tables (needed before foreign keys reference them)
-- Use DROP CONSTRAINT IF EXISTS to make migration idempotent in case of partial application
ALTER TABLE maintenance_records DROP CONSTRAINT IF EXISTS maintenance_records_organization_id_id_key;
ALTER TABLE maintenance_records ADD CONSTRAINT maintenance_records_organization_id_id_key UNIQUE (organization_id, id);
ALTER TABLE maintenance_schedules DROP CONSTRAINT IF EXISTS maintenance_schedules_organization_id_id_key;
ALTER TABLE maintenance_schedules ADD CONSTRAINT maintenance_schedules_organization_id_id_key UNIQUE (organization_id, id);

-- Create fuel_records table
CREATE TABLE "fuel_records" (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL,
  vehicle_id UUID NOT NULL,
  fuel_type "FuelType" NOT NULL,
  quantity_liters DECIMAL(10, 3) NOT NULL,
  unit_price DECIMAL(10, 4),
  total_cost DECIMAL(12, 2) NOT NULL,
  odometer DECIMAL(12, 2),
  transaction_date TIMESTAMPTZ(6) NOT NULL,
  station_provider VARCHAR(200),
  receipt_number VARCHAR(100),
  payment_reference VARCHAR(200),
  is_full_tank BOOLEAN NOT NULL DEFAULT FALSE,
  recorded_by_id UUID NOT NULL,
  created_at TIMESTAMPTZ(6) NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ(6) NOT NULL DEFAULT now(),
  deleted_at TIMESTAMPTZ(6),
  CONSTRAINT "fuel_records_organization_id_fkey" FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE RESTRICT,
  CONSTRAINT "fuel_records_vehicle_id_fkey" FOREIGN KEY (organization_id, vehicle_id) REFERENCES vehicles(organization_id, id) ON DELETE RESTRICT,
  CONSTRAINT "fuel_records_recorded_by_id_fkey" FOREIGN KEY (organization_id, recorded_by_id) REFERENCES users(organization_id, id) ON DELETE RESTRICT
);

CREATE UNIQUE INDEX IF NOT EXISTS "fuel_records_organization_id_id_key" ON "fuel_records"(organization_id, id);
CREATE INDEX IF NOT EXISTS "idx_fuel_records_vehicle_date" ON "fuel_records"(organization_id, vehicle_id, transaction_date DESC);
CREATE INDEX IF NOT EXISTS "idx_fuel_records_fuel_type" ON "fuel_records"(organization_id, fuel_type);
CREATE INDEX IF NOT EXISTS "idx_fuel_records_recorded_by" ON "fuel_records"(organization_id, recorded_by_id);

-- Create fuel_requests table
CREATE TABLE "fuel_requests" (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL,
  vehicle_id UUID NOT NULL,
  driver_id UUID,
  trip_id UUID,
  request_type "FuelRequestType" NOT NULL,
  fuel_type "FuelType" NOT NULL,
  estimated_liters DECIMAL(10, 3) NOT NULL,
  estimated_unit_price DECIMAL(10, 4),
  estimated_total_cost DECIMAL(12, 2) NOT NULL,
  purpose VARCHAR(200) NOT NULL,
  requested_date TIMESTAMPTZ(6) NOT NULL,
  status "FuelRequestStatus" NOT NULL DEFAULT 'PENDING',
  approved_by_id UUID,
  approved_at TIMESTAMPTZ(6),
  rejection_reason VARCHAR(500),
  requested_by_id UUID NOT NULL,
  idempotency_key VARCHAR(255),
  created_at TIMESTAMPTZ(6) NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ(6) NOT NULL DEFAULT now(),
  deleted_at TIMESTAMPTZ(6),
  CONSTRAINT "fuel_requests_organization_id_fkey" FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE RESTRICT,
  CONSTRAINT "fuel_requests_vehicle_id_fkey" FOREIGN KEY (organization_id, vehicle_id) REFERENCES vehicles(organization_id, id) ON DELETE RESTRICT,
  CONSTRAINT "fuel_requests_driver_id_fkey" FOREIGN KEY (organization_id, driver_id) REFERENCES drivers(organization_id, id) ON DELETE SET NULL,
  CONSTRAINT "fuel_requests_trip_id_fkey" FOREIGN KEY (organization_id, trip_id) REFERENCES trips(organization_id, id) ON DELETE SET NULL,
  CONSTRAINT "fuel_requests_requested_by_id_fkey" FOREIGN KEY (organization_id, requested_by_id) REFERENCES users(organization_id, id) ON DELETE RESTRICT,
  CONSTRAINT "fuel_requests_approved_by_id_fkey" FOREIGN KEY (approved_by_id) REFERENCES users(id) ON DELETE SET NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS "fuel_requests_organization_id_id_key" ON "fuel_requests"(organization_id, id);
CREATE UNIQUE INDEX IF NOT EXISTS "fuel_requests_idempotency_key_key" ON "fuel_requests"(idempotency_key);
CREATE INDEX IF NOT EXISTS "idx_fuel_requests_vehicle_status" ON "fuel_requests"(organization_id, vehicle_id, status);
CREATE INDEX IF NOT EXISTS "idx_fuel_requests_requested_by" ON "fuel_requests"(organization_id, requested_by_id);
CREATE INDEX IF NOT EXISTS "idx_fuel_requests_trip" ON "fuel_requests"(organization_id, trip_id);

-- Create fuel_purchase_reports table
CREATE TABLE "fuel_purchase_reports" (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL,
  fuel_request_id UUID NOT NULL,
  vehicle_id UUID NOT NULL,
  fuel_record_id UUID,
  actual_liters DECIMAL(10, 3) NOT NULL,
  actual_unit_price DECIMAL(10, 4) NOT NULL,
  actual_total_cost DECIMAL(12, 2) NOT NULL,
  actual_odometer DECIMAL(12, 2),
  transaction_date TIMESTAMPTZ(6) NOT NULL,
  station_provider VARCHAR(200),
  receipt_number VARCHAR(100),
  payment_reference VARCHAR(200),
  status "PurchaseReportStatus" NOT NULL DEFAULT 'SUBMITTED',
  submitted_by_id UUID NOT NULL,
  submitted_at TIMESTAMPTZ(6) NOT NULL DEFAULT now(),
  verified_by_id UUID,
  verified_at TIMESTAMPTZ(6),
  verification_status "VerificationStatus" NOT NULL DEFAULT 'PENDING',
  verification_notes VARCHAR(1000),
  created_at TIMESTAMPTZ(6) NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ(6) NOT NULL DEFAULT now(),
  deleted_at TIMESTAMPTZ(6),
  CONSTRAINT "fuel_purchase_reports_organization_id_fkey" FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE RESTRICT,
  CONSTRAINT "fuel_purchase_reports_fuel_request_fkey" FOREIGN KEY (organization_id, fuel_request_id) REFERENCES fuel_requests(organization_id, id) ON DELETE RESTRICT,
  CONSTRAINT "fuel_purchase_reports_vehicle_id_fkey" FOREIGN KEY (organization_id, vehicle_id) REFERENCES vehicles(organization_id, id) ON DELETE RESTRICT,
  CONSTRAINT "fuel_purchase_reports_fuel_record_fkey" FOREIGN KEY (organization_id, fuel_record_id) REFERENCES fuel_records(organization_id, id) ON DELETE SET NULL,
  CONSTRAINT "fuel_purchase_reports_submitted_by_fkey" FOREIGN KEY (organization_id, submitted_by_id) REFERENCES users(organization_id, id) ON DELETE RESTRICT,
  CONSTRAINT "fuel_purchase_reports_verified_by_fkey" FOREIGN KEY (verified_by_id) REFERENCES users(id) ON DELETE SET NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS "fuel_purchase_reports_organization_id_id_key" ON "fuel_purchase_reports"(organization_id, id);
CREATE UNIQUE INDEX IF NOT EXISTS "fuel_purchase_reports_organization_id_fuel_request_id_key" ON "fuel_purchase_reports"(organization_id, fuel_request_id);
CREATE UNIQUE INDEX IF NOT EXISTS "fuel_purchase_reports_organization_id_fuel_record_id_key" ON "fuel_purchase_reports"(organization_id, fuel_record_id);
CREATE INDEX IF NOT EXISTS "idx_fuel_purchase_reports_status" ON "fuel_purchase_reports"(organization_id, status);
CREATE INDEX IF NOT EXISTS "idx_fuel_purchase_reports_verification_status" ON "fuel_purchase_reports"(organization_id, verification_status);
CREATE INDEX IF NOT EXISTS "idx_fuel_purchase_reports_submitted_by" ON "fuel_purchase_reports"(organization_id, submitted_by_id);

-- Create maintenance_requests table
CREATE TABLE "maintenance_requests" (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL,
  vehicle_id UUID NOT NULL,
  maintenance_type "MaintenanceType" NOT NULL,
  title VARCHAR(200) NOT NULL,
  description TEXT,
  estimated_cost DECIMAL(12, 2),
  requested_date TIMESTAMPTZ(6) NOT NULL,
  preferred_service_date TIMESTAMPTZ(6),
  status "MaintenanceRequestStatus" NOT NULL DEFAULT 'PENDING',
  requested_by_id UUID NOT NULL,
  approved_by_id UUID,
  approved_at TIMESTAMPTZ(6),
  rejection_reason VARCHAR(500),
  linked_schedule_id UUID,
  linked_record_id UUID,
  idempotency_key VARCHAR(255),
  created_at TIMESTAMPTZ(6) NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ(6) NOT NULL DEFAULT now(),
  deleted_at TIMESTAMPTZ(6),
  CONSTRAINT "maintenance_requests_organization_id_fkey" FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE RESTRICT,
  CONSTRAINT "maintenance_requests_vehicle_id_fkey" FOREIGN KEY (organization_id, vehicle_id) REFERENCES vehicles(organization_id, id) ON DELETE RESTRICT,
  CONSTRAINT "maintenance_requests_requested_by_id_fkey" FOREIGN KEY (organization_id, requested_by_id) REFERENCES users(organization_id, id) ON DELETE RESTRICT,
  CONSTRAINT "maintenance_requests_approved_by_id_fkey" FOREIGN KEY (approved_by_id) REFERENCES users(id) ON DELETE SET NULL,
  CONSTRAINT "maintenance_requests_linked_schedule_fkey" FOREIGN KEY (organization_id, linked_schedule_id) REFERENCES maintenance_schedules(organization_id, id) ON DELETE SET NULL,
  CONSTRAINT "maintenance_requests_linked_record_fkey" FOREIGN KEY (organization_id, linked_record_id) REFERENCES maintenance_records(organization_id, id) ON DELETE SET NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS "maintenance_requests_organization_id_id_key" ON "maintenance_requests"(organization_id, id);
CREATE UNIQUE INDEX IF NOT EXISTS "maintenance_requests_idempotency_key_key" ON "maintenance_requests"(idempotency_key);
CREATE INDEX IF NOT EXISTS "idx_maintenance_requests_vehicle_status" ON "maintenance_requests"(organization_id, vehicle_id, status);
CREATE INDEX IF NOT EXISTS "idx_maintenance_requests_requested_by" ON "maintenance_requests"(organization_id, requested_by_id);
CREATE INDEX IF NOT EXISTS "idx_maintenance_requests_maintenance_type" ON "maintenance_requests"(organization_id, maintenance_type);

-- Create maintenance_cost_reports table
CREATE TABLE "maintenance_cost_reports" (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL,
  maintenance_request_id UUID NOT NULL,
  vehicle_id UUID NOT NULL,
  maintenance_record_id UUID,
  actual_cost DECIMAL(12, 2) NOT NULL,
  service_provider VARCHAR(200),
  service_date TIMESTAMPTZ(6) NOT NULL,
  odometer DECIMAL(12, 2),
  description TEXT,
  status "CostReportStatus" NOT NULL DEFAULT 'SUBMITTED',
  submitted_by_id UUID NOT NULL,
  submitted_at TIMESTAMPTZ(6) NOT NULL DEFAULT now(),
  verified_by_id UUID,
  verified_at TIMESTAMPTZ(6),
  verification_status "VerificationStatus" NOT NULL DEFAULT 'PENDING',
  verification_notes VARCHAR(1000),
  created_at TIMESTAMPTZ(6) NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ(6) NOT NULL DEFAULT now(),
  deleted_at TIMESTAMPTZ(6),
  CONSTRAINT "maintenance_cost_reports_organization_id_fkey" FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE RESTRICT,
  CONSTRAINT "maintenance_cost_reports_maintenance_request_fkey" FOREIGN KEY (organization_id, maintenance_request_id) REFERENCES maintenance_requests(organization_id, id) ON DELETE RESTRICT,
  CONSTRAINT "maintenance_cost_reports_vehicle_id_fkey" FOREIGN KEY (organization_id, vehicle_id) REFERENCES vehicles(organization_id, id) ON DELETE RESTRICT,
  CONSTRAINT "maintenance_cost_reports_maintenance_record_fkey" FOREIGN KEY (organization_id, maintenance_record_id) REFERENCES maintenance_records(organization_id, id) ON DELETE SET NULL,
  CONSTRAINT "maintenance_cost_reports_submitted_by_fkey" FOREIGN KEY (organization_id, submitted_by_id) REFERENCES users(organization_id, id) ON DELETE RESTRICT,
  CONSTRAINT "maintenance_cost_reports_verified_by_fkey" FOREIGN KEY (verified_by_id) REFERENCES users(id) ON DELETE SET NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS "maintenance_cost_reports_organization_id_id_key" ON "maintenance_cost_reports"(organization_id, id);
CREATE UNIQUE INDEX IF NOT EXISTS "maintenance_cost_reports_organization_id_maintenance_request_id_key" ON "maintenance_cost_reports"(organization_id, maintenance_request_id);
CREATE INDEX IF NOT EXISTS "idx_maintenance_cost_reports_status" ON "maintenance_cost_reports"(organization_id, status);
CREATE INDEX IF NOT EXISTS "idx_maintenance_cost_reports_verification_status" ON "maintenance_cost_reports"(organization_id, verification_status);
CREATE INDEX IF NOT EXISTS "idx_maintenance_cost_reports_submitted_by" ON "maintenance_cost_reports"(organization_id, submitted_by_id);

-- Create fuel_prices table
CREATE TABLE "fuel_prices" (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL,
  fuel_type "FuelType" NOT NULL,
  price_per_liter DECIMAL(10, 4) NOT NULL,
  source VARCHAR(100) NOT NULL,
  source_region VARCHAR(100),
  source_country VARCHAR(100),
  effective_from TIMESTAMPTZ(6) NOT NULL,
  effective_to TIMESTAMPTZ(6),
  is_current BOOLEAN NOT NULL DEFAULT FALSE,
  fetched_at TIMESTAMPTZ(6),
  fetch_error VARCHAR(1000),
  created_at TIMESTAMPTZ(6) NOT NULL DEFAULT now(),
  CONSTRAINT "fuel_prices_organization_id_fkey" FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE RESTRICT
);

CREATE UNIQUE INDEX IF NOT EXISTS "fuel_prices_organization_id_id_key" ON "fuel_prices"(organization_id, id);
CREATE INDEX IF NOT EXISTS "idx_fuel_prices_type_current" ON "fuel_prices"(organization_id, fuel_type, is_current);
CREATE INDEX IF NOT EXISTS "idx_fuel_prices_effective_from" ON "fuel_prices"(organization_id, effective_from);

-- Create expenditure_evidence table
CREATE TABLE "expenditure_evidence" (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL,
  entity_type VARCHAR(50) NOT NULL,
  entity_id UUID NOT NULL,
  storage_key VARCHAR(500) NOT NULL,
  file_name VARCHAR(255) NOT NULL,
  mime_type VARCHAR(100) NOT NULL,
  size_bytes INTEGER NOT NULL,
  uploaded_by_id UUID NOT NULL,
  uploaded_at TIMESTAMPTZ(6) NOT NULL DEFAULT now(),
  CONSTRAINT "expenditure_evidence_organization_id_fkey" FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE RESTRICT,
  CONSTRAINT "expenditure_evidence_uploaded_by_id_fkey" FOREIGN KEY (organization_id, uploaded_by_id) REFERENCES users(organization_id, id) ON DELETE RESTRICT
);

CREATE UNIQUE INDEX IF NOT EXISTS "expenditure_evidence_organization_id_id_key" ON "expenditure_evidence"(organization_id, id);
CREATE INDEX IF NOT EXISTS "idx_expenditure_evidence_entity" ON "expenditure_evidence"(organization_id, entity_type, entity_id);
CREATE INDEX IF NOT EXISTS "idx_expenditure_evidence_uploaded_by" ON "expenditure_evidence"(organization_id, uploaded_by_id);