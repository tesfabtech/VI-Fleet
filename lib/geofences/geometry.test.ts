import assert from "node:assert/strict";
import test from "node:test";
import {
  buildClosedPolygonFromVertices,
  classifyPointInPolygon,
  detectSparseSegmentCrossing,
  GEOFENCE_BOUNDARY_EPSILON_DEG,
  interpolateCrossingTimestamp,
  isPointInPolygon,
  parseGeofencePolygonText,
  validateGeofencePolygon,
  type GeoJsonPolygonGeometry,
} from "./geometry";

const ADDIS_SQUARE: GeoJsonPolygonGeometry = {
  type: "Polygon",
  coordinates: [
    [
      [38.74, 9.00],
      [38.76, 9.00],
      [38.76, 9.02],
      [38.74, 9.02],
      [38.74, 9.00],
    ],
  ],
};

// U-shaped concave polygon (open at the top middle)
const CONCAVE_U_SHAPE: GeoJsonPolygonGeometry = {
  type: "Polygon",
  coordinates: [
    [
      [38.70, 9.00],
      [38.75, 9.00],
      [38.75, 9.05],
      [38.74, 9.05],
      [38.74, 9.02],
      [38.71, 9.02],
      [38.71, 9.05],
      [38.70, 9.05],
      [38.70, 9.00],
    ],
  ],
};

// Outer square with a square hole in the center [38.745..38.755, 9.005..9.015]
const SQUARE_WITH_HOLE: GeoJsonPolygonGeometry = {
  type: "Polygon",
  coordinates: [
    [
      [38.74, 9.00],
      [38.76, 9.00],
      [38.76, 9.02],
      [38.74, 9.02],
      [38.74, 9.00],
    ],
    [
      [38.745, 9.005],
      [38.755, 9.005],
      [38.755, 9.015],
      [38.745, 9.015],
      [38.745, 9.005],
    ],
  ],
};

test("Polygon validation: accepts valid Polygon, concave shape, and valid non-overlapping hole", () => {
  const res1 = validateGeofencePolygon(ADDIS_SQUARE);
  assert.equal(res1.ok, true);
  if (res1.ok) {
    assert.equal(res1.vertexCount, 4);
    assert.equal(res1.holeCount, 0);
    assert.ok(res1.approxAreaSqMeters > 1_000_000);
  }

  const res2 = validateGeofencePolygon(CONCAVE_U_SHAPE);
  assert.equal(res2.ok, true);

  const res3 = validateGeofencePolygon(SQUARE_WITH_HOLE);
  assert.equal(res3.ok, true);
  if (res3.ok) {
    assert.equal(res3.holeCount, 1);
  }
});

