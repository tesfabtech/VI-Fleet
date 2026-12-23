-- Migration: 20261219230000_add_maintenance_execution_and_cost_breakdown
-- Adds execution_status to maintenance_requests and cost breakdown to maintenance_cost_reports.

-- ============================================================
-- 1. Create MaintenanceExecutionStatus enum
-- ============================================================
CREATE TYPE "MaintenanceExecutionStatus" AS ENUM ('APPROVED', 'SCHEDULED', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED');

-- ============================================================
-- 2. Add execution_status to maintenance_requests
-- ============================================================
ALTER TABLE maintenance_requests
ADD COLUMN execution_status "MaintenanceExecutionStatus" NOT NULL DEFAULT 'APPROVED';

-- ============================================================
-- 3. Add cost breakdown fields to maintenance_cost_reports
-- ============================================================
ALTER TABLE maintenance_cost_reports
ADD COLUMN parts_cost DECIMAL(12, 2),
ADD COLUMN labour_cost DECIMAL(12, 2),
ADD COLUMN other_charges DECIMAL(12, 2);
