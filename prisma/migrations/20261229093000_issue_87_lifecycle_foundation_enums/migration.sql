-- Issue #87 Task 1: Operational lifecycle foundation enums
-- Additive enum definitions only; preserves all existing enums, models, and records.

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'OperationalLifecycleStage') THEN
    CREATE TYPE "OperationalLifecycleStage" AS ENUM (
      'APPROVAL_PENDING',
      'AWAITING_OPERATIONAL_AUTH',
      'READY_FOR_EXECUTION',
      'IN_EXECUTION',
      'AWAITING_EVIDENCE',
      'EVIDENCE_SUBMITTED',
      'EVIDENCE_RETURNED',
      'EVIDENCE_VERIFIED',
      'REPORTING_PENDING',
      'CLOSED',
      'CANCELLED',
      'REJECTED'
    );
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'PreventiveOccurrenceStatus') THEN
    CREATE TYPE "PreventiveOccurrenceStatus" AS ENUM (
      'DUE',
      'AWAITING_AUTHORIZATION',
      'AUTHORIZED',
      'DEFERRED',
      'CANCELLED',
      'IN_EXECUTION',
      'COMPLETED'
    );
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'OperationalResponsibilityType') THEN
    CREATE TYPE "OperationalResponsibilityType" AS ENUM (
      'EVIDENCE_VERIFICATION',
      'PREVENTIVE_AUTHORIZATION'
    );
  END IF;
END $$;
