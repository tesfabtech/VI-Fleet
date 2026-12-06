-- Phase 1 of Issue #64 additive schema migration: Enum definitions.
-- Separated so PostgreSQL commits new enum values before any references.

ALTER TYPE "TransportationRequestStatus" ADD VALUE IF NOT EXISTS 'UNFULFILLABLE';

CREATE TYPE "DriverUnavailabilityType" AS ENUM (
  'LEAVE',
  'SUSPENSION',
  'OTHER'
);
