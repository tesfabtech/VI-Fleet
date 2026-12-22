import type { GPSSourceType, TripStatus } from "@prisma/client";

export const HISTORICAL_ROUTE_MAX_RANGE_DAYS = 35;
export const HISTORICAL_ROUTE_DEFAULT_LIMIT = 2000;
export const HISTORICAL_ROUTE_MAX_LIMIT = 5000;
export const ADDIS_ABABA_TIMEZONE = "Africa/Addis_Ababa";

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type RawGpsAvailabilityStatus =
  | "AVAILABLE"
  | "EXPIRED_SUMMARY_ONLY"
  | "EMPTY";

export interface HistoricalRoutePointDTO {
  id: string;
  latitude: number;
  longitude: number;
  recordedAt: string;
  speedKmh: number | null;
  headingDeg: number | null;
  accuracyM: number | null;
  altitudeM: number | null;
  sourceType: GPSSourceType;
  isMoving: boolean | null;
  tripId: string | null;
  trackingSessionId: string | null;
}

export interface HistoricalTripSummaryDTO {
  id: string;
  pointCount: number;
  firstRecordedAt: string | null;
  lastRecordedAt: string | null;
  startLatitude: number | null;
  startLongitude: number | null;
  endLatitude: number | null;
  endLongitude: number | null;
  gpsDistanceKm: number | null;
  maxSpeedKmh: number | null;
  avgSpeedKmh: number | null;
  movingDurationSeconds: number;
  stationaryDurationSeconds: number;
  routeGeometry: { type: "LineString"; coordinates: Array<[number, number]> } | null;
  sourceTypesUsed: GPSSourceType[];
  finalizedAt: string | null;
  expiresAt: string | null;
}

export interface HistoricalTripMetaDTO {
  id: string;
  status: TripStatus;
  scheduledStart: string;
  scheduledEnd: string;
  actualStart: string | null;
  actualEnd: string | null;
  distanceKm: number | null;
  purpose: string;
  origin: string;
  destination: string;
  departmentName: string;
  driver: {
    id: string;
    firstName: string;
    lastName: string;
    phone: string | null;
  } | null;
  trackingSummary: HistoricalTripSummaryDTO | null;
}

export interface HistoricalVehicleMetaDTO {
  id: string;
  registrationNumber: string;
  make: string | null;
  model: string | null;
  year: number | null;
  vehicleType: string | null;
  status: string;
}

export interface HistoricalRouteResponseDTO {
  organizationId: string;
  vehicle: HistoricalVehicleMetaDTO;
  trip: HistoricalTripMetaDTO | null;
  rawGpsStatus: RawGpsAvailabilityStatus;
  appliedWindow: {
    start: string | null;
    end: string | null;
    maxRangeDays: number;
  };
  pagination: {
    limit: number;
    offset: number;
    returnedCount: number;
    totalCount: number;
    hasMore: boolean;
  };
  points: HistoricalRoutePointDTO[];
}

export interface HistoricalTripOptionDTO {
  id: string;
  vehicleId: string;
  status: TripStatus;
  purpose: string;
  origin: string;
  destination: string;
  scheduledStart: string;
  scheduledEnd: string;
  actualStart: string | null;
  actualEnd: string | null;
  driverName: string | null;
  summaryPointCount: number | null;
  gpsDistanceKm: number | null;
}

export interface ValidatedHistoricalRouteParams {
  vehicleId: string;
  tripId: string | null;
  start: Date | null;
  end: Date | null;
  limit: number;
  offset: number;
}

export type HistoricalRouteValidationResult =
  | { ok: true; params: ValidatedHistoricalRouteParams }
  | { ok: false; error: string };

export function isValidUuid(value: unknown): value is string {
  return typeof value === "string" && UUID_REGEX.test(value.trim());
}

/**
 * Formats an ISO timestamp or epoch milliseconds using Addis Ababa timezone semantics (`Africa/Addis_Ababa`, EAT UTC+3).
 */
