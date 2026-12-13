import "dotenv/config";
import assert from "node:assert/strict";
import test from "node:test";
import { NextRequest } from "next/server";
import {
  detectMovementStatus,
  GPS_CONFIG,
  haversineDistanceMeters,
  validateRawPingInput,
} from "./validation";
import {
  buildLiveVehiclesGeoJson,
  filterLiveVehicles,
  formatCoordinatePair,
  formatHeadingDisplay,
  formatSpeedDisplay,
  getVehiclePrimaryDeviceLabel,
  hasValidCoordinates,
  resolveInitialSelectedVehicleId,
} from "./live-map-helpers";
import {
  constantTimeHashEquals,
  generateDeviceToken,
  hashDeviceToken,
} from "./device-service";
import { simplifyRouteGeometry } from "./trip-summary-service";
import { checkSlidingWindowRateLimit } from "./rate-limit";
import type { LiveVehicleDTO } from "./types";
import {
  convertMoveetVehicleToViFleetPing,
  extractMoveetVehiclesFromFrame,
  forwardMoveetFrameToViFleet,
} from "@/scripts/moveet-gps-bridge.mjs";
import { POST as ingestRoutePost } from "@/app/api/v1/gps/ingest/route";
import { POST as cronRetentionPost } from "@/app/api/internal/maintenance/gps-retention/route";
import { GET as trackingWorkerGet } from "@/app/api/v1/transport/tracking/worker/route";

test("Category A: Coordinate boundaries, ISO 8601 timezone, speed/accuracy/future skew, and no 0 fabrication", () => {
  const now = new Date("2026-12-07T10:00:00Z");

  // Valid minimal ping preserves optional telemetry as null (never 0)
  const validMinimal = validateRawPingInput(
    {
      latitude: 9.0054,
      longitude: 38.7578,
      timestamp: "2026-12-07T09:59:30Z",
    },
    { sourceId: "src-1", sourceType: "HARDWARE" },
    { now },
  );
  assert.equal(validMinimal.ok, true);
  if (validMinimal.ok) {
    assert.equal(validMinimal.ping.speedKmh, null);
    assert.equal(validMinimal.ping.headingDeg, null);
    assert.equal(validMinimal.ping.accuracyM, null);
    assert.equal(validMinimal.ping.ignitionStatus, null);
  }

  // Valid explicit offset timezone (+03:00)
  const validOffset = validateRawPingInput(
    {
      latitude: 9.0,
      longitude: 38.75,
      timestamp: "2026-12-07T12:59:50+03:00",
      speedKmh: 42.5,
      headingDeg: 180,
    },
    { sourceId: "src-1", sourceType: "OEM" },
    { now },
  );
  assert.equal(validOffset.ok, true);

  // Out-of-bounds coordinates & NaN/Infinity rejected
  for (const badCoord of [
    { latitude: 91, longitude: 38 },
    { latitude: -90.1, longitude: 38 },
    { latitude: 9, longitude: 181 },
    { latitude: 9, longitude: -180.1 },
    { latitude: Number.NaN, longitude: 38 },
    { latitude: "9.0", longitude: 38 },
  ]) {
    const res = validateRawPingInput(
      { ...badCoord, timestamp: "2026-12-07T09:59:00Z" },
      { sourceId: "src-1", sourceType: "HARDWARE" },
      { now },
    );
    assert.equal(res.ok, false);
  }

  // Malformed timestamps without timezone rejected
  for (const badTs of [
    "2026-12-07T10:00:00",
    "2026-12-07 10:00:00Z",
    "not-a-date",
    1765101600000,
  ]) {
    const res = validateRawPingInput(
      { latitude: 9, longitude: 38, timestamp: badTs },
      { sourceId: "src-1", sourceType: "SIMULATOR" },
      { now },
    );
    assert.equal(res.ok, false);
  }

  // Future timestamp > 5m rejected
  const futureRes = validateRawPingInput(
    { latitude: 9, longitude: 38, timestamp: "2026-12-07T10:06:00Z" },
    { sourceId: "src-1", sourceType: "HARDWARE" },
    { now },
  );
  assert.equal(futureRes.ok, false);

  // Historical timestamp > 35d rejected
  const ancientRes = validateRawPingInput(
    { latitude: 9, longitude: 38, timestamp: "2026-10-01T10:00:00Z" },
    { sourceId: "src-1", sourceType: "HARDWARE" },
    { now },
  );
  assert.equal(ancientRes.ok, false);

  // Speed > 260 km/h and negative speed rejected
  const highSpeed = validateRawPingInput(
    {
      latitude: 9,
      longitude: 38,
      timestamp: "2026-12-07T09:59:00Z",
      speedKmh: 280,
    },
    { sourceId: "src-1", sourceType: "HARDWARE" },
    { now },
  );
  assert.equal(highSpeed.ok, false);

  // Heading >= 360 or < 0 rejected
  const badHeading = validateRawPingInput(
    {
      latitude: 9,
      longitude: 38,
      timestamp: "2026-12-07T09:59:00Z",
      headingDeg: 360,
    },
    { sourceId: "src-1", sourceType: "HARDWARE" },
    { now },
  );
  assert.equal(badHeading.ok, false);
});

