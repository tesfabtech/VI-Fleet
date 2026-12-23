import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import test, { afterEach, beforeEach } from 'node:test';

import {
  clearActiveSessionTokens,
  setActiveSessionTokens,
} from '@/services/api-client';
import { uploadTrackingLocationsBatch } from '@/services/tracking-api';
import {
  createTrackingController,
  type TrackingLocationAdapter,
} from '@/services/tracking-controller';
import {
  createTrackingQueueStore,
  type SqlBindValue,
  type TrackingQueueStore,
  type TrackingSqlDriver,
} from '@/services/tracking-db';
import {
  computeBackoffDelayMs,
  normalizeExpoLocationToSample,
  parseRetryAfterHeader,
} from '@/services/tracking-normalize';
import {
  createTrackingSyncCallbackRegistry,
  createTrackingSyncWorker,
} from '@/services/tracking-sync';
import {
  createHeadlessSyncCleanupHandlers,
  processBackgroundLocationsPayload,
} from '@/services/tracking-task';
import { ApiError } from '@/types/auth';
import type {
  ActiveTripTrackingContext,
  LocationPermissionSnapshot,
  TrackingHeartbeatAction,
  TrackingLocationsBatchResponse,
} from '@/types/tracking';

const ORIGINAL_FETCH = globalThis.fetch;

function makeRealSqliteStore(): {
  store: TrackingQueueStore;
  rawDb: DatabaseSync;
} {
  const rawDb = new DatabaseSync(':memory:');
  const driver: TrackingSqlDriver = {
    execAsync: async (source: string) => {
      rawDb.exec(source);
    },
    runAsync: async (source: string, params: SqlBindValue[] = []) => {
      const res = rawDb.prepare(source).run(...params);
      return {
        changes: Number(res.changes),
        lastInsertRowId: Number(res.lastInsertRowid),
      };
    },
    getFirstAsync: async <T>(source: string, params: SqlBindValue[] = []) => {
      const row = rawDb.prepare(source).get(...params) as T | undefined;
      return row ?? null;
    },
    getAllAsync: async <T>(source: string, params: SqlBindValue[] = []) =>
      rawDb.prepare(source).all(...params) as T[],
    withTransactionAsync: async (task: () => Promise<void>) => {
      rawDb.exec('BEGIN IMMEDIATE;');
      try {
        await task();
        rawDb.exec('COMMIT;');
      } catch (err) {
        rawDb.exec('ROLLBACK;');
        throw err;
      }
    },
  };
  return {
    store: createTrackingQueueStore(async () => driver),
    rawDb,
  };
}

async function seedActiveMeta(
  store: TrackingQueueStore,
  overrides?: Partial<{
    tripId: string;
    driverId: string;
    orgId: string;
    sessionKey: string;
  }>,
) {
  await store.setMeta('active_trip_id', overrides?.tripId ?? 'trip-1');
  await store.setMeta('active_driver_id', overrides?.driverId ?? 'drv-1');
  await store.setMeta('active_organization_id', overrides?.orgId ?? 'org-1');
  await store.setMeta(
    'client_session_key',
    overrides?.sessionKey ?? 'mob-stable-key-1',
  );
  await store.setMeta('tracking_state', 'active');
}

function makeFakeLocationAdapter(
  initialPerms?: Partial<LocationPermissionSnapshot>,
) {
  const perms: LocationPermissionSnapshot = {
    servicesEnabled: true,
    foregroundGranted: true,
    backgroundGranted: true,
    canAskAgainForeground: true,
    canAskAgainBackground: true,
    ...initialPerms,
  };
  let bgRunning = false;
  let fgRunning = false;
  const calls: string[] = [];

  const adapter: TrackingLocationAdapter = {
    getPermissionSnapshot: async () => ({ ...perms }),
    requestForegroundPermissions: async () => {
      calls.push('requestForeground');
      return {
        granted: perms.foregroundGranted,
        canAskAgain: perms.canAskAgainForeground,
      };
    },
    requestBackgroundPermissions: async () => {
      calls.push('requestBackground');
      return {
        granted: perms.backgroundGranted,
        canAskAgain: perms.canAskAgainBackground,
      };
    },
    isBackgroundTrackingActive: async () => bgRunning,
    startBackgroundUpdates: async () => {
      calls.push('startBackground');
      bgRunning = true;
    },
    stopBackgroundUpdates: async () => {
      calls.push('stopBackground');
      bgRunning = false;
    },
    startForegroundWatch: async () => {
      calls.push('startForeground');
      fgRunning = true;
    },
    stopForegroundWatch: async () => {
      calls.push('stopForeground');
      fgRunning = false;
    },
  };

  return {
    adapter,
    calls,
    perms,
    isBgRunning: () => bgRunning,
    isFgRunning: () => fgRunning,
  };
}

function makeBatchResponse(
  tripId: string,
  results: TrackingLocationsBatchResponse['results'],
): TrackingLocationsBatchResponse {
  const accepted = results.filter((r) => r.status === 'accepted').length;
  const deduplicated = results.filter((r) => r.status === 'deduplicated').length;
  const rejected = results.filter((r) => r.status === 'rejected').length;
  return {
    total: results.length,
    accepted,
    deduplicated,
    outOfOrder: 0,
    rejected,
    results,
    sessionId: 'sess-1',
    tripId,
    vehicleId: 'veh-1',
    sourceType: 'SMARTPHONE',
  };
}

beforeEach(async () => {
  process.env.EXPO_PUBLIC_API_BASE_URL = 'https://vifleet.test';
  await setActiveSessionTokens({
    accessToken: 'mob_access_test',
    accessTokenExpiresAt: new Date(Date.now() + 15 * 60_000).toISOString(),
    refreshToken: 'mob_refresh_test',
    refreshTokenExpiresAt: new Date(Date.now() + 7 * 86_400_000).toISOString(),
  });
});

afterEach(async () => {
  globalThis.fetch = ORIGINAL_FETCH;
  await clearActiveSessionTokens();
});

// ============================================================
// 1. COLLECTION & NORMALIZATION
// ============================================================

test('normalizeExpoLocationToSample converts speed m/s to km/h and preserves null telemetry', () => {
  const ctx = {
    organizationId: 'org-1',
    driverId: 'drv-1',
    tripId: 'trip-1',
    clientSessionKey: 'mob-key-1',
  };

  const valid = normalizeExpoLocationToSample(
    {
      coords: {
        latitude: 9.0192,
        longitude: 38.7525,
        speed: 10, // 36 km/h
        heading: 180.456,
        altitude: 2350,
        accuracy: 8.5,
      },
      timestamp: Date.parse('2026-12-20T12:00:00.000Z'),
    },
    ctx,
  );
  assert.ok(valid);
  assert.equal(valid.speedKmh, 36);
  assert.equal(valid.headingDeg, 180.46);
  assert.equal(valid.altitudeM, 2350);
  assert.equal(valid.accuracyM, 8.5);
  assert.equal(valid.recordedAt, '2026-12-20T12:00:00.000Z');

  // Missing / sentinel negative telemetry stays null (never fabricated 0)
  const missing = normalizeExpoLocationToSample(
    {
      coords: {
        latitude: 9.0192,
        longitude: 38.7525,
        speed: -1,
        heading: -1,
        altitude: null,
        accuracy: -5,
      },
      timestamp: Date.parse('2026-12-20T12:00:10.000Z'),
    },
    ctx,
  );
  assert.ok(missing);
  assert.equal(missing.speedKmh, null);
  assert.equal(missing.headingDeg, null);
  assert.equal(missing.altitudeM, null);
  assert.equal(missing.accuracyM, null);

  // Invalid coordinates / timestamp rejected
  assert.equal(
    normalizeExpoLocationToSample(
      { coords: { latitude: 95, longitude: 38 }, timestamp: Date.now() },
      ctx,
    ),
    null,
  );
  assert.equal(
    normalizeExpoLocationToSample(
      { coords: { latitude: 9, longitude: 200 }, timestamp: Date.now() },
      ctx,
    ),
    null,
  );
  assert.equal(
    normalizeExpoLocationToSample(
      { coords: { latitude: 9, longitude: 38 }, timestamp: 0 },
      ctx,
    ),
    null,
  );
});

test('background task persists samples, deduplicates timestamp collisions, and stops when unauthenticated', async () => {
  const { store, rawDb } = makeRealSqliteStore();
  try {
    let stoppedCount = 0;
    let syncCalls = 0;

    // Unauthenticated wakeup stops OS updates cleanly without storing anything
    const unauthRes = await processBackgroundLocationsPayload(
      {
        locations: [
          {
            coords: { latitude: 9.01, longitude: 38.75 },
            timestamp: Date.parse('2026-12-20T12:00:00.000Z'),
          },
        ],
      },
      {
        store,
        hasAuthTokens: async () => false,
        stopLocationUpdates: async () => {
          stoppedCount += 1;
        },
        triggerSync: async () => {
          syncCalls += 1;
        },
      },
    );
    assert.equal(unauthRes.status, 'stopped_unauthenticated');
    assert.equal(stoppedCount, 1);
    assert.equal(syncCalls, 0);

    // Authenticated wakeup persists valid fixes, handles same-timestamp collisions, and triggers sync
    await seedActiveMeta(store);
    const ts = Date.parse('2026-12-20T12:01:00.000Z');
    const proc = await processBackgroundLocationsPayload(
      {
        locations: [
          { coords: { latitude: 9.01, longitude: 38.75 }, timestamp: ts },
          { coords: { latitude: 9.02, longitude: 38.76 }, timestamp: ts }, // duplicate/collision
          { coords: { latitude: 999, longitude: 38.76 }, timestamp: ts + 5000 }, // invalid
          { coords: { latitude: 9.03, longitude: 38.77 }, timestamp: ts + 10000 },
        ],
      },
      {
        store,
        hasAuthTokens: async () => true,
        stopLocationUpdates: async () => {
          stoppedCount += 1;
        },
        triggerSync: async () => {
          syncCalls += 1;
        },
      },
    );
    assert.equal(proc.status, 'processed');
    assert.equal(proc.enqueued, 2);
    assert.equal(proc.duplicates + proc.collisions, 1);
    assert.equal(proc.invalid, 1);
    assert.equal(syncCalls, 1);
    assert.equal((await store.getQueueStatus('trip-1')).pending, 2);
  } finally {
    rawDb.close();
  }
});

