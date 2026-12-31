import type {
  GPSConnectionStatus,
  GPSDeviceAuditAction,
  GPSDeviceStatus,
  GPSSourceRecoveryPolicy,
  GPSSourceType,
  SmartphoneTrackingEndReason,
  SmartphoneTrackingSessionStatus,
  TripStatus,
  VehicleAvailability,
  VehicleMovementStatus,
  VehicleStatus,
  VehicleTrackingStatus,
} from "@prisma/client";

export type {
  GPSConnectionStatus,
  GPSDeviceAuditAction,
  GPSDeviceStatus,
  GPSSourceRecoveryPolicy,
  GPSSourceType,
  SmartphoneTrackingEndReason,
  SmartphoneTrackingSessionStatus,
  VehicleMovementStatus,
  VehicleTrackingStatus,
};

export interface NormalizedGPSPing {
  sourceId: string;
  sourceType: GPSSourceType;

  latitude: number;
  longitude: number;
  timestamp: string;

  speedKmh?: number | null;
  headingDeg?: number | null;
  altitudeM?: number | null;
  accuracyM?: number | null;
  odometerKm?: number | null;
  ignitionStatus?: boolean | null;

  externalEventId?: string | null;
}

export interface ValidatedGPSPing extends NormalizedGPSPing {
  recordedAt: Date;
}

export interface ResolvedGPSIngestionContext {
  organizationId: string;
  vehicleId: string;
  sourceId: string;
  sourceType: GPSSourceType;
  gpsDeviceId: string | null;
  trackingSessionId: string | null;
  driverId: string | null;
  expectedTripId: string | null;
  receivedAt: Date;
}

export interface PingItemOutcome {
  index: number;
  status: "accepted" | "deduplicated" | "rejected";
  locationId?: string;
  outOfOrder?: boolean;
  tripId?: string | null;
  officialStateUpdated?: boolean;
  reason?: string;
}

export interface IngestBatchResult {
  total: number;
  accepted: number;
  deduplicated: number;
  outOfOrder: number;
  rejected: number;
  results: PingItemOutcome[];
}

export interface LiveDeviceSummaryDTO {
  id: string;
  deviceIdentifier: string;
  deviceModel: string | null;
  sourceType: GPSSourceType;
  status: GPSDeviceStatus;
  connectionStatus: GPSConnectionStatus;
  effectiveConnectionStatus: GPSConnectionStatus;
  isPrimary: boolean;
  priority: number;
  autoFailoverEnabled: boolean;
  recoveryPolicy: GPSSourceRecoveryPolicy;
  staleThresholdSeconds: number;
  lastSeenAt: string | null;
  lastLocationAt: string | null;
  lastDisconnectedAt: string | null;
  lastLatitude: number | null;
  lastLongitude: number | null;
}

export interface LiveVehicleDTO {
  vehicleId: string;
  registrationNumber: string;
  make: string | null;
  model: string | null;
  year: number | null;
  vehicleType: string | null;
  vehicleStatus: VehicleStatus;
  vehicleAvailability: VehicleAvailability;

  trackingStatus: VehicleTrackingStatus;
  movementStatus: VehicleMovementStatus;
  isStale: boolean;

  latitude: number | null;
  longitude: number | null;
  speedKmh: number | null;
  headingDeg: number | null;
  altitudeM: number | null;
  accuracyM: number | null;
  ignitionStatus: boolean | null;

  lastRecordedAt: string | null;
  lastReceivedAt: string | null;

  activeSourceType: GPSSourceType | null;
  activeGpsDeviceId: string | null;
  activeDeviceIdentifier: string | null;
  isPrimaryActive: boolean | null;
  isFallbackActive: boolean;
  primaryRecoveredPending: boolean;
  manualOverrideDeviceId: string | null;
  manualOverrideReason: string | null;

  activeTrip: {
    id: string;
    status: TripStatus;
    purpose: string;
    origin: string;
    destination: string;
    scheduledStart: string;
    scheduledEnd: string;
    actualStart: string | null;
    driver: {
      id: string;
      firstName: string;
      lastName: string;
      phone: string | null;
    };
  } | null;

  devices: LiveDeviceSummaryDTO[];
  updatedAt: string | null;
}

export interface LiveTrackingFilters {
  search?: string;
  movement?: VehicleMovementStatus | "ALL";
  trackingStatus?: VehicleTrackingStatus | "ALL";
  activeTrip?: "ALL" | "ACTIVE" | "NONE";
  sourceType?: GPSSourceType | "ALL";
}

export interface VehicleTrackingUpdateEvent {
  organizationId: string;
  vehicleId: string;
  updatedAt: string;
}

export type TripLiveLocationAvailability =
  | "AVAILABLE"
  | "NO_LOCATION"
  | "TRIP_NOT_IN_PROGRESS";

export interface TripLiveSmartphoneLocationDTO {
  id: string;
  tripId: string;
  sourceType: "SMARTPHONE";
  latitude: number;
  longitude: number;
  recordedAt: string;
  receivedAt: string;
  accuracyM: number | null;
  speedKmh: number | null;
  headingDeg: number | null;
  altitudeM: number | null;
  isMoving: boolean | null;
}

export interface TripLiveLocationResponseDTO {
  tripId: string;
  tripStatus: TripStatus;
  isLiveTrackable: boolean;
  availability: TripLiveLocationAvailability;
  location: TripLiveSmartphoneLocationDTO | null;
}

export interface TripLiveLocationQueryResult {
  trip: {
    id: string;
    organizationId: string;
    departmentId: string;
    status: TripStatus;
  };
  location: TripLiveSmartphoneLocationDTO | null;
}
