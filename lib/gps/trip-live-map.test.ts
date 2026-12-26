import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import test from "node:test";
import {
  buildTripLiveLocationEndpoint,
  canShowTripLiveMapAction,
  computeTripLiveFreshness,
  createInitialTripLiveState,
  createTripLiveLocationPoller,
  formatAccuracyDisplay,
  formatMovementLabel,
  isIncomingLocationNewer,
  isValidSmartphoneLocation,
  parseTripLiveLocationApiResponse,
  reduceTripLiveLocationState,
  TRIP_LIVE_POLL_INTERVAL_MS,
  TRIP_LIVE_STALE_THRESHOLD_MS,
  type ParseTripLiveResponseResult,
} from "./trip-live-map-helpers";
import type { TripLiveSmartphoneLocationDTO } from "./types";

const TRIP_ID = "11111111-1111-4111-8111-111111111111";
const OTHER_TRIP_ID = "22222222-2222-4222-8222-222222222222";

function makeLocation(
  overrides: Partial<TripLiveSmartphoneLocationDTO> = {},
): TripLiveSmartphoneLocationDTO {
  return {
    id: overrides.id ?? "100",
    tripId: overrides.tripId ?? TRIP_ID,
    sourceType: "SMARTPHONE",
    latitude: overrides.latitude ?? 9.015,
    longitude: overrides.longitude ?? 38.755,
    recordedAt: overrides.recordedAt ?? "2026-12-26T09:00:00.000Z",
    receivedAt: overrides.receivedAt ?? "2026-12-26T09:00:02.000Z",
    accuracyM: overrides.accuracyM === undefined ? 12 : overrides.accuracyM,
    speedKmh: overrides.speedKmh === undefined ? 35.5 : overrides.speedKmh,
    headingDeg: overrides.headingDeg === undefined ? 90 : overrides.headingDeg,
    altitudeM: overrides.altitudeM === undefined ? 2350 : overrides.altitudeM,
    isMoving: overrides.isMoving === undefined ? true : overrides.isMoving,
  };
}

function makeFakeResponse(status: number, body: unknown): Response {
  return {
    status,
    json: async () => body,
  } as Response;
}

function createFakeTimers() {
  let nextId = 1;
  const intervals = new Map<
    number,
    { fn: () => void; ms: number; cleared: boolean }
  >();

  return {
    setIntervalFn: ((fn: TimerHandler, ms?: number) => {
      const id = nextId++;
      intervals.set(id, {
        fn: fn as () => void,
        ms: Number(ms ?? 0),
        cleared: false,
      });
      return id as unknown as ReturnType<typeof setInterval>;
    }) as unknown as typeof setInterval,
    clearIntervalFn: ((id: ReturnType<typeof setInterval>) => {
      const entry = intervals.get(id as unknown as number);
      if (entry) entry.cleared = true;
    }) as unknown as typeof clearInterval,
    activeCount: () =>
      Array.from(intervals.values()).filter((i) => !i.cleared).length,
    getIntervalMs: () => Array.from(intervals.values())[0]?.ms ?? null,
    tickAll: () => {
      for (const entry of intervals.values()) {
        if (!entry.cleared) entry.fn();
      }
    },
  };
}