// ============================================================
// 2. SYNCHRONIZATION & HTTP 422 / 409 / 429 HANDLING
// ============================================================

test('uploadTrackingLocationsBatch preserves structured data.results on HTTP 422 and Retry-After on 429', async () => {
  globalThis.fetch = async () =>
    new Response(
      JSON.stringify({
        ok: true,
        data: makeBatchResponse('trip-1', [
          { index: 0, status: 'rejected', reason: 'Invalid accuracy' },
        ]),
      }),
      { status: 422, headers: { 'Content-Type': 'application/json' } },
    );

  const res422 = await uploadTrackingLocationsBatch({
    clientSessionKey: 'mob-key-1',
    pings: [
      {
        latitude: 9.01,
        longitude: 38.75,
        timestamp: '2026-12-20T12:00:00.000Z',
        externalEventId: 'ev-1',
      },
    ],
  });
  assert.equal(res422.httpStatus, 422);
  assert.equal(res422.data.results[0].status, 'rejected');
  assert.equal(res422.data.results[0].reason, 'Invalid accuracy');

  globalThis.fetch = async () =>
    new Response(
      JSON.stringify({
        ok: false,
        error: 'Rate limited',
        code: 'RATE_LIMITED',
      }),
      {
        status: 429,
        headers: {
          'Content-Type': 'application/json',
          'Retry-After': '15',
        },
      },
    );

  await assert.rejects(
    () =>
      uploadTrackingLocationsBatch({
        clientSessionKey: 'mob-key-1',
        pings: [
          {
            latitude: 9.01,
            longitude: 38.75,
            timestamp: '2026-12-20T12:00:00.000Z',
            externalEventId: 'ev-1',
          },
        ],
      }),
    (err: unknown) =>
      err instanceof ApiError &&
      err.status === 429 &&
      (err.details as { retryAfterSeconds?: number })?.retryAfterSeconds === 15,
  );
});

test('sync worker handles acceptance, deduplication, partial rejection, and missing results without data loss', async () => {
  const { store, rawDb } = makeRealSqliteStore();
  try {
    await seedActiveMeta(store);
    const t0 = Date.parse('2026-12-20T12:00:00.000Z');
    for (let i = 0; i < 4; i++) {
      await store.enqueueSample({
        organizationId: 'org-1',
        driverId: 'drv-1',
        tripId: 'trip-1',
        clientSessionKey: 'mob-stable-key-1',
        latitude: 9.01 + i * 0.001,
        longitude: 38.75 + i * 0.001,
        recordedAtMs: t0 + i * 10_000,
      });
    }

    const worker = createTrackingSyncWorker({
      store,
      hasActiveSession: () => true,
      getSessionEpoch: () => 1,
      uploadBatch: async () => ({
        httpStatus: 200,
        retryAfterSeconds: null,
        data: makeBatchResponse('trip-1', [
          { index: 0, status: 'accepted', locationId: '101' },
          { index: 1, status: 'deduplicated' },
          { index: 2, status: 'rejected', reason: 'Bad timestamp' },
          // index 3 intentionally MISSING -> must NOT be deleted!
        ]),
      }),
    });

    const outcome = await worker.syncActiveTrip();
    assert.equal(outcome.status, 'partial');
    assert.equal(outcome.accepted, 1);
    assert.equal(outcome.deduplicated, 1);
    assert.equal(outcome.rejected, 1);
    assert.equal(outcome.released, 1);
    assert.equal(outcome.remainingPending, 1);

    const status = await store.getQueueStatus('trip-1');
    assert.equal(status.pending, 1); // index 3 preserved!
    assert.equal(status.rejected, 1); // index 2 quarantined!
    assert.equal(status.inFlight, 0);
  } finally {
    rawDb.close();
  }
});

test('sync worker handles HTTP 409 ended trip, 429 backoff, network failure, and single-flight concurrency', async () => {
  const { store, rawDb } = makeRealSqliteStore();
  try {
    await seedActiveMeta(store);
    let clockMs = Date.parse('2026-12-20T12:00:00.000Z');
    await store.enqueueSample({
      organizationId: 'org-1',
      driverId: 'drv-1',
      tripId: 'trip-1',
      clientSessionKey: 'mob-stable-key-1',
      latitude: 9.01,
      longitude: 38.75,
      recordedAtMs: clockMs,
    });

    // 1. Network error releases rows to pending and sets backoff
    let uploadCalls = 0;
    let resolveDelayed!: () => void;
    const delayedWorker = createTrackingSyncWorker({
      store,
      now: () => clockMs,
      random: () => 0.5,
      hasActiveSession: () => true,
      getSessionEpoch: () => 1,
      uploadBatch: async () => {
        uploadCalls += 1;
        await new Promise<void>((resolve) => {
          resolveDelayed = resolve;
        });
        throw new TypeError('Network request failed');
      },
    });

    const p1 = delayedWorker.syncActiveTrip();
    const p2 = delayedWorker.syncActiveTrip();
    // Yield once so p1 enters uploadBatch
    await new Promise((r) => setImmediate(r));
    resolveDelayed();
    const [o1, o2] = await Promise.all([p1, p2]);
    assert.equal(uploadCalls, 1); // single-flight prevented duplicate request!
    assert.equal(o1.status, 'error');
    assert.equal(o2.status, 'error');
    assert.equal((await store.getQueueStatus('trip-1')).pending, 1);
    assert.ok(o1.nextRetryAtMs && o1.nextRetryAtMs > clockMs);

    // 2. Subsequent sync before backoff expires is skipped cleanly
    const skipped = await delayedWorker.syncActiveTrip();
    assert.equal(skipped.status, 'backoff');
    assert.equal(uploadCalls, 1);

    // 3. HTTP 429 honors Retry-After
    clockMs += 120_000;
    const rateWorker = createTrackingSyncWorker({
      store,
      now: () => clockMs,
      random: () => 0,
      hasActiveSession: () => true,
      getSessionEpoch: () => 1,
      uploadBatch: async () => {
        throw new ApiError('Rate limited', 429, 'RATE_LIMITED', {
          retryAfterSeconds: 20,
        });
      },
    });
    const r429 = await rateWorker.syncActiveTrip({ force: true });
    assert.equal(r429.status, 'rate_limited');
    assert.equal(r429.nextRetryAtMs, clockMs + 20_000);
    assert.equal((await store.getQueueStatus('trip-1')).pending, 1);

    // 4. HTTP 409 expires trip samples and calls onTripEnded
    let endedTripId: string | null = null;
    clockMs += 60_000;
    const endedWorker = createTrackingSyncWorker({
      store,
      now: () => clockMs,
      hasActiveSession: () => true,
      getSessionEpoch: () => 1,
      onTripEnded: (tripId) => {
        endedTripId = tripId;
      },
      uploadBatch: async () => {
        throw new ApiError('No active IN_PROGRESS trip', 409, 'CONFLICT');
      },
    });
    const r409 = await endedWorker.syncActiveTrip({ force: true });
    assert.equal(r409.status, 'trip_ended');
    assert.equal(endedTripId, 'trip-1');
    assert.equal((await store.getQueueStatus('trip-1')).expiredTrip, 1);
    assert.equal((await store.getQueueStatus('trip-1')).pending, 0);

    // Helper checks
    assert.equal(parseRetryAfterHeader('30'), 30);
    assert.ok(computeBackoffDelayMs(3, { random: () => 0.5 }) === 20_000);
  } finally {
    rawDb.close();
  }
});

test('sync worker never uploads samples belonging to a different driver or trip', async () => {
  const { store, rawDb } = makeRealSqliteStore();
  try {
    await seedActiveMeta(store, {
      tripId: 'trip-1',
      driverId: 'drv-1',
      orgId: 'org-1',
    });
    await store.enqueueSample({
      organizationId: 'org-1',
      driverId: 'drv-1',
      tripId: 'trip-1',
      clientSessionKey: 'mob-stable-key-1',
      latitude: 9.01,
      longitude: 38.75,
      recordedAtMs: Date.parse('2026-12-20T12:00:00.000Z'),
    });

    let uploaded = 0;
    const worker = createTrackingSyncWorker({
      store,
      hasActiveSession: () => true,
      getSessionEpoch: () => 1,
      uploadBatch: async () => {
        uploaded += 1;
        return {
          httpStatus: 200,
          retryAfterSeconds: null,
          data: makeBatchResponse('trip-2', [
            { index: 0, status: 'accepted', locationId: '1' },
          ]),
        };
      },
    });

    // Different driver signed in -> skipped before upload
    const skipped = await worker.syncActiveTrip({
      expectedDriverId: 'drv-2',
      expectedOrganizationId: 'org-1',
    });
    assert.equal(skipped.status, 'skipped_ownership_mismatch');
    assert.equal(uploaded, 0);

    // Server returns different tripId -> expires old trip samples instead of acking blindly
    let endedTrip: string | null = null;
    const mismatchWorker = createTrackingSyncWorker({
      store,
      hasActiveSession: () => true,
      getSessionEpoch: () => 1,
      onTripEnded: (tripId) => {
        endedTrip = tripId;
      },
      uploadBatch: async () => ({
        httpStatus: 200,
        retryAfterSeconds: null,
        data: makeBatchResponse('trip-DIFFERENT', [
          { index: 0, status: 'accepted', locationId: '1' },
        ]),
      }),
    });
    const res = await mismatchWorker.syncActiveTrip();
    assert.equal(res.status, 'trip_ended');
    assert.equal(endedTrip, 'trip-1');
    assert.equal((await store.getQueueStatus('trip-1')).expiredTrip, 1);
  } finally {
    rawDb.close();
  }
});

// ============================================================
// 3. LIFECYCLE CONTROLLER
// ============================================================