export function formatAddisTimestamp(value: string | number | Date | null): string {
  if (value === null || value === undefined) return "Not recorded";
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return "Invalid timestamp";
  return `${new Intl.DateTimeFormat("en-GB", {
    year: "numeric",
    month: "short",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
    timeZone: ADDIS_ABABA_TIMEZONE,
  }).format(date)} EAT`;
}

/**
 * Converts a Date or ISO timestamp into `YYYY-MM-DDTHH:mm` in Africa/Addis_Ababa for datetime-local inputs.
 */
export function toAddisDateTimeLocalValue(value: string | Date | null): string {
  if (!value) return "";
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  const parts = new Intl.DateTimeFormat("en-CA", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    timeZone: ADDIS_ABABA_TIMEZONE,
  }).formatToParts(date);

  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "00";
  return `${get("year")}-${get("month")}-${get("day")}T${get("hour")}:${get("minute")}`;
}

/**
 * Parses either an explicit ISO timestamp (with offset/Z) or a naive `YYYY-MM-DDTHH:mm[:ss]`
 * datetime-local string interpreted in `Africa/Addis_Ababa` (UTC+03:00).
 */
export function parseAddisOrIsoDate(raw: string): Date | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  // Explicit timezone offset or UTC suffix
  if (/(?:Z|[+-]\d{2}:\d{2})$/i.test(trimmed)) {
    const ms = Date.parse(trimmed);
    return Number.isFinite(ms) ? new Date(ms) : null;
  }

  // Naive datetime-local format (`YYYY-MM-DDTHH:mm` or `YYYY-MM-DDTHH:mm:ss`) -> force EAT (+03:00)
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2})?$/.test(trimmed)) {
    const normalized = trimmed.length === 16 ? `${trimmed}:00+03:00` : `${trimmed}+03:00`;
    const ms = Date.parse(normalized);
    return Number.isFinite(ms) ? new Date(ms) : null;
  }

  // Date-only (`YYYY-MM-DD`) -> start of day in EAT
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    const ms = Date.parse(`${trimmed}T00:00:00+03:00`);
    return Number.isFinite(ms) ? new Date(ms) : null;
  }

  return null;
}