test("Category A: Movement detection handles jitter suppression, ignition, and speed hysteresis", () => {
  const t0 = new Date("2026-12-07T10:00:00Z");
  const t1 = new Date("2026-12-07T10:00:20Z");
  const t2 = new Date("2026-12-07T10:01:30Z");

  // GPS jitter (5m drift within 20m accuracy circle) should NOT mark MOVING
  const jitter = detectMovementStatus({
    latitude: 9.00004,
    longitude: 38.75002,
    recordedAt: t1,
    speedKmh: null,
    accuracyM: 20,
    ignitionStatus: false,
    previous: {
      latitude: 9.0,
      longitude: 38.75,
      recordedAt: t0,
      movementStatus: "STATIONARY",
    },
  });
  assert.equal(jitter.movementStatus, "STATIONARY");
  assert.equal(jitter.isMoving, false);

  // Speed >= 3 km/h marks MOVING
  const moving = detectMovementStatus({
    latitude: 9.002,
    longitude: 38.752,
    recordedAt: t2,
    speedKmh: 28,
    accuracyM: 5,
    ignitionStatus: true,
    previous: {
      latitude: 9.0,
      longitude: 38.75,
      recordedAt: t0,
      movementStatus: "STATIONARY",
    },
  });
  assert.equal(moving.movementStatus, "MOVING");
  assert.equal(moving.isMoving, true);

  // Stationary with speed 0 -> STATIONARY after hysteresis cooldown
  const stationary = detectMovementStatus({
    latitude: 9.002,
    longitude: 38.752,
    recordedAt: t2,
    speedKmh: 0,
    accuracyM: 5,
    ignitionStatus: true,
    previous: {
      latitude: 9.002,
      longitude: 38.752,
      recordedAt: t0,
      movementStatus: "MOVING",
    },
  });
  assert.equal(stationary.movementStatus, "STATIONARY");
  assert.equal(stationary.isMoving, false);

  // Haversine check (~111km per deg lat)
  const kmLat = haversineDistanceMeters(9.0, 38.75, 9.01, 38.75);
  assert.ok(kmLat > 1050 && kmLat < 1150);
});