test('controller handles trip start, pause/resume, completion, stable session key, and logout', async () => {
  const { store, rawDb } = makeRealSqliteStore();
  try {
    const loc = makeFakeLocationAdapter();
    const heartbeats: TrackingHeartbeatAction[] = [];
    let sessionActive = true;
    let activeTrip: ActiveTripTrackingContext | null = {
      tripId: 'trip-1',
      organizationId: 'org-1',
      driverId: 'drv-1',
      vehicleId: 'veh-1',
      routeLabel: 'HQ → Airport',
    };

    const syncWorker = createTrackingSyncWorker({
      store,
      hasActiveSession: () => sessionActive,
      getSessionEpoch: () => 1,
      uploadBatch: async () => ({
        httpStatus: 200,
        retryAfterSeconds: null,
        data: makeBatchResponse('trip-1', []),
      }),
    });

    const controller = createTrackingController({
      store,
      syncWorker,
      location: loc.adapter,
      hasActiveSession: () => sessionActive,
      getSessionEpoch: () => 1,
      sendHeartbeat: async ({ action }) => {
        heartbeats.push(action);
        return {
          sessionId: 'sess-1',
          tripId: 'trip-1',
          vehicleId: 'veh-1',
          status: action === 'PAUSE' ? 'PAUSED' : action === 'STOP' ? 'ENDED' : 'ACTIVE',
        };
      },
      fetchActiveTrip: async () => activeTrip,
    });

    // Trip start (wait for the fire-and-forget initial empty sync before enqueueing).
    await controller.startTrackingForTrip(activeTrip);
    await syncWorker.syncActiveTrip();
    const key1 = await store.getMeta('client_session_key');
    assert.ok(key1);
    assert.equal(loc.isBgRunning(), true);
    assert.equal(controller.getSnapshot().state, 'active');
    assert.deepEqual(heartbeats, ['HEARTBEAT']);

    // Queue a sample, then pause -> sample preserved & PAUSE heartbeat sent
    await store.enqueueSample({
      organizationId: 'org-1',
      driverId: 'drv-1',
      tripId: 'trip-1',
      clientSessionKey: key1,
      latitude: 9.01,
      longitude: 38.75,
      recordedAtMs: Date.parse('2026-12-20T12:00:00.000Z'),
    });
    await controller.pauseTracking();
    assert.equal(loc.isBgRunning(), false);
    assert.equal(controller.getSnapshot().state, 'paused');
    assert.equal((await store.getQueueStatus('trip-1')).pending, 1);
    assert.equal(heartbeats.at(-1), 'PAUSE');

    // Resume reuses the exact same stable client_session_key
    await controller.resumeTracking();
    assert.equal(loc.isBgRunning(), true);
    assert.equal(await store.getMeta('client_session_key'), key1);
    assert.equal(heartbeats.at(-1), 'HEARTBEAT');

    // Trip completion stops updates, sends STOP, expires remaining samples, keeps client_session_key
    activeTrip = null;
    await controller.handleTripCompleted('trip-1');
    assert.equal(loc.isBgRunning(), false);
    assert.equal(heartbeats.at(-1), 'STOP');
    assert.equal(await store.getMeta('active_trip_id'), null);
    assert.equal(await store.getMeta('client_session_key'), key1);
    assert.equal((await store.getQueueStatus('trip-1')).expiredTrip, 1);

    // Explicit logout stops tracking cleanly without deleting active queue rows
    activeTrip = {
      tripId: 'trip-2',
      organizationId: 'org-1',
      driverId: 'drv-1',
      routeLabel: 'Depot → Site B',
    };
    await controller.startTrackingForTrip(activeTrip);
    await syncWorker.syncActiveTrip();
    await store.enqueueSample({
      organizationId: 'org-1',
      driverId: 'drv-1',
      tripId: 'trip-2',
      clientSessionKey: key1,
      latitude: 9.05,
      longitude: 38.78,
      recordedAtMs: Date.parse('2026-12-20T13:00:00.000Z'),
    });
    await controller.handleLogout();
    assert.equal(loc.isBgRunning(), false);
    assert.equal(heartbeats.at(-1), 'STOP');
    assert.equal(await store.getMeta('active_trip_id'), null);
    assert.equal((await store.getQueueStatus('trip-2')).pending, 1);

    // Account switch (Driver 2 logs in) must NOT upload Driver 1's queued sample
    sessionActive = true;
    activeTrip = {
      tripId: 'trip-drv-2',
      organizationId: 'org-1',
      driverId: 'drv-2',
      routeLabel: 'HQ → Site C',
    };
    await controller.reconcileWithBackend({
      driverId: 'drv-2',
      organizationId: 'org-1',
    });
    assert.equal(await store.getMeta('active_driver_id'), 'drv-2');
    assert.equal(await store.getMeta('active_trip_id'), 'trip-drv-2');
    assert.equal((await store.getQueueStatus('trip-2')).pending, 1);
  } finally {
    await new Promise((r) => setImmediate(r));
    rawDb.close();
  }
});

test('controller falls back to foreground-only when background permission denied, and sends PERMISSION_DENIED when foreground denied', async () => {
  const { store, rawDb } = makeRealSqliteStore();
  try {
    // Foreground granted, background denied -> foreground_only (never claims background active)
    const fgOnlyLoc = makeFakeLocationAdapter({
      foregroundGranted: true,
      backgroundGranted: false,
      canAskAgainBackground: false,
    });
    const heartbeats: TrackingHeartbeatAction[] = [];
    const fgController = createTrackingController({
      store,
      syncWorker: createTrackingSyncWorker({
        store,
        hasActiveSession: () => true,
        getSessionEpoch: () => 1,
        uploadBatch: async () => ({
          httpStatus: 200,
          retryAfterSeconds: null,
          data: makeBatchResponse('trip-1', []),
        }),
      }),
      location: fgOnlyLoc.adapter,
      hasActiveSession: () => true,
      getSessionEpoch: () => 1,
      sendHeartbeat: async ({ action }) => {
        heartbeats.push(action);
        return { tripId: 'trip-1', vehicleId: 'veh-1', status: 'ACTIVE' };
      },
      fetchActiveTrip: async () => null,
    });

    await fgController.startTrackingForTrip({
      tripId: 'trip-1',
      organizationId: 'org-1',
      driverId: 'drv-1',
    });
    assert.equal(fgOnlyLoc.isBgRunning(), false);
    assert.equal(fgOnlyLoc.isFgRunning(), true);
    assert.equal(fgController.getSnapshot().state, 'foreground_only');
    assert.equal(fgController.getSnapshot().backgroundGranted, false);

    // Foreground denied -> permission_required + PERMISSION_DENIED heartbeat
    const deniedLoc = makeFakeLocationAdapter({
      foregroundGranted: false,
      backgroundGranted: false,
      canAskAgainForeground: false,
    });
    const deniedHeartbeats: TrackingHeartbeatAction[] = [];
    const deniedController = createTrackingController({
      store,
      syncWorker: createTrackingSyncWorker({
        store,
        hasActiveSession: () => true,
        getSessionEpoch: () => 1,
        uploadBatch: async () => ({
          httpStatus: 200,
          retryAfterSeconds: null,
          data: makeBatchResponse('trip-1', []),
        }),
      }),
      location: deniedLoc.adapter,
      hasActiveSession: () => true,
      getSessionEpoch: () => 1,
      sendHeartbeat: async ({ action }) => {
        deniedHeartbeats.push(action);
        return { tripId: 'trip-1', vehicleId: 'veh-1', status: 'PAUSED' };
      },
      fetchActiveTrip: async () => null,
    });

    await deniedController.startTrackingForTrip({
      tripId: 'trip-1',
      organizationId: 'org-1',
      driverId: 'drv-1',
    });
    assert.equal(deniedLoc.isBgRunning(), false);
    assert.equal(deniedLoc.isFgRunning(), false);
    assert.equal(deniedController.getSnapshot().state, 'permission_required');
    assert.deepEqual(deniedHeartbeats, ['PERMISSION_DENIED']);
  } finally {
    await new Promise((r) => setImmediate(r));
    rawDb.close();
  }
});

test('reconcile recovers in_flight rows and expires stale trip when server reports no active trip', async () => {
  const { store, rawDb } = makeRealSqliteStore();
  try {
    await seedActiveMeta(store, {
      tripId: 'trip-old',
      driverId: 'drv-1',
      orgId: 'org-1',
    });
    await store.enqueueSample({
      organizationId: 'org-1',
      driverId: 'drv-1',
      tripId: 'trip-old',
      clientSessionKey: 'mob-stable-key-1',
      latitude: 9.01,
      longitude: 38.75,
      recordedAtMs: Date.parse('2026-12-20T12:00:00.000Z'),
    });
    await store.claimBatch('trip-old', 10);
    assert.equal((await store.getQueueStatus('trip-old')).inFlight, 1);

    const loc = makeFakeLocationAdapter();
    const controller = createTrackingController({
      store,
      syncWorker: createTrackingSyncWorker({
        store,
        hasActiveSession: () => true,
        getSessionEpoch: () => 1,
        uploadBatch: async () => ({
          httpStatus: 200,
          retryAfterSeconds: null,
          data: makeBatchResponse('trip-old', []),
        }),
      }),
      location: loc.adapter,
      hasActiveSession: () => true,
      getSessionEpoch: () => 1,
      sendHeartbeat: async () => ({
        tripId: 'trip-old',
        vehicleId: 'veh-1',
        status: 'ACTIVE',
      }),
      fetchActiveTrip: async () => null, // completed while app was offline!
    });

    await controller.reconcileWithBackend({
      driverId: 'drv-1',
      organizationId: 'org-1',
    });
    assert.equal(loc.isBgRunning(), false);
    assert.equal(await store.getMeta('active_trip_id'), null);
    assert.equal((await store.getQueueStatus('trip-old')).inFlight, 0);
    assert.equal((await store.getQueueStatus('trip-old')).expiredTrip, 1);
  } finally {
    await new Promise((r) => setImmediate(r));
    rawDb.close();
  }
});

