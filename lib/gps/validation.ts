import type { VehicleMovementStatus } from "@prisma/client";
import type { GPSSourceType, ValidatedGPSPing } from "./types";

export const GPS_CONFIG = {
  DEFAULT_CLOCK_SKEW_MS: 5 * 60 * 1000, // 5 minutes
  DEFAULT_RAW_RETENTION_DAYS: 35,
  DEFAULT_SUMMARY_RETENTION_DAYS: 70,
  DEFAULT_STALE_THRESHOLD_SECONDS: 180,
  MIN_STALE_THRESHOLD_SECONDS: 10,
  MAX_STALE_THRESHOLD_SECONDS: 86_400,
  DEFAULT_MAX_BATCH_SIZE: 100,
  MAX_SPEED_KMH: 260,
  MIN_MOVING_SPEED_KMH: 3,
  MIN_DISPLACEMENT_METERS: 25,
  ACCURACY_DISPLACEMENT_MULTIPLIER: 2,
  MAX_CREDIBLE_ACCURACY_METERS: 150,
  HEALTHY_PINGS_FOR_RECOVERY: 3,
  MOVEMENT_WINDOW_MAX_SECONDS: 900,
  HYSTERESIS_COOLDOWN_SECONDS: 45,
} as const;

/**
 * Requires ISO 8601 date-time with explicit timezone ('Z' or '±HH:MM').
 */
const ISO_8601_WITH_TZ_RE =
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,9})?(?:Z|[+-]\d{2}:\d{2})$/;

export interface RawPingValidationOptions {
  now?: Date;
  maxClockSkewMs?: number;
  maxHistoricalAgeDays?: number;
  maxSpeedKmh?: number;
}

export type ValidatePingResult =
  | { ok: true; ping: ValidatedGPSPing }
  | { ok: false; reason: string };

function isFiniteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

