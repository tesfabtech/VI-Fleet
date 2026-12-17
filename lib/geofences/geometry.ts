export type GeoJsonPosition = [number, number];

export interface GeoJsonPolygonGeometry {
  type: "Polygon";
  coordinates: GeoJsonPosition[][];
}

export interface GeoPoint {
  lng: number;
  lat: number;
}

export interface PolygonBoundingBox {
  minLng: number;
  minLat: number;
  maxLng: number;
  maxLat: number;
}

export interface ValidatedPolygonInfo {
  ok: true;
  geometry: GeoJsonPolygonGeometry;
  vertexCount: number;
  holeCount: number;
  bbox: PolygonBoundingBox;
  center: GeoPoint;
  approxAreaSqMeters: number;
}

export interface InvalidPolygonInfo {
  ok: false;
  error: string;
}

export type PolygonValidationResult = ValidatedPolygonInfo | InvalidPolygonInfo;

export interface SegmentCrossingResult {
  crossed: true;
  t: number;
  intersection: GeoPoint;
}

/** Boundary inclusion tolerance in WGS84 degrees (~0.11 mm at equator). */
export const GEOFENCE_BOUNDARY_EPSILON_DEG = 1e-9;

/** Minimum non-zero Shoelace area in squared degrees. */
const MIN_POLYGON_AREA_DEG2 = 1e-12;

const EARTH_RADIUS_M = 6_371_000;

function isFinitePosition(value: unknown): value is GeoJsonPosition {
  return (
    Array.isArray(value) &&
    value.length === 2 &&
    typeof value[0] === "number" &&
    typeof value[1] === "number" &&
    Number.isFinite(value[0]) &&
    Number.isFinite(value[1])
  );
}

function validateWgs84Position(pos: GeoJsonPosition, ringIndex: number, posIndex: number): string | null {
  const [lng, lat] = pos;
  if (lng < -180 || lng > 180) {
    return `Ring ${ringIndex} position ${posIndex}: longitude (${lng}) must be between -180 and 180.`;
  }
  if (lat < -90 || lat > 90) {
    return `Ring ${ringIndex} position ${posIndex}: latitude (${lat}) must be between -90 and 90.`;
  }
  return null;
}

/**
 * Euclidean distance from point P to segment AB in WGS84 coordinate space.
 */
export function distancePointToSegmentDeg(
  p: GeoPoint,
  a: GeoJsonPosition,
  b: GeoJsonPosition,
): number {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const lenSq = dx * dx + dy * dy;

  if (lenSq === 0) {
    return Math.hypot(p.lng - a[0], p.lat - a[1]);
  }

  let t = ((p.lng - a[0]) * dx + (p.lat - a[1]) * dy) / lenSq;
  if (t < 0) t = 0;
  else if (t > 1) t = 1;

  const projX = a[0] + t * dx;
  const projY = a[1] + t * dy;
  return Math.hypot(p.lng - projX, p.lat - projY);
}

function isPointOnRingBoundary(
  p: GeoPoint,
  ring: GeoJsonPosition[],
  epsilon: number = GEOFENCE_BOUNDARY_EPSILON_DEG,
): boolean {
  for (let i = 0; i < ring.length - 1; i++) {
    if (distancePointToSegmentDeg(p, ring[i], ring[i + 1]) <= epsilon) {
      return true;
    }
  }
  return false;
}

function isPointStrictlyInRing(p: GeoPoint, ring: GeoJsonPosition[]): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const xi = ring[i][0];
    const yi = ring[i][1];
    const xj = ring[j][0];
    const yj = ring[j][1];

    const intersects =
      yi > p.lat !== yj > p.lat &&
      p.lng < ((xj - xi) * (p.lat - yi)) / (yj - yi) + xi;

    if (intersects) {
      inside = !inside;
    }
  }
  return inside;
}

/**
 * Signed Shoelace area in squared degrees (positive = counter-clockwise).
 */
export function computeSignedRingAreaDeg2(ring: GeoJsonPosition[]): number {
  let sum = 0;
  for (let i = 0; i < ring.length - 1; i++) {
    const [x1, y1] = ring[i];
    const [x2, y2] = ring[i + 1];
    sum += x1 * y2 - x2 * y1;
  }
  return sum / 2;
}