test('stale async start callback does not restart tracking after logout mid-permission', async () => {
  const { store, rawDb } = makeRealSqliteStore();
  try {
    let sessionActive = true;
    const base = makeFakeLocationAdapter();
    let releasePerm!: () => void;
    const adapter: TrackingLocationAdapter = {
      ...base.adapter,
      getPermissionSnapshot: async () => ({
        servicesEnabled: true,
        foregroundGranted: false,
        backgroundGranted: false,
        canAskAgainForeground: true,
        canAskAgainBackground: true,
      }),
      requestForegroundPermissions: async () => {
        await new Promise<void>((resolve) => {
          releasePerm = resolve;
        });
        return { granted: true, canAskAgain: true };
      },
    };

    const controller = createTrackingController({
      store,
      syncWorker: createTrackingSyncWorker({
        store,
        hasActiveSession: () => sessionActive,
        getSessionEpoch: () => 1,
        uploadBatch: async () => ({
          httpStatus: 200,
          retryAfterSeconds: null,
          data: makeBatchResponse('trip-1', []),
        }),
      }),
      location: adapter,
      hasActiveSession: () => sessionActive,
      getSessionEpoch: () => 1,
      sendHeartbeat: async () => ({
        tripId: 'trip-1',
        vehicleId: 'veh-1',
        status: 'ACTIVE',
      }),
      fetchActiveTrip: async () => null,
    });

    const startPromise = controller.startTrackingForTrip({
      tripId: 'trip-1',
      organizationId: 'org-1',
      driverId: 'drv-1',
    });

    // Wait until permission prompt is active, then simulate session loss before resolving.
    await new Promise((r) => setImmediate(r));
    sessionActive = false;
    releasePerm();
    await startPromise;

    assert.equal(base.isBgRunning(), false);
    assert.equal(base.isFgRunning(), false);
  } finally {
    await new Promise((r) => setImmediate(r));
    rawDb.close();
  }
});

test('stale Trip A end/completion callback does not stop Trip B or send STOP heartbeat', async () => {
  const { store, rawDb } = makeRealSqliteStore();
  try {
    const loc = makeFakeLocationAdapter();
    const heartbeats: TrackingHeartbeatAction[] = [];

    await store.enqueueSample({
      organizationId: 'org-1',
      driverId: 'drv-1',
      tripId: 'trip-A',
      clientSessionKey: 'mob-key-1',
      latitude: 9.01,
      longitude: 38.75,
      recordedAtMs: Date.parse('2026-12-20T14:00:00.000Z'),
    });

    const controller = createTrackingController({
      store,
      syncWorker: createTrackingSyncWorker({
        store,
        hasActiveSession: () => true,
        getSessionEpoch: () => 1,
        uploadBatch: async () => ({
          httpStatus: 200,
          retryAfterSeconds: null,
          data: makeBatchResponse('trip-B', []),
        }),
      }),
      location: loc.adapter,
      hasActiveSession: () => true,
      getSessionEpoch: () => 1,
      sendHeartbeat: async (p) => {
        heartbeats.push(p.action);
        return { tripId: 'trip-B', vehicleId: 'veh-1', status: 'ACTIVE' };
      },
      fetchActiveTrip: async () => null,
    });

    await controller.startTrackingForTrip({
      tripId: 'trip-B',
      organizationId: 'org-1',
      driverId: 'drv-1',
    });
    assert.equal(loc.isBgRunning(), true);
    heartbeats.length = 0;

    await controller.handleTripEndedRemotely('trip-A', 'Old trip ended');
    await controller.handleTripCompleted('trip-A');

    assert.equal(loc.isBgRunning(), true);
    assert.deepEqual(heartbeats, []);
    assert.equal(await store.getMeta('active_trip_id'), 'trip-B');
    assert.equal((await store.getQueueStatus('trip-A')).expiredTrip, 1);
  } finally {
    await new Promise((r) => setImmediate(r));
    rawDb.close();
  }
});

test('stale Trip A upload failure and 409 do not pollute Trip B metadata or trigger onTripEnded', async () => {
  const { store, rawDb } = makeRealSqliteStore();
  try {
    await seedActiveMeta(store, { tripId: 'trip-A', driverId: 'drv-1', orgId: 'org-1' });
    await store.enqueueSample({
      organizationId: 'org-1',
      driverId: 'drv-1',
      tripId: 'trip-A',
      clientSessionKey: 'mob-stable-key-1',
      latitude: 9.01,
      longitude: 38.75,
      recordedAtMs: Date.parse('2026-12-20T14:10:00.000Z'),
    });

    let fakeNow = Date.parse('2026-12-20T14:10:00.000Z');
    let rejectUpload!: (err: Error) => void;
    let tripEndedCalls = 0;
    const worker = createTrackingSyncWorker({
      store,
      now: () => fakeNow,
      hasActiveSession: () => true,
      getSessionEpoch: () => 1,
      uploadBatch: () =>
        new Promise((_, reject) => {
          rejectUpload = reject;
        }),
      onTripEnded: () => {
        tripEndedCalls += 1;
      },
    });

    const p1 = worker.syncActiveTrip();
    await new Promise((r) => setImmediate(r));

    // Switch to Trip B and expire Trip A before the stale failure returns.
    await store.markTripSamplesExpired('trip-A', 'Trip A completed');
    await store.setMeta('active_trip_id', 'trip-B');
    await store.setMeta('consecutive_failures', '0');
    await store.setMeta('next_retry_at_ms', '0');
    await store.setMeta('rate_limited_until_ms', '0');
    await store.setMeta('last_error', '');

    rejectUpload(new ApiError('Rate limited', 429, 'RATE_LIMITED', { retryAfterSeconds: 120 }));
    const res1 = await p1;

    assert.equal(res1.status, 'skipped_ownership_mismatch');
    assert.equal(res1.released, 0); // already expired_trip, never released back to pending
    assert.equal(await store.getMeta('consecutive_failures'), '0');
    assert.equal(await store.getMeta('next_retry_at_ms'), '0');
    assert.equal(await store.getMeta('rate_limited_until_ms'), '0');
    assert.equal(await store.getMeta('last_error'), '');
    assert.equal((await store.getQueueStatus('trip-A')).expiredTrip, 1);

    // Repeat for stale 409 response after Trip B started.
    fakeNow += 10_000;
    await store.setMeta('active_trip_id', 'trip-A');
    await store.enqueueSample({
      organizationId: 'org-1',
      driverId: 'drv-1',
      tripId: 'trip-A',
      clientSessionKey: 'mob-stable-key-1',
      latitude: 9.02,
      longitude: 38.76,
      recordedAtMs: Date.parse('2026-12-20T14:11:00.000Z'),
    });
    const p2 = worker.syncActiveTrip();
    await new Promise((r) => setImmediate(r));
    await store.setMeta('active_trip_id', 'trip-B');
    rejectUpload(new ApiError('Trip ended', 409, 'CONFLICT'));
    const res2 = await p2;

    assert.equal(res2.status, 'skipped_ownership_mismatch');
    assert.equal(tripEndedCalls, 0);
    assert.equal(await store.getMeta('active_trip_id'), 'trip-B');
    assert.equal((await store.getQueueStatus('trip-A')).expiredTrip, 2);
  } finally {
    rawDb.close();
  }
});

test('Driver 1 upload failing after logout and Driver 2 login does not pollute Driver 2 metadata', async () => {
  const { store, rawDb } = makeRealSqliteStore();
  try {
    await seedActiveMeta(store, { tripId: 'trip-d1', driverId: 'drv-1', orgId: 'org-1' });
    await store.enqueueSample({
      organizationId: 'org-1',
      driverId: 'drv-1',
      tripId: 'trip-d1',
      clientSessionKey: 'mob-stable-key-1',
      latitude: 9.01,
      longitude: 38.75,
      recordedAtMs: Date.parse('2026-12-20T14:20:00.000Z'),
    });

    let rejectUpload!: (err: Error) => void;
    let authInvalidatedCalls = 0;
    const worker = createTrackingSyncWorker({
      store,
      hasActiveSession: () => true,
      getSessionEpoch: () => 2,
      uploadBatch: () =>
        new Promise((_, reject) => {
          rejectUpload = reject;
        }),
      onAuthInvalidated: () => {
        authInvalidatedCalls += 1;
      },
    });

    const p = worker.syncActiveTrip();
    await new Promise((r) => setImmediate(r));

    // Simulate Driver 1 logout followed by Driver 2 login on another trip.
    await store.setMeta('active_trip_id', 'trip-d2');
    await store.setMeta('active_driver_id', 'drv-2');
    await store.setMeta('consecutive_failures', '0');
    await store.setMeta('next_retry_at_ms', '0');
    await store.setMeta('last_error', '');

    rejectUpload(new Error('Network dropped'));
    const res = await p;

    assert.equal(res.status, 'skipped_ownership_mismatch');
    assert.equal(res.released, 1);
    assert.equal(authInvalidatedCalls, 0);
    assert.equal(await store.getMeta('active_driver_id'), 'drv-2');
    assert.equal(await store.getMeta('consecutive_failures'), '0');
    assert.equal(await store.getMeta('next_retry_at_ms'), '0');
    assert.equal(await store.getMeta('last_error'), '');
    assert.equal((await store.getQueueStatus('trip-d1')).pending, 1);
  } finally {
    rawDb.close();
  }
});