test("1 & 2. Show on Live Map action is restricted strictly to IN_PROGRESS trips", async () => {
  assert.equal(canShowTripLiveMapAction("IN_PROGRESS"), true);
  assert.equal(canShowTripLiveMapAction("SCHEDULED"), false);
  assert.equal(canShowTripLiveMapAction("COMPLETED"), false);
  assert.equal(canShowTripLiveMapAction("CANCELLED"), false);
  assert.equal(canShowTripLiveMapAction("UNKNOWN"), false);

  const root = process.cwd();
  const [pageSrc, panelSrc] = await Promise.all([
    fs.readFile(path.join(root, "app/transport/trips/[tripId]/page.tsx"), "utf8"),
    fs.readFile(path.join(root, "components/tracking/trip-live-map-panel.tsx"), "utf8"),
  ]);

  assert.ok(pageSrc.includes('trip.status === "IN_PROGRESS"'));
  assert.ok(pageSrc.includes("<TripLiveMapAction"));
  assert.ok(panelSrc.includes("Show on Live Map"));
  assert.ok(panelSrc.includes("canShowTripLiveMapAction(tripStatus)"));
  // Must NOT subscribe to fleet SSE or read VehicleTrackingState
  assert.equal(panelSrc.includes("/api/v1/transport/tracking/stream"), false);
  assert.equal(panelSrc.includes("VehicleTrackingState"), false);
  assert.equal(panelSrc.includes("EventSource"), false);
  assert.equal(
    buildTripLiveLocationEndpoint(TRIP_ID),
    `/api/v1/transport/trips/${TRIP_ID}/live-location`,
  );
});

test("3, 4, 5, 6. Poller fetches immediately, polls every 5s, avoids duplicate intervals, and cleans up on stop", async () => {
  const timers = createFakeTimers();
  const urls: string[] = [];
  const results: ParseTripLiveResponseResult[] = [];
  let abortedCount = 0;

  const poller = createTripLiveLocationPoller({
    tripId: TRIP_ID,
    intervalMs: TRIP_LIVE_POLL_INTERVAL_MS,
    setIntervalFn: timers.setIntervalFn,
    clearIntervalFn: timers.clearIntervalFn,
    fetchImpl: async (input, init) => {
      urls.push(String(input));
      init?.signal?.addEventListener("abort", () => {
        abortedCount++;
      });
      return makeFakeResponse(200, {
        ok: true,
        data: {
          tripId: TRIP_ID,
          tripStatus: "IN_PROGRESS",
          isLiveTrackable: true,
          availability: "NO_LOCATION",
          location: null,
        },
      });
    },
    onResult: (res) => {
      results.push(res);
    },
  });

  // Calling start() twice must not create duplicate intervals
  poller.start();
  poller.start();
  assert.equal(timers.activeCount(), 1);
  assert.equal(timers.getIntervalMs(), 5_000);
  await Promise.resolve();
  await Promise.resolve();
  assert.equal(urls.length, 1);
  assert.equal(results.length, 1);

  // Next 5s tick triggers a second poll
  timers.tickAll();
  await Promise.resolve();
  await Promise.resolve();
  assert.equal(urls.length, 2);
  assert.equal(results.length, 2);

  // Stop (closing map / unmounting) clears interval
  poller.stop();
  assert.equal(poller.isRunning(), false);
  assert.equal(timers.activeCount(), 0);
  assert.equal(abortedCount, 0);

  // Further ticks do nothing
  timers.tickAll();
  await Promise.resolve();
  assert.equal(urls.length, 2);
});