/**
 * Approximate metric polygon area using the WGS84 spherical excess / equirectangular cosine projection.
 */
export function estimatePolygonAreaSqMeters(geometry: GeoJsonPolygonGeometry): number {
  const outer = geometry.coordinates[0];
  let latSum = 0;
  const nOuter = Math.max(1, outer.length - 1);
  for (let i = 0; i < nOuter; i++) {
    latSum += outer[i][1];
  }
  const meanLatRad = ((latSum / nOuter) * Math.PI) / 180;
  const metersPerDegLat = (Math.PI / 180) * EARTH_RADIUS_M;
  const metersPerDegLng = metersPerDegLat * Math.cos(meanLatRad);

  const ringMeters2 = (ring: GeoJsonPosition[]) =>
    Math.abs(computeSignedRingAreaDeg2(ring)) * metersPerDegLat * metersPerDegLng;

  let area = ringMeters2(outer);
  for (let h = 1; h < geometry.coordinates.length; h++) {
    area -= ringMeters2(geometry.coordinates[h]);
  }
  return Math.max(0, area);
}

interface IntersectionParam {
  t: number;
  point: GeoPoint;
}

/**
 * Computes intersection parameters between directed segment P0->P1 and edge A->B.
 * Returns null if segments do not intersect.
 */
function intersectSegments(
  p0: GeoPoint,
  p1: GeoPoint,
  a: GeoJsonPosition,
  b: GeoJsonPosition,
): IntersectionParam | null {
  const rx = p1.lng - p0.lng;
  const ry = p1.lat - p0.lat;
  const sx = b[0] - a[0];
  const sy = b[1] - a[1];

  const denom = rx * sy - ry * sx;
  const qpx = a[0] - p0.lng;
  const qpy = a[1] - p0.lat;
  const qpxr = qpx * ry - qpy * rx;

  const eps = 1e-12;

  if (Math.abs(denom) <= eps) {
    // Parallel or collinear
    if (Math.abs(qpxr) > eps) {
      return null;
    }

    const rLenSq = rx * rx + ry * ry;
    if (rLenSq <= eps) {
      return null;
    }

    const tA = (qpx * rx + qpy * ry) / rLenSq;
    const tB = ((b[0] - p0.lng) * rx + (b[1] - p0.lat) * ry) / rLenSq;
    const tMin = Math.max(0, Math.min(tA, tB));
    const tMax = Math.min(1, Math.max(tA, tB));

    if (tMax < -eps || tMin > 1 + eps || tMax < tMin - eps) {
      return null;
    }

    const clampedT = Math.min(1, Math.max(0, tMin));
    return {
      t: clampedT,
      point: {
        lng: p0.lng + clampedT * rx,
        lat: p0.lat + clampedT * ry,
      },
    };
  }

  const t = (qpx * sy - qpy * sx) / denom;
  const u = (qpx * ry - qpy * rx) / denom;

  if (t >= -eps && t <= 1 + eps && u >= -eps && u <= 1 + eps) {
    const clampedT = Math.min(1, Math.max(0, t));
    return {
      t: clampedT,
      point: {
        lng: p0.lng + clampedT * rx,
        lat: p0.lat + clampedT * ry,
      },
    };
  }

  return null;
}

function segmentsIntersectOrTouch(
  a1: GeoJsonPosition,
  a2: GeoJsonPosition,
  b1: GeoJsonPosition,
  b2: GeoJsonPosition,
): boolean {
  return (
    intersectSegments({ lng: a1[0], lat: a1[1] }, { lng: a2[0], lat: a2[1] }, b1, b2) !== null
  );
}

/**
 * Checks whether adjacent edges AB and BC backtrack directly onto each other (180-degree spike).
 */
function adjacentEdgesOverlap(
  a: GeoJsonPosition,
  b: GeoJsonPosition,
  c: GeoJsonPosition,
): boolean {
  const abx = b[0] - a[0];
  const aby = b[1] - a[1];
  const bcx = c[0] - b[0];
  const bcy = c[1] - b[1];

  const abLen = Math.hypot(abx, aby);
  const bcLen = Math.hypot(bcx, bcy);
  if (abLen === 0 || bcLen === 0) return true;

  const cross = Math.abs(abx * bcy - aby * bcx) / (abLen * bcLen);
  const dot = (abx * bcx + aby * bcy) / (abLen * bcLen);
  return cross <= 1e-11 && dot < -1 + 1e-11;
}

