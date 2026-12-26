import type { TripStatus } from "@prisma/client";
import type {
  TripLiveLocationAvailability,
  TripLiveLocationResponseDTO,
  TripLiveSmartphoneLocationDTO,
} from "./types";
import { GPS_CONFIG } from "./validation";

export const TRIP_LIVE_POLL_INTERVAL_MS = 5_000;

/**
 * Reuses the repository's established default stale threshold (180 seconds)
 * so trip-level freshness stays consistent with fleet GPS configuration.
 */
export const TRIP_LIVE_STALE_THRESHOLD_MS =
  GPS_CONFIG.DEFAULT_STALE_THRESHOLD_SECONDS * 1000;

export type TripLiveFreshnessStatus =
  | "LIVE"
  | "STALE"
  | "WAITING_FOR_GPS"
  | "UNAVAILABLE"
  | "TRACKING_ENDED";

export type TripLiveErrorKind =
  | "UNAUTHORIZED"
  | "FORBIDDEN"
  | "NOT_FOUND"
  | "SERVER_ERROR"
  | "NETWORK_ERROR"
  | "MALFORMED_RESPONSE";

export interface TripLiveError {
  kind: TripLiveErrorKind;
  message: string;
}

export type ParseTripLiveResponseResult =
  | { ok: true; data: TripLiveLocationResponseDTO }
  | { ok: false; error: TripLiveError };

export interface TripLiveLocationState {
  tripStatus: TripStatus;
  availability: TripLiveLocationAvailability | null;
  isLiveTrackable: boolean;
  location: TripLiveSmartphoneLocationDTO | null;
  error: TripLiveError | null;
  isLoading: boolean;
  pollingStopped: boolean;
  lastCheckedAt: string | null;
}

const VALID_TRIP_STATUSES = new Set<TripStatus>([
  "SCHEDULED",
  "IN_PROGRESS",
  "COMPLETED",
  "CANCELLED",
]);

const VALID_AVAILABILITIES = new Set<TripLiveLocationAvailability>([
  "AVAILABLE",
  "NO_LOCATION",
  "TRIP_NOT_IN_PROGRESS",
]);

export function canShowTripLiveMapAction(status: string): boolean {
  return status === "IN_PROGRESS";
}

export function createInitialTripLiveState(
  initialTripStatus: TripStatus,
): TripLiveLocationState {
  return {
    tripStatus: initialTripStatus,
    availability: null,
    isLiveTrackable: initialTripStatus === "IN_PROGRESS",
    location: null,
    error: null,
    isLoading: false,
    pollingStopped: false,
    lastCheckedAt: null,
  };
}

export function isValidSmartphoneLocation(
  raw: unknown,
): raw is TripLiveSmartphoneLocationDTO {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return false;
  const r = raw as Record<string, unknown>;
  if (typeof r.id !== "string" || r.id.length === 0) return false;
  if (typeof r.tripId !== "string" || r.tripId.length === 0) return false;
  if (r.sourceType !== "SMARTPHONE") return false;
  if (
    typeof r.latitude !== "number" ||
    !Number.isFinite(r.latitude) ||
    r.latitude < -90 ||
    r.latitude > 90
  ) {
    return false;
  }
  if (
    typeof r.longitude !== "number" ||
    !Number.isFinite(r.longitude) ||
    r.longitude < -180 ||
    r.longitude > 180
  ) {
    return false;
  }
  if (typeof r.recordedAt !== "string" || !Number.isFinite(Date.parse(r.recordedAt))) {
    return false;
  }
  if (typeof r.receivedAt !== "string" || !Number.isFinite(Date.parse(r.receivedAt))) {
    return false;
  }
  if (
    r.accuracyM !== null &&
    (typeof r.accuracyM !== "number" ||
      !Number.isFinite(r.accuracyM) ||
      r.accuracyM < 0 ||
      r.accuracyM > 100_000)
  ) {
    return false;
  }
  if (
    r.speedKmh !== null &&
    (typeof r.speedKmh !== "number" ||
      !Number.isFinite(r.speedKmh) ||
      r.speedKmh < 0 ||
      r.speedKmh > GPS_CONFIG.MAX_SPEED_KMH)
  ) {
    return false;
  }
  if (
    r.headingDeg !== null &&
    (typeof r.headingDeg !== "number" ||
      !Number.isFinite(r.headingDeg) ||
      r.headingDeg < 0 ||
      r.headingDeg >= 360)
  ) {
    return false;
  }
  if (
    r.altitudeM !== null &&
    (typeof r.altitudeM !== "number" ||
      !Number.isFinite(r.altitudeM) ||
      r.altitudeM < -500 ||
      r.altitudeM > 15_000)
  ) {
    return false;
  }
  if (r.isMoving !== null && typeof r.isMoving !== "boolean") {
    return false;
  }
  return true;
}

