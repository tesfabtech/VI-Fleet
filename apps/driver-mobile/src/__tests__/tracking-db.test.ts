import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';

import {
  GPS_RAW_RETENTION_DAYS,
  MAX_EXTERNAL_EVENT_ID_LENGTH,
  TRACKING_DB_SCHEMA_VERSION,
  buildExternalEventId,
  createTrackingQueueStore,
  type SqlBindValue,
  type TrackingQueueStore,
  type TrackingSqlDriver,
} from '@/services/tracking-db';
import type { GpsSampleInput } from '@/types/tracking';

function createNodeSqliteDriver(): {
  driver: TrackingSqlDriver;
  rawDb: DatabaseSync;
} {
  const rawDb = new DatabaseSync(':memory:');

  const driver: TrackingSqlDriver = {
    execAsync: async (source: string) => {
      rawDb.exec(source);
    },
    runAsync: async (source: string, params: SqlBindValue[] = []) => {
      const stmt = rawDb.prepare(source);
      const res = stmt.run(...params);
      return {
        changes: Number(res.changes),
        lastInsertRowId: Number(res.lastInsertRowid),
      };
    },
    getFirstAsync: async <T>(source: string, params: SqlBindValue[] = []) => {
      const stmt = rawDb.prepare(source);
      const row = stmt.get(...params) as T | undefined;
      return row ?? null;
    },
    getAllAsync: async <T>(source: string, params: SqlBindValue[] = []) => {
      const stmt = rawDb.prepare(source);
      return stmt.all(...params) as T[];
    },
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

  return { driver, rawDb };
}

function makeStore(maxQueueRows?: number): {
  store: TrackingQueueStore;
  rawDb: DatabaseSync;
  openCount: () => number;
} {
  const { driver, rawDb } = createNodeSqliteDriver();
  let opens = 0;
  const store = createTrackingQueueStore(
    async () => {
      opens += 1;
      return driver;
    },
    maxQueueRows ? { maxQueueRows } : undefined,
  );
  return { store, rawDb, openCount: () => opens };
}

function makeSample(overrides: Partial<GpsSampleInput> = {}): GpsSampleInput {
  return {
    organizationId: 'org-1',
    driverId: 'drv-1',
    tripId: 'trip-a',
    clientSessionKey: 'android-session-1',
    latitude: 9.0192,
    longitude: 38.7525,
    recordedAtMs: Date.parse('2026-12-20T12:00:00.000Z'),
    speedKmh: 42.5,
    headingDeg: 180,
    altitudeM: 2355,
    accuracyM: 6.2,
    ...overrides,
  };
}

test('database initialization is idempotent and safe under concurrent calls', async () => {
  const { store, rawDb, openCount } = makeStore();
  try {
    await Promise.all([store.init(), store.init(), store.init()]);
    await store.init();

    assert.equal(openCount(), 1);
    const versionRow = rawDb.prepare('PRAGMA user_version;').get() as {
      user_version: number;
    };
    assert.equal(versionRow.user_version, TRACKING_DB_SCHEMA_VERSION);

    const status = await store.getQueueStatus();
    assert.equal(status.schemaVersion, TRACKING_DB_SCHEMA_VERSION);
    assert.equal(status.total, 0);
  } finally {
    rawDb.close();
  }
});

test('enqueue and read pending samples preserve telemetry and chronological order', async () => {
  const { store, rawDb } = makeStore();
  try {
    const t1 = Date.parse('2026-12-20T12:00:00.000Z');
    const t2 = Date.parse('2026-12-20T12:00:10.000Z');

    const r2 = await store.enqueueSample(
      makeSample({
        recordedAtMs: t2,
        speedKmh: null,
        headingDeg: 360, // out of [0, 360) -> stored as null
        accuracyM: -5, // invalid negative -> stored as null
      }),
    );
    const r1 = await store.enqueueSample(
      makeSample({ recordedAtMs: t1, speedKmh: 35.2, headingDeg: 90 }),
    );

    assert.equal(r1.status, 'enqueued');
    assert.equal(r2.status, 'enqueued');

    const pending = await store.getPendingSamples('trip-a', 10);
    assert.equal(pending.length, 2);
    assert.equal(pending[0].recordedAtMs, t1);
    assert.equal(pending[0].recordedAt, '2026-12-20T12:00:00.000Z');
    assert.equal(pending[0].speedKmh, 35.2);
    assert.equal(pending[0].headingDeg, 90);
    assert.equal(pending[0].status, 'pending');
    assert.equal(pending[0].attemptCount, 0);

    assert.equal(pending[1].recordedAtMs, t2);
    assert.equal(pending[1].speedKmh, null);
    assert.equal(pending[1].headingDeg, null);
    assert.equal(pending[1].accuracyM, null);
  } finally {
    rawDb.close();
  }
});

test('duplicate enqueue (same trip, same timestamp, same event ID) returns duplicate', async () => {
  const { store, rawDb } = makeStore();
  try {
    const first = await store.enqueueSample(makeSample());
    const second = await store.enqueueSample(makeSample());

    assert.equal(first.status, 'enqueued');
    assert.equal(second.status, 'duplicate');
    if (first.status === 'enqueued' && second.status === 'duplicate') {
      assert.equal(second.id, first.id);
      assert.equal(second.externalEventId, first.externalEventId);
    }

    const status = await store.getQueueStatus('trip-a');
    assert.equal(status.pending, 1);
    assert.equal(status.total, 1);
  } finally {
    rawDb.close();
  }
});

test('same trip, same session, same timestamp, different event IDs keeps first sample and reports timestamp_collision', async () => {
  const { store, rawDb } = makeStore();
  try {
    const sameTs = Date.parse('2026-12-20T12:05:00.123Z');
    const first = await store.enqueueSample(
      makeSample({
        recordedAtMs: sameTs,
        eventDisambiguator: 'seq-1',
        latitude: 9.0192,
        longitude: 38.7525,
        accuracyM: 25,
      }),
    );
    const second = await store.enqueueSample(
      makeSample({
        recordedAtMs: sameTs,
        eventDisambiguator: 'seq-2',
        latitude: 9.025,
        longitude: 38.76,
        accuracyM: 5,
      }),
    );

    assert.equal(first.status, 'enqueued');
    assert.equal(second.status, 'timestamp_collision');
    if (first.status === 'enqueued' && second.status === 'timestamp_collision') {
      assert.equal(second.id, first.id);
      assert.equal(second.existingExternalEventId, first.externalEventId);
      assert.notEqual(second.externalEventId, first.externalEventId);
      assert.equal(second.recordedAtMs, sameTs);
    }

    // Verify original sample was preserved untouched (not overwritten or discarded)
    const pending = await store.getPendingSamples('trip-a', 10);
    assert.equal(pending.length, 1);
    assert.equal(pending[0].recordedAtMs, sameTs);
    assert.equal(pending[0].recordedAt, '2026-12-20T12:05:00.123Z');
    assert.equal(pending[0].latitude, 9.0192);
    assert.equal(pending[0].longitude, 38.7525);
    assert.equal(pending[0].accuracyM, 25);
    assert.equal(
      pending[0].externalEventId,
      first.status === 'enqueued' ? first.externalEventId : '',
    );
  } finally {
    rawDb.close();
  }
});

test('same timestamp on different trips and different timestamps on same trip are both allowed', async () => {
  const { store, rawDb } = makeStore();
  try {
    const t1 = Date.parse('2026-12-20T12:05:00.123Z');
    const t2 = t1 + 1; // 1 ms later on same trip

    const a1 = await store.enqueueSample(
      makeSample({ tripId: 'trip-a', recordedAtMs: t1 }),
    );
    const b1 = await store.enqueueSample(
      makeSample({ tripId: 'trip-b', recordedAtMs: t1 }),
    );
    const a2 = await store.enqueueSample(
      makeSample({ tripId: 'trip-a', recordedAtMs: t2 }),
    );

    assert.equal(a1.status, 'enqueued');
    assert.equal(b1.status, 'enqueued');
    assert.equal(a2.status, 'enqueued');

    const pendingA = await store.getPendingSamples('trip-a', 10);
    const pendingB = await store.getPendingSamples('trip-b', 10);
    assert.equal(pendingA.length, 2);
    assert.equal(pendingA[0].recordedAtMs, t1);
    assert.equal(pendingA[1].recordedAtMs, t2);
    assert.equal(pendingB.length, 1);
    assert.equal(pendingB[0].recordedAtMs, t1);
  } finally {
    rawDb.close();
  }
});

test('timestamp collision at queue capacity preserves existing queued samples', async () => {
  const { store, rawDb } = makeStore(1);
  try {
    const ts = Date.parse('2026-12-20T12:06:00.000Z');
    const first = await store.enqueueSample(
      makeSample({ recordedAtMs: ts, eventDisambiguator: 'first' }),
    );
    assert.equal(first.status, 'enqueued');

    const colliding = await store.enqueueSample(
      makeSample({ recordedAtMs: ts, eventDisambiguator: 'second' }),
    );
    assert.equal(colliding.status, 'timestamp_collision');
    const status = await store.getQueueStatus('trip-a');
    assert.equal(status.total, 1);
    assert.equal(status.pending, 1);
  } finally {
    rawDb.close();
  }
});

test('schema migration v1 to v2 adds timestamp unique index cleanly', async () => {
  const { driver, rawDb } = createNodeSqliteDriver();
  try {
    // Seed a v1 database without idx_gps_queue_trip_session_recorded_uidx
    const { TRACKING_DB_MIGRATIONS } = await import('@/services/tracking-db');
    rawDb.exec(TRACKING_DB_MIGRATIONS[0].sql);
    rawDb.exec('PRAGMA user_version = 1;');

    const upgraded = createTrackingQueueStore(async () => driver);
    await upgraded.init();

    const versionRow = rawDb.prepare('PRAGMA user_version;').get() as {
      user_version: number;
    };
    assert.equal(versionRow.user_version, 2);

    const indexRow = rawDb
      .prepare(
        `SELECT name FROM sqlite_master
         WHERE type = 'index' AND name = 'idx_gps_queue_trip_session_recorded_uidx';`,
      )
      .get() as { name: string } | undefined;
    assert.equal(indexRow?.name, 'idx_gps_queue_trip_session_recorded_uidx');
  } finally {
    rawDb.close();
  }
});

test('buildExternalEventId is deterministic and strictly bounded to 150 chars', () => {
  const longSessionKey = 'x'.repeat(200);
  const id1 = buildExternalEventId({
    clientSessionKey: longSessionKey,
    recordedAtMs: 1766232000123,
    disambiguator: 'burst-7',
  });
  const id2 = buildExternalEventId({
    clientSessionKey: longSessionKey,
    recordedAtMs: 1766232000123,
    disambiguator: 'burst-7',
  });
  const id3 = buildExternalEventId({
    clientSessionKey: longSessionKey,
    recordedAtMs: 1766232000123,
    disambiguator: 'burst-8',
  });

  assert.equal(id1, id2);
  assert.notEqual(id1, id3);
  assert.ok(id1.length <= MAX_EXTERNAL_EVENT_ID_LENGTH);
  assert.ok(id1.endsWith(':1766232000123:burst-7'));
});

test('queue reads, claims, acks, releases, and rejections are strictly isolated by tripId', async () => {
  const { store, rawDb } = makeStore();
  try {
    const a1 = await store.enqueueSample(makeSample({ tripId: 'trip-a' }));
    const b1 = await store.enqueueSample(makeSample({ tripId: 'trip-b' }));
    assert.equal(a1.status, 'enqueued');
    assert.equal(b1.status, 'enqueued');

    const pendingA = await store.getPendingSamples('trip-a');
    const pendingB = await store.getPendingSamples('trip-b');
    assert.equal(pendingA.length, 1);
    assert.equal(pendingB.length, 1);
    assert.equal(pendingA[0].tripId, 'trip-a');
    assert.equal(pendingB[0].tripId, 'trip-b');

    // Claiming trip-a cannot claim trip-b
    const claimedA = await store.claimBatch('trip-a', 10);
    assert.equal(claimedA.length, 1);
    assert.equal(claimedA[0].tripId, 'trip-a');
    assert.equal(claimedA[0].status, 'in_flight');
    assert.equal(claimedA[0].attemptCount, 1);

    // Trying to acknowledge trip-b's ID under trip-a does nothing
    const wrongAck = await store.acknowledgeSamples('trip-a', [pendingB[0].id]);
    assert.equal(wrongAck, 0);
    assert.equal((await store.getPendingSamples('trip-b')).length, 1);

    // Releasing trip-a returns it to pending with error metadata
    const released = await store.releaseInFlightSamples(
      'trip-a',
      [claimedA[0].id],
      'Network timeout',
    );
    assert.equal(released, 1);
    const afterRelease = await store.getPendingSamples('trip-a');
    assert.equal(afterRelease.length, 1);
    assert.equal(afterRelease[0].lastError, 'Network timeout');
    assert.equal(afterRelease[0].attemptCount, 1);

    // Re-claiming increments attempt count; explicit ack deletes only confirmed IDs
    const reclaimed = await store.claimBatch('trip-a', 10);
    assert.equal(reclaimed[0].attemptCount, 2);
    const acked = await store.acknowledgeSamples('trip-a', [reclaimed[0].id]);
    assert.equal(acked, 1);
    assert.equal((await store.getQueueStatus('trip-a')).total, 0);
    assert.equal((await store.getQueueStatus('trip-b')).pending, 1);
  } finally {
    rawDb.close();
  }
});

test('quarantineRejectedSamples and markTripSamplesExpired isolate non-retryable records', async () => {
  const { store, rawDb } = makeStore();
  try {
    const t0 = Date.parse('2026-12-20T12:00:00.000Z');
    await store.enqueueSample(makeSample({ tripId: 'trip-a', recordedAtMs: t0 }));
    await store.enqueueSample(
      makeSample({ tripId: 'trip-a', recordedAtMs: t0 + 1000 }),
    );
    await store.enqueueSample(
      makeSample({ tripId: 'trip-b', recordedAtMs: t0 + 2000 }),
    );

    const claimedA = await store.claimBatch('trip-a', 1);
    const rejectedCount = await store.quarantineRejectedSamples('trip-a', [
      { id: claimedA[0].id, reason: 'Invalid coordinate payload' },
    ]);
    assert.equal(rejectedCount, 1);

    const expiredCount = await store.markTripSamplesExpired(
      'trip-a',
      'Trip completed while offline',
    );
    assert.equal(expiredCount, 1);

    // Trip A now has zero pending samples (cannot be uploaded under a future trip)
    assert.equal((await store.getPendingSamples('trip-a')).length, 0);
    const statusA = await store.getQueueStatus('trip-a');
    assert.equal(statusA.rejected, 1);
    assert.equal(statusA.expiredTrip, 1);
    assert.equal(statusA.pending, 0);

    // Trip B remains unaffected
    assert.equal((await store.getPendingSamples('trip-b')).length, 1);
  } finally {
    rawDb.close();
  }
});

test('recoverInFlightSamples restores interrupted in_flight records to pending on startup', async () => {
  const { store, rawDb } = makeStore();
  try {
    const t0 = Date.parse('2026-12-20T12:00:00.000Z');
    await store.enqueueSample(makeSample({ tripId: 'trip-a', recordedAtMs: t0 }));
    await store.enqueueSample(makeSample({ tripId: 'trip-b', recordedAtMs: t0 }));

    await store.claimBatch('trip-a', 10);
    await store.claimBatch('trip-b', 10);
    assert.equal((await store.getQueueStatus()).inFlight, 2);

    const recoveredA = await store.recoverInFlightSamples('trip-a');
    assert.equal(recoveredA, 1);
    assert.equal((await store.getQueueStatus('trip-a')).pending, 1);
    assert.equal((await store.getQueueStatus('trip-b')).inFlight, 1);

    const recoveredAll = await store.recoverInFlightSamples();
    assert.equal(recoveredAll, 1);
    assert.equal((await store.getQueueStatus()).pending, 2);
    assert.equal((await store.getQueueStatus()).inFlight, 0);
  } finally {
    rawDb.close();
  }
});

test('pruneExpiredSamples removes only samples older than the 35-day retention window', async () => {
  const { store, rawDb } = makeStore();
  try {
    const nowMs = Date.parse('2026-12-20T12:00:00.000Z');
    const oldMs = nowMs - (GPS_RAW_RETENTION_DAYS + 1) * 86_400_000;
    const recentMs = nowMs - (GPS_RAW_RETENTION_DAYS - 1) * 86_400_000;

    await store.enqueueSample(makeSample({ recordedAtMs: oldMs }));
    await store.enqueueSample(makeSample({ recordedAtMs: recentMs }));

    const pruned = await store.pruneExpiredSamples({ nowMs });
    assert.equal(pruned.deletedCount, 1);
    assert.equal(pruned.retentionDays, 35);

    const remaining = await store.getPendingSamples('trip-a', 10);
    assert.equal(remaining.length, 1);
    assert.equal(remaining[0].recordedAtMs, recentMs);
  } finally {
    rawDb.close();
  }
});

test('queue capacity is enforced explicitly without discarding existing samples', async () => {
  const { store, rawDb } = makeStore(2);
  try {
    const t0 = Date.parse('2026-12-20T12:00:00.000Z');
    const r1 = await store.enqueueSample(makeSample({ recordedAtMs: t0 }));
    const r2 = await store.enqueueSample(makeSample({ recordedAtMs: t0 + 1000 }));
    assert.equal(r1.status, 'enqueued');
    assert.equal(r2.status, 'enqueued');

    // Duplicate of existing record still returns duplicate even at capacity
    const dupeAtCap = await store.enqueueSample(makeSample({ recordedAtMs: t0 }));
    assert.equal(dupeAtCap.status, 'duplicate');

    // New record returns explicit capacity_reached without deleting existing rows
    const r3 = await store.enqueueSample(makeSample({ recordedAtMs: t0 + 2000 }));
    assert.equal(r3.status, 'capacity_reached');
    if (r3.status === 'capacity_reached') {
      assert.equal(r3.currentCount, 2);
      assert.equal(r3.maxQueueRows, 2);
    }

    const status = await store.getQueueStatus();
    assert.equal(status.total, 2);
    assert.equal(status.isAtCapacity, true);
  } finally {
    rawDb.close();
  }
});

test('tracking_meta stores allowed keys and rejects disallowed keys', async () => {
  const { store, rawDb } = makeStore();
  try {
    await store.setMeta('active_trip_id', 'trip-a', 1000);
    await store.setMeta('client_session_key', 'android-key-1', 1000);
    await store.setMeta('active_session_id', 'sess-1', 1000);

    assert.equal(await store.getMeta('active_trip_id'), 'trip-a');
    assert.equal(await store.getMeta('client_session_key'), 'android-key-1');

    const all = await store.getAllMeta();
    assert.equal(all.active_trip_id, 'trip-a');
    assert.equal(all.client_session_key, 'android-key-1');

    // Reject credential-like / unknown keys at runtime
    await assert.rejects(() =>
      store.setMeta('access_token' as never, 'secret'),
    );

    // clearTrackingSessionMeta preserves driver-scoped rate limit by default (same-driver trip switch)
    await store.setMeta('rate_limited_until_ms', String(Date.now() + 60_000), 1000);
    await store.setMeta('rate_limited_driver_id', 'drv-1', 1000);
    await store.clearTrackingSessionMeta();
    assert.equal(await store.getMeta('active_trip_id'), null);
    assert.equal(await store.getMeta('active_session_id'), null);
    assert.ok(await store.getMeta('rate_limited_until_ms'));
    assert.equal(await store.getMeta('rate_limited_driver_id'), 'drv-1');
    assert.equal(await store.getMeta('client_session_key'), 'android-key-1');

    // Explicit clearRateLimit (logout / account switch) clears the driver rate limit
    await store.clearTrackingSessionMeta({ clearRateLimit: true });
    assert.equal(await store.getMeta('rate_limited_until_ms'), null);
    assert.equal(await store.getMeta('rate_limited_driver_id'), null);
    assert.equal(await store.getMeta('client_session_key'), 'android-key-1');
  } finally {
    rawDb.close();
  }
});

test('concurrent enqueueSample and claimBatch serialize transactions without overlap', async () => {
  const { driver, rawDb } = createNodeSqliteDriver();
  let activeTx = 0;
  let maxConcurrentTx = 0;

  const instrumentedDriver: TrackingSqlDriver = {
    ...driver,
    withTransactionAsync: async (task) => {
      activeTx += 1;
      maxConcurrentTx = Math.max(maxConcurrentTx, activeTx);
      assert.equal(activeTx, 1, 'Transactions must never overlap on shared connection');
      try {
        await driver.withTransactionAsync(async () => {
          await new Promise((r) => setImmediate(r));
          await task();
        });
      } finally {
        activeTx -= 1;
      }
    },
  };

  const store = createTrackingQueueStore(async () => instrumentedDriver);
  try {
    const baseMs = Date.parse('2026-12-20T12:00:00.000Z');
    await store.enqueueSample(makeSample({ recordedAtMs: baseMs }));

    const [enq1, claimed, enq2] = await Promise.all([
      store.enqueueSample(makeSample({ recordedAtMs: baseMs + 1000 })),
      store.claimBatch('trip-a', 10),
      store.enqueueSample(makeSample({ recordedAtMs: baseMs + 2000 })),
    ]);

    assert.equal(maxConcurrentTx, 1);
    assert.equal(enq1.status, 'enqueued');
    assert.equal(enq2.status, 'enqueued');
    assert.ok(claimed.length >= 1);

    const status = await store.getQueueStatus('trip-a');
    assert.equal(status.total, 3);
    assert.equal(status.inFlight, claimed.length);
    assert.equal(status.pending, 3 - claimed.length);
  } finally {
    rawDb.close();
  }
});

test('concurrent enqueueSample and recoverInFlightSamples serialize safely', async () => {
  const { driver, rawDb } = createNodeSqliteDriver();
  let activeTx = 0;

  const instrumentedDriver: TrackingSqlDriver = {
    ...driver,
    withTransactionAsync: async (task) => {
      activeTx += 1;
      assert.equal(activeTx, 1, 'Transactions must not overlap');
      try {
        await driver.withTransactionAsync(async () => {
          await new Promise((r) => setImmediate(r));
          await task();
        });
      } finally {
        activeTx -= 1;
      }
    },
  };

  const store = createTrackingQueueStore(async () => instrumentedDriver);
  try {
    const baseMs = Date.parse('2026-12-20T12:05:00.000Z');
    await store.enqueueSample(makeSample({ recordedAtMs: baseMs }));
    const claimed = await store.claimBatch('trip-a', 10);
    assert.equal(claimed.length, 1);

    const [recovered, enq] = await Promise.all([
      store.recoverInFlightSamples('trip-a'),
      store.enqueueSample(makeSample({ recordedAtMs: baseMs + 1000 })),
    ]);

    assert.equal(recovered, 1);
    assert.equal(enq.status, 'enqueued');
    const status = await store.getQueueStatus('trip-a');
    assert.equal(status.inFlight, 0);
    assert.equal(status.pending, 2);
  } finally {
    rawDb.close();
  }
});

test('simultaneous claimBatch calls never claim the same row twice', async () => {
  const { store, rawDb } = makeStore();
  try {
    const baseMs = Date.parse('2026-12-20T12:10:00.000Z');
    for (let i = 0; i < 6; i++) {
      await store.enqueueSample(makeSample({ recordedAtMs: baseMs + i * 1000 }));
    }

    const [b1, b2, b3] = await Promise.all([
      store.claimBatch('trip-a', 2),
      store.claimBatch('trip-a', 2),
      store.claimBatch('trip-a', 2),
    ]);

    const allIds = [...b1, ...b2, ...b3].map((r) => r.id);
    assert.equal(allIds.length, 6);
    assert.equal(new Set(allIds).size, 6);
  } finally {
    rawDb.close();
  }
});

test('failed transaction does not block subsequent serialized SQLite operations', async () => {
  const { driver, rawDb } = createNodeSqliteDriver();
  let failNextTx = false;

  const flakyDriver: TrackingSqlDriver = {
    ...driver,
    withTransactionAsync: async (task) => {
      if (failNextTx) {
        failNextTx = false;
        throw new Error('Simulated disk I/O error');
      }
      await driver.withTransactionAsync(task);
    },
  };

  const store = createTrackingQueueStore(async () => flakyDriver);
  try {
    const baseMs = Date.parse('2026-12-20T12:15:00.000Z');
    await store.enqueueSample(makeSample({ recordedAtMs: baseMs }));

    failNextTx = true;
    await assert.rejects(
      () => store.enqueueSample(makeSample({ recordedAtMs: baseMs + 1000 })),
      /Simulated disk I\/O error/,
    );

    const recovered = await store.enqueueSample(
      makeSample({ recordedAtMs: baseMs + 2000 }),
    );
    assert.equal(recovered.status, 'enqueued');
    assert.equal((await store.getQueueStatus('trip-a')).pending, 2);
  } finally {
    rawDb.close();
  }
});

test('getQueueStatus is serialized against overlapping write transactions (no mixed snapshot)', async () => {
  const { driver, rawDb } = createNodeSqliteDriver();
  let inWriteTx = false;
  let readDuringWriteTx = false;

  const instrumentedDriver: TrackingSqlDriver = {
    ...driver,
    getAllAsync: async <T>(source: string, params?: SqlBindValue[]) => {
      if (inWriteTx && source.includes('GROUP BY status')) {
        readDuringWriteTx = true;
      }
      return driver.getAllAsync<T>(source, params);
    },
    withTransactionAsync: async (task) => {
      inWriteTx = true;
      try {
        await driver.withTransactionAsync(async () => {
          await new Promise((r) => setImmediate(r));
          await task();
        });
      } finally {
        inWriteTx = false;
      }
    },
  };

  const store = createTrackingQueueStore(async () => instrumentedDriver);
  try {
    const baseMs = Date.parse('2026-12-20T12:20:00.000Z');
    await store.enqueueSample(makeSample({ recordedAtMs: baseMs }));
    await store.enqueueSample(makeSample({ recordedAtMs: baseMs + 1000 }));

    const [claimed, status] = await Promise.all([
      store.claimBatch('trip-a', 1),
      store.getQueueStatus('trip-a'),
    ]);

    assert.equal(readDuringWriteTx, false, 'getQueueStatus must not interleave with open write transaction');
    assert.equal(claimed.length, 1);
    assert.equal(status.total, 2);
    assert.equal(status.inFlight + status.pending, 2);
  } finally {
    rawDb.close();
  }
});

test('rollback inside a failed transaction task leaves SQLite consistent and mutex usable', async () => {
  const { driver, rawDb } = createNodeSqliteDriver();
  let throwAfterInsert = false;

  const rollbackDriver: TrackingSqlDriver = {
    ...driver,
    runAsync: async (source, params = []) => {
      const res = await driver.runAsync(source, params);
      if (throwAfterInsert && source.includes('INSERT OR IGNORE INTO gps_queue')) {
        throwAfterInsert = false;
        throw new Error('Simulated mid-transaction crash');
      }
      return res;
    },
  };

  const store = createTrackingQueueStore(async () => rollbackDriver);
  try {
    const baseMs = Date.parse('2026-12-20T12:25:00.000Z');
    await store.enqueueSample(makeSample({ recordedAtMs: baseMs }));

    throwAfterInsert = true;
    await assert.rejects(
      () => store.enqueueSample(makeSample({ recordedAtMs: baseMs + 1000 })),
      /Simulated mid-transaction crash/,
    );

    // Rolled-back row must NOT exist, and subsequent write must succeed.
    assert.equal((await store.getQueueStatus('trip-a')).total, 1);
    const next = await store.enqueueSample(makeSample({ recordedAtMs: baseMs + 2000 }));
    assert.equal(next.status, 'enqueued');
    assert.equal((await store.getQueueStatus('trip-a')).total, 2);
  } finally {
    rawDb.close();
  }
});
