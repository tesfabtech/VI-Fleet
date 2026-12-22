import assert from "node:assert/strict";
import test from "node:test";
import {
  createLatestRequestGuard,
  formatAddisTimestamp,
  HISTORICAL_ROUTE_MAX_LIMIT,
  HISTORICAL_ROUTE_MAX_RANGE_DAYS,
  parseAddisOrIsoDate,
  resolveRawGpsAvailability,
  validateHistoricalRouteQueryInput,
  type HistoricalRoutePointDTO,
} from "./history-helpers";
import {
  computePlaybackFrame,
  prepareHistoricalRouteTrack,
  stepPlaybackState,
} from "./playback-engine";

const VALID_VEHICLE_ID = "11111111-1111-4111-8111-111111111111";
const VALID_TRIP_ID = "22222222-2222-4222-8222-222222222222";

function makePoint(
  overrides: Partial<HistoricalRoutePointDTO> & { id: string; recordedAt: string },
): HistoricalRoutePointDTO {
  return {
    latitude: 9.01,
    longitude: 38.75,
    speedKmh: 35,
    headingDeg: 90,
    accuracyM: 5,
    altitudeM: 2355,
    sourceType: "HARDWARE",
    isMoving: true,
    tripId: VALID_TRIP_ID,
    trackingSessionId: null,
    ...overrides,
  };
}

test("History Query Validation: validates UUIDs, reversed dates, max range, limits, and offsets", () => {
  assert.equal(validateHistoricalRouteQueryInput({}).ok, false);
  assert.equal(validateHistoricalRouteQueryInput({ vehicleId: "bad-id" }).ok, false);
  assert.equal(
    validateHistoricalRouteQueryInput({ vehicleId: VALID_VEHICLE_ID, tripId: "bad-trip" }).ok,
    false,
  );

  // Reversed date range rejected
  const reversed = validateHistoricalRouteQueryInput({
    vehicleId: VALID_VEHICLE_ID,
    start: "2026-12-10T12:00:00Z",
    end: "2026-12-09T12:00:00Z",
  });
  assert.equal(reversed.ok, false);

  // Exceeding 35-day max window rejected
  const tooWide = validateHistoricalRouteQueryInput({
    vehicleId: VALID_VEHICLE_ID,
    start: "2026-10-01T00:00:00Z",
    end: "2026-12-10T00:00:00Z",
  });
  assert.equal(tooWide.ok, false);

  // Max limit & negative offset bounds
  assert.equal(
    validateHistoricalRouteQueryInput({
      vehicleId: VALID_VEHICLE_ID,
      limit: HISTORICAL_ROUTE_MAX_LIMIT + 1,
    }).ok,
    false,
  );
  assert.equal(
    validateHistoricalRouteQueryInput({
      vehicleId: VALID_VEHICLE_ID,
      limit: 0,
    }).ok,
    false,
  );
  assert.equal(
    validateHistoricalRouteQueryInput({
      vehicleId: VALID_VEHICLE_ID,
      offset: -1,
    }).ok,
    false,
  );

  // Valid request with EAT naive datetime strings & exact 35-day span
  const now = new Date("2026-12-15T12:00:00Z");
  const validRange = validateHistoricalRouteQueryInput(
    {
      vehicleId: VALID_VEHICLE_ID,
      start: "2026-11-10T12:00",
      end: "2026-12-15T12:00",
      limit: 500,
      offset: 0,
    },
    { now },
  );
  assert.equal(validRange.ok, true);
  if (validRange.ok) {
    assert.equal(validRange.params.limit, 500);
    assert.equal(
      validRange.params.end!.getTime() - validRange.params.start!.getTime(),
      HISTORICAL_ROUTE_MAX_RANGE_DAYS * 86_400_000,
    );
  }

  // Addis Ababa timezone parsing (+03:00)
  const eatParsed = parseAddisOrIsoDate("2026-12-15T09:00");
  assert.ok(eatParsed);
  assert.equal(eatParsed.toISOString(), "2026-12-15T06:00:00.000Z");
  assert.ok(formatAddisTimestamp(eatParsed).includes("09:00:00 EAT"));
});

