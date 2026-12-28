-- Phase 2B (Issue #81): Add REJECTED to VerificationStatus enum
-- Distinguishes rejected expenditure reports from reports returned for correction.
-- Additive enum extension only; preserves all existing records and values.

ALTER TYPE "VerificationStatus" ADD VALUE IF NOT EXISTS 'REJECTED';
