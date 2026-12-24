import "server-only";

import type {
  GPSSourceType,
  TripStatus,
  VehicleEventStatus,
  VehicleEventSeverity,
  VehicleEventType,
  VehicleMovementStatus,
  VehicleTrackingStatus,
} from "@prisma/client";
import type { StateConfidence, VehicleOperationalState } from "./constants";

/**
 * Monitoring configuration for an organization
 */
export interface MonitoringConfig {
  prolongedIdleThresholdMinutes: number;
  maxIdleBeforeStopMinutes: number;
  idleContinuityWindowMinutes: number;
  maxIdleDurationBeforeInactiveHours: number;
  inactiveThresholdHours: number;
  stopDurationThresholdMinutes: number;
  unusualStopDurationMinutes: number;
  offlineAlertThresholdMinutes: number;
  minDataDurationForStateMinutes: number;
  speedThresholdKmh: number | null;
  speedViolationDurationSeconds: number;
}

/**
 * Complete vehicle operational state assessment
 */
export interface VehicleOperationalStateResult {
  vehicleId: string;
  registrationNumber: string;
  state: VehicleOperationalState;
  confidence: StateConfidence;

  // Tracking Status (from existing GPS system)
  trackingStatus: VehicleTrackingStatus;
  movementStatus: VehicleMovementStatus;

  // Evidence
  hasIgnition: boolean;
  ignitionStatus: boolean | null;
  lastSpeed: number | null; // km/h
  lastPosition: { lat: number; lon: number } | null;
  lastUpdate: Date | null;
  staleForSeconds: number | null;

  // Context
  activeTripId: string | null;
  activeTripStatus: TripStatus | null;

  // Duration Tracking
  currentStateSince: Date | null;
  idleDurationMinutes: number | null;
  stationaryDurationMinutes: number | null;
  offlineDurationMinutes: number | null;

  // Metadata
  reason: string | null;
  computedAt: Date;
}

/**
 * Input for creating a vehicle event
 */
export interface CreateVehicleEventInput {
  organizationId: string;
  vehicleId: string;
  eventType: VehicleEventType;
  severity?: VehicleEventSeverity; // Optional, will be computed if not provided
  startedAt: Date;
  detectedAt?: Date;

  // Location
  startLatitude?: number | null;
  startLongitude?: number | null;

  // Measurements
  durationMinutes?: number | null;
  maxIdleMinutes?: number | null;
  maxSpeedKmh?: number | null;
  thresholdUsed?: Record<string, unknown>;

  // Associations
  tripId?: string | null;
  gpsDeviceId?: string | null;
  sourceType?: GPSSourceType | null;

  // Evidence
  evidenceSummary: string;
  metadata?: Record<string, unknown>;

  // Alert integration
  alertId?: string | null;
}

/**
 * Result of event detection run
 */
export interface EventDetectionResult {
  organizationId: string;
  vehiclesProcessed: number;
  eventsCreated: number;
  eventsResolved: number;
  eventsUpdated: number;
  errors: number;
  durationMs: number;
}

/**
 * Active event summary for deduplication check
 */
export interface ActiveEventSummary {
  id: string;
  eventType: VehicleEventType;
  vehicleId: string;
  status: VehicleEventStatus;
  startedAt: Date;
  detectedAt: Date;
}