export function validateHistoricalRouteQueryInput(
  raw: {
    vehicleId?: string | null;
    tripId?: string | null;
    start?: string | null;
    end?: string | null;
    limit?: string | number | null;
    offset?: string | number | null;
  },
  options?: { now?: Date },
): HistoricalRouteValidationResult {
  const vehicleId = raw.vehicleId?.trim() ?? "";
  if (!vehicleId || !isValidUuid(vehicleId)) {
    return {
      ok: false,
      error: "A valid vehicleId UUID is required to load historical routes.",
    };
  }

  const tripIdRaw = raw.tripId?.trim() ?? "";
  let tripId: string | null = null;
  if (tripIdRaw.length > 0 && tripIdRaw !== "ALL") {
    if (!isValidUuid(tripIdRaw)) {
      return {
        ok: false,
        error: "Invalid tripId format. Expected a valid trip UUID.",
      };
    }
    tripId = tripIdRaw;
  }

  let parsedStart: Date | null = null;
  if (raw.start !== undefined && raw.start !== null && raw.start.trim() !== "") {
    parsedStart = parseAddisOrIsoDate(raw.start);
    if (!parsedStart) {
      return {
        ok: false,
        error: "Invalid 'start' date-time value.",
      };
    }
  }

  let parsedEnd: Date | null = null;
  if (raw.end !== undefined && raw.end !== null && raw.end.trim() !== "") {
    parsedEnd = parseAddisOrIsoDate(raw.end);
    if (!parsedEnd) {
      return {
        ok: false,
        error: "Invalid 'end' date-time value.",
      };
    }
  }

  const now = options?.now ?? new Date();
  const maxRangeMs = HISTORICAL_ROUTE_MAX_RANGE_DAYS * 86_400_000;

  if (parsedStart && parsedEnd) {
    if (parsedStart.getTime() > parsedEnd.getTime()) {
      return {
        ok: false,
        error: "'start' must be earlier than or equal to 'end'.",
      };
    }
    if (parsedEnd.getTime() - parsedStart.getTime() > maxRangeMs) {
      return {
        ok: false,
        error: `Date range cannot exceed ${HISTORICAL_ROUTE_MAX_RANGE_DAYS} days.`,
      };
    }
  } else if (!tripId) {
    // When querying without tripId, default missing bounds safely inside a bounded window
    if (parsedStart && !parsedEnd) {
      const candidateEnd = new Date(
        Math.min(now.getTime(), parsedStart.getTime() + maxRangeMs),
      );
      if (candidateEnd.getTime() < parsedStart.getTime()) {
        return {
          ok: false,
          error: "'start' is in the future without an 'end' bound.",
        };
      }
      parsedEnd = candidateEnd;
    } else if (!parsedStart && parsedEnd) {
      parsedStart = new Date(parsedEnd.getTime() - 7 * 86_400_000);
    } else {
      // Default to last 24 hours when neither tripId nor dates are specified
      parsedEnd = now;
      parsedStart = new Date(now.getTime() - 24 * 60 * 60 * 1000);
    }
  }

  let limit = HISTORICAL_ROUTE_DEFAULT_LIMIT;
  if (raw.limit !== undefined && raw.limit !== null && String(raw.limit).trim() !== "") {
    const numLimit = Number(raw.limit);
    if (
      !Number.isInteger(numLimit) ||
      numLimit < 1 ||
      numLimit > HISTORICAL_ROUTE_MAX_LIMIT
    ) {
      return {
        ok: false,
        error: `limit must be an integer between 1 and ${HISTORICAL_ROUTE_MAX_LIMIT}.`,
      };
    }
    limit = numLimit;
  }

  let offset = 0;
  if (raw.offset !== undefined && raw.offset !== null && String(raw.offset).trim() !== "") {
    const numOffset = Number(raw.offset);
    if (!Number.isInteger(numOffset) || numOffset < 0) {
      return {
        ok: false,
        error: "offset must be a non-negative integer.",
      };
    }
    offset = numOffset;
  }

  return {
    ok: true,
    params: {
      vehicleId,
      tripId,
      start: parsedStart,
      end: parsedEnd,
      limit,
      offset,
    },
  };
}

export function resolveRawGpsAvailability(params: {
  totalRawPoints: number;
  trip: HistoricalTripMetaDTO | null;
  windowEnd: Date | null;
  now?: Date;
}): RawGpsAvailabilityStatus {
  if (params.totalRawPoints > 0) {
    return "AVAILABLE";
  }

  const now = params.now ?? new Date();
  const rawCutoffMs =
    now.getTime() - HISTORICAL_ROUTE_MAX_RANGE_DAYS * 86_400_000;

  const summary = params.trip?.trackingSummary ?? null;
  if (summary && (summary.pointCount > 0 || summary.routeGeometry !== null)) {
    return "EXPIRED_SUMMARY_ONLY";
  }

  const referenceEnd =
    params.trip?.actualEnd
      ? new Date(params.trip.actualEnd)
      : params.windowEnd;

  if (referenceEnd && referenceEnd.getTime() < rawCutoffMs && params.trip) {
    return "EXPIRED_SUMMARY_ONLY";
  }

  return "EMPTY";
}

/**
 * Guards async fetches against out-of-order / stale completions by pairing
 * AbortController cancellation with monotonic sequence tokens.
 */
export function createLatestRequestGuard() {
  let latestSeq = 0;
  let activeController: AbortController | null = null;

  return {
    begin(): { seq: number; signal: AbortSignal } {
      activeController?.abort();
      activeController = new AbortController();
      latestSeq += 1;
      return { seq: latestSeq, signal: activeController.signal };
    },
    isCurrent(seq: number, signal?: AbortSignal): boolean {
      return seq === latestSeq && !(signal?.aborted ?? false);
    },
    abortAll(): void {
      activeController?.abort();
      activeController = null;
      latestSeq += 1;
    },
  };
}
