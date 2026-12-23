import type { GpsSampleInput } from '@/types/tracking';

export const LOCATION_TASK_NAME = 'vifleet-driver-background-location';

/**
 * Vehicle tracking sampling configuration chosen to balance route fidelity,
 * geofence accuracy, backend rate limits (60 req/min), and phone battery life:
 * - High accuracy (~10–20m GPS fix) without BestForNavigation drain.
 * - 10s minimum interval matches the web tracker cadence (~8–10s).
 * - 15m distance threshold suppresses stationary jitter while keeping curves.
 * - 30s / 50m deferred background batching reduces radio wakeups.
 */
export const TRACKING_CONFIG = {
  timeIntervalMs: 10_000,
  distanceIntervalMeters: 15,
  deferredUpdatesIntervalMs: 30_000,
  deferredUpdatesDistanceMeters: 50,
  minBatchIntervalMs: 1_100, // stays safely under 60 requests / 60s backend limit
  minHeartbeatIntervalMs: 30_000,
  maxBatchSize: 50,
  baseBackoffMs: 5_000,
  maxBackoffMs: 5 * 60_000,
  maxRateLimitDelayMs: 10 * 60_000,
  nearCapacityRatio: 0.8,
  maxQueueRows: 20_000,
} as const;

export interface RawLocationObject {
  coords: {
    latitude: number;
    longitude: number;
    altitude?: number | null;
    accuracy?: number | null;
    heading?: number | null;
    speed?: number | null;
  };
  timestamp: number;
}

export interface LocationNormalizationContext {
  organizationId: string;
  driverId: string;
  tripId: string;
  clientSessionKey: string;
  eventDisambiguator?: string | number | null;
}

/**
 * Validates and normalizes an Expo `LocationObject` into a `GpsSampleInput`.
 * - Converts speed from m/s to km/h (rounded to 1 decimal).
 * - Preserves missing/invalid optional telemetry as `null` (never fabricates 0).
 * - Returns `null` when coordinates or timestamp are invalid.
 */
export function normalizeExpoLocationToSample(
  raw: RawLocationObject | null | undefined,
  context: LocationNormalizationContext,
): GpsSampleInput | null {
  if (!raw || !raw.coords) return null;

  const { latitude, longitude, altitude, accuracy, heading, speed } = raw.coords;
  if (
    typeof latitude !== 'number' ||
    !Number.isFinite(latitude) ||
    latitude < -90 ||
    latitude > 90
  ) {
    return null;
  }
  if (
    typeof longitude !== 'number' ||
    !Number.isFinite(longitude) ||
    longitude < -180 ||
    longitude > 180
  ) {
    return null;
  }

  const timestampMs = raw.timestamp;
  if (
    typeof timestampMs !== 'number' ||
    !Number.isFinite(timestampMs) ||
    timestampMs <= 0
  ) {
    return null;
  }

  const recordedAtMs = Math.trunc(timestampMs);
  const parsedDate = new Date(recordedAtMs);
  if (Number.isNaN(parsedDate.getTime())) {
    return null;
  }

  const speedKmh =
    typeof speed === 'number' && Number.isFinite(speed) && speed >= 0
      ? Math.round(speed * 3.6 * 10) / 10
      : null;

  // Reject sentinel negative values (-1 on iOS/Android) and >= 360.
  const headingDeg =
    typeof heading === 'number' &&
    Number.isFinite(heading) &&
    heading >= 0 &&
    heading < 360
      ? Math.round(heading * 100) / 100
      : null;

  const altitudeM =
    typeof altitude === 'number' &&
    Number.isFinite(altitude) &&
    altitude >= -500 &&
    altitude <= 15_000
      ? Math.round(altitude * 100) / 100
      : null;

  const accuracyM =
    typeof accuracy === 'number' &&
    Number.isFinite(accuracy) &&
    accuracy >= 0 &&
    accuracy <= 100_000
      ? Math.round(accuracy * 100) / 100
      : null;

  return {
    organizationId: context.organizationId,
    driverId: context.driverId,
    tripId: context.tripId,
    clientSessionKey: context.clientSessionKey,
    eventDisambiguator: context.eventDisambiguator ?? null,
    latitude,
    longitude,
    recordedAtMs,
    recordedAt: parsedDate.toISOString(),
    speedKmh,
    headingDeg,
    altitudeM,
    accuracyM,
  };
}

/**
 * Exponential backoff with ±20% jitter (or server-supplied Retry-After delay).
 */
export function computeBackoffDelayMs(
  consecutiveFailures: number,
  options?: {
    retryAfterSeconds?: number | null;
    random?: () => number;
  },
): number {
  const rand = options?.random ?? Math.random;
  if (
    typeof options?.retryAfterSeconds === 'number' &&
    Number.isFinite(options.retryAfterSeconds) &&
    options.retryAfterSeconds > 0
  ) {
    const baseMs = Math.min(
      Math.max(1_000, Math.round(options.retryAfterSeconds * 1_000)),
      TRACKING_CONFIG.maxRateLimitDelayMs,
    );
    const jitter = Math.round(baseMs * 0.1 * rand());
    return Math.min(baseMs + jitter, TRACKING_CONFIG.maxRateLimitDelayMs);
  }

  const exponent = Math.max(0, Math.trunc(consecutiveFailures) - 1);
  const rawMs = Math.min(
    TRACKING_CONFIG.baseBackoffMs * 2 ** exponent,
    TRACKING_CONFIG.maxBackoffMs,
  );
  // Spread retries within [0.8, 1.2] of rawMs
  const factor = 0.8 + 0.4 * rand();
  return Math.min(
    Math.round(rawMs * factor),
    TRACKING_CONFIG.maxBackoffMs,
  );
}

export function isTripEndedRejectionReason(reason?: string | null): boolean {
  if (!reason) return false;
  const lower = reason.toLowerCase();
  return (
    lower.includes('no longer in_progress') ||
    lower.includes('no active in_progress trip')
  );
}

export function parseRetryAfterHeader(
  headerValue: string | null | undefined,
  nowMs: number = Date.now(),
): number | null {
  if (!headerValue) return null;
  const trimmed = headerValue.trim();
  if (!trimmed) return null;

  const seconds = Number(trimmed);
  if (Number.isFinite(seconds) && seconds > 0) {
    return Math.ceil(seconds);
  }

  const targetMs = Date.parse(trimmed);
  if (Number.isFinite(targetMs)) {
    const deltaSeconds = Math.ceil((targetMs - nowMs) / 1000);
    return deltaSeconds > 0 ? deltaSeconds : 1;
  }

  return null;
}

export function generateStableSessionKey(): string {
  const randomUuid =
    typeof globalThis.crypto !== 'undefined' &&
    typeof globalThis.crypto.randomUUID === 'function'
      ? globalThis.crypto.randomUUID()
      : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}-${Math.random().toString(36).slice(2, 8)}`;
  return `mob-${randomUuid}`.slice(0, 100);
}
