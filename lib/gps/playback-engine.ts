import { formatAddisTimestamp, type HistoricalRoutePointDTO } from "./history-helpers";

export const PLAYBACK_SPEED_OPTIONS = [1, 2, 5, 10, 30] as const;
export type PlaybackSpeedMultiplier = (typeof PLAYBACK_SPEED_OPTIONS)[number];

export const DEFAULT_PLAYBACK_GAP_THRESHOLD_MS = 5 * 60 * 1000;

export type PlaybackStatus = "STOPPED" | "PLAYING" | "PAUSED";

export interface PreparedRoutePoint extends HistoricalRoutePointDTO {
  recordedAtMs: number;
}

export interface RouteGapSegment {
  fromPointIndex: number;
  toPointIndex: number;
  fromMs: number;
  toMs: number;
  durationMs: number;
}

export interface PreparedRouteTrack {
  points: PreparedRoutePoint[];
  invalidPointCount: number;
  gaps: RouteGapSegment[];
  startMs: number | null;
  endMs: number | null;
  durationMs: number;
  bounds: {
    minLng: number;
    minLat: number;
    maxLng: number;
    maxLat: number;
  } | null;
  hasMultipleDistinctPositions: boolean;
}

export interface PlaybackFrame {
  currentMs: number;
  pointIndex: number;
  activePoint: PreparedRoutePoint | null;
  activeGap: RouteGapSegment | null;
  progress: number;
  displayTimestampEat: string;
  sampleTimestampEat: string | null;
}

export function isValidRouteCoordinate(lat: unknown, lng: unknown): boolean {
  return (
    typeof lat === "number" &&
    Number.isFinite(lat) &&
    lat >= -90 &&
    lat <= 90 &&
    typeof lng === "number" &&
    Number.isFinite(lng) &&
    lng >= -180 &&
    lng <= 180
  );
}

function comparePointIds(aId: string, bId: string): number {
  try {
    const bigA = BigInt(aId);
    const bigB = BigInt(bId);
    if (bigA < bigB) return -1;
    if (bigA > bigB) return 1;
    return 0;
  } catch {
    return aId.localeCompare(bId);
  }
}

/**
 * Filters invalid coordinates, enforces deterministic chronological ordering (`recordedAt`, then `id`),
 * computes valid bounding box, and identifies large telemetry gaps.
 */
export function prepareHistoricalRouteTrack(
  rawPoints: HistoricalRoutePointDTO[],
  options?: { gapThresholdMs?: number },
): PreparedRouteTrack {
  const gapThresholdMs =
    options?.gapThresholdMs ?? DEFAULT_PLAYBACK_GAP_THRESHOLD_MS;

  let invalidPointCount = 0;
  const valid: PreparedRoutePoint[] = [];

  for (const pt of rawPoints) {
    const ms = Date.parse(pt.recordedAt);
    if (
      !Number.isFinite(ms) ||
      !isValidRouteCoordinate(pt.latitude, pt.longitude)
    ) {
      invalidPointCount++;
      continue;
    }
    valid.push({
      ...pt,
      recordedAtMs: ms,
    });
  }

  valid.sort((a, b) => {
    if (a.recordedAtMs !== b.recordedAtMs) {
      return a.recordedAtMs - b.recordedAtMs;
    }
    return comparePointIds(a.id, b.id);
  });

  if (valid.length === 0) {
    return {
      points: [],
      invalidPointCount,
      gaps: [],
      startMs: null,
      endMs: null,
      durationMs: 0,
      bounds: null,
      hasMultipleDistinctPositions: false,
    };
  }

  let minLng = Infinity;
  let minLat = Infinity;
  let maxLng = -Infinity;
  let maxLat = -Infinity;
  const distinctCoords = new Set<string>();
  const gaps: RouteGapSegment[] = [];

  for (let i = 0; i < valid.length; i++) {
    const p = valid[i];
    if (p.longitude < minLng) minLng = p.longitude;
    if (p.latitude < minLat) minLat = p.latitude;
    if (p.longitude > maxLng) maxLng = p.longitude;
    if (p.latitude > maxLat) maxLat = p.latitude;
    distinctCoords.add(`${p.latitude.toFixed(6)},${p.longitude.toFixed(6)}`);

    if (i > 0) {
      const prev = valid[i - 1];
      const deltaMs = p.recordedAtMs - prev.recordedAtMs;
      if (deltaMs > gapThresholdMs) {
        gaps.push({
          fromPointIndex: i - 1,
          toPointIndex: i,
          fromMs: prev.recordedAtMs,
          toMs: p.recordedAtMs,
          durationMs: deltaMs,
        });
      }
    }
  }

  const startMs = valid[0].recordedAtMs;
  const endMs = valid[valid.length - 1].recordedAtMs;

  return {
    points: valid,
    invalidPointCount,
    gaps,
    startMs,
    endMs,
    durationMs: Math.max(0, endMs - startMs),
    bounds: { minLng, minLat, maxLng, maxLat },
    hasMultipleDistinctPositions: distinctCoords.size > 1,
  };
}