test("Polygon validation: rejects unsupported geometry, bad WGS84 bounds, NaN/Infinity, unclosed ring, <4 positions, 0 area, self-intersection, and invalid holes", () => {
  assert.equal(validateGeofencePolygon(null).ok, false);
  assert.equal(validateGeofencePolygon({ type: "Point", coordinates: [38.75, 9.0] }).ok, false);
  assert.equal(validateGeofencePolygon({ type: "MultiPolygon", coordinates: [] }).ok, false);

  // Non-finite numbers
  assert.equal(
    validateGeofencePolygon({
      type: "Polygon",
      coordinates: [[[38.74, 9.0], [38.76, 9.0], [Number.NaN, 9.02], [38.74, 9.0]]],
    }).ok,
    false,
  );
  assert.equal(
    validateGeofencePolygon({
      type: "Polygon",
      coordinates: [[[38.74, 9.0], [38.76, 9.0], [Infinity, 9.02], [38.74, 9.0]]],
    }).ok,
    false,
  );

  // Out-of-bounds WGS84
  assert.equal(
    validateGeofencePolygon({
      type: "Polygon",
      coordinates: [[[181, 9.0], [38.76, 9.0], [38.76, 9.02], [181, 9.0]]],
    }).ok,
    false,
  );
  assert.equal(
    validateGeofencePolygon({
      type: "Polygon",
      coordinates: [[[38.74, -91], [38.76, 9.0], [38.76, 9.02], [38.74, -91]]],
    }).ok,
    false,
  );

  // Unclosed ring
  assert.equal(
    validateGeofencePolygon({
      type: "Polygon",
      coordinates: [[[38.74, 9.0], [38.76, 9.0], [38.76, 9.02], [38.74, 9.02]]],
    }).ok,
    false,
  );

  // Fewer than 4 positions / fewer than 3 distinct vertices
  assert.equal(
    validateGeofencePolygon({
      type: "Polygon",
      coordinates: [[[38.74, 9.0], [38.76, 9.0], [38.74, 9.0]]],
    }).ok,
    false,
  );
  assert.equal(
    validateGeofencePolygon({
      type: "Polygon",
      coordinates: [[[38.74, 9.0], [38.76, 9.0], [38.74, 9.0], [38.76, 9.0], [38.74, 9.0]]],
    }).ok,
    false,
  );

  // Zero-area collinear points
  assert.equal(
    validateGeofencePolygon({
      type: "Polygon",
      coordinates: [[[38.74, 9.0], [38.75, 9.0], [38.76, 9.0], [38.74, 9.0]]],
    }).ok,
    false,
  );

  // Self-intersecting bowtie (figure-8)
  assert.equal(
    validateGeofencePolygon({
      type: "Polygon",
      coordinates: [
        [
          [38.74, 9.00],
          [38.76, 9.02],
          [38.76, 9.00],
          [38.74, 9.02],
          [38.74, 9.00],
        ],
      ],
    }).ok,
    false,
  );

  // Hole outside outer polygon
  assert.equal(
    validateGeofencePolygon({
      type: "Polygon",
      coordinates: [
        ADDIS_SQUARE.coordinates[0],
        [
          [38.80, 9.00],
          [38.81, 9.00],
          [38.81, 9.01],
          [38.80, 9.01],
          [38.80, 9.00],
        ],
      ],
    }).ok,
    false,
  );

  // Hole intersecting outer edge
  assert.equal(
    validateGeofencePolygon({
      type: "Polygon",
      coordinates: [
        ADDIS_SQUARE.coordinates[0],
        [
          [38.75, 9.005],
          [38.77, 9.005],
          [38.77, 9.015],
          [38.75, 9.015],
          [38.75, 9.005],
        ],
      ],
    }).ok,
    false,
  );
});

test("Point-in-Polygon: handles interior, outside, exact vertices, edges, 1e-9 epsilon boundary, concave notches, and holes consistently", () => {
  // Interior & exterior
  assert.equal(classifyPointInPolygon({ lng: 38.75, lat: 9.01 }, ADDIS_SQUARE), "INSIDE");
  assert.equal(classifyPointInPolygon({ lng: 38.73, lat: 9.01 }, ADDIS_SQUARE), "OUTSIDE");

  // Exact vertex -> INSIDE
  assert.equal(classifyPointInPolygon({ lng: 38.74, lat: 9.00 }, ADDIS_SQUARE), "INSIDE");
  // Exact edge midpoint -> INSIDE
  assert.equal(classifyPointInPolygon({ lng: 38.75, lat: 9.00 }, ADDIS_SQUARE), "INSIDE");
  assert.equal(classifyPointInPolygon({ lng: 38.76, lat: 9.01 }, ADDIS_SQUARE), "INSIDE");

  // Within epsilon (1e-9) outside edge -> INSIDE
  assert.equal(
    isPointInPolygon(
      { lng: 38.75, lat: 9.00 - GEOFENCE_BOUNDARY_EPSILON_DEG * 0.5 },
      ADDIS_SQUARE,
    ),
    true,
  );
  // Clearly beyond epsilon -> OUTSIDE
  assert.equal(
    isPointInPolygon(
      { lng: 38.75, lat: 9.00 - GEOFENCE_BOUNDARY_EPSILON_DEG * 10 },
      ADDIS_SQUARE,
    ),
    false,
  );

  // Concave U-shape: bay between arms is OUTSIDE, left arm & bottom bar are INSIDE
  assert.equal(classifyPointInPolygon({ lng: 38.725, lat: 9.035 }, CONCAVE_U_SHAPE), "OUTSIDE");
  assert.equal(classifyPointInPolygon({ lng: 38.705, lat: 9.04 }, CONCAVE_U_SHAPE), "INSIDE");
  assert.equal(classifyPointInPolygon({ lng: 38.725, lat: 9.01 }, CONCAVE_U_SHAPE), "INSIDE");

  // Polygon with hole: ring band is INSIDE, center of hole is OUTSIDE, hole boundary is INSIDE
  assert.equal(classifyPointInPolygon({ lng: 38.742, lat: 9.01 }, SQUARE_WITH_HOLE), "INSIDE");
  assert.equal(classifyPointInPolygon({ lng: 38.75, lat: 9.01 }, SQUARE_WITH_HOLE), "OUTSIDE");
  assert.equal(classifyPointInPolygon({ lng: 38.745, lat: 9.01 }, SQUARE_WITH_HOLE), "INSIDE");
});