test('timeout after server acceptance retries same externalEventId and clears via deduplicated', async () => {
  const { store, rawDb } = makeRealSqliteStore();
  try {
    await seedActiveMeta(store);
    const enq = await store.enqueueSample({
      organizationId: 'org-1',
      driverId: 'drv-1',
      tripId: 'trip-1',
      clientSessionKey: 'mob-stable-key-1',
      latitude: 9.01,
      longitude: 38.75,
      recordedAtMs: Date.parse('2026-12-20T14:25:00.000Z'),
    });
    assert.equal(enq.status, 'enqueued');

    const seenIds: string[] = [];
    let attempt = 0;
    let fakeNow = Date.parse('2026-12-20T14:26:00.000Z');
    const worker = createTrackingSyncWorker({
      store,
      now: () => fakeNow,
      hasActiveSession: () => true,
      getSessionEpoch: () => 1,
      uploadBatch: async (payload) => {
        attempt += 1;
        seenIds.push(payload.pings[0].externalEventId);
        if (attempt === 1) {
          throw new Error('Request timed out after server accepted');
        }
        return {
          httpStatus: 200,
          retryAfterSeconds: null,
          data: makeBatchResponse('trip-1', [
            { index: 0, status: 'deduplicated', locationId: 'loc-1' },
          ]),
        };
      },
    });

    const first = await worker.syncActiveTrip();
    assert.equal(first.status, 'error');
    assert.equal(first.released, 1);
    assert.equal((await store.getQueueStatus('trip-1')).pending, 1);

    fakeNow += 60_000;
    const second = await worker.syncActiveTrip();
    assert.equal(second.status, 'synced');
    assert.equal(second.deduplicated, 1);
    assert.equal(seenIds[0], seenIds[1]);
    assert.equal((await store.getQueueStatus('trip-1')).total, 0);
  } finally {
    rawDb.close();
  }
});

test('force: true respects HTTP 429 Retry-After window but overrides ordinary backoff', async () => {
  const { store, rawDb } = makeRealSqliteStore();
  try {
    await seedActiveMeta(store);
    await store.enqueueSample({
      organizationId: 'org-1',
      driverId: 'drv-1',
      tripId: 'trip-1',
      clientSessionKey: 'mob-stable-key-1',
      latitude: 9.01,
      longitude: 38.75,
      recordedAtMs: Date.parse('2026-12-20T14:30:00.000Z'),
    });

    let calls = 0;
    let fakeNow = Date.parse('2026-12-20T14:31:00.000Z');
    let nextError: Error | null = new ApiError(
      'Too many requests',
      429,
      'RATE_LIMITED',
      { retryAfterSeconds: 60 },
    );

    const worker = createTrackingSyncWorker({
      store,
      now: () => fakeNow,
      random: () => 0,
      hasActiveSession: () => true,
      getSessionEpoch: () => 1,
      uploadBatch: async () => {
        calls += 1;
        if (nextError) throw nextError;
        return {
          httpStatus: 200,
          retryAfterSeconds: null,
          data: makeBatchResponse('trip-1', [{ index: 0, status: 'accepted' }]),
        };
      },
    });

    const rateLimited = await worker.syncActiveTrip();
    assert.equal(rateLimited.status, 'rate_limited');
    assert.equal(calls, 1);

    // Manual Sync Now (`force: true`) MUST still be blocked during active 429 window.
    fakeNow += 5_000;
    const blocked = await worker.syncActiveTrip({ force: true });
    assert.equal(blocked.status, 'rate_limited');
    assert.equal(calls, 1);

    // Once 429 expires, trigger an ordinary 500 error (ordinary backoff only).
    fakeNow += 65_000;
    nextError = new ApiError('Server error', 500, 'INTERNAL');
    const serverErr = await worker.syncActiveTrip({ force: true });
    assert.equal(serverErr.status, 'error');
    assert.equal(calls, 2);

    // Ordinary backoff blocks automatic sync, but `force: true` overrides it.
    fakeNow += 2_000;
    const autoBlocked = await worker.syncActiveTrip();
    assert.equal(autoBlocked.status, 'backoff');
    assert.equal(calls, 2);

    nextError = null;
    const manualRetry = await worker.syncActiveTrip({ force: true });
    assert.equal(manualRetry.status, 'synced');
    assert.equal(calls, 3);
    assert.equal(await store.getMeta('rate_limited_until_ms'), '0');
  } finally {
    rawDb.close();
  }
});

test('duplicate index, malformed results, invalid status, and missing index release safely without deleting', async () => {
  const { store, rawDb } = makeRealSqliteStore();
  try {
    await seedActiveMeta(store);
    const baseMs = Date.parse('2026-12-20T14:40:00.000Z');
    for (let i = 0; i < 4; i++) {
      await store.enqueueSample({
        organizationId: 'org-1',
        driverId: 'drv-1',
        tripId: 'trip-1',
        clientSessionKey: 'mob-stable-key-1',
        latitude: 9.01 + i * 0.001,
        longitude: 38.75,
        recordedAtMs: baseMs + i * 1000,
      });
    }

    let fakeNow = baseMs + 10_000;
    let mode: 'mixed' | 'non_array' = 'mixed';
    const worker = createTrackingSyncWorker({
      store,
      now: () => fakeNow,
      hasActiveSession: () => true,
      getSessionEpoch: () => 1,
      uploadBatch: async () => ({
        httpStatus: 200,
        retryAfterSeconds: null,
        data:
          mode === 'non_array'
            ? ({
                ...makeBatchResponse('trip-1', []),
                results: null as unknown as TrackingLocationsBatchResponse['results'],
              } as TrackingLocationsBatchResponse)
            : makeBatchResponse('trip-1', [
                // index 0: duplicate (one accepted, one rejected) -> AMBIGUOUS -> release!
                { index: 0, status: 'accepted' },
                { index: 0, status: 'rejected', reason: 'conflict' },
                // index 1: invalid status -> release!
                { index: 1, status: 'unknown' as 'accepted' },
                // index 2: missing -> release!
                // index 3: unambiguous accepted -> delete!
                { index: 3, status: 'accepted' },
                // out-of-range / non-integer ignored
                { index: 99, status: 'accepted' },
                { index: 1.5, status: 'accepted' },
              ]),
      }),
    });

    const partial = await worker.syncActiveTrip();
    assert.equal(partial.status, 'partial');
    assert.equal(partial.accepted, 1);
    assert.equal(partial.released, 3);
    assert.equal((await store.getQueueStatus('trip-1')).pending, 3);

    mode = 'non_array';
    fakeNow += 10_000;
    const malformed = await worker.syncActiveTrip();
    assert.equal(malformed.status, 'unconfirmed_batch');
    assert.equal(malformed.released, 3);
    assert.equal((await store.getQueueStatus('trip-1')).pending, 3);
  } finally {
    rawDb.close();
  }
});

test('headless cleanup stops native updates on 409/401 without controller and skips unrelated active trip', async () => {
  const { store, rawDb } = makeRealSqliteStore();
  try {
    let stopCalls = 0;
    const handlers = createHeadlessSyncCleanupHandlers({
      store,
      stopLocationUpdates: async () => {
        stopCalls += 1;
      },
    });

    await seedActiveMeta(store, { tripId: 'trip-B', driverId: 'drv-1', orgId: 'org-1' });
    // Stale 409 for trip-A must NOT stop trip-B.
    await handlers.onTripEnded('trip-A', 'Old trip ended');
    assert.equal(stopCalls, 0);
    assert.equal(await store.getMeta('active_trip_id'), 'trip-B');

    // Matching 409 for trip-B stops native updates without clearing metadata so launch reconciles.
    await handlers.onTripEnded('trip-B', 'Trip ended on server');
    assert.equal(stopCalls, 1);
    assert.equal(await store.getMeta('active_trip_id'), 'trip-B');
    assert.equal(await store.getMeta('last_error'), 'Trip ended on server');

    // Unrecoverable 401 also stops native updates immediately.
    await handlers.onAuthInvalidated('Session revoked');
    assert.equal(stopCalls, 2);
    assert.equal(await store.getMeta('last_error'), 'Session revoked');

    // Next app launch reconciles and clears persisted session meta cleanly.
    const loc = makeFakeLocationAdapter();
    const controller = createTrackingController({
      store,
      syncWorker: createTrackingSyncWorker({
        store,
        hasActiveSession: () => true,
        getSessionEpoch: () => 2,
        uploadBatch: async () => ({
          httpStatus: 200,
          retryAfterSeconds: null,
          data: makeBatchResponse('trip-B', []),
        }),
      }),
      location: loc.adapter,
      hasActiveSession: () => true,
      getSessionEpoch: () => 2,
      sendHeartbeat: async () => ({ tripId: 'trip-B', vehicleId: 'veh-1', status: 'ACTIVE' }),
      fetchActiveTrip: async () => null,
    });
    await controller.reconcileWithBackend({ driverId: 'drv-1', organizationId: 'org-1' });
    assert.equal(await store.getMeta('active_trip_id'), null);
  } finally {
    await new Promise((r) => setImmediate(r));
    rawDb.close();
  }
});

test('processBackgroundLocationsPayload invokes onSamplesStored only once per batch', async () => {
  const { store, rawDb } = makeRealSqliteStore();
  try {
    await seedActiveMeta(store);
    let storedCallbacks = 0;
    const res = await processBackgroundLocationsPayload(
      {
        locations: [
          {
            coords: {
              latitude: 9.01,
              longitude: 38.75,
              speed: 10,
              heading: 90,
              altitude: 2300,
              accuracy: 5,
            },
            timestamp: Date.parse('2026-12-20T14:50:00.000Z'),
          },
        ],
      },
      {
        store,
        hasAuthTokens: async () => true,
        stopLocationUpdates: async () => undefined,
        triggerSync: async () => undefined,
        onSamplesStored: () => {
          storedCallbacks += 1;
        },
      },
    );

    assert.equal(res.status, 'processed');
    assert.equal(res.enqueued, 1);
    assert.equal(storedCallbacks, 1);
  } finally {
    rawDb.close();
  }
});

test('foreground-only tracking stops watcher on handleAppBackgrounded so UI does not claim active', async () => {
  const { store, rawDb } = makeRealSqliteStore();
  try {
    let appState: 'active' | 'background' = 'active';
    const loc = makeFakeLocationAdapter({
      servicesEnabled: true,
      foregroundGranted: true,
      backgroundGranted: false,
      canAskAgainForeground: true,
      canAskAgainBackground: false,
    });
    const controller = createTrackingController({
      store,
      syncWorker: createTrackingSyncWorker({
        store,
        hasActiveSession: () => true,
        getSessionEpoch: () => 1,
        uploadBatch: async () => ({
          httpStatus: 200,
          retryAfterSeconds: null,
          data: makeBatchResponse('trip-fg', []),
        }),
      }),
      location: loc.adapter,
      hasActiveSession: () => true,
      getSessionEpoch: () => 1,
      getAppState: () => appState,
      sendHeartbeat: async () => ({ tripId: 'trip-fg', vehicleId: 'veh-1', status: 'ACTIVE' }),
      fetchActiveTrip: async () => null,
    });

    await controller.startTrackingForTrip({
      tripId: 'trip-fg',
      organizationId: 'org-1',
      driverId: 'drv-1',
    });
    assert.equal(controller.getSnapshot().state, 'foreground_only');
    assert.equal(loc.isFgRunning(), true);

    appState = 'background';
    await controller.handleAppBackgrounded();
    assert.equal(loc.isFgRunning(), false);
    assert.equal(controller.getSnapshot().state, 'stopped');
  } finally {
    await new Promise((r) => setImmediate(r));
    rawDb.close();
  }
});

