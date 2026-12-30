-- Issue #87 Task 3: Evidence submission and verification enums
-- Additive enum changes only; preserves all existing records and values.

ALTER TYPE "PurchaseReportStatus" ADD VALUE IF NOT EXISTS 'DRAFT';
ALTER TYPE "CostReportStatus" ADD VALUE IF NOT EXISTS 'DRAFT';

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'ExpenditureEvidenceCategory') THEN
    CREATE TYPE "ExpenditureEvidenceCategory" AS ENUM (
      'RECEIPT',
      'BEFORE_IMAGE',
      'AFTER_IMAGE',
      'WORK_REPORT',
      'SUPPORTING_DOCUMENT'
    );
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'ExpenditureReportDomain') THEN
    CREATE TYPE "ExpenditureReportDomain" AS ENUM (
      'FUEL_PURCHASE_REPORT',
      'MAINTENANCE_COST_REPORT'
    );
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'ExpenditureVerificationAction') THEN
    CREATE TYPE "ExpenditureVerificationAction" AS ENUM (
      'VERIFY',
      'RETURN',
      'REJECT'
    );
  END IF;
END $$;