test("7 & 8. AVAILABLE preserves telemetry and NO_LOCATION yields waiting state", () => {
  const initial = createInitialTripLiveState("IN_PROGRESS");
  const nowIso = "2026-12-26T09:00:10.000Z";
  const nowMs = Date.parse(nowIso);

  const noLocParsed = parseTripLiveLocationApiResponse(
    200,
    {
      ok: true,
      data: {
        tripId: TRIP_ID,
        tripStatus: "IN_PROGRESS",
        isLiveTrackable: true,
        availability: "NO_LOCATION",
        location: null,
      },
    },
    TRIP_ID,
  );
  assert.equal(noLocParsed.ok, true);
  const waitingState = reduceTripLiveLocationState(initial, noLocParsed, nowIso);
  assert.equal(waitingState.availability, "NO_LOCATION");
  assert.equal(waitingState.location, null);
  assert.equal(waitingState.pollingStopped, false);
  assert.equal(
    computeTripLiveFreshness({
      availability: waitingState.availability,
      location: waitingState.location,
      hasError: Boolean(waitingState.error),
      nowMs,
    }),
    "WAITING_FOR_GPS",
  );

  const loc = makeLocation({
    recordedAt: "2026-12-26T09:00:05.000Z",
    receivedAt: "2026-12-26T09:00:08.000Z",
    accuracyM: 18.4,
    speedKmh: 44.2,
    headingDeg: 135,
    isMoving: true,
  });
  const availParsed = parseTripLiveLocationApiResponse(
    200,
    {
      ok: true,
      data: {
        tripId: TRIP_ID,
        tripStatus: "IN_PROGRESS",
        isLiveTrackable: true,
        availability: "AVAILABLE",
        location: loc,
      },
    },
    TRIP_ID,
  );
  assert.equal(availParsed.ok, true);
  const liveState = reduceTripLiveLocationState(waitingState, availParsed, nowIso);
  assert.equal(liveState.availability, "AVAILABLE");
  assert.deepEqual(liveState.location, loc);
  assert.equal(liveState.error, null);
  assert.equal(
    computeTripLiveFreshness({
      availability: liveState.availability,
      location: liveState.location,
      hasError: Boolean(liveState.error),
      nowMs,
    }),
    "LIVE",
  );
  assert.equal(formatAccuracyDisplay(18.4), "±18 m");
  assert.equal(formatAccuracyDisplay(null), "Unavailable");
  assert.equal(formatMovementLabel(true), "Moving");
  assert.equal(formatMovementLabel(false), "Stationary");
  assert.equal(formatMovementLabel(null), "Unknown");
});

test("9. Freshness distinguishes LIVE vs STALE using recordedAt (not receivedAt)", () => {
  const baseNow = Date.parse("2026-12-26T09:10:00.000Z");
  const oldRecordedButRecentReceived = makeLocation({
    recordedAt: new Date(baseNow - TRIP_LIVE_STALE_THRESHOLD_MS - 1_000).toISOString(),
    receivedAt: new Date(baseNow - 2_000).toISOString(),
  });
  assert.equal(
    computeTripLiveFreshness({
      availability: "AVAILABLE",
      location: oldRecordedButRecentReceived,
      hasError: false,
      nowMs: baseNow,
    }),
    "STALE",
  );

  const boundaryLive = makeLocation({
    recordedAt: new Date(baseNow - TRIP_LIVE_STALE_THRESHOLD_MS).toISOString(),
  });
  assert.equal(
    computeTripLiveFreshness({
      availability: "AVAILABLE",
      location: boundaryLive,
      hasError: false,
      nowMs: baseNow,
    }),
    "LIVE",
  );
});

test("10. Older recordedAt points (even with newer receivedAt) never overwrite newer displayed location", () => {
  const newer = makeLocation({
    id: "200",
    recordedAt: "2026-12-26T09:05:00.000Z",
    receivedAt: "2026-12-26T09:05:01.000Z",
    latitude: 9.05,
  });
  const olderWithNewerReceived = makeLocation({
    id: "250",
    recordedAt: "2026-12-26T09:01:00.000Z",
    receivedAt: "2026-12-26T09:08:00.000Z",
    latitude: 9.01,
  });
  const sameRecordedHigherId = makeLocation({
    id: "201",
    recordedAt: "2026-12-26T09:05:00.000Z",
    receivedAt: "2026-12-26T09:05:02.000Z",
    latitude: 9.051,
  });

  assert.equal(isIncomingLocationNewer(null, newer), true);
  assert.equal(isIncomingLocationNewer(newer, olderWithNewerReceived), false);
  assert.equal(isIncomingLocationNewer(newer, sameRecordedHigherId), true);
  assert.equal(isIncomingLocationNewer(sameRecordedHigherId, newer), false);

  let state = createInitialTripLiveState("IN_PROGRESS");
  state = reduceTripLiveLocationState(
    state,
    {
      ok: true,
      data: {
        tripId: TRIP_ID,
        tripStatus: "IN_PROGRESS",
        isLiveTrackable: true,
        availability: "AVAILABLE",
        location: newer,
      },
    },
    "2026-12-26T09:05:05.000Z",
  );
  state = reduceTripLiveLocationState(
    state,
    {
      ok: true,
      data: {
        tripId: TRIP_ID,
        tripStatus: "IN_PROGRESS",
        isLiveTrackable: true,
        availability: "AVAILABLE",
        location: olderWithNewerReceived,
      },
    },
    "2026-12-26T09:08:05.000Z",
  );
  assert.equal(state.location?.id, "200");
  assert.equal(state.location?.latitude, 9.05);
});