test("Category B & API guard: Token hashing, constant-time equality, unauthenticated & rate-limit rejection", async () => {
  const issued = generateDeviceToken();
  assert.ok(issued.rawToken.startsWith("vf_gps_"));
  assert.equal(hashDeviceToken(issued.rawToken), issued.tokenHash);
  assert.equal(constantTimeHashEquals(issued.tokenHash, issued.tokenHash), true);
  assert.equal(
    constantTimeHashEquals(issued.tokenHash, hashDeviceToken("vf_gps_wrong")),
    false,
  );

  // Unauthenticated request to /api/v1/gps/ingest returns 401
  const unauthReq = new NextRequest("http://localhost:3000/api/v1/gps/ingest", {
    method: "POST",
    body: JSON.stringify({ latitude: 9, longitude: 38, timestamp: new Date().toISOString() }),
  });
  const res = await ingestRoutePost(unauthReq);
  assert.equal(res.status, 401);

  // Sliding window rate limit enforces cap & Retry-After
  const key = `test-rl-${Date.now()}`;
  for (let i = 0; i < 3; i += 1) {
    assert.equal(
      checkSlidingWindowRateLimit(key, { maxRequests: 3, windowMs: 60_000, nowMs: 1000 + i }).allowed,
      true,
    );
  }
  const blocked = checkSlidingWindowRateLimit(key, {
    maxRequests: 3,
    windowMs: 60_000,
    nowMs: 1500,
  });
  assert.equal(blocked.allowed, false);
  assert.ok(blocked.retryAfterSeconds >= 1);

  // Retention endpoint fails closed without configured secret
  const prevSecret = process.env.CRON_SECRET;
  delete process.env.CRON_SECRET;
  try {
    const cronReq = new NextRequest(
      "http://localhost:3000/api/internal/maintenance/gps-retention",
      { method: "POST" },
    );
    const cronRes = await cronRetentionPost(cronReq);
    assert.equal(cronRes.status, 503);
  } finally {
    if (prevSecret !== undefined) process.env.CRON_SECRET = prevSecret;
  }
});

test("Category J: Route geometry simplification preserves endpoints and caps point count", () => {
  const baseMs = Date.parse("2026-12-07T10:00:00Z");
  const points = Array.from({ length: 1200 }, (_, i) => ({
    lat: 9.0 + i * 0.0001,
    lon: 38.75 + i * 0.0001,
    ts: new Date(baseMs + i * 1000).toISOString(),
  }));
  const line = simplifyRouteGeometry(points, 300);
  assert.ok(line);
  assert.equal(line?.type, "LineString");
  assert.ok((line?.coordinates.length ?? 0) <= 300);
  assert.deepEqual(line?.coordinates[0], [38.75, 9.0]);
  assert.deepEqual(
    line?.coordinates[line.coordinates.length - 1],
    [38.75 + 1199 * 0.0001, 9.0 + 1199 * 0.0001],
  );
});

test("Category K: Live fleet map GeoJSON avoids (0,0) for untracked vehicles & formats missing values safely", () => {
  const trackedVehicle: LiveVehicleDTO = {
    vehicleId: "veh-1",
    registrationNumber: "AA-1001",
    make: "Toyota",
    model: "Hilux",
    year: 2023,
    vehicleType: "Pickup",
    vehicleStatus: "ACTIVE",
    vehicleAvailability: "ASSIGNED",
    trackingStatus: "LIVE",
    movementStatus: "MOVING",
    isStale: false,
    latitude: 9.01,
    longitude: 38.76,
    speedKmh: 45.2,
    headingDeg: 90,
    altitudeM: null,
    accuracyM: 6,
    ignitionStatus: true,
    lastRecordedAt: "2026-12-07T09:59:00Z",
    lastReceivedAt: "2026-12-07T09:59:01Z",
    activeSourceType: "HARDWARE",
    activeGpsDeviceId: "dev-1",
    activeDeviceIdentifier: "HW-1",
    isPrimaryActive: true,
    isFallbackActive: false,
    primaryRecoveredPending: false,
    manualOverrideDeviceId: null,
    manualOverrideReason: null,
    activeTrip: null,
    devices: [],
    updatedAt: "2026-12-07T09:59:01Z",
  };

  const untrackedVehicle: LiveVehicleDTO = {
    ...trackedVehicle,
    vehicleId: "veh-2",
    registrationNumber: "AA-2002",
    trackingStatus: "UNTRACKED",
    movementStatus: "UNKNOWN",
    latitude: null,
    longitude: null,
    speedKmh: null,
    headingDeg: null,
    activeSourceType: null,
    activeGpsDeviceId: null,
    activeDeviceIdentifier: null,
    lastRecordedAt: null,
    lastReceivedAt: null,
  };

  assert.equal(hasValidCoordinates(trackedVehicle), true);
  assert.equal(hasValidCoordinates(untrackedVehicle), false);

  const geojson = buildLiveVehiclesGeoJson([trackedVehicle, untrackedVehicle], "veh-1");
  assert.equal(geojson.features.length, 1);
  assert.equal(geojson.features[0].properties.vehicleId, "veh-1");
  assert.equal(geojson.features[0].properties.selected, true);

  assert.equal(formatSpeedDisplay(null), "—");
  assert.equal(formatHeadingDisplay(null), "—");
  assert.equal(formatCoordinatePair(null, null), "Unavailable");

  const filteredMoving = filterLiveVehicles([trackedVehicle, untrackedVehicle], {
    movement: "MOVING",
  });
  assert.deepEqual(
    filteredMoving.map((v) => v.vehicleId),
    ["veh-1"],
  );
});

