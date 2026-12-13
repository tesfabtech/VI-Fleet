-- Phase 1 of Issue #13 additive schema migration: Enum definitions.
-- Separated so PostgreSQL commits new enum values before any table defaults or functions reference them.

CREATE TYPE "GPSSourceType" AS ENUM (
  'HARDWARE',
  'OEM',
  'SMARTPHONE',
  'SIMULATOR'
);

CREATE TYPE "GPSConnectionStatus" AS ENUM (
  'UNKNOWN',
  'ONLINE',
  'STALE',
  'DISCONNECTED'
);

CREATE TYPE "GPSSourceRecoveryPolicy" AS ENUM (
  'MANUAL',
  'AUTO_AFTER_HEALTHY'
);

CREATE TYPE "SmartphoneTrackingSessionStatus" AS ENUM (
  'ACTIVE',
  'PAUSED',
  'ENDED'
);

CREATE TYPE "SmartphoneTrackingEndReason" AS ENUM (
  'TRIP_COMPLETED',
  'TRIP_CANCELLED',
  'TRIP_REASSIGNED',
  'PERMISSION_DENIED',
  'DRIVER_STOPPED',
  'EXPIRED',
  'SUPERSEDED_BY_NEW_DEVICE'
);

CREATE TYPE "VehicleTrackingStatus" AS ENUM (
  'UNTRACKED',
  'LIVE',
  'STALE',
  'DISCONNECTED'
);

CREATE TYPE "VehicleMovementStatus" AS ENUM (
  'UNKNOWN',
  'MOVING',
  'STATIONARY'
);

CREATE TYPE "GPSDeviceAuditAction" AS ENUM (
  'DEVICE_REGISTERED',
  'DEVICE_BOUND',
  'DEVICE_UNBOUND',
  'PRIMARY_CHANGED',
  'MANUAL_OVERRIDE_SET',
  'MANUAL_OVERRIDE_CLEARED',
  'AUTO_FAILOVER',
  'PRIMARY_RECOVERED',
  'TOKEN_ROTATED',
  'DEVICE_DEACTIVATED',
  'DEVICE_ACTIVATED',
  'DEVICE_SOFT_DELETED',
  'CONFIG_UPDATED',
  'SUPPORT_DIAGNOSTIC_VIEWED'
);