test("11. TRIP_NOT_IN_PROGRESS stops polling and clears active live location", async () => {
  const timers = createFakeTimers();
  let state = createInitialTripLiveState("IN_PROGRESS");

  const poller = createTripLiveLocationPoller({
    tripId: TRIP_ID,
    setIntervalFn: timers.setIntervalFn,
    clearIntervalFn: timers.clearIntervalFn,
    fetchImpl: async () =>
      makeFakeResponse(200, {
        ok: true,
        data: {
          tripId: TRIP_ID,
          tripStatus: "COMPLETED",
          isLiveTrackable: false,
          availability: "TRIP_NOT_IN_PROGRESS",
          location: null,
        },
      }),
    onResult: (res, checkedAt) => {
      state = reduceTripLiveLocationState(state, res, checkedAt);
    },
  });

  poller.start();
  await Promise.resolve();
  await Promise.resolve();

  assert.equal(state.availability, "TRIP_NOT_IN_PROGRESS");
  assert.equal(state.location, null);
  assert.equal(state.pollingStopped, true);
  assert.equal(poller.isRunning(), false);
  assert.equal(timers.activeCount(), 0);
  assert.equal(
    computeTripLiveFreshness({
      availability: state.availability,
      location: state.location,
      hasError: false,
    }),
    "TRACKING_ENDED",
  );
});

test("12. API errors and malformed/contradictory responses never masquerade as NO_LOCATION", () => {
  const validLoc = makeLocation();
  const cases: Array<[number, unknown, string]> = [
    [401, { ok: false, error: "Unauthorized" }, "UNAUTHORIZED"],
    [403, { ok: false, error: "Forbidden" }, "FORBIDDEN"],
    [404, { ok: false, error: "Not Found" }, "NOT_FOUND"],
    [500, { ok: false, error: "Internal DB error" }, "SERVER_ERROR"],
    [200, { ok: true, data: { tripId: OTHER_TRIP_ID, tripStatus: "IN_PROGRESS", isLiveTrackable: true, availability: "NO_LOCATION", location: null } }, "MALFORMED_RESPONSE"],
    [200, { ok: true, data: { tripId: TRIP_ID, tripStatus: "IN_PROGRESS", isLiveTrackable: true, availability: "AVAILABLE", location: { latitude: 9.0 } } }, "MALFORMED_RESPONSE"],
    // 1. Completed trip with AVAILABLE
    [200, { ok: true, data: { tripId: TRIP_ID, tripStatus: "COMPLETED", isLiveTrackable: true, availability: "AVAILABLE", location: validLoc } }, "MALFORMED_RESPONSE"],
    // 2. In-progress trip with TRIP_NOT_IN_PROGRESS
    [200, { ok: true, data: { tripId: TRIP_ID, tripStatus: "IN_PROGRESS", isLiveTrackable: false, availability: "TRIP_NOT_IN_PROGRESS", location: null } }, "MALFORMED_RESPONSE"],
    // 3. AVAILABLE with isLiveTrackable: false
    [200, { ok: true, data: { tripId: TRIP_ID, tripStatus: "IN_PROGRESS", isLiveTrackable: false, availability: "AVAILABLE", location: validLoc } }, "MALFORMED_RESPONSE"],
    // 4. Missing isLiveTrackable
    [200, { ok: true, data: { tripId: TRIP_ID, tripStatus: "IN_PROGRESS", availability: "NO_LOCATION", location: null } }, "MALFORMED_RESPONSE"],
    // 5. Non-boolean isLiveTrackable
    [200, { ok: true, data: { tripId: TRIP_ID, tripStatus: "IN_PROGRESS", isLiveTrackable: "true", availability: "NO_LOCATION", location: null } }, "MALFORMED_RESPONSE"],
    // 6. NO_LOCATION with an unexpected location object
    [200, { ok: true, data: { tripId: TRIP_ID, tripStatus: "IN_PROGRESS", isLiveTrackable: true, availability: "NO_LOCATION", location: validLoc } }, "MALFORMED_RESPONSE"],
    // 7. TRIP_NOT_IN_PROGRESS with an unexpected location object
    [200, { ok: true, data: { tripId: TRIP_ID, tripStatus: "COMPLETED", isLiveTrackable: false, availability: "TRIP_NOT_IN_PROGRESS", location: validLoc } }, "MALFORMED_RESPONSE"],
  ];

  for (const [status, body, expectedKind] of cases) {
    const parsed = parseTripLiveLocationApiResponse(status, body, TRIP_ID);
    assert.equal(parsed.ok, false, `Expected failure for status=${status} kind=${expectedKind}`);
    if (!parsed.ok) {
      assert.equal(parsed.error.kind, expectedKind);
      const next = reduceTripLiveLocationState(
        createInitialTripLiveState("IN_PROGRESS"),
        parsed,
        "2026-12-26T09:00:00.000Z",
      );
      assert.equal(next.availability, null);
      assert.ok(next.error);
      assert.equal(
        computeTripLiveFreshness({
          availability: next.availability,
          location: next.location,
          hasError: Boolean(next.error),
        }),
        "UNAVAILABLE",
      );
    }
  }
});