test("Sparse-sample segment crossing: detects OUTSIDE->OUTSIDE pass-through with linear interpolation", () => {
  // Horizontal segment crossing square at lat=9.01 from lng=38.73 to lng=38.77
  // Square x-edges are at 38.74 and 38.76 -> first intersection at lng=38.74 => t = (38.74 - 38.73) / 0.04 = 0.25
  const from = { lng: 38.73, lat: 9.01 };
  const to = { lng: 38.77, lat: 9.01 };
  const crossing = detectSparseSegmentCrossing(from, to, ADDIS_SQUARE);

  assert.ok(crossing);
  assert.equal(crossing.crossed, true);
  assert.ok(Math.abs(crossing.t - 0.25) < 1e-12);
  assert.ok(Math.abs(crossing.intersection.lng - 38.74) < 1e-12);
  assert.ok(Math.abs(crossing.intersection.lat - 9.01) < 1e-12);

  const t0 = new Date("2026-12-15T10:00:00.000Z");
  const t1 = new Date("2026-12-15T10:04:00.000Z");
  const occurredAt = interpolateCrossingTimestamp(t0, t1, crossing.t);
  assert.equal(occurredAt.toISOString(), "2026-12-15T10:01:00.000Z");

  // Non-intersecting segment completely south of polygon
  assert.equal(
    detectSparseSegmentCrossing({ lng: 38.73, lat: 8.99 }, { lng: 38.77, lat: 8.99 }, ADDIS_SQUARE),
    null,
  );

  // Diagonal crossing touching concave bay? Crosses right arm first
  const concaveCross = detectSparseSegmentCrossing(
    { lng: 38.69, lat: 9.04 },
    { lng: 38.76, lat: 9.04 },
    CONCAVE_U_SHAPE,
  );
  assert.ok(concaveCross);
  assert.ok(Math.abs(concaveCross.intersection.lng - 38.70) < 1e-9);
});

test("parseGeofencePolygonText & buildClosedPolygonFromVertices helpers", () => {
  const built = buildClosedPolygonFromVertices([
    [38.74, 9.0],
    [38.76, 9.0],
    [38.76, 9.02],
  ]);
  assert.equal(built.coordinates[0].length, 4);
  assert.deepEqual(built.coordinates[0][3], [38.74, 9.0]);

  const parsedGeoJson = parseGeofencePolygonText(JSON.stringify(ADDIS_SQUARE));
  assert.equal(parsedGeoJson.ok, true);

  const parsedVertexArray = parseGeofencePolygonText(
    JSON.stringify([
      [38.74, 9.0],
      [38.76, 9.0],
      [38.76, 9.02],
      [38.74, 9.02],
    ]),
  );
  assert.equal(parsedVertexArray.ok, true);
  assert.equal(parseGeofencePolygonText("{bad json").ok, false);
});