export function validateRawPingInput(
  raw: unknown,
  identity: { sourceId: string; sourceType: GPSSourceType },
  options: RawPingValidationOptions = {},
): ValidatePingResult {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return { ok: false, reason: "GPS payload item must be a JSON object." };
  }

  const record = raw as Record<string, unknown>;
  const now = options.now ?? new Date();
  const maxClockSkewMs =
    options.maxClockSkewMs ?? GPS_CONFIG.DEFAULT_CLOCK_SKEW_MS;
  const maxHistoricalAgeDays =
    options.maxHistoricalAgeDays ?? GPS_CONFIG.DEFAULT_RAW_RETENTION_DAYS;
  const maxSpeedKmh = options.maxSpeedKmh ?? GPS_CONFIG.MAX_SPEED_KMH;

  const lat = record.latitude;
  const lon = record.longitude;

  if (!isFiniteNumber(lat) || lat < -90 || lat > 90) {
    return {
      ok: false,
      reason: "latitude must be a finite WGS84 number between -90 and 90.",
    };
  }
  if (!isFiniteNumber(lon) || lon < -180 || lon > 180) {
    return {
      ok: false,
      reason: "longitude must be a finite WGS84 number between -180 and 180.",
    };
  }

  const rawTs = record.timestamp;
  if (typeof rawTs !== "string" || !ISO_8601_WITH_TZ_RE.test(rawTs.trim())) {
    return {
      ok: false,
      reason:
        "timestamp must be an ISO 8601 string with an explicit timezone (e.g. '2026-12-07T07:00:00Z' or '+03:00').",
    };
  }

  const trimmedTs = rawTs.trim();
  const parsedMs = Date.parse(trimmedTs);
  if (!Number.isFinite(parsedMs)) {
    return { ok: false, reason: "timestamp could not be parsed as a valid date." };
  }

  const recordedAt = new Date(parsedMs);
  if (recordedAt.getTime() > now.getTime() + maxClockSkewMs) {
    return {
      ok: false,
      reason: `timestamp is too far in the future (exceeds ${Math.round(maxClockSkewMs / 1000)}s clock skew allowance).`,
    };
  }

  const minAllowedMs = now.getTime() - maxHistoricalAgeDays * 86_400_000;
  if (recordedAt.getTime() < minAllowedMs) {
    return {
      ok: false,
      reason: `timestamp is older than the ${maxHistoricalAgeDays}-day raw GPS retention window.`,
    };
  }

  // Optional telemetry fields: preserve null/undefined; never fabricate 0.
  let speedKmh: number | null = null;
  if (record.speedKmh !== undefined && record.speedKmh !== null) {
    if (!isFiniteNumber(record.speedKmh) || record.speedKmh < 0 || record.speedKmh > maxSpeedKmh) {
      return {
        ok: false,
        reason: `speedKmh must be a finite number between 0 and ${maxSpeedKmh}.`,
      };
    }
    speedKmh = record.speedKmh;
  }

  let headingDeg: number | null = null;
  if (record.headingDeg !== undefined && record.headingDeg !== null) {
    if (!isFiniteNumber(record.headingDeg) || record.headingDeg < 0 || record.headingDeg >= 360) {
      return {
        ok: false,
        reason: "headingDeg must be a finite number in [0, 360).",
      };
    }
    headingDeg = record.headingDeg;
  }

  let altitudeM: number | null = null;
  if (record.altitudeM !== undefined && record.altitudeM !== null) {
    if (!isFiniteNumber(record.altitudeM) || record.altitudeM < -500 || record.altitudeM > 15_000) {
      return {
        ok: false,
        reason: "altitudeM must be a finite number between -500 and 15000.",
      };
    }
    altitudeM = record.altitudeM;
  }

  let accuracyM: number | null = null;
  if (record.accuracyM !== undefined && record.accuracyM !== null) {
    if (!isFiniteNumber(record.accuracyM) || record.accuracyM < 0 || record.accuracyM > 100_000) {
      return {
        ok: false,
        reason: "accuracyM must be a finite non-negative number up to 100000.",
      };
    }
    accuracyM = record.accuracyM;
  }

  let odometerKm: number | null = null;
  if (record.odometerKm !== undefined && record.odometerKm !== null) {
    if (!isFiniteNumber(record.odometerKm) || record.odometerKm < 0 || record.odometerKm > 9_999_999) {
      return {
        ok: false,
        reason: "odometerKm must be a finite number between 0 and 9999999.",
      };
    }
    odometerKm = record.odometerKm;
  }

  let ignitionStatus: boolean | null = null;
  if (record.ignitionStatus !== undefined && record.ignitionStatus !== null) {
    if (typeof record.ignitionStatus !== "boolean") {
      return { ok: false, reason: "ignitionStatus must be a boolean." };
    }
    ignitionStatus = record.ignitionStatus;
  }

  let externalEventId: string | null = null;
  if (record.externalEventId !== undefined && record.externalEventId !== null) {
    if (typeof record.externalEventId !== "string") {
      return { ok: false, reason: "externalEventId must be a string." };
    }
    const trimmed = record.externalEventId.trim();
    if (trimmed.length === 0 || trimmed.length > 150) {
      return {
        ok: false,
        reason: "externalEventId must be between 1 and 150 characters when supplied.",
      };
    }
    externalEventId = trimmed;
  }

  return {
    ok: true,
    ping: {
      sourceId: identity.sourceId,
      sourceType: identity.sourceType,
      latitude: lat,
      longitude: lon,
      timestamp: trimmedTs,
      recordedAt,
      speedKmh,
      headingDeg,
      altitudeM,
      accuracyM,
      odometerKm,
      ignitionStatus,
      externalEventId,
    },
  };
}

/**
 * Calculates great-circle distance in meters using the Haversine formula.
 */