export function parseTripLiveLocationApiResponse(
  status: number,
  body: unknown,
  expectedTripId: string,
): ParseTripLiveResponseResult {
  if (status === 401) {
    return {
      ok: false,
      error: {
        kind: "UNAUTHORIZED",
        message: "Your session has expired. Please sign in again to view live location.",
      },
    };
  }
  if (status === 403) {
    return {
      ok: false,
      error: {
        kind: "FORBIDDEN",
        message: "You do not have permission to view live location for this trip.",
      },
    };
  }
  if (status === 404) {
    return {
      ok: false,
      error: {
        kind: "NOT_FOUND",
        message: "This trip could not be found or is outside your authorized scope.",
      },
    };
  }
  if (status < 200 || status >= 300) {
    return {
      ok: false,
      error: {
        kind: "SERVER_ERROR",
        message: "Live location is temporarily unavailable. Please try again later.",
      },
    };
  }

  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return {
      ok: false,
      error: {
        kind: "MALFORMED_RESPONSE",
        message: "Received an invalid response from the live location service.",
      },
    };
  }

  const envelope = body as Record<string, unknown>;
  if (envelope.ok !== true || !envelope.data || typeof envelope.data !== "object") {
    return {
      ok: false,
      error: {
        kind: "MALFORMED_RESPONSE",
        message: "Received an invalid response from the live location service.",
      },
    };
  }

  const data = envelope.data as Record<string, unknown>;
  if (data.tripId !== expectedTripId) {
    return {
      ok: false,
      error: {
        kind: "MALFORMED_RESPONSE",
        message: "Received location data that does not match the selected trip.",
      },
    };
  }

  const tripStatus = data.tripStatus as TripStatus;
  if (!VALID_TRIP_STATUSES.has(tripStatus)) {
    return {
      ok: false,
      error: {
        kind: "MALFORMED_RESPONSE",
        message: "Received an invalid trip status from the live location service.",
      },
    };
  }

  const availability = data.availability as TripLiveLocationAvailability;
  if (!VALID_AVAILABILITIES.has(availability)) {
    return {
      ok: false,
      error: {
        kind: "MALFORMED_RESPONSE",
        message: "Received an invalid availability state from the live location service.",
      },
    };
  }

  if (typeof data.isLiveTrackable !== "boolean") {
    return {
      ok: false,
      error: {
        kind: "MALFORMED_RESPONSE",
        message: "Received an invalid trackability flag from the live location service.",
      },
    };
  }
  const isLiveTrackable = data.isLiveTrackable;

  if (availability === "AVAILABLE") {
    if (
      tripStatus !== "IN_PROGRESS" ||
      !isLiveTrackable ||
      !isValidSmartphoneLocation(data.location) ||
      data.location.tripId !== expectedTripId
    ) {
      return {
        ok: false,
        error: {
          kind: "MALFORMED_RESPONSE",
          message: "Received inconsistent or invalid GPS data for this trip.",
        },
      };
    }

    return {
      ok: true,
      data: {
        tripId: expectedTripId,
        tripStatus,
        isLiveTrackable: true,
        availability,
        location: data.location,
      },
    };
  }

  if (availability === "NO_LOCATION") {
    if (tripStatus !== "IN_PROGRESS" || !isLiveTrackable || data.location !== null) {
      return {
        ok: false,
        error: {
          kind: "MALFORMED_RESPONSE",
          message: "Received inconsistent no-location data for this trip.",
        },
      };
    }

    return {
      ok: true,
      data: {
        tripId: expectedTripId,
        tripStatus,
        isLiveTrackable: true,
        availability,
        location: null,
      },
    };
  }

  // TRIP_NOT_IN_PROGRESS
  if (tripStatus === "IN_PROGRESS" || isLiveTrackable || data.location !== null) {
    return {
      ok: false,
      error: {
        kind: "MALFORMED_RESPONSE",
        message: "Received inconsistent inactive-trip data from the live location service.",
      },
    };
  }

  return {
    ok: true,
    data: {
      tripId: expectedTripId,
      tripStatus,
      isLiveTrackable: false,
      availability,
      location: null,
    },
  };
}