function validateSingleRing(ringRaw: unknown, ringIndex: number): { ok: true; ring: GeoJsonPosition[] } | InvalidPolygonInfo {
  if (!Array.isArray(ringRaw)) {
    return { ok: false, error: `Ring ${ringIndex} must be an array of [longitude, latitude] coordinates.` };
  }

  if (ringRaw.length < 4) {
    return {
      ok: false,
      error: `Ring ${ringIndex} must have at least 4 coordinates (3 distinct vertices plus closing point).`,
    };
  }

  const ring: GeoJsonPosition[] = [];
  for (let i = 0; i < ringRaw.length; i++) {
    const pos = ringRaw[i];
    if (!isFinitePosition(pos)) {
      return {
        ok: false,
        error: `Ring ${ringIndex} position ${i} must be a finite [longitude, latitude] pair.`,
      };
    }
    const boundsError = validateWgs84Position(pos, ringIndex, i);
    if (boundsError) {
      return { ok: false, error: boundsError };
    }
    ring.push([pos[0], pos[1]]);
  }

  const first = ring[0];
  const last = ring[ring.length - 1];
  if (first[0] !== last[0] || first[1] !== last[1]) {
    return {
      ok: false,
      error: `Ring ${ringIndex} must be closed (first and last coordinate must match).`,
    };
  }

  // Reject consecutive duplicate positions (zero-length edges)
  for (let i = 0; i < ring.length - 1; i++) {
    if (ring[i][0] === ring[i + 1][0] && ring[i][1] === ring[i + 1][1]) {
      return {
        ok: false,
        error: `Ring ${ringIndex} contains duplicate consecutive coordinates at position ${i}.`,
      };
    }
  }

  // Distinct vertices check (excluding the closing point)
  const distinctKeys = new Set<string>();
  for (let i = 0; i < ring.length - 1; i++) {
    distinctKeys.add(`${ring[i][0]},${ring[i][1]}`);
  }
  if (distinctKeys.size < 3) {
    return {
      ok: false,
      error: `Ring ${ringIndex} must have at least 3 distinct vertices.`,
    };
  }
  if (distinctKeys.size !== ring.length - 1) {
    return {
      ok: false,
      error: `Ring ${ringIndex} revisits an interior vertex (self-intersecting polygon).`,
    };
  }

  // Non-zero area check
  if (Math.abs(computeSignedRingAreaDeg2(ring)) < MIN_POLYGON_AREA_DEG2) {
    return {
      ok: false,
      error: `Ring ${ringIndex} has zero or negligible area.`,
    };
  }

  const edgeCount = ring.length - 1;

  // Adjacent edge overlap / spike check
  for (let i = 0; i < edgeCount; i++) {
    const a = ring[i];
    const b = ring[i + 1];
    const c = ring[(i + 1) % edgeCount + 1];
    if (adjacentEdgesOverlap(a, b, c)) {
      return {
        ok: false,
        error: `Ring ${ringIndex} contains overlapping adjacent edges (self-intersection).`,
      };
    }
  }

  // Non-adjacent edge self-intersection check
  for (let i = 0; i < edgeCount; i++) {
    for (let j = i + 2; j < edgeCount; j++) {
      // First and last edges share vertex 0 and are adjacent
      if (i === 0 && j === edgeCount - 1) continue;
      if (segmentsIntersectOrTouch(ring[i], ring[i + 1], ring[j], ring[j + 1])) {
        return {
          ok: false,
          error: `Ring ${ringIndex} self-intersects between edges ${i} and ${j}.`,
        };
      }
    }
  }

  return { ok: true, ring };
}

/**
 * Validates and normalizes a GeoJSON Polygon geometry (supporting outer ring + optional valid non-overlapping holes).
 * Rejects unsupported types (Point, LineString, MultiPolygon, Circle, etc.), non-finite values,
 * out-of-bounds WGS84 coordinates, unclosed rings, zero-area rings, and self-intersections.
 */