export function haversineDistanceMeters(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number,
): number {
  const R = 6_371_000;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

export interface MovementDetectionInput {
  latitude: number;
  longitude: number;
  recordedAt: Date;
  speedKmh: number | null;
  accuracyM: number | null;
  ignitionStatus: boolean | null;
  previous?: {
    latitude: number;
    longitude: number;
    recordedAt: Date;
    movementStatus: VehicleMovementStatus;
  } | null;
  config?: {
    minMovingSpeedKmh?: number;
    minDisplacementMeters?: number;
    accuracyMultiplier?: number;
    maxCredibleAccuracyMeters?: number;
    maxSpeedKmh?: number;
  };
}

export interface MovementDetectionResult {
  movementStatus: VehicleMovementStatus;
  isMoving: boolean | null;
  displacementMeters: number | null;
}

/**
 * Determines vehicle movement state with GPS jitter suppression and hysteresis.
 */
export function detectMovementStatus(
  input: MovementDetectionInput,
): MovementDetectionResult {
  const minMovingSpeedKmh =
    input.config?.minMovingSpeedKmh ?? GPS_CONFIG.MIN_MOVING_SPEED_KMH;
  const minDisplacementMeters =
    input.config?.minDisplacementMeters ?? GPS_CONFIG.MIN_DISPLACEMENT_METERS;
  const accuracyMultiplier =
    input.config?.accuracyMultiplier ?? GPS_CONFIG.ACCURACY_DISPLACEMENT_MULTIPLIER;
  const maxCredibleAccuracyMeters =
    input.config?.maxCredibleAccuracyMeters ?? GPS_CONFIG.MAX_CREDIBLE_ACCURACY_METERS;
  const maxSpeedKmh = input.config?.maxSpeedKmh ?? GPS_CONFIG.MAX_SPEED_KMH;

  const isLowAccuracy =
    input.accuracyM !== null && input.accuracyM > maxCredibleAccuracyMeters;

  const prev = input.previous ?? null;
  let displacementMeters: number | null = null;
  let dtSeconds: number | null = null;

  if (prev) {
    dtSeconds = (input.recordedAt.getTime() - prev.recordedAt.getTime()) / 1000;
    if (dtSeconds >= 0) {
      displacementMeters = haversineDistanceMeters(
        prev.latitude,
        prev.longitude,
        input.latitude,
        input.longitude,
      );
    }
  }

  // 1. Low-accuracy fixes should never flip a stationary vehicle to moving on noise alone.
  if (isLowAccuracy) {
    if (input.speedKmh !== null && input.speedKmh >= minMovingSpeedKmh * 2) {
      return { movementStatus: "MOVING", isMoving: true, displacementMeters };
    }
    if (prev && prev.movementStatus !== "UNKNOWN") {
      return {
        movementStatus: prev.movementStatus,
        isMoving: prev.movementStatus === "MOVING",
        displacementMeters,
      };
    }
    return { movementStatus: "UNKNOWN", isMoving: null, displacementMeters };
  }

  // 2. Evaluate credible displacement over a bounded time window.
  const requiredDisplacement = Math.max(
    minDisplacementMeters,
    (input.accuracyM ?? 0) * accuracyMultiplier,
  );
  const credibleDisplacement =
    displacementMeters !== null &&
    dtSeconds !== null &&
    dtSeconds > 0 &&
    dtSeconds <= GPS_CONFIG.MOVEMENT_WINDOW_MAX_SECONDS &&
    displacementMeters >= requiredDisplacement &&
    (displacementMeters / dtSeconds) * 3.6 <= maxSpeedKmh;

  // 3. Speed signal
  const speedSuggestsMoving =
    input.speedKmh !== null && input.speedKmh >= minMovingSpeedKmh;

  // 4. Ignition off generally means stationary unless strong physical motion contradicts it (e.g. towing)
  if (input.ignitionStatus === false) {
    const strongContradiction =
      (input.speedKmh !== null && input.speedKmh >= 10) ||
      (credibleDisplacement &&
        displacementMeters !== null &&
        displacementMeters >= requiredDisplacement * 2);

    if (strongContradiction) {
      return { movementStatus: "MOVING", isMoving: true, displacementMeters };
    }
    return { movementStatus: "STATIONARY", isMoving: false, displacementMeters };
  }

  if (speedSuggestsMoving || credibleDisplacement) {
    return { movementStatus: "MOVING", isMoving: true, displacementMeters };
  }

  if (input.speedKmh !== null && input.speedKmh < minMovingSpeedKmh) {
    // Hysteresis: brief stop (< 45s) while previously moving keeps MOVING only if speed > 1 km/h
    if (
      prev?.movementStatus === "MOVING" &&
      dtSeconds !== null &&
      dtSeconds >= 0 &&
      dtSeconds < GPS_CONFIG.HYSTERESIS_COOLDOWN_SECONDS &&
      input.speedKmh >= 1
    ) {
      return { movementStatus: "MOVING", isMoving: true, displacementMeters };
    }
    return { movementStatus: "STATIONARY", isMoving: false, displacementMeters };
  }

  if (prev && dtSeconds !== null && dtSeconds >= 0 && dtSeconds <= GPS_CONFIG.MOVEMENT_WINDOW_MAX_SECONDS) {
    return { movementStatus: "STATIONARY", isMoving: false, displacementMeters };
  }

  if (input.ignitionStatus === true) {
    return { movementStatus: "STATIONARY", isMoving: false, displacementMeters };
  }

  return { movementStatus: "UNKNOWN", isMoving: null, displacementMeters };
}