function compareLocationIds(a: string, b: string): number {
  if (/^\d+$/.test(a) && /^\d+$/.test(b)) {
    const ba = BigInt(a);
    const bb = BigInt(b);
    if (ba > bb) return 1;
    if (ba < bb) return -1;
    return 0;
  }
  if (a > b) return 1;
  if (a < b) return -1;
  return 0;
}

/**
 * Determines whether an incoming GPS location should replace the currently
 * displayed location strictly using `recordedAt`, with deterministic `id`
 * tie-breaking. Never treats `receivedAt` as proof that a GPS fix is newer.
 */
export function isIncomingLocationNewer(
  current: TripLiveSmartphoneLocationDTO | null,
  incoming: TripLiveSmartphoneLocationDTO,
): boolean {
  const incomingMs = Date.parse(incoming.recordedAt);
  if (!Number.isFinite(incomingMs)) return false;
  if (!current) return true;

  const currentMs = Date.parse(current.recordedAt);
  if (!Number.isFinite(currentMs)) return true;

  if (incomingMs > currentMs) return true;
  if (incomingMs < currentMs) return false;

  return compareLocationIds(incoming.id, current.id) > 0;
}

export function shouldStopPollingAfterResult(
  result: ParseTripLiveResponseResult,
): boolean {
  if (result.ok) {
    return result.data.availability === "TRIP_NOT_IN_PROGRESS";
  }
  return (
    result.error.kind === "UNAUTHORIZED" ||
    result.error.kind === "FORBIDDEN" ||
    result.error.kind === "NOT_FOUND"
  );
}

export function reduceTripLiveLocationState(
  prev: TripLiveLocationState,
  result: ParseTripLiveResponseResult,
  checkedAtIso: string,
): TripLiveLocationState {
  if (!result.ok) {
    return {
      ...prev,
      error: result.error,
      isLoading: false,
      pollingStopped: shouldStopPollingAfterResult(result),
      lastCheckedAt: checkedAtIso,
    };
  }

  const { data } = result;
  if (data.availability === "TRIP_NOT_IN_PROGRESS") {
    return {
      tripStatus: data.tripStatus,
      availability: "TRIP_NOT_IN_PROGRESS",
      isLiveTrackable: false,
      location: null,
      error: null,
      isLoading: false,
      pollingStopped: true,
      lastCheckedAt: checkedAtIso,
    };
  }

  if (data.availability === "NO_LOCATION") {
    return {
      ...prev,
      tripStatus: data.tripStatus,
      availability: prev.location ? "AVAILABLE" : "NO_LOCATION",
      isLiveTrackable: data.isLiveTrackable,
      error: null,
      isLoading: false,
      pollingStopped: false,
      lastCheckedAt: checkedAtIso,
    };
  }

  const nextLocation =
    data.location && isIncomingLocationNewer(prev.location, data.location)
      ? data.location
      : prev.location;

  return {
    tripStatus: data.tripStatus,
    availability: nextLocation ? "AVAILABLE" : "NO_LOCATION",
    isLiveTrackable: data.isLiveTrackable,
    location: nextLocation,
    error: null,
    isLoading: false,
    pollingStopped: false,
    lastCheckedAt: checkedAtIso,
  };
}

export function computeTripLiveFreshness(params: {
  availability: TripLiveLocationAvailability | null;
  location: TripLiveSmartphoneLocationDTO | null;
  hasError: boolean;
  nowMs?: number;
  staleThresholdMs?: number;
}): TripLiveFreshnessStatus {
  if (params.availability === "TRIP_NOT_IN_PROGRESS") {
    return "TRACKING_ENDED";
  }
  if (!params.location) {
    return params.hasError ? "UNAVAILABLE" : "WAITING_FOR_GPS";
  }
  const recordedMs = Date.parse(params.location.recordedAt);
  if (!Number.isFinite(recordedMs)) {
    return "UNAVAILABLE";
  }
  const nowMs = params.nowMs ?? Date.now();
  const thresholdMs = params.staleThresholdMs ?? TRIP_LIVE_STALE_THRESHOLD_MS;
  return nowMs - recordedMs > thresholdMs ? "STALE" : "LIVE";
}