test("Category I: Moveet external bridge converts WebSocket frames and posts Bearer requests to /api/v1/gps/ingest", async () => {
  const frame = {
    type: "vehicles",
    data: [
      {
        id: "moveet-car-1",
        name: "Fleet Alpha",
        type: "car",
        position: [9.0123, 38.7456],
        speed: 36.4,
        heading: 275,
        timestamp: Date.parse("2026-12-07T10:00:00Z"),
      },
      {
        id: "unmapped-car",
        name: "Unmapped",
        type: "car",
        position: [9.05, 38.78],
        speed: 10,
        heading: 0,
      },
    ],
  };

  const vehicles = extractMoveetVehiclesFromFrame(frame);
  assert.equal(vehicles.length, 2);

  const normalized = convertMoveetVehicleToViFleetPing(vehicles[0]);
  assert.ok(normalized);
  assert.equal(normalized?.latitude, 9.0123);
  assert.equal(normalized?.longitude, 38.7456);
  assert.equal(normalized?.speedKmh, 36.4);
  assert.equal(normalized?.headingDeg, 275);
  assert.equal(normalized?.timestamp, "2026-12-07T10:00:00.000Z");

  const posted: Array<{ url: string; auth: string | null; body: Record<string, unknown> }> =
    [];
  const deliveries = await forwardMoveetFrameToViFleet(frame, {
    tokenMap: { "moveet-car-1": "vf_gps_sim_secret_token" },
    ingestUrl: "http://localhost:3000/api/v1/gps/ingest",
    nowMs: Date.parse("2026-12-07T10:00:01Z"),
    fetchImpl: async (url, init) => {
      const headers = init?.headers as Record<string, string>;
      posted.push({
        url: String(url),
        auth: headers.Authorization ?? null,
        body: JSON.parse(String(init?.body)),
      });
      return new Response(JSON.stringify({ ok: true, data: { accepted: 1 } }), {
        status: 200,
      });
    },
  });

  assert.equal(deliveries.length, 1);
  assert.equal(posted.length, 1);
  assert.equal(posted[0].auth, "Bearer vf_gps_sim_secret_token");
  assert.equal(posted[0].body.latitude, 9.0123);
  assert.equal(GPS_CONFIG.DEFAULT_RAW_RETENTION_DAYS, 35);
});

test("Category K: MapLibre worker route serves self-contained ES module worker script with JS MIME type", async () => {
  const res = await trackingWorkerGet();
  assert.equal(res.status, 200);
  const contentType = res.headers.get("content-type") ?? "";
  assert.match(contentType, /^application\/javascript/i);
  const body = await res.text();
  assert.ok(body.length > 100_000, "Expected full MapLibre worker bundle");
  assert.ok(body.includes("MapLibre GL JS"), "Expected MapLibre worker header");
  assert.ok(body.includes("self.worker="), "Expected worker self-registration");
});

