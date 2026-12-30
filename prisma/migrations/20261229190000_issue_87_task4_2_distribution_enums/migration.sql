-- Issue #87 Task 4.2: Verification Report Distribution enums (in-app Alerts only)
-- Additive enum changes only; preserves all existing values and records.

ALTER TYPE "OperationalResponsibilityType" ADD VALUE IF NOT EXISTS 'REPORT_RECIPIENT';

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'ReportDistributionChannel') THEN
    CREATE TYPE "ReportDistributionChannel" AS ENUM (
      'IN_APP'
    );
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'ReportDistributionStatus') THEN
    CREATE TYPE "ReportDistributionStatus" AS ENUM (
      'PENDING',
      'PROCESSING',
      'DELIVERED',
      'FAILED_RETRYABLE',
      'FAILED_PERMANENT'
    );
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'ReportDeliveryAttemptOutcome') THEN
    CREATE TYPE "ReportDeliveryAttemptOutcome" AS ENUM (
      'SUCCEEDED',
      'FAILED_RETRYABLE',
      'FAILED_PERMANENT'
    );
  END IF;
END $$;