export function formatAccuracyDisplay(accuracyM: number | null): string {
  if (typeof accuracyM !== "number" || !Number.isFinite(accuracyM)) {
    return "Unavailable";
  }
  return `±${Math.round(accuracyM)} m`;
}

export function formatMovementLabel(isMoving: boolean | null): string {
  if (isMoving === true) return "Moving";
  if (isMoving === false) return "Stationary";
  return "Unknown";
}

export function buildTripLiveLocationEndpoint(tripId: string): string {
  return `/api/v1/transport/trips/${encodeURIComponent(tripId)}/live-location`;
}

export interface TripLivePollerOptions {
  tripId: string;
  intervalMs?: number;
  fetchImpl?: typeof fetch;
  onLoadingChange?: (loading: boolean) => void;
  onResult: (result: ParseTripLiveResponseResult, checkedAtIso: string) => void;
  setIntervalFn?: typeof setInterval;
  clearIntervalFn?: typeof clearInterval;
  nowIsoFn?: () => string;
}

export interface TripLivePoller {
  start: () => void;
  stop: () => void;
  pollNow: () => Promise<void>;
  isRunning: () => boolean;
}

/**
 * Bounded, single-flight poller for a selected trip's live smartphone location.
 *
 * - Fetches immediately on `start()` and repeats every `intervalMs` (default 5s).
 * - Prevents overlapping requests and duplicate intervals.
 * - Aborts and invalidates any in-flight request on `stop()`.
 * - Stops automatically on `TRIP_NOT_IN_PROGRESS` or terminal auth/not-found errors.
 */
export function createTripLiveLocationPoller(
  options: TripLivePollerOptions,
): TripLivePoller {
  const intervalMs = options.intervalMs ?? TRIP_LIVE_POLL_INTERVAL_MS;
  const fetchImpl = options.fetchImpl ?? globalThis.fetch;
  const setIntervalFn = options.setIntervalFn ?? globalThis.setInterval;
  const clearIntervalFn = options.clearIntervalFn ?? globalThis.clearInterval;
  const nowIsoFn = options.nowIsoFn ?? (() => new Date().toISOString());

  let running = false;
  let inFlight = false;
  let requestSeq = 0;
  let timerId: ReturnType<typeof setInterval> | null = null;
  let abortController: AbortController | null = null;

  const stop = () => {
    running = false;
    requestSeq++;
    if (timerId !== null) {
      clearIntervalFn(timerId);
      timerId = null;
    }
    if (abortController) {
      abortController.abort();
      abortController = null;
    }
    inFlight = false;
    options.onLoadingChange?.(false);
  };

  const pollNow = async () => {
    if (!running || inFlight) return;
    inFlight = true;
    const seq = ++requestSeq;
    const controller = new AbortController();
    abortController = controller;
    options.onLoadingChange?.(true);

    let result: ParseTripLiveResponseResult;
    try {
      const response = await fetchImpl(
        buildTripLiveLocationEndpoint(options.tripId),
        {
          method: "GET",
          headers: { Accept: "application/json" },
          cache: "no-store",
          signal: controller.signal,
        },
      );

      let body: unknown = null;
      try {
        body = await response.json();
      } catch {
        body = null;
      }

      result = parseTripLiveLocationApiResponse(
        response.status,
        body,
        options.tripId,
      );
    } catch (err) {
      if (
        controller.signal.aborted ||
        (err instanceof Error && err.name === "AbortError")
      ) {
        if (abortController === controller) {
          abortController = null;
        }
        if (seq === requestSeq) {
          inFlight = false;
          options.onLoadingChange?.(false);
        }
        return;
      }
      result = {
        ok: false,
        error: {
          kind: "NETWORK_ERROR",
          message: "Network error while checking live location. Retrying shortly.",
        },
      };
    }

    // Ignore stale/invalidated responses after stop() or a newer request
    if (!running || seq !== requestSeq) {
      return;
    }

    if (abortController === controller) {
      abortController = null;
    }
    inFlight = false;
    options.onLoadingChange?.(false);
    options.onResult(result, nowIsoFn());

    if (shouldStopPollingAfterResult(result)) {
      stop();
    }
  };

  const start = () => {
    if (running) return;
    running = true;
    timerId = setIntervalFn(() => {
      void pollNow();
    }, intervalMs);
    void pollNow();
  };

  return {
    start,
    stop,
    pollNow,
    isRunning: () => running,
  };
}