test("13. No overlapping polling requests; stop() aborts in-flight fetch and ignores late resolution", async () => {
  const timers = createFakeTimers();
  let calls = 0;
  let resultCount = 0;
  let resolveFirst!: (res: Response) => void;
  let capturedSignal: AbortSignal | undefined;

  const poller = createTripLiveLocationPoller({
    tripId: TRIP_ID,
    setIntervalFn: timers.setIntervalFn,
    clearIntervalFn: timers.clearIntervalFn,
    fetchImpl: async (_input, init) => {
      calls++;
      capturedSignal = init?.signal ?? undefined;
      return new Promise<Response>((resolve) => {
        resolveFirst = resolve;
      });
    },
    onResult: () => {
      resultCount++;
    },
  });

  // 1. Start poller and leave first fetch unresolved
  poller.start();
  assert.equal(calls, 1);
  assert.equal(resultCount, 0);

  // 2. Confirm request is in flight (ticks do not trigger overlapping requests)
  timers.tickAll();
  timers.tickAll();
  assert.equal(calls, 1);

  // 3. Stop the poller
  poller.stop();
  assert.equal(poller.isRunning(), false);

  // 4. Confirm AbortSignal is aborted
  assert.ok(capturedSignal);
  assert.equal(capturedSignal.aborted, true);

  // 7. Confirm no interval remains active
  assert.equal(timers.activeCount(), 0);

  // 5. Resolve the original fetch afterward
  resolveFirst(
    makeFakeResponse(200, {
      ok: true,
      data: {
        tripId: TRIP_ID,
        tripStatus: "IN_PROGRESS",
        isLiveTrackable: true,
        availability: "NO_LOCATION",
        location: null,
      },
    }),
  );
  await Promise.resolve();
  await Promise.resolve();
  await Promise.resolve();

  // 6. Confirm onResult is NOT called
  assert.equal(resultCount, 0);
});

