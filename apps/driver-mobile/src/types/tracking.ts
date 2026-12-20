export type GpsQueueStatus =
  | 'pending'
  | 'in_flight'
  | 'rejected'
  | 'expired_trip';

export const GPS_QUEUE_STATUSES: readonly GpsQueueStatus[] = [
  'pending',
  'in_flight',
  'rejected',
  'expired_trip',
] as const;

/**
 * Explicit allowlist of metadata keys permitted inside `tracking_meta`.
 * Authentication credentials (access/refresh tokens) MUST stay in SecureStore
 * and are intentionally excluded from SQLite.
 */
export type TrackingMetaKey =
  | 'active_trip_id'
  | 'active_driver_id'
  | 'active_organization_id'
  | 'client_session_key'
  | 'active_session_id'
  | 'tracking_state'
  | 'last_sync_at_ms'
  | 'last_error'
  | 'next_retry_at_ms'
  | 'rate_limited_until_ms'
  | 'rate_limited_driver_id'
  | 'consecutive_failures';

export const TRACKING_META_KEYS: readonly TrackingMetaKey[] = [
  'active_trip_id',
  'active_driver_id',
  'active_organization_id',
  'client_session_key',
  'active_session_id',
  'tracking_state',
  'last_sync_at_ms',
  'last_error',
  'next_retry_at_ms',
  'rate_limited_until_ms',
  'rate_limited_driver_id',
  'consecutive_failures',
] as const;

export interface GpsSampleInput {
  organizationId: string;
  driverId: string;
  tripId: string;
  clientSessionKey: string;
  /**
   * Optional explicit idempotency key. When omitted, a deterministic key is
   * derived from `(clientSessionKey, recordedAtMs, eventDisambiguator)`.
   */
  externalEventId?: string | null;
  /**
   * Optional disambiguator appended to generated externalEventId when multiple
   * distinct samples legitimately share the same millisecond timestamp.
   */
  eventDisambiguator?: string | number | null;
  latitude: number;
  longitude: number;
  /** Unix epoch timestamp in milliseconds, or ISO UTC timestamp string. */
  recordedAtMs: number;
  recordedAt?: string;
  speedKmh?: number | null;
  headingDeg?: number | null;
  altitudeM?: number | null;
  accuracyM?: number | null;
  createdAtMs?: number;
}

export interface GpsQueueRecord {
  id: number;
  organizationId: string;
  driverId: string;
  tripId: string;
  clientSessionKey: string;
  externalEventId: string;
  latitude: number;
  longitude: number;
  recordedAt: string;
  recordedAtMs: number;
  speedKmh: number | null;
  headingDeg: number | null;
  altitudeM: number | null;
  accuracyM: number | null;
  status: GpsQueueStatus;
  attemptCount: number;
  lastError: string | null;
  createdAtMs: number;
}

export type EnqueueGpsSampleResult =
  | {
      status: 'enqueued';
      id: number;
      externalEventId: string;
    }
  | {
      status: 'duplicate';
      id: number | null;
      externalEventId: string;
    }
  | {
      status: 'timestamp_collision';
      id: number | null;
      existingExternalEventId: string | null;
      externalEventId: string;
      recordedAtMs: number;
    }
  | {
      status: 'capacity_reached';
      currentCount: number;
      maxQueueRows: number;
      error: string;
    };

export interface RejectedSampleUpdate {
  id: number;
  reason: string;
}

export interface QueueStatusSummary {
  schemaVersion: number;
  tripId: string | null;
  pending: number;
  inFlight: number;
  rejected: number;
  expiredTrip: number;
  total: number;
  maxQueueRows: number;
  isAtCapacity: boolean;
  oldestPendingAtMs: number | null;
  newestPendingAtMs: number | null;
}

export interface PruneQueueResult {
  deletedCount: number;
  cutoffMs: number;
  retentionDays: number;
}

export type TrackingHeartbeatAction =
  | 'HEARTBEAT'
  | 'PAUSE'
  | 'PERMISSION_DENIED'
  | 'STOP';

export interface TrackingHeartbeatPayload {
  action: TrackingHeartbeatAction;
  clientSessionKey: string;
  clientDeviceLabel?: string | null;
}

export interface TrackingHeartbeatResponse {
  sessionId?: string;
  tripId: string;
  vehicleId: string;
  driverId?: string;
  status: 'ACTIVE' | 'PAUSED' | 'ENDED' | string;
}

export interface TrackingLocationPingPayload {
  latitude: number;
  longitude: number;
  timestamp: string;
  speedKmh?: number | null;
  headingDeg?: number | null;
  altitudeM?: number | null;
  accuracyM?: number | null;
  externalEventId: string;
}

export interface TrackingLocationsBatchPayload {
  clientSessionKey: string;
  clientDeviceLabel?: string | null;
  pings: TrackingLocationPingPayload[];
}

export interface TrackingPingOutcome {
  index: number;
  status: 'accepted' | 'deduplicated' | 'rejected';
  locationId?: string;
  outOfOrder?: boolean;
  tripId?: string | null;
  officialStateUpdated?: boolean;
  reason?: string;
}

export interface TrackingLocationsBatchResponse {
  total: number;
  accepted: number;
  deduplicated: number;
  outOfOrder: number;
  rejected: number;
  results: TrackingPingOutcome[];
  sessionId: string;
  tripId: string;
  vehicleId: string;
  sourceType: 'SMARTPHONE';
}

export type DriverTrackingUiState =
  | 'stopped'
  | 'starting'
  | 'active'
  | 'foreground_only'
  | 'paused'
  | 'permission_required'
  | 'sync_pending'
  | 'offline_backoff';

export interface LocationPermissionSnapshot {
  foregroundGranted: boolean;
  backgroundGranted: boolean;
  servicesEnabled: boolean;
  canAskAgainForeground: boolean;
  canAskAgainBackground: boolean;
}

export interface ActiveTripTrackingContext {
  tripId: string;
  organizationId: string;
  driverId: string;
  vehicleId?: string | null;
  routeLabel?: string | null;
}

export interface TrackingStatusSnapshot {
  state: DriverTrackingUiState;
  activeTripId: string | null;
  routeLabel: string | null;
  sessionId: string | null;
  foregroundGranted: boolean;
  backgroundGranted: boolean;
  servicesEnabled: boolean;
  canAskAgainForeground: boolean;
  canAskAgainBackground: boolean;
  isUserPaused: boolean;
  syncInProgress: boolean;
  pendingCount: number;
  inFlightCount: number;
  rejectedCount: number;
  expiredCount: number;
  maxQueueRows: number;
  isNearCapacity: boolean;
  isAtCapacity: boolean;
  lastCollectedAtMs: number | null;
  lastSyncAtMs: number | null;
  nextRetryAtMs: number | null;
  lastError: string | null;
}