test('delayed handleAppBackgrounded from permission settings does not kill foreground watcher on offline return', async () => {
  const { store, rawDb } = makeRealSqliteStore();
  try {
    let appState: 'active' | 'background' = 'active';
    let releaseBgPerm!: () => void;
    const base = makeFakeLocationAdapter({
      servicesEnabled: true,
      foregroundGranted: true,
      backgroundGranted: false,
      canAskAgainForeground: true,
      canAskAgainBackground: true,
    });
    const adapter: TrackingLocationAdapter = {
      ...base.adapter,
      requestBackgroundPermissions: async () => {
        appState = 'background'; // OS opens Settings
        await new Promise<void>((resolve) => {
          releaseBgPerm = resolve;
        });
        return { granted: false, canAskAgain: true };
      },
    };

    const controller = createTrackingController({
      store,
      syncWorker: createTrackingSyncWorker({
        store,
        hasActiveSession: () => true,
        getSessionEpoch: () => 1,
        uploadBatch: async () => ({
          httpStatus: 200,
          retryAfterSeconds: null,
          data: makeBatchResponse('trip-perm', []),
        }),
      }),
      location: adapter,
      hasActiveSession: () => true,
      getSessionEpoch: () => 1,
      getAppState: () => appState,
      sendHeartbeat: async () => ({ tripId: 'trip-perm', vehicleId: 'veh-1', status: 'ACTIVE' }),
      fetchActiveTrip: async () => {
        throw new Error('Offline after returning from Settings');
      },
    });

    const startPromise = controller.startTrackingForTrip({
      tripId: 'trip-perm',
      organizationId: 'org-1',
      driverId: 'drv-1',
    });
    await new Promise((r) => setImmediate(r));

    // User returns to foreground while background event gets queued behind start.
    const bgPromise = controller.handleAppBackgrounded();
    appState = 'active';
    const reconcilePromise = controller.reconcileWithBackend({
      driverId: 'drv-1',
      organizationId: 'org-1',
    });

    releaseBgPerm();
    await Promise.all([startPromise, bgPromise, reconcilePromise]);

    assert.equal(base.isFgRunning(), true, 'Foreground watcher must remain active after returning to app');
    assert.equal(controller.getSnapshot().state, 'foreground_only');
  } finally {
    await new Promise((r) => setImmediate(r));
    rawDb.close();
  }
});

test('empty, non-array, all-duplicate, and invalid-status 200 responses apply backoff without clearing 429 deadline', async () => {
  const { store, rawDb } = makeRealSqliteStore();
  try {
    await seedActiveMeta(store);
    const baseMs = Date.parse('2026-12-20T15:00:00.000Z');
    await store.enqueueSample({
      organizationId: 'org-1',
      driverId: 'drv-1',
      tripId: 'trip-1',
      clientSessionKey: 'mob-stable-key-1',
      latitude: 9.01,
      longitude: 38.75,
      recordedAtMs: baseMs,
    });
    await store.enqueueSample({
      organizationId: 'org-1',
      driverId: 'drv-1',
      tripId: 'trip-1',
      clientSessionKey: 'mob-stable-key-1',
      latitude: 9.02,
      longitude: 38.76,
      recordedAtMs: baseMs + 1000,
    });

    let fakeNow = baseMs + 5_000;
    const cases: Array<TrackingLocationsBatchResponse['results']> = [
      [],
      null as unknown as TrackingLocationsBatchResponse['results'],
      [
        { index: 0, status: 'accepted' },
        { index: 0, status: 'rejected', reason: 'dup' },
        { index: 1, status: 'accepted' },
        { index: 1, status: 'accepted' },
      ],
      [
        { index: 0, status: 'bad_status' as 'accepted' },
        { index: 1, status: 'another_bad' as 'accepted' },
      ],
    ];
    let caseIdx = 0;

    // Seed an already-expired rate limit (0 in past) or future rate limit in separate check:
    const worker = createTrackingSyncWorker({
      store,
      now: () => fakeNow,
      random: () => 0,
      hasActiveSession: () => true,
      getSessionEpoch: () => 1,
      uploadBatch: async () => ({
        httpStatus: 200,
        retryAfterSeconds: null,
        data: {
          ...makeBatchResponse('trip-1', []),
          results: cases[caseIdx++],
        } as TrackingLocationsBatchResponse,
      }),
    });

    for (let i = 0; i < cases.length; i++) {
      const outcome = await worker.syncActiveTrip({ force: true });
      assert.equal(outcome.status, 'unconfirmed_batch');
      assert.equal(outcome.released, 2);
      assert.equal(outcome.accepted, 0);
      assert.equal(Number(await store.getMeta('consecutive_failures')), i + 1);
      assert.ok(Number(await store.getMeta('next_retry_at_ms')) > fakeNow);
      assert.equal((await store.getQueueStatus('trip-1')).pending, 2);
      fakeNow += 60_000;
    }
  } finally {
    rawDb.close();
  }
});

test('driver-scoped 429 deadline persists from Trip A to Trip B but clears for Driver 2 and expiry', async () => {
  const { store, rawDb } = makeRealSqliteStore();
  try {
    let fakeNow = Date.parse('2026-12-20T15:10:00.000Z');
    let calls = 0;
    let should429 = true;

    const worker = createTrackingSyncWorker({
      store,
      now: () => fakeNow,
      random: () => 0,
      hasActiveSession: () => true,
      getSessionEpoch: () => 1,
      uploadBatch: async () => {
        calls += 1;
        if (should429) {
          throw new ApiError('Rate limited', 429, 'RATE_LIMITED', {
            retryAfterSeconds: 60,
          });
        }
        return {
          httpStatus: 200,
          retryAfterSeconds: null,
          data: makeBatchResponse(
            (await store.getMeta('active_trip_id')) ?? 'trip-B',
            [{ index: 0, status: 'accepted' }],
          ),
        };
      },
    });

    const loc = makeFakeLocationAdapter();
    const controller = createTrackingController({
      store,
      syncWorker: worker,
      location: loc.adapter,
      hasActiveSession: () => true,
      getSessionEpoch: () => 1,
      now: () => fakeNow,
      sendHeartbeat: async () => ({ tripId: 'trip-A', vehicleId: 'veh-1', status: 'ACTIVE' }),
      fetchActiveTrip: async () => null,
    });

    await controller.startTrackingForTrip({
      tripId: 'trip-A',
      organizationId: 'org-1',
      driverId: 'drv-1',
    });
    await store.enqueueSample({
      organizationId: 'org-1',
      driverId: 'drv-1',
      tripId: 'trip-A',
      clientSessionKey: 'mob-key-1',
      latitude: 9.01,
      longitude: 38.75,
      recordedAtMs: fakeNow,
    });

    const rl = await worker.syncActiveTrip();
    assert.equal(rl.status, 'rate_limited');
    assert.equal(calls, 1);

    // Same driver completes Trip A and starts Trip B before Retry-After expires.
    fakeNow += 5_000;
    await controller.handleTripCompleted('trip-A');
    await controller.startTrackingForTrip({
      tripId: 'trip-B',
      organizationId: 'org-1',
      driverId: 'drv-1',
    });
    await store.enqueueSample({
      organizationId: 'org-1',
      driverId: 'drv-1',
      tripId: 'trip-B',
      clientSessionKey: 'mob-key-1',
      latitude: 9.02,
      longitude: 38.76,
      recordedAtMs: fakeNow,
    });

    // Trip B MUST still be blocked by drv-1's 429 window even on force: true.
    const blockedB = await worker.syncActiveTrip({ force: true });
    assert.equal(blockedB.status, 'rate_limited');
    assert.equal(calls, 1);

    // After Retry-After expires, Trip B syncs successfully.
    fakeNow += 65_000;
    should429 = false;
    const syncedB = await worker.syncActiveTrip();
    assert.equal(syncedB.status, 'synced');
    assert.equal(calls, 2);

    // Trigger 429 for drv-1 again, then switch to drv-2: drv-2 must NOT be blocked!
    fakeNow += 10_000;
    should429 = true;
    await store.enqueueSample({
      organizationId: 'org-1',
      driverId: 'drv-1',
      tripId: 'trip-B',
      clientSessionKey: 'mob-key-1',
      latitude: 9.03,
      longitude: 38.77,
      recordedAtMs: fakeNow,
    });
    const rlAgain = await worker.syncActiveTrip();
    assert.equal(rlAgain.status, 'rate_limited');

    await controller.handleLogout();
    await controller.startTrackingForTrip({
      tripId: 'trip-C',
      organizationId: 'org-1',
      driverId: 'drv-2',
    });
    await store.enqueueSample({
      organizationId: 'org-1',
      driverId: 'drv-2',
      tripId: 'trip-C',
      clientSessionKey: 'mob-key-1',
      latitude: 9.04,
      longitude: 38.78,
      recordedAtMs: fakeNow + 2_000,
    });
    should429 = false;
    fakeNow += 2_000;
    const drv2Sync = await worker.syncActiveTrip();
    assert.equal(drv2Sync.status, 'synced');
  } finally {
    await new Promise((r) => setImmediate(r));
    rawDb.close();
  }
});