export function validateGeofencePolygon(input: unknown): PolygonValidationResult {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    return { ok: false, error: "Geometry must be a GeoJSON Polygon object." };
  }

  const candidate = input as Record<string, unknown>;
  if (candidate.type !== "Polygon") {
    return {
      ok: false,
      error: `Unsupported geometry type "${String(candidate.type ?? "unknown")}". Only GeoJSON "Polygon" is supported.`,
    };
  }

  if (!Array.isArray(candidate.coordinates) || candidate.coordinates.length === 0) {
    return {
      ok: false,
      error: "Polygon coordinates must contain at least one outer linear ring.",
    };
  }

  const rings: GeoJsonPosition[][] = [];
  for (let r = 0; r < candidate.coordinates.length; r++) {
    const ringResult = validateSingleRing(candidate.coordinates[r], r);
    if (!ringResult.ok) {
      return ringResult;
    }
    rings.push(ringResult.ring);
  }

  const outer = rings[0];

  // Cross-ring topology validation when holes exist
  for (let h = 1; h < rings.length; h++) {
    const hole = rings[h];

    // No ring edges may intersect or touch another ring's edges
    for (let otherIdx = 0; otherIdx < rings.length; otherIdx++) {
      if (otherIdx === h) continue;
      const other = rings[otherIdx];
      for (let i = 0; i < hole.length - 1; i++) {
        for (let j = 0; j < other.length - 1; j++) {
          if (segmentsIntersectOrTouch(hole[i], hole[i + 1], other[j], other[j + 1])) {
            return {
              ok: false,
              error: `Hole ring ${h} touches or intersects ring ${otherIdx}.`,
            };
          }
        }
      }
    }

    // Because no edges intersect outer ring, checking one vertex verifies containment inside outer ring
    if (!isPointStrictlyInRing({ lng: hole[0][0], lat: hole[0][1] }, outer)) {
      return {
        ok: false,
        error: `Hole ring ${h} must lie strictly inside the outer polygon ring.`,
      };
    }

    // Disallow nested holes (hole inside another hole)
    for (let h2 = 1; h2 < rings.length; h2++) {
      if (h2 === h) continue;
      if (isPointStrictlyInRing({ lng: hole[0][0], lat: hole[0][1] }, rings[h2])) {
        return {
          ok: false,
          error: `Hole ring ${h} cannot be nested inside hole ring ${h2}.`,
        };
      }
    }
  }

  const geometry: GeoJsonPolygonGeometry = {
    type: "Polygon",
    coordinates: rings,
  };

  let minLng = Infinity;
  let minLat = Infinity;
  let maxLng = -Infinity;
  let maxLat = -Infinity;
  let sumLng = 0;
  let sumLat = 0;
  const distinctOuterCount = outer.length - 1;

  for (let i = 0; i < distinctOuterCount; i++) {
    const [lng, lat] = outer[i];
    if (lng < minLng) minLng = lng;
    if (lat < minLat) minLat = lat;
    if (lng > maxLng) maxLng = lng;
    if (lat > maxLat) maxLat = lat;
    sumLng += lng;
    sumLat += lat;
  }

  return {
    ok: true,
    geometry,
    vertexCount: distinctOuterCount,
    holeCount: rings.length - 1,
    bbox: { minLng, minLat, maxLng, maxLat },
    center: {
      lng: sumLng / distinctOuterCount,
      lat: sumLat / distinctOuterCount,
    },
    approxAreaSqMeters: estimatePolygonAreaSqMeters(geometry),
  };
}

/**
 * Deterministic Point-in-Polygon check with Boundary = Inside rule:
 * 1. Exact / epsilon (1e-9) point-on-segment check against ALL ring edges (outer + holes) -> INSIDE.
 * 2. Ray-casting against holes -> strictly inside any hole -> OUTSIDE.
 * 3. Ray-casting against outer ring -> INSIDE / OUTSIDE.
 */