/**
 * Advances playback time strictly using elapsed wall-clock time * speedMultiplier.
 */
export function stepPlaybackState(params: {
  status: PlaybackStatus;
  currentMs: number;
  startMs: number | null;
  endMs: number | null;
  elapsedWallMs: number;
  speedMultiplier: number;
}): { nextStatus: PlaybackStatus; nextMs: number; reachedEnd: boolean } {
  const { status, currentMs, startMs, endMs, elapsedWallMs, speedMultiplier } = params;

  if (startMs === null || endMs === null) {
    return { nextStatus: "STOPPED", nextMs: 0, reachedEnd: true };
  }

  if (status !== "PLAYING") {
    return {
      nextStatus: status,
      nextMs: Math.min(endMs, Math.max(startMs, currentMs)),
      reachedEnd: currentMs >= endMs,
    };
  }

  if (endMs <= startMs) {
    return { nextStatus: "PAUSED", nextMs: endMs, reachedEnd: true };
  }

  const safeDelta = Math.max(0, elapsedWallMs);
  const candidateMs = currentMs + safeDelta * speedMultiplier;

  if (candidateMs >= endMs) {
    return { nextStatus: "PAUSED", nextMs: endMs, reachedEnd: true };
  }

  return { nextStatus: "PLAYING", nextMs: candidateMs, reachedEnd: false };
}

/**
 * Maps an actual timestamp to the latest recorded GPS fix at or before `targetMs`,
 * never interpolating or fabricating missing GPS positions across gaps.
 */
export function computePlaybackFrame(
  track: PreparedRouteTrack,
  targetMs: number,
): PlaybackFrame {
  if (track.points.length === 0 || track.startMs === null || track.endMs === null) {
    return {
      currentMs: 0,
      pointIndex: -1,
      activePoint: null,
      activeGap: null,
      progress: 0,
      displayTimestampEat: "No recorded samples",
      sampleTimestampEat: null,
    };
  }

  const clampedMs = Math.min(track.endMs, Math.max(track.startMs, targetMs));

  if (track.points.length === 1 || track.durationMs === 0) {
    const pt = track.points[track.points.length - 1];
    return {
      currentMs: clampedMs,
      pointIndex: track.points.length - 1,
      activePoint: pt,
      activeGap: null,
      progress: 1,
      displayTimestampEat: formatAddisTimestamp(clampedMs),
      sampleTimestampEat: formatAddisTimestamp(pt.recordedAtMs),
    };
  }

  // Binary search for last point with recordedAtMs <= clampedMs
  let lo = 0;
  let hi = track.points.length - 1;
  let matchedIndex = 0;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (track.points[mid].recordedAtMs <= clampedMs) {
      matchedIndex = mid;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }

  // Advance across identical-timestamp neighbors if clampedMs >= their timestamp and we are at end
  while (
    matchedIndex + 1 < track.points.length &&
    track.points[matchedIndex + 1].recordedAtMs <= clampedMs
  ) {
    matchedIndex++;
  }

  const activePoint = track.points[matchedIndex];
  const activeGap =
    track.gaps.find(
      (g) => clampedMs > g.fromMs && clampedMs < g.toMs,
    ) ?? null;

  const progress = Math.min(
    1,
    Math.max(0, (clampedMs - track.startMs) / track.durationMs),
  );

  return {
    currentMs: clampedMs,
    pointIndex: matchedIndex,
    activePoint,
    activeGap,
    progress,
    displayTimestampEat: formatAddisTimestamp(clampedMs),
    sampleTimestampEat: formatAddisTimestamp(activePoint.recordedAtMs),
  };
}

export function formatDurationCompact(durationMs: number): string {
  const totalSec = Math.max(0, Math.floor(durationMs / 1000));
  const hours = Math.floor(totalSec / 3600);
  const minutes = Math.floor((totalSec % 3600) / 60);
  const seconds = totalSec % 60;
  if (hours > 0) return `${hours}h ${minutes}m ${seconds}s`;
  if (minutes > 0) return `${minutes}m ${seconds}s`;
  return `${seconds}s`;
}
