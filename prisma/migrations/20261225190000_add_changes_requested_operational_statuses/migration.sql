-- Add CHANGES_REQUESTED status to FuelRequestStatus and MaintenanceRequestStatus
-- for complete operational request changes-requested and resubmission lifecycles (Issue #77 Phase 2).

ALTER TYPE "FuelRequestStatus" ADD VALUE IF NOT EXISTS 'CHANGES_REQUESTED';
ALTER TYPE "MaintenanceRequestStatus" ADD VALUE IF NOT EXISTS 'CHANGES_REQUESTED';