test('success-path TOCTOU: Trip A completing during acknowledgeSamples never overwrites Trip B metadata', async () => {
  const { store, rawDb } = makeRealSqliteStore();
  try {
    await seedActiveMeta(store, { tripId: 'trip-A', driverId: 'drv-1', orgId: 'org-1' });
    await store.enqueueSample({
      organizationId: 'org-1',
      driverId: 'drv-1',
      tripId: 'trip-A',
      clientSessionKey: 'mob-stable-key-1',
      latitude: 9.01,
      longitude: 38.75,
      recordedAtMs: Date.parse('2026-12-20T15:20:00.000Z'),
    });

    let releaseAck!: () => void;
    let ackStarted!: () => void;
    const ackStartedPromise = new Promise<void>((r) => {
      ackStarted = r;
    });

    const hookedStore = {
      ...store,
      acknowledgeSamples: async (tripId: string, ids: readonly number[]) => {
        ackStarted();
        await new Promise<void>((resolve) => {
          releaseAck = resolve;
        });
        return store.acknowledgeSamples(tripId, ids);
      },
    };

    const worker = createTrackingSyncWorker({
      store: hookedStore,
      hasActiveSession: () => true,
      getSessionEpoch: () => 1,
      uploadBatch: async () => ({
        httpStatus: 200,
        retryAfterSeconds: null,
        data: {
          ...makeBatchResponse('trip-A', [{ index: 0, status: 'accepted' }]),
          sessionId: 'sess-OLD-TRIP-A',
        },
      }),
    });

    const syncPromise = worker.syncActiveTrip();
    await ackStartedPromise;

    // While acknowledgeSamples is paused, Trip A completes and Trip B starts.
    await store.markTripSamplesExpired('trip-A', 'Trip A completed mid-ack');
    await store.clearTrackingSessionMeta();
    await store.setMeta('active_trip_id', 'trip-B');
    await store.setMeta('active_driver_id', 'drv-1');
    await store.setMeta('active_organization_id', 'org-1');
    await store.setMeta('active_session_id', 'sess-TRIP-B');
    await store.setMeta('last_error', 'Trip B own error');
    await store.setMeta('consecutive_failures', '3');

    releaseAck();
    const res = await syncPromise;

    assert.equal(res.status, 'skipped_ownership_mismatch');
    assert.equal(await store.getMeta('active_session_id'), 'sess-TRIP-B');
    assert.equal(await store.getMeta('last_error'), 'Trip B own error');
    assert.equal(await store.getMeta('consecutive_failures'), '3');
    assert.equal(await store.getMeta('last_sync_at_ms'), null);
    assert.equal((await store.getQueueStatus('trip-A')).expiredTrip, 1);
  } finally {
    rawDb.close();
  }
});

test('reconcileWithBackend does not recover in_flight rows while sync is active and preserves last_error', async () => {
  const { store, rawDb } = makeRealSqliteStore();
  try {
    await seedActiveMeta(store, { tripId: 'trip-1', driverId: 'drv-1', orgId: 'org-1' });
    await store.setMeta('last_error', 'Existing sync warning');
    await store.enqueueSample({
      organizationId: 'org-1',
      driverId: 'drv-1',
      tripId: 'trip-1',
      clientSessionKey: 'mob-stable-key-1',
      latitude: 9.01,
      longitude: 38.75,
      recordedAtMs: Date.parse('2026-12-20T15:30:00.000Z'),
    });

    let resolveUpload!: () => void;
    const worker = createTrackingSyncWorker({
      store,
      hasActiveSession: () => true,
      getSessionEpoch: () => 1,
      uploadBatch: () =>
        new Promise((resolve) => {
          resolveUpload = () =>
            resolve({
              httpStatus: 200,
              retryAfterSeconds: null,
              data: makeBatchResponse('trip-1', [{ index: 0, status: 'accepted' }]),
            });
        }),
    });

    const loc = makeFakeLocationAdapter();
    const controller = createTrackingController({
      store,
      syncWorker: worker,
      location: loc.adapter,
      hasActiveSession: () => true,
      getSessionEpoch: () => 1,
      sendHeartbeat: async () => ({ tripId: 'trip-1', vehicleId: 'veh-1', status: 'ACTIVE' }),
      fetchActiveTrip: async () => ({
        tripId: 'trip-1',
        organizationId: 'org-1',
        driverId: 'drv-1',
      }),
    });

    const syncPromise = worker.syncActiveTrip();
    await new Promise((r) => setImmediate(r));
    assert.equal(worker.isSyncing(), true);
    assert.equal((await store.getQueueStatus('trip-1')).inFlight, 1);

    // Duplicate AppState = 'active' reconciles during active upload.
    await controller.reconcileWithBackend({ driverId: 'drv-1', organizationId: 'org-1' });
    await controller.reconcileWithBackend({ driverId: 'drv-1', organizationId: 'org-1' });

    // Row MUST stay in_flight and last_error MUST be preserved!
    assert.equal((await store.getQueueStatus('trip-1')).inFlight, 1);
    assert.equal((await store.getQueueStatus('trip-1')).pending, 0);
    assert.equal(await store.getMeta('last_error'), 'Existing sync warning');

    resolveUpload();
    await syncPromise;
    assert.equal((await store.getQueueStatus('trip-1')).total, 0);
  } finally {
    await new Promise((r) => setImmediate(r));
    rawDb.close();
  }
});

test('headless callback registry wiring handles 409/401 without controller and allows controller override', async () => {
  const { store, rawDb } = makeRealSqliteStore();
  try {
    const registry = createTrackingSyncCallbackRegistry();
    let headlessStops = 0;
    let controllerTripEnded = 0;
    let controllerAuth = 0;

    registry.setDefaults(
      createHeadlessSyncCleanupHandlers({
        store,
        stopLocationUpdates: async () => {
          headlessStops += 1;
        },
      }),
    );

    let sessionActive = true;
    let nextErr: Error | null = new ApiError('Trip ended', 409, 'CONFLICT');
    let fakeNow = Date.parse('2026-12-20T15:40:00.000Z');
    const worker = createTrackingSyncWorker({
      store,
      now: () => fakeNow,
      hasActiveSession: () => sessionActive,
      getSessionEpoch: () => 1,
      uploadBatch: async () => {
        if (nextErr) throw nextErr;
        return {
          httpStatus: 200,
          retryAfterSeconds: null,
          data: makeBatchResponse('trip-h', []),
        };
      },
      onTripEnded: (tripId, reason) => registry.onTripEnded(tripId, reason),
      onAuthInvalidated: (reason) => registry.onAuthInvalidated(reason),
      onSyncChanged: () => registry.onSyncChanged(),
    });

    await seedActiveMeta(store, { tripId: 'trip-h', driverId: 'drv-1', orgId: 'org-1' });
    await store.enqueueSample({
      organizationId: 'org-1',
      driverId: 'drv-1',
      tripId: 'trip-h',
      clientSessionKey: 'mob-stable-key-1',
      latitude: 9.01,
      longitude: 38.75,
      recordedAtMs: fakeNow,
    });

    // 1. No controller bound -> headless 409 stops native updates via registry default.
    const r409 = await worker.syncActiveTrip();
    assert.equal(r409.status, 'trip_ended');
    assert.equal(headlessStops, 1);

    // 2. No controller bound -> unrecoverable 401 stops native updates even if sessionActive flag wasn't cleared yet.
    fakeNow += 10_000;
    await store.enqueueSample({
      organizationId: 'org-1',
      driverId: 'drv-1',
      tripId: 'trip-h',
      clientSessionKey: 'mob-stable-key-1',
      latitude: 9.02,
      longitude: 38.76,
      recordedAtMs: fakeNow,
    });
    nextErr = new ApiError('Revoked', 401, 'SESSION_REVOKED');
    const r401 = await worker.syncActiveTrip();
    assert.equal(r401.status, 'auth_invalidated');
    assert.equal(headlessStops, 2);

    // 3. Controller mounts and binds callbacks -> overrides headless defaults.
    registry.bind({
      onTripEnded: () => {
        controllerTripEnded += 1;
      },
      onAuthInvalidated: () => {
        controllerAuth += 1;
      },
    });
    fakeNow += 10_000;
    await store.enqueueSample({
      organizationId: 'org-1',
      driverId: 'drv-1',
      tripId: 'trip-h',
      clientSessionKey: 'mob-stable-key-1',
      latitude: 9.03,
      longitude: 38.77,
      recordedAtMs: fakeNow,
    });
    nextErr = new ApiError('Trip ended again', 409, 'CONFLICT');
    await worker.syncActiveTrip();
    assert.equal(headlessStops, 2);
    assert.equal(controllerTripEnded, 1);

    fakeNow += 10_000;
    await store.enqueueSample({
      organizationId: 'org-1',
      driverId: 'drv-1',
      tripId: 'trip-h',
      clientSessionKey: 'mob-stable-key-1',
      latitude: 9.04,
      longitude: 38.78,
      recordedAtMs: fakeNow,
    });
    nextErr = new ApiError('Revoked again', 401, 'SESSION_REVOKED');
    await worker.syncActiveTrip();
    assert.equal(headlessStops, 2);
    assert.equal(controllerAuth, 1);
  } finally {
    rawDb.close();
  }
});

test('handleLogout stops tracking and clears meta immediately even if reconcile fetch is stuck', async () => {
  const { store, rawDb } = makeRealSqliteStore();
  try {
    await seedActiveMeta(store, { tripId: 'trip-stuck', driverId: 'drv-1', orgId: 'org-1' });
    const loc = makeFakeLocationAdapter();
    let releaseFetch!: () => void;

    const controller = createTrackingController({
      store,
      syncWorker: createTrackingSyncWorker({
        store,
        hasActiveSession: () => false,
        getSessionEpoch: () => 1,
        uploadBatch: async () => ({
          httpStatus: 200,
          retryAfterSeconds: null,
          data: makeBatchResponse('trip-stuck', []),
        }),
      }),
      location: loc.adapter,
      hasActiveSession: () => true,
      getSessionEpoch: () => 1,
      logoutHeartbeatTimeoutMs: 50,
      sendHeartbeat: () => new Promise(() => undefined), // hung network
      fetchActiveTrip: () =>
        new Promise((resolve) => {
          releaseFetch = () => resolve(null);
        }),
    });

    const reconcilePromise = controller.reconcileWithBackend({
      driverId: 'drv-1',
      organizationId: 'org-1',
    });
    await new Promise((r) => setImmediate(r));

    await controller.handleLogout();
    assert.equal(await store.getMeta('active_trip_id'), null);
    assert.equal(loc.isBgRunning(), false);

    releaseFetch();
    await reconcilePromise;
    assert.equal(await store.getMeta('active_trip_id'), null);
  } finally {
    await new Promise((r) => setImmediate(r));
    rawDb.close();
  }
});