test("14. 401 and 403 responses stop polling and clear the interval", async () => {
  for (const [status, expectedKind] of [
    [401, "UNAUTHORIZED"],
    [403, "FORBIDDEN"],
  ] as const) {
    const timers = createFakeTimers();
    let state = createInitialTripLiveState("IN_PROGRESS");

    const poller = createTripLiveLocationPoller({
      tripId: TRIP_ID,
      setIntervalFn: timers.setIntervalFn,
      clearIntervalFn: timers.clearIntervalFn,
      fetchImpl: async () =>
        makeFakeResponse(status, { ok: false, error: expectedKind }),
      onResult: (res, checkedAt) => {
        state = reduceTripLiveLocationState(state, res, checkedAt);
      },
    });

    poller.start();
    await Promise.resolve();
    await Promise.resolve();

    assert.equal(state.error?.kind, expectedKind);
    assert.equal(state.pollingStopped, true);
    assert.equal(poller.isRunning(), false);
    assert.equal(timers.activeCount(), 0);
  }
});

test("15. TripLiveMap does not render Addis Ababa default center when location is null", async () => {
  const root = process.cwd();
  const mapSrc = await fs.readFile(
    path.join(root, "components/tracking/trip-live-map.tsx"),
    "utf8",
  );
  assert.equal(mapSrc.includes("ADDIS_ABABA_CENTER"), false);
  assert.ok(mapSrc.includes("if (!hasLocation)"));
  assert.ok(mapSrc.includes("No GPS position reported yet"));
});

test("16. isValidSmartphoneLocation enforces telemetry types, finiteness, and ingestion bounds", () => {
  const allNull = makeLocation({
    accuracyM: null,
    speedKmh: null,
    headingDeg: null,
    altitudeM: null,
    isMoving: null,
  });
  assert.equal(isValidSmartphoneLocation(allNull), true);

  const populated = makeLocation({
    accuracyM: 12.5,
    speedKmh: 55.2,
    headingDeg: 270,
    altitudeM: 2350,
    isMoving: false,
  });
  assert.equal(isValidSmartphoneLocation(populated), true);

  const numericFields = ["accuracyM", "speedKmh", "headingDeg", "altitudeM"] as const;
  for (const field of numericFields) {
    for (const badVal of [NaN, Infinity, -Infinity, "12", true, {}, undefined]) {
      const candidate = { ...populated, [field]: badVal };
      assert.equal(
        isValidSmartphoneLocation(candidate),
        false,
        `Expected ${field}=${String(badVal)} to be rejected`,
      );
    }
  }

  // Ingestion range bounds
  assert.equal(isValidSmartphoneLocation({ ...populated, accuracyM: -1 }), false);
  assert.equal(isValidSmartphoneLocation({ ...populated, accuracyM: 100_001 }), false);
  assert.equal(isValidSmartphoneLocation({ ...populated, speedKmh: -0.1 }), false);
  assert.equal(isValidSmartphoneLocation({ ...populated, speedKmh: 261 }), false);
  assert.equal(isValidSmartphoneLocation({ ...populated, headingDeg: -1 }), false);
  assert.equal(isValidSmartphoneLocation({ ...populated, headingDeg: 360 }), false);
  assert.equal(isValidSmartphoneLocation({ ...populated, altitudeM: -501 }), false);
  assert.equal(isValidSmartphoneLocation({ ...populated, altitudeM: 15_001 }), false);

  // isMoving rejects non-boolean, non-null values
  for (const badMoving of ["true", 1, 0, {}, [], undefined]) {
    assert.equal(
      isValidSmartphoneLocation({ ...populated, isMoving: badMoving }),
      false,
      `Expected isMoving=${String(badMoving)} to be rejected`,
    );
  }

  // Malformed telemetry in an AVAILABLE API response is rejected as MALFORMED_RESPONSE
  const parsed = parseTripLiveLocationApiResponse(
    200,
    {
      ok: true,
      data: {
        tripId: TRIP_ID,
        tripStatus: "IN_PROGRESS",
        isLiveTrackable: true,
        availability: "AVAILABLE",
        location: { ...populated, speedKmh: "45" },
      },
    },
    TRIP_ID,
  );
  assert.equal(parsed.ok, false);
  if (!parsed.ok) {
    assert.equal(parsed.error.kind, "MALFORMED_RESPONSE");
  }
});