test("Category L: Live map helper selection preservation, missing GPS handling, and device labels", () => {
  const untrackedVehicle: LiveVehicleDTO = {
    vehicleId: "veh-untracked",
    registrationNumber: "ET-3-0001",
    make: "Toyota",
    model: "Hilux",
    year: 2024,
    vehicleType: "Pickup",
    vehicleStatus: "ACTIVE",
    vehicleAvailability: "AVAILABLE",
    trackingStatus: "UNTRACKED",
    movementStatus: "UNKNOWN",
    isStale: false,
    latitude: null,
    longitude: null,
    speedKmh: null,
    headingDeg: null,
    altitudeM: null,
    accuracyM: null,
    ignitionStatus: null,
    lastRecordedAt: null,
    lastReceivedAt: null,
    activeSourceType: null,
    activeGpsDeviceId: null,
    activeDeviceIdentifier: null,
    isPrimaryActive: null,
    isFallbackActive: false,
    primaryRecoveredPending: false,
    manualOverrideDeviceId: null,
    manualOverrideReason: null,
    activeTrip: null,
    devices: [],
    updatedAt: null,
  };

  const trackedVehicle: LiveVehicleDTO = {
    ...untrackedVehicle,
    vehicleId: "veh-live",
    registrationNumber: "ET-3-A8291",
    trackingStatus: "LIVE",
    movementStatus: "MOVING",
    latitude: 9.0192,
    longitude: 38.7525,
    speedKmh: 42,
    headingDeg: 135,
    activeSourceType: "SIMULATOR",
    activeGpsDeviceId: "dev-1",
    activeDeviceIdentifier: "MOVEET-SIM-1",
    isPrimaryActive: true,
    devices: [
      {
        id: "dev-1",
        deviceIdentifier: "MOVEET-SIM-1",
        deviceModel: "Moveet",
        sourceType: "SIMULATOR",
        status: "ACTIVE",
        connectionStatus: "ONLINE",
        effectiveConnectionStatus: "ONLINE",
        isPrimary: true,
        priority: 100,
        autoFailoverEnabled: true,
        recoveryPolicy: "MANUAL",
        staleThresholdSeconds: 180,
        lastSeenAt: "2026-12-09T10:00:00Z",
        lastLocationAt: "2026-12-09T10:00:00Z",
        lastDisconnectedAt: null,
        lastLatitude: 9.0192,
        lastLongitude: 38.7525,
      },
    ],
  };

  assert.equal(
    resolveInitialSelectedVehicleId([untrackedVehicle, trackedVehicle], "veh-untracked"),
    "veh-untracked",
  );
  assert.equal(
    resolveInitialSelectedVehicleId([untrackedVehicle, trackedVehicle], "unknown-id"),
    "veh-live",
  );
  assert.equal(
    resolveInitialSelectedVehicleId([untrackedVehicle], "unknown-id"),
    "veh-untracked",
  );
  assert.equal(resolveInitialSelectedVehicleId([], null), null);

  assert.equal(getVehiclePrimaryDeviceLabel(untrackedVehicle), "No GPS device assigned");
  assert.equal(getVehiclePrimaryDeviceLabel(trackedVehicle), "MOVEET-SIM-1 (SIMULATOR)");
  assert.equal(
    formatCoordinatePair(untrackedVehicle.latitude, untrackedVehicle.longitude),
    "Unavailable",
  );
  assert.equal(formatSpeedDisplay(untrackedVehicle.speedKmh), "—");
  assert.equal(formatHeadingDisplay(untrackedVehicle.headingDeg), "—");

  const geojson = buildLiveVehiclesGeoJson(
    [untrackedVehicle, trackedVehicle],
    trackedVehicle.vehicleId,
  );
  assert.equal(geojson.features.length, 1);
  assert.equal(geojson.features[0].properties.vehicleId, "veh-live");
  assert.equal(geojson.features[0].properties.selected, true);
});