test("resolveRawGpsAvailability detects retained summary when raw GPS expired", () => {
  const now = new Date("2026-12-20T00:00:00Z");

  assert.equal(
    resolveRawGpsAvailability({
      totalRawPoints: 10,
      trip: null,
      windowEnd: now,
      now,
    }),
    "AVAILABLE",
  );

  assert.equal(
    resolveRawGpsAvailability({
      totalRawPoints: 0,
      trip: {
        id: VALID_TRIP_ID,
        status: "COMPLETED",
        scheduledStart: "2026-11-01T06:00:00Z",
        scheduledEnd: "2026-11-01T08:00:00Z",
        actualStart: "2026-11-01T06:00:00Z",
        actualEnd: "2026-11-01T08:00:00Z",
        distanceKm: 12,
        purpose: "Field Visit",
        origin: "HQ",
        destination: "Site B",
        departmentName: "Ops",
        driver: null,
        trackingSummary: {
          id: "33333333-3333-4333-8333-333333333333",
          pointCount: 42,
          firstRecordedAt: "2026-11-01T06:00:00Z",
          lastRecordedAt: "2026-11-01T08:00:00Z",
          startLatitude: 9.01,
          startLongitude: 38.75,
          endLatitude: 9.05,
          endLongitude: 38.79,
          gpsDistanceKm: 12.4,
          maxSpeedKmh: 58,
          avgSpeedKmh: 34,
          movingDurationSeconds: 1200,
          stationaryDurationSeconds: 120,
          routeGeometry: {
            type: "LineString",
            coordinates: [
              [38.75, 9.01],
              [38.79, 9.05],
            ],
          },
          sourceTypesUsed: ["HARDWARE"],
          finalizedAt: "2026-11-01T08:01:00Z",
          expiresAt: "2027-01-10T08:01:00Z",
        },
      },
      windowEnd: null,
      now,
    }),
    "EXPIRED_SUMMARY_ONLY",
  );

  assert.equal(
    resolveRawGpsAvailability({
      totalRawPoints: 0,
      trip: null,
      windowEnd: now,
      now,
    }),
    "EMPTY",
  );
});

test("Playback Engine: chronological ordering, ID tie-breaking, invalid coords filtering, and single-point routes", () => {
  const mixed = [
    makePoint({ id: "20", recordedAt: "2026-12-15T06:01:00Z", latitude: 9.02, longitude: 38.76 }),
    makePoint({ id: "10", recordedAt: "2026-12-15T06:00:00Z", latitude: 9.01, longitude: 38.75 }),
    makePoint({ id: "5", recordedAt: "2026-12-15T06:00:00Z", latitude: 9.005, longitude: 38.745 }),
    makePoint({ id: "99", recordedAt: "2026-12-15T06:00:30Z", latitude: 120, longitude: 38.75 }), // invalid lat > 90
    makePoint({ id: "100", recordedAt: "bad-date", latitude: 9.01, longitude: 38.75 }), // invalid date
  ];

  const track = prepareHistoricalRouteTrack(mixed);
  assert.equal(track.invalidPointCount, 2);
  assert.deepEqual(
    track.points.map((p) => p.id),
    ["5", "10", "20"],
  );

  // Single-point route handling
  const singleTrack = prepareHistoricalRouteTrack([
    makePoint({ id: "1", recordedAt: "2026-12-15T06:00:00Z", latitude: 9.01, longitude: 38.75 }),
  ]);
  assert.equal(singleTrack.points.length, 1);
  assert.equal(singleTrack.hasMultipleDistinctPositions, false);
  const singleFrame = computePlaybackFrame(singleTrack, singleTrack.startMs!);
  assert.equal(singleFrame.pointIndex, 0);
  assert.equal(singleFrame.progress, 1);
});