export function isPointInPolygon(
  point: GeoPoint,
  polygon: GeoJsonPolygonGeometry,
  epsilon: number = GEOFENCE_BOUNDARY_EPSILON_DEG,
): boolean {
  const outer = polygon.coordinates[0];
  if (!outer || outer.length < 4) return false;

  if (isPointOnRingBoundary(point, outer, epsilon)) {
    return true;
  }

  for (let h = 1; h < polygon.coordinates.length; h++) {
    const hole = polygon.coordinates[h];
    if (isPointOnRingBoundary(point, hole, epsilon)) {
      return true;
    }
    if (isPointStrictlyInRing(point, hole)) {
      return false;
    }
  }

  return isPointStrictlyInRing(point, outer);
}

export function classifyPointInPolygon(
  point: GeoPoint,
  polygon: GeoJsonPolygonGeometry,
): "INSIDE" | "OUTSIDE" {
  return isPointInPolygon(point, polygon) ? "INSIDE" : "OUTSIDE";
}

/**
 * Sparse-sample straight segment crossing detector for RESTRICTED (NO_ENTRY) zones.
 * When consecutive reliable fixes are OUTSIDE -> OUTSIDE, detects whether the segment [from, to]
 * intersects any boundary edge of the polygon and returns the earliest crossing parameter t in (0, 1).
 */
export function detectSparseSegmentCrossing(
  from: GeoPoint,
  to: GeoPoint,
  polygon: GeoJsonPolygonGeometry,
): SegmentCrossingResult | null {
  if (from.lng === to.lng && from.lat === to.lat) {
    return null;
  }

  let earliest: IntersectionParam | null = null;

  for (const ring of polygon.coordinates) {
    for (let i = 0; i < ring.length - 1; i++) {
      const hit = intersectSegments(from, to, ring[i], ring[i + 1]);
      if (!hit) continue;
      if (hit.t <= 0 || hit.t >= 1) continue;

      if (!earliest || hit.t < earliest.t) {
        earliest = hit;
      }
    }
  }

  if (!earliest) {
    return null;
  }

  return {
    crossed: true,
    t: earliest.t,
    intersection: earliest.point,
  };
}

/**
 * Deterministic timestamp linear interpolation along [fromAt, toAt] with t in (0, 1).
 */
export function interpolateCrossingTimestamp(fromAt: Date, toAt: Date, t: number): Date {
  const startMs = fromAt.getTime();
  const endMs = toAt.getTime();
  const clampedT = Math.min(1, Math.max(0, t));
  return new Date(Math.round(startMs + (endMs - startMs) * clampedT));
}

/**
 * Builds a canonical closed GeoJSON Polygon from raw drawn vertices (auto-closing if needed).
 */
export function buildClosedPolygonFromVertices(vertices: GeoJsonPosition[]): GeoJsonPolygonGeometry {
  if (vertices.length === 0) {
    return { type: "Polygon", coordinates: [[]] };
  }
  const first = vertices[0];
  const last = vertices[vertices.length - 1];
  const closed: GeoJsonPosition[] =
    first[0] === last[0] && first[1] === last[1]
      ? vertices.map((v): GeoJsonPosition => [v[0], v[1]])
      : [...vertices.map((v): GeoJsonPosition => [v[0], v[1]]), [first[0], first[1]]];

  return {
    type: "Polygon",
    coordinates: [closed],
  };
}

/**
 * Parses manual GeoJSON textarea input supporting either a GeoJSON Polygon object
 * or a raw coordinate ring array `[[lng, lat], ...]`.
 */
export function parseGeofencePolygonText(raw: string): PolygonValidationResult {
  const trimmed = raw.trim();
  if (!trimmed) {
    return { ok: false, error: "Polygon geometry JSON is required." };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(trimmed);
  } catch {
    return { ok: false, error: "Invalid JSON syntax in geometry field." };
  }

  // Allow shorthand array of [lng, lat] vertices or [outerRing, ...holes]
  if (Array.isArray(parsed)) {
    if (parsed.length > 0 && Array.isArray(parsed[0]) && typeof parsed[0][0] === "number") {
      return validateGeofencePolygon(buildClosedPolygonFromVertices(parsed as GeoJsonPosition[]));
    }
    return validateGeofencePolygon({ type: "Polygon", coordinates: parsed });
  }

  if (parsed && typeof parsed === "object" && (parsed as Record<string, unknown>).type === "Feature") {
    return validateGeofencePolygon((parsed as Record<string, unknown>).geometry);
  }

  return validateGeofencePolygon(parsed);
}