test('syncActiveTrip queues one serialized follow-up for force request without concurrent uploads', async () => {
  const { store, rawDb } = makeRealSqliteStore();
  try {
    await seedActiveMeta(store);
    const baseMs = Date.parse('2026-12-20T15:50:00.000Z');
    await store.enqueueSample({
      organizationId: 'org-1',
      driverId: 'drv-1',
      tripId: 'trip-1',
      clientSessionKey: 'mob-stable-key-1',
      latitude: 9.01,
      longitude: 38.75,
      recordedAtMs: baseMs,
    });

    let activeUploads = 0;
    let maxConcurrent = 0;
    let callCount = 0;
    let fakeNow = baseMs + 2_000;
    let releaseFirst!: () => void;

    const worker = createTrackingSyncWorker({
      store,
      now: () => fakeNow,
      hasActiveSession: () => true,
      getSessionEpoch: () => 1,
      uploadBatch: async () => {
        callCount += 1;
        activeUploads += 1;
        maxConcurrent = Math.max(maxConcurrent, activeUploads);
        try {
          if (callCount === 1) {
            await new Promise<void>((r) => {
              releaseFirst = r;
            });
          }
          return {
            httpStatus: 200,
            retryAfterSeconds: null,
            data: makeBatchResponse('trip-1', [{ index: 0, status: 'accepted' }]),
          };
        } finally {
          activeUploads -= 1;
        }
      },
    });

    const p1 = worker.syncActiveTrip();
    await new Promise((r) => setImmediate(r));
    // Enqueue a second sample while upload 1 is running and request force sync.
    await store.enqueueSample({
      organizationId: 'org-1',
      driverId: 'drv-1',
      tripId: 'trip-1',
      clientSessionKey: 'mob-stable-key-1',
      latitude: 9.02,
      longitude: 38.76,
      recordedAtMs: baseMs + 1000,
    });
    const p2 = worker.syncActiveTrip({ force: true });

    fakeNow += 5_000;
    releaseFirst();
    await Promise.all([p1, p2]);

    assert.equal(maxConcurrent, 1);
    assert.equal(callCount, 2);
    assert.equal((await store.getQueueStatus('trip-1')).total, 0);
  } finally {
    rawDb.close();
  }
});

test('startTrackingForTrip aborts without resurrecting metadata if logout happens during ensureStableSessionKey', async () => {
  const { store, rawDb } = makeRealSqliteStore();
  try {
    let sessionActive = true;
    let releaseKeyRead!: () => void;
    let keyReadStarted!: () => void;
    const keyReadStartedPromise = new Promise<void>((r) => {
      keyReadStarted = r;
    });
    let pauseKeyRead = true;

    const hookedStore: TrackingQueueStore = {
      ...store,
      getMeta: async (key) => {
        if (key === 'client_session_key' && pauseKeyRead) {
          pauseKeyRead = false;
          keyReadStarted();
          await new Promise<void>((resolve) => {
            releaseKeyRead = resolve;
          });
        }
        return store.getMeta(key);
      },
    };

    const loc = makeFakeLocationAdapter();
    const controller = createTrackingController({
      store: hookedStore,
      syncWorker: createTrackingSyncWorker({
        store,
        hasActiveSession: () => sessionActive,
        getSessionEpoch: () => 1,
        uploadBatch: async () => ({
          httpStatus: 200,
          retryAfterSeconds: null,
          data: makeBatchResponse('trip-1', []),
        }),
      }),
      location: loc.adapter,
      hasActiveSession: () => sessionActive,
      getSessionEpoch: () => 1,
      sendHeartbeat: async () => ({
        tripId: 'trip-1',
        vehicleId: 'veh-1',
        status: 'ACTIVE',
      }),
      fetchActiveTrip: async () => null,
    });

    const startPromise = controller.startTrackingForTrip({
      tripId: 'trip-1',
      organizationId: 'org-1',
      driverId: 'drv-1',
    });
    await keyReadStartedPromise;

    sessionActive = false;
    await controller.handleLogout();
    releaseKeyRead();
    await startPromise;

    assert.equal(await store.getMeta('active_trip_id'), null);
    assert.equal(await store.getMeta('active_driver_id'), null);
    assert.equal(await store.getMeta('active_organization_id'), null);
    assert.equal(await store.getMeta('tracking_state'), null);
    assert.equal(loc.isBgRunning(), false);
    assert.equal(loc.isFgRunning(), false);
  } finally {
    await new Promise((r) => setImmediate(r));
    rawDb.close();
  }
});

test('late STOP heartbeat resolving after logout timeout does not write active_session_id', async () => {
  const { store, rawDb } = makeRealSqliteStore();
  try {
    await seedActiveMeta(store, {
      tripId: 'trip-stop',
      driverId: 'drv-1',
      orgId: 'org-1',
    });

    let resolveStop!: () => void;
    let stopCompleted = false;
    const loc = makeFakeLocationAdapter();

    const controller = createTrackingController({
      store,
      syncWorker: createTrackingSyncWorker({
        store,
        hasActiveSession: () => false,
        getSessionEpoch: () => 1,
        uploadBatch: async () => ({
          httpStatus: 200,
          retryAfterSeconds: null,
          data: makeBatchResponse('trip-stop', []),
        }),
      }),
      location: loc.adapter,
      hasActiveSession: () => true,
      getSessionEpoch: () => 1,
      logoutHeartbeatTimeoutMs: 40,
      sendHeartbeat: ({ action }) => {
        if (action === 'STOP') {
          return new Promise((resolve) => {
            resolveStop = () => {
              stopCompleted = true;
              resolve({
                sessionId: 'sess-LATE-STOP',
                tripId: 'trip-stop',
                vehicleId: 'veh-1',
                status: 'ENDED',
              });
            };
          });
        }
        return Promise.resolve({
          sessionId: 'sess-1',
          tripId: 'trip-stop',
          vehicleId: 'veh-1',
          status: 'ACTIVE',
        });
      },
      fetchActiveTrip: async () => null,
    });

    await controller.handleLogout();
    assert.equal(await store.getMeta('active_trip_id'), null);
    assert.equal(await store.getMeta('active_session_id'), null);

    // Backend STOP request completes after timeout.
    resolveStop();
    await new Promise((r) => setImmediate(r));
    await new Promise((r) => setImmediate(r));

    assert.equal(stopCompleted, true);
    assert.equal(await store.getMeta('active_session_id'), null);
    assert.equal(await store.getMeta('active_trip_id'), null);
  } finally {
    await new Promise((r) => setImmediate(r));
    rawDb.close();
  }
});

test('queued force follow-up for Driver 1 does not leak force: true into Driver 2 follow-up', async () => {
  const { store, rawDb } = makeRealSqliteStore();
  try {
    let fakeNow = Date.parse('2026-12-20T16:00:00.000Z');
    await seedActiveMeta(store, {
      tripId: 'trip-d1',
      driverId: 'drv-1',
      orgId: 'org-1',
    });
    await store.enqueueSample({
      organizationId: 'org-1',
      driverId: 'drv-1',
      tripId: 'trip-d1',
      clientSessionKey: 'mob-stable-key-1',
      latitude: 9.01,
      longitude: 38.75,
      recordedAtMs: fakeNow,
    });

    let uploadCalls = 0;
    let releaseFirst!: () => void;

    const worker = createTrackingSyncWorker({
      store,
      now: () => fakeNow,
      hasActiveSession: () => true,
      getSessionEpoch: () => 1,
      uploadBatch: async () => {
        uploadCalls += 1;
        if (uploadCalls === 1) {
          await new Promise<void>((r) => {
            releaseFirst = r;
          });
        }
        return {
          httpStatus: 200,
          retryAfterSeconds: null,
          data: makeBatchResponse(
            (await store.getMeta('active_trip_id')) ?? 'trip-d1',
            [{ index: 0, status: 'accepted' }],
          ),
        };
      },
    });

    // Driver 1 upload starts.
    const p1 = worker.syncActiveTrip({
      expectedDriverId: 'drv-1',
      expectedOrganizationId: 'org-1',
    });
    await new Promise((r) => setImmediate(r));

    // Driver 1 queues a forced follow-up.
    const pForceD1 = worker.syncActiveTrip({
      force: true,
      expectedDriverId: 'drv-1',
      expectedOrganizationId: 'org-1',
    });

    // Before Upload 1 completes, Driver 2 becomes active with an active ordinary backoff window.
    await store.setMeta('active_trip_id', 'trip-d2');
    await store.setMeta('active_driver_id', 'drv-2');
    await store.setMeta('active_organization_id', 'org-1');
    await store.setMeta('next_retry_at_ms', String(fakeNow + 60_000));
    await store.enqueueSample({
      organizationId: 'org-1',
      driverId: 'drv-2',
      tripId: 'trip-d2',
      clientSessionKey: 'mob-stable-key-1',
      latitude: 9.02,
      longitude: 38.76,
      recordedAtMs: fakeNow + 1000,
    });

    // Driver 2 queues a NON-forced follow-up.
    const pD2 = worker.syncActiveTrip({
      expectedDriverId: 'drv-2',
      expectedOrganizationId: 'org-1',
    });

    releaseFirst();
    const [, rForceD1, rD2] = await Promise.all([p1, pForceD1, pD2]);

    // Driver 2's follow-up must respect ordinary backoff (not inherit Driver 1's force: true).
    assert.equal(rForceD1.status, 'backoff');
    assert.equal(rD2.status, 'backoff');
    assert.equal(uploadCalls, 1);
    assert.equal((await store.getQueueStatus('trip-d2')).pending, 1);
  } finally {
    rawDb.close();
  }
});
