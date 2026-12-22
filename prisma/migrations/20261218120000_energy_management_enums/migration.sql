-- Phase 1 of Vehicle Fuel & Energy Management migration: Enum definitions.
-- Separated so PostgreSQL commits new enum values before any tables or functions reference them.

CREATE TYPE "VehiclePowertrainType" AS ENUM (
  'PETROL',
  'DIESEL',
  'HYBRID',
  'PLUGIN_HYBRID',
  'ELECTRIC'
);

CREATE TYPE "EnergyCategory" AS ENUM (
  'FUEL',
  'ELECTRICITY'
);

CREATE TYPE "EnergyType" AS ENUM (
  'PETROL',
  'DIESEL',
  'ELECTRICITY'
);

CREATE TYPE "EnergyMeasurementUnit" AS ENUM (
  'LITERS',
  'KWH'
);

CREATE TYPE "EnergyRequestStatus" AS ENUM (
  'PENDING',
  'APPROVED',
  'REJECTED',
  'FULFILLED',
  'CANCELLED'
);

CREATE TYPE "ChargingSourceType" AS ENUM (
  'ORGANIZATION_STATION',
  'PUBLIC_STATION',
  'HOME_REIMBURSEMENT',
  'FREE_CHARGING',
  'OTHER'
);

CREATE TYPE "EnergyAuditAction" AS ENUM (
  'CREATED',
  'UPDATED',
  'SOFT_DELETED',
  'REQUEST_CREATED',
  'REQUEST_APPROVED',
  'REQUEST_REJECTED',
  'REQUEST_CANCELLED',
  'REQUEST_FULFILLED'
);