test("Playback Engine: actual timestamp playback, speed multiplier, pause/resume/reset, and non-interpolated large gaps", () => {
  // Irregular intervals:
  // P0 at 06:00:00, P1 at 06:00:10 (10s), BIG 10-minute gap, P2 at 06:10:10
  const track = prepareHistoricalRouteTrack([
    makePoint({
      id: "1",
      recordedAt: "2026-12-15T06:00:00Z",
      latitude: 9.00,
      longitude: 38.70,
      speedKmh: 20,
    }),
    makePoint({
      id: "2",
      recordedAt: "2026-12-15T06:00:10Z",
      latitude: 9.01,
      longitude: 38.71,
      speedKmh: 45,
    }),
    makePoint({
      id: "3",
      recordedAt: "2026-12-15T06:10:10Z",
      latitude: 9.05,
      longitude: 38.75,
      speedKmh: 60,
    }),
  ]);

  assert.equal(track.gaps.length, 1);
  assert.equal(track.gaps[0].durationMs, 600_000);

  // Step 5 seconds at 2x speed from start -> advances 10 seconds to 06:00:10 (reaches P1)
  const step1 = stepPlaybackState({
    status: "PLAYING",
    currentMs: track.startMs!,
    startMs: track.startMs,
    endMs: track.endMs,
    elapsedWallMs: 5000,
    speedMultiplier: 2,
  });
  assert.equal(step1.nextStatus, "PLAYING");
  assert.equal(step1.nextMs, track.startMs! + 10_000);

  const frameAt10s = computePlaybackFrame(track, step1.nextMs);
  assert.equal(frameAt10s.pointIndex, 1);
  assert.equal(frameAt10s.activePoint?.id, "2");
  assert.equal(frameAt10s.activeGap, null);
  assert.ok(frameAt10s.displayTimestampEat.includes("09:00:10 EAT"));

  // Pause retains timestamp when stepped
  const pausedStep = stepPlaybackState({
    status: "PAUSED",
    currentMs: step1.nextMs,
    startMs: track.startMs,
    endMs: track.endMs,
    elapsedWallMs: 5000,
    speedMultiplier: 10,
  });
  assert.equal(pausedStep.nextMs, step1.nextMs);

  // Resume + advance into middle of the 10-minute telemetry gap (e.g. +120s)
  // Must detect activeGap AND hold exact P1 coordinate without fabricating intermediate coords!
  const midGapMs = track.startMs! + 120_000;
  const gapFrame = computePlaybackFrame(track, midGapMs);
  assert.ok(gapFrame.activeGap);
  assert.equal(gapFrame.activePoint?.id, "2");
  assert.equal(gapFrame.activePoint?.latitude, 9.01);
  assert.equal(gapFrame.activePoint?.longitude, 38.71);

  // Stepping past endMs clamps cleanly to endMs and transitions status -> PAUSED
  const finishStep = stepPlaybackState({
    status: "PLAYING",
    currentMs: midGapMs,
    startMs: track.startMs,
    endMs: track.endMs,
    elapsedWallMs: 100_000,
    speedMultiplier: 10,
  });
  assert.equal(finishStep.reachedEnd, true);
  assert.equal(finishStep.nextStatus, "PAUSED");
  assert.equal(finishStep.nextMs, track.endMs);
});

test("createLatestRequestGuard prevents stale out-of-order async responses from overwriting newer requests", () => {
  const guard = createLatestRequestGuard();

  const req1 = guard.begin();
  assert.equal(guard.isCurrent(req1.seq, req1.signal), true);
  assert.equal(req1.signal.aborted, false);

  const req2 = guard.begin();
  // Starting req2 aborts req1 and invalidates req1's sequence token
  assert.equal(req1.signal.aborted, true);
  assert.equal(guard.isCurrent(req1.seq, req1.signal), false);
  assert.equal(guard.isCurrent(req2.seq, req2.signal), true);

  guard.abortAll();
  assert.equal(req2.signal.aborted, true);
  assert.equal(guard.isCurrent(req2.seq, req2.signal), false);
});
