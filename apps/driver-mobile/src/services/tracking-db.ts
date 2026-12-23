import type {
  EnqueueGpsSampleResult,
  GpsQueueRecord,
  GpsQueueStatus,
  GpsSampleInput,
  PruneQueueResult,
  QueueStatusSummary,
  RejectedSampleUpdate,
  TrackingMetaKey,
} from '@/types/tracking';
import { TRACKING_META_KEYS } from '@/types/tracking';

export const TRACKING_DB_NAME = 'vifleet_tracking.db';
export const TRACKING_DB_SCHEMA_VERSION = 2;
export const GPS_RAW_RETENTION_DAYS = 35;
export const DEFAULT_MAX_QUEUE_ROWS = 20_000;
export const DEFAULT_BATCH_SIZE = 50;
export const MAX_BATCH_SIZE = 50;
export const MAX_EXTERNAL_EVENT_ID_LENGTH = 150;
export const MAX_CLIENT_SESSION_KEY_LENGTH = 100;
export const MAX_LAST_ERROR_LENGTH = 500;

const ALLOWED_META_KEYS = new Set<string>(TRACKING_META_KEYS);
const MS_PER_DAY = 86_400_000;

export type SqlBindValue = string | number | null;

export interface SqlRunResult {
  changes: number;
  lastInsertRowId: number;
}

/**
 * Minimal async SQL driver interface matching the subset of `expo-sqlite`'s
 * `SQLiteDatabase` used by this store. Allows real SQLite execution in Node
 * tests via `node:sqlite` without mocking query logic.
 */
export interface TrackingSqlDriver {
  execAsync(source: string): Promise<void>;
  runAsync(source: string, params?: SqlBindValue[]): Promise<SqlRunResult>;
  getFirstAsync<T>(source: string, params?: SqlBindValue[]): Promise<T | null>;
  getAllAsync<T>(source: string, params?: SqlBindValue[]): Promise<T[]>;
  withTransactionAsync(task: () => Promise<void>): Promise<void>;
}

interface RawGpsQueueRow {
  id: number;
  organization_id: string;
  driver_id: string;
  trip_id: string;
  client_session_key: string;
  external_event_id: string;
  latitude: number;
  longitude: number;
  recorded_at: string;
  recorded_at_ms: number;
  speed_kmh: number | null;
  heading_deg: number | null;
  altitude_m: number | null;
  accuracy_m: number | null;
  status: GpsQueueStatus;
  attempt_count: number;
  last_error: string | null;
  created_at_ms: number;
}

interface SchemaMigration {
  version: number;
  sql: string;
}

/**
 * Forward-only schema migrations tracked via SQLite `PRAGMA user_version`.
 *
 * Uniqueness note:
 * - Local uniqueness mirrors the VI-Fleet backend's two smartphone partial
 *   unique indexes on `gps_locations`:
 *   1. `(organization_id, tracking_session_id, idempotency_key)`
 *      -> local `UNIQUE(trip_id, external_event_id)`
 *   2. `(organization_id, tracking_session_id, recorded_at)`
 *      -> local `UNIQUE(trip_id, client_session_key, recorded_at_ms)` (migration v2)
 * - Retaining the first sample for a given `(trip_id, client_session_key, recorded_at_ms)`
 *   ensures Task 3 can never delete a locally stored sample whose coordinates were
 *   dropped by the backend as a timestamp-level duplicate.
 */
export const TRACKING_DB_MIGRATIONS: readonly SchemaMigration[] = [
  {
    version: 1,
    sql: `
      CREATE TABLE IF NOT EXISTS tracking_meta (
        key TEXT PRIMARY KEY NOT NULL,
        value TEXT NOT NULL,
        updated_at_ms INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS gps_queue (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        organization_id TEXT NOT NULL,
        driver_id TEXT NOT NULL,
        trip_id TEXT NOT NULL,
        client_session_key TEXT NOT NULL,
        external_event_id TEXT NOT NULL,
        latitude REAL NOT NULL,
        longitude REAL NOT NULL,
        recorded_at TEXT NOT NULL,
        recorded_at_ms INTEGER NOT NULL,
        speed_kmh REAL,
        heading_deg REAL,
        altitude_m REAL,
        accuracy_m REAL,
        status TEXT NOT NULL DEFAULT 'pending'
          CHECK (status IN ('pending', 'in_flight', 'rejected', 'expired_trip')),
        attempt_count INTEGER NOT NULL DEFAULT 0,
        last_error TEXT,
        created_at_ms INTEGER NOT NULL,
        UNIQUE(trip_id, external_event_id)
      );

      CREATE INDEX IF NOT EXISTS idx_gps_queue_trip_status_recorded
        ON gps_queue (trip_id, status, recorded_at_ms ASC, id ASC);

      CREATE INDEX IF NOT EXISTS idx_gps_queue_status_recorded
        ON gps_queue (status, recorded_at_ms ASC);

      CREATE INDEX IF NOT EXISTS idx_gps_queue_created
        ON gps_queue (created_at_ms);
    `,
  },
  {
    version: 2,
    sql: `
      CREATE UNIQUE INDEX IF NOT EXISTS idx_gps_queue_trip_session_recorded_uidx
        ON gps_queue (trip_id, client_session_key, recorded_at_ms);
    `,
  },
] as const;

function sanitizeSegment(raw: string): string {
  return raw.trim().replace(/[^a-zA-Z0-9._:-]/g, '_');
}

function assertNonEmptyText(value: string, fieldName: string): string {
  const trimmed = value.trim();
  if (!trimmed) {
    throw new Error(`${fieldName} is required.`);
  }
  return trimmed;
}

function assertValidMetaKey(key: string): asserts key is TrackingMetaKey {
  if (!ALLOWED_META_KEYS.has(key)) {
    throw new Error(`Disallowed tracking metadata key: ${key}`);
  }
}

function normalizeOptionalNumber(value: number | null | undefined): number | null {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return null;
  }
  return value;
}

function clampBatchLimit(limit?: number): number {
  if (typeof limit !== 'number' || !Number.isFinite(limit)) {
    return DEFAULT_BATCH_SIZE;
  }
  return Math.min(Math.max(Math.trunc(limit), 1), MAX_BATCH_SIZE);
}

function sanitizeErrorText(message?: string | null): string | null {
  if (!message) return null;
  const trimmed = message.trim();
  return trimmed ? trimmed.slice(0, MAX_LAST_ERROR_LENGTH) : null;
}

function uniquePositiveIds(ids: readonly number[]): number[] {
  const seen = new Set<number>();
  const result: number[] = [];
  for (const id of ids) {
    if (Number.isInteger(id) && id > 0 && !seen.has(id)) {
      seen.add(id);
      result.push(id);
    }
  }
  return result;
}

function buildPlaceholders(count: number): string {
  return Array.from({ length: count }, () => '?').join(', ');
}

function mapRowToRecord(row: RawGpsQueueRow): GpsQueueRecord {
  return {
    id: row.id,
    organizationId: row.organization_id,
    driverId: row.driver_id,
    tripId: row.trip_id,
    clientSessionKey: row.client_session_key,
    externalEventId: row.external_event_id,
    latitude: row.latitude,
    longitude: row.longitude,
    recordedAt: row.recorded_at,
    recordedAtMs: row.recorded_at_ms,
    speedKmh: row.speed_kmh,
    headingDeg: row.heading_deg,
    altitudeM: row.altitude_m,
    accuracyM: row.accuracy_m,
    status: row.status,
    attemptCount: row.attempt_count,
    lastError: row.last_error,
    createdAtMs: row.created_at_ms,
  };
}

/**
 * Generates a deterministic external event/idempotency ID capped at 150 chars
 * while preserving the timestamp and optional disambiguator suffix so
 * truncation never collapses distinct samples.
 */
export function buildExternalEventId(params: {
  clientSessionKey: string;
  recordedAtMs: number;
  disambiguator?: string | number | null;
}): string {
  const tsPart = String(Math.trunc(params.recordedAtMs));
  const disambigRaw =
    params.disambiguator === null || params.disambiguator === undefined
      ? ''
      : sanitizeSegment(String(params.disambiguator));
  const suffix = disambigRaw
    ? `:${tsPart}:${disambigRaw.slice(0, 48)}`
    : `:${tsPart}`;

  const prefix = 'sm:';
  const maxSessionChars = Math.max(
    1,
    MAX_EXTERNAL_EVENT_ID_LENGTH - prefix.length - suffix.length,
  );
  const sessionPart = sanitizeSegment(params.clientSessionKey).slice(
    0,
    maxSessionChars,
  );

  return `${prefix}${sessionPart}${suffix}`.slice(
    0,
    MAX_EXTERNAL_EVENT_ID_LENGTH,
  );
}

function normalizeSampleInput(input: GpsSampleInput): {
  organizationId: string;
  driverId: string;
  tripId: string;
  clientSessionKey: string;
  externalEventId: string;
  latitude: number;
  longitude: number;
  recordedAt: string;
  recordedAtMs: number;
  speedKmh: number | null;
  headingDeg: number | null;
  altitudeM: number | null;
  accuracyM: number | null;
  createdAtMs: number;
} {
  const organizationId = assertNonEmptyText(
    input.organizationId,
    'organizationId',
  );
  const driverId = assertNonEmptyText(input.driverId, 'driverId');
  const tripId = assertNonEmptyText(input.tripId, 'tripId');
  const clientSessionKey = assertNonEmptyText(
    input.clientSessionKey,
    'clientSessionKey',
  ).slice(0, MAX_CLIENT_SESSION_KEY_LENGTH);

  if (!Number.isFinite(input.latitude) || input.latitude < -90 || input.latitude > 90) {
    throw new Error('latitude must be a finite number between -90 and 90.');
  }
  if (!Number.isFinite(input.longitude) || input.longitude < -180 || input.longitude > 180) {
    throw new Error('longitude must be a finite number between -180 and 180.');
  }
  if (!Number.isFinite(input.recordedAtMs) || input.recordedAtMs <= 0) {
    throw new Error('recordedAtMs must be a positive epoch timestamp.');
  }

  const recordedAtMs = Math.trunc(input.recordedAtMs);
  const recordedDate = new Date(recordedAtMs);
  if (Number.isNaN(recordedDate.getTime())) {
    throw new Error('recordedAtMs could not be converted to a valid Date.');
  }
  const recordedAt = recordedDate.toISOString();

  const rawEventId = input.externalEventId?.trim() ?? '';
  const externalEventId = rawEventId
    ? rawEventId.slice(0, MAX_EXTERNAL_EVENT_ID_LENGTH)
    : buildExternalEventId({
        clientSessionKey,
        recordedAtMs,
        disambiguator: input.eventDisambiguator,
      });

  const speedRaw = normalizeOptionalNumber(input.speedKmh);
  const headingRaw = normalizeOptionalNumber(input.headingDeg);
  const altitudeRaw = normalizeOptionalNumber(input.altitudeM);
  const accuracyRaw = normalizeOptionalNumber(input.accuracyM);
  const createdAtMs =
    typeof input.createdAtMs === 'number' && Number.isFinite(input.createdAtMs)
      ? Math.trunc(input.createdAtMs)
      : Date.now();

  return {
    organizationId,
    driverId,
    tripId,
    clientSessionKey,
    externalEventId,
    latitude: input.latitude,
    longitude: input.longitude,
    recordedAt,
    recordedAtMs,
    speedKmh: speedRaw !== null && speedRaw >= 0 ? speedRaw : null,
    headingDeg:
      headingRaw !== null && headingRaw >= 0 && headingRaw < 360
        ? headingRaw
        : null,
    altitudeM: altitudeRaw,
    accuracyM: accuracyRaw !== null && accuracyRaw >= 0 ? accuracyRaw : null,
    createdAtMs,
  };
}

export interface TrackingQueueStoreOptions {
  maxQueueRows?: number;
}

export interface TrackingQueueStore {
  init(): Promise<TrackingSqlDriver>;
  enqueueSample(input: GpsSampleInput): Promise<EnqueueGpsSampleResult>;
  getPendingSamples(tripId: string, limit?: number): Promise<GpsQueueRecord[]>;
  claimBatch(tripId: string, limit?: number): Promise<GpsQueueRecord[]>;
  acknowledgeSamples(tripId: string, ids: readonly number[]): Promise<number>;
  releaseInFlightSamples(
    tripId: string,
    ids: readonly number[],
    errorMessage?: string | null,
  ): Promise<number>;
  quarantineRejectedSamples(
    tripId: string,
    items: readonly RejectedSampleUpdate[],
  ): Promise<number>;
  markTripSamplesExpired(
    tripId: string,
    reason?: string | null,
  ): Promise<number>;
  recoverInFlightSamples(tripId?: string): Promise<number>;
  getQueueStatus(tripId?: string): Promise<QueueStatusSummary>;
  pruneExpiredSamples(options?: {
    nowMs?: number;
    retentionDays?: number;
  }): Promise<PruneQueueResult>;
  getMeta(key: TrackingMetaKey): Promise<string | null>;
  setMeta(key: TrackingMetaKey, value: string, nowMs?: number): Promise<void>;
  deleteMeta(key: TrackingMetaKey): Promise<void>;
  getAllMeta(): Promise<Partial<Record<TrackingMetaKey, string>>>;
  clearTrackingSessionMeta(options?: { clearRateLimit?: boolean }): Promise<void>;
}

export function createTrackingQueueStore(
  openDriver: () => Promise<TrackingSqlDriver>,
  options?: TrackingQueueStoreOptions,
): TrackingQueueStore {
  const maxQueueRows =
    typeof options?.maxQueueRows === 'number' &&
    Number.isInteger(options.maxQueueRows) &&
    options.maxQueueRows > 0
      ? options.maxQueueRows
      : DEFAULT_MAX_QUEUE_ROWS;

  let initPromise: Promise<TrackingSqlDriver> | null = null;
  let writeChain: Promise<void> = Promise.resolve();

  // Serialize all write operations and transactions on the shared SQLite
  // connection to prevent overlapping `withTransactionAsync` calls or
  // interleaved single-statement writes. A failed task never blocks subsequent
  // operations in the queue.
  function runSerialized<T>(task: () => Promise<T>): Promise<T> {
    const run = writeChain.then(task, task);
    writeChain = run.then(
      () => undefined,
      () => undefined,
    );
    return run;
  }

  async function runExclusiveTransaction<T>(
    db: TrackingSqlDriver,
    task: () => Promise<T>,
  ): Promise<T> {
    return runSerialized(async () => {
      let outcome!: T;
      await db.withTransactionAsync(async () => {
        outcome = await task();
      });
      return outcome;
    });
  }

  async function init(): Promise<TrackingSqlDriver> {
    if (initPromise) {
      return initPromise;
    }

    initPromise = (async () => {
      const db = await openDriver();

      // Enable WAL where supported (some platforms / in-memory drivers ignore or reject it).
      try {
        await db.execAsync('PRAGMA journal_mode = WAL;');
      } catch {
        // Continue with default journal mode when WAL is unsupported.
      }

      try {
        await db.execAsync('PRAGMA busy_timeout = 5000;');
      } catch {
        // Ignore if driver does not support busy_timeout PRAGMA.
      }

      const versionRow = await db.getFirstAsync<{ user_version: number }>(
        'PRAGMA user_version;',
      );
      let currentVersion = versionRow?.user_version ?? 0;

      for (const migration of TRACKING_DB_MIGRATIONS) {
        if (migration.version <= currentVersion) {
          continue;
        }
        await db.withTransactionAsync(async () => {
          await db.execAsync(migration.sql);
          await db.execAsync(`PRAGMA user_version = ${migration.version};`);
        });
        currentVersion = migration.version;
      }

      return db;
    })().catch((err) => {
      // Allow future callers to retry initialization after a transient failure.
      initPromise = null;
      throw err;
    });

    return initPromise;
  }

  async function enqueueSample(
    input: GpsSampleInput,
  ): Promise<EnqueueGpsSampleResult> {
    const sample = normalizeSampleInput(input);
    const db = await init();

    return runExclusiveTransaction(db, async () => {
      // 1. Check exact external-event-ID duplicate first so retrying an already-queued
      //    event reports `duplicate` even at queue capacity.
      const existingByEvent = await db.getFirstAsync<{ id: number }>(
        `SELECT id FROM gps_queue
         WHERE trip_id = ? AND external_event_id = ?
         LIMIT 1;`,
        [sample.tripId, sample.externalEventId],
      );

      if (existingByEvent) {
        return {
          status: 'duplicate',
          id: existingByEvent.id,
          externalEventId: sample.externalEventId,
        } satisfies EnqueueGpsSampleResult;
      }

      // 2. Enforce deterministic timestamp collision policy matching backend
      //    `gps_locations_session_recorded_at_uidx` without altering timestamps
      //    or discarding the already-queued sample.
      const existingByTimestamp = await db.getFirstAsync<{
        id: number;
        external_event_id: string;
      }>(
        `SELECT id, external_event_id FROM gps_queue
         WHERE trip_id = ? AND client_session_key = ? AND recorded_at_ms = ?
         ORDER BY id ASC
         LIMIT 1;`,
        [sample.tripId, sample.clientSessionKey, sample.recordedAtMs],
      );

      if (existingByTimestamp) {
        return {
          status: 'timestamp_collision',
          id: existingByTimestamp.id,
          existingExternalEventId: existingByTimestamp.external_event_id,
          externalEventId: sample.externalEventId,
          recordedAtMs: sample.recordedAtMs,
        } satisfies EnqueueGpsSampleResult;
      }

      // 3. Enforce global capacity without discarding existing samples.
      const countRow = await db.getFirstAsync<{ total: number }>(
        'SELECT COUNT(*) AS total FROM gps_queue;',
      );
      const currentCount = countRow?.total ?? 0;

      if (currentCount >= maxQueueRows) {
        return {
          status: 'capacity_reached',
          currentCount,
          maxQueueRows,
          error: `Local GPS queue reached capacity (${maxQueueRows} samples). Pending samples were preserved.`,
        } satisfies EnqueueGpsSampleResult;
      }

      const inserted = await db.runAsync(
        `INSERT OR IGNORE INTO gps_queue (
           organization_id,
           driver_id,
           trip_id,
           client_session_key,
           external_event_id,
           latitude,
           longitude,
           recorded_at,
           recorded_at_ms,
           speed_kmh,
           heading_deg,
           altitude_m,
           accuracy_m,
           status,
           attempt_count,
           last_error,
           created_at_ms
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', 0, NULL, ?);`,
        [
          sample.organizationId,
          sample.driverId,
          sample.tripId,
          sample.clientSessionKey,
          sample.externalEventId,
          sample.latitude,
          sample.longitude,
          sample.recordedAt,
          sample.recordedAtMs,
          sample.speedKmh,
          sample.headingDeg,
          sample.altitudeM,
          sample.accuracyM,
          sample.createdAtMs,
        ],
      );

      if (inserted.changes === 0) {
        const dupeByEvent = await db.getFirstAsync<{ id: number }>(
          `SELECT id FROM gps_queue
           WHERE trip_id = ? AND external_event_id = ?
           LIMIT 1;`,
          [sample.tripId, sample.externalEventId],
        );
        if (dupeByEvent) {
          return {
            status: 'duplicate',
            id: dupeByEvent.id,
            externalEventId: sample.externalEventId,
          } satisfies EnqueueGpsSampleResult;
        }
        const dupeByTimestamp = await db.getFirstAsync<{
          id: number;
          external_event_id: string;
        }>(
          `SELECT id, external_event_id FROM gps_queue
           WHERE trip_id = ? AND client_session_key = ? AND recorded_at_ms = ?
           ORDER BY id ASC
           LIMIT 1;`,
          [sample.tripId, sample.clientSessionKey, sample.recordedAtMs],
        );
        return {
          status: 'timestamp_collision',
          id: dupeByTimestamp?.id ?? null,
          existingExternalEventId: dupeByTimestamp?.external_event_id ?? null,
          externalEventId: sample.externalEventId,
          recordedAtMs: sample.recordedAtMs,
        } satisfies EnqueueGpsSampleResult;
      }

      return {
        status: 'enqueued',
        id: inserted.lastInsertRowId,
        externalEventId: sample.externalEventId,
      } satisfies EnqueueGpsSampleResult;
    });
  }

  async function getPendingSamples(
    tripId: string,
    limit?: number,
  ): Promise<GpsQueueRecord[]> {
    const cleanTripId = assertNonEmptyText(tripId, 'tripId');
    const batchSize = clampBatchLimit(limit);
    const db = await init();

    return runSerialized(async () => {
      const rows = await db.getAllAsync<RawGpsQueueRow>(
        `SELECT * FROM gps_queue
         WHERE trip_id = ? AND status = 'pending'
         ORDER BY recorded_at_ms ASC, id ASC
         LIMIT ?;`,
        [cleanTripId, batchSize],
      );

      return rows.map(mapRowToRecord);
    });
  }

  async function claimBatch(
    tripId: string,
    limit?: number,
  ): Promise<GpsQueueRecord[]> {
    const cleanTripId = assertNonEmptyText(tripId, 'tripId');
    const batchSize = clampBatchLimit(limit);
    const db = await init();

    return runExclusiveTransaction(db, async () => {
      const candidates = await db.getAllAsync<{ id: number }>(
        `SELECT id FROM gps_queue
         WHERE trip_id = ? AND status = 'pending'
         ORDER BY recorded_at_ms ASC, id ASC
         LIMIT ?;`,
        [cleanTripId, batchSize],
      );

      if (candidates.length === 0) {
        return [] as GpsQueueRecord[];
      }

      const ids = candidates.map((row) => row.id);
      const placeholders = buildPlaceholders(ids.length);

      await db.runAsync(
        `UPDATE gps_queue
         SET status = 'in_flight',
             attempt_count = attempt_count + 1
         WHERE trip_id = ?
           AND status = 'pending'
           AND id IN (${placeholders});`,
        [cleanTripId, ...ids],
      );

      const rows = await db.getAllAsync<RawGpsQueueRow>(
        `SELECT * FROM gps_queue
         WHERE trip_id = ?
           AND status = 'in_flight'
           AND id IN (${placeholders})
         ORDER BY recorded_at_ms ASC, id ASC;`,
        [cleanTripId, ...ids],
      );

      return rows.map(mapRowToRecord);
    });
  }

  async function acknowledgeSamples(
    tripId: string,
    ids: readonly number[],
  ): Promise<number> {
    const cleanTripId = assertNonEmptyText(tripId, 'tripId');
    const validIds = uniquePositiveIds(ids);
    if (validIds.length === 0) return 0;

    const db = await init();
    return runExclusiveTransaction(db, async () => {
      const placeholders = buildPlaceholders(validIds.length);
      const res = await db.runAsync(
        `DELETE FROM gps_queue
         WHERE trip_id = ?
           AND status IN ('in_flight', 'pending')
           AND id IN (${placeholders});`,
        [cleanTripId, ...validIds],
      );
      return res.changes;
    });
  }

  async function releaseInFlightSamples(
    tripId: string,
    ids: readonly number[],
    errorMessage?: string | null,
  ): Promise<number> {
    const cleanTripId = assertNonEmptyText(tripId, 'tripId');
    const validIds = uniquePositiveIds(ids);
    if (validIds.length === 0) return 0;

    const cleanError = sanitizeErrorText(errorMessage);
    const db = await init();
    return runExclusiveTransaction(db, async () => {
      const placeholders = buildPlaceholders(validIds.length);
      const res = await db.runAsync(
        `UPDATE gps_queue
         SET status = 'pending',
             last_error = ?
         WHERE trip_id = ?
           AND status = 'in_flight'
           AND id IN (${placeholders});`,
        [cleanError, cleanTripId, ...validIds],
      );
      return res.changes;
    });
  }

  async function quarantineRejectedSamples(
    tripId: string,
    items: readonly RejectedSampleUpdate[],
  ): Promise<number> {
    const cleanTripId = assertNonEmptyText(tripId, 'tripId');
    const validItems = items.filter(
      (item) => Number.isInteger(item.id) && item.id > 0,
    );
    if (validItems.length === 0) return 0;

    const db = await init();
    return runExclusiveTransaction(db, async () => {
      let updatedCount = 0;
      for (const item of validItems) {
        const res = await db.runAsync(
          `UPDATE gps_queue
           SET status = 'rejected',
               last_error = ?
           WHERE trip_id = ?
             AND id = ?
             AND status IN ('pending', 'in_flight');`,
          [sanitizeErrorText(item.reason) ?? 'Rejected by server', cleanTripId, item.id],
        );
        updatedCount += res.changes;
      }
      return updatedCount;
    });
  }

  async function markTripSamplesExpired(
    tripId: string,
    reason?: string | null,
  ): Promise<number> {
    const cleanTripId = assertNonEmptyText(tripId, 'tripId');
    const cleanReason =
      sanitizeErrorText(reason) ?? 'Trip is no longer active.';
    const db = await init();
    return runExclusiveTransaction(db, async () => {
      const res = await db.runAsync(
        `UPDATE gps_queue
         SET status = 'expired_trip',
             last_error = ?
         WHERE trip_id = ?
           AND status IN ('pending', 'in_flight');`,
        [cleanReason, cleanTripId],
      );
      return res.changes;
    });
  }

  async function recoverInFlightSamples(tripId?: string): Promise<number> {
    const db = await init();
    return runExclusiveTransaction(db, async () => {
      if (tripId !== undefined) {
        const cleanTripId = assertNonEmptyText(tripId, 'tripId');
        const res = await db.runAsync(
          `UPDATE gps_queue
           SET status = 'pending'
           WHERE trip_id = ? AND status = 'in_flight';`,
          [cleanTripId],
        );
        return res.changes;
      }
      const res = await db.runAsync(
        `UPDATE gps_queue
         SET status = 'pending'
         WHERE status = 'in_flight';`,
      );
      return res.changes;
    });
  }

  async function getQueueStatus(tripId?: string): Promise<QueueStatusSummary> {
    const cleanTripId =
      tripId !== undefined ? assertNonEmptyText(tripId, 'tripId') : null;
    const db = await init();

    // Serialize the multi-query read sequence against writes on the shared
    // SQLite connection so `statusRows`, `boundsRow`, and `globalTotalRow`
    // always observe a single consistent snapshot.
    return runSerialized(async () => {
      const versionRow = await db.getFirstAsync<{ user_version: number }>(
        'PRAGMA user_version;',
      );
      const schemaVersion = versionRow?.user_version ?? TRACKING_DB_SCHEMA_VERSION;

      const statusRows = cleanTripId
        ? await db.getAllAsync<{ status: GpsQueueStatus; count: number }>(
            `SELECT status, COUNT(*) AS count
             FROM gps_queue
             WHERE trip_id = ?
             GROUP BY status;`,
            [cleanTripId],
          )
        : await db.getAllAsync<{ status: GpsQueueStatus; count: number }>(
            `SELECT status, COUNT(*) AS count
             FROM gps_queue
             GROUP BY status;`,
          );

      const boundsRow = cleanTripId
        ? await db.getFirstAsync<{
            oldest: number | null;
            newest: number | null;
          }>(
            `SELECT MIN(recorded_at_ms) AS oldest, MAX(recorded_at_ms) AS newest
             FROM gps_queue
             WHERE trip_id = ? AND status = 'pending';`,
            [cleanTripId],
          )
        : await db.getFirstAsync<{
            oldest: number | null;
            newest: number | null;
          }>(
            `SELECT MIN(recorded_at_ms) AS oldest, MAX(recorded_at_ms) AS newest
             FROM gps_queue
             WHERE status = 'pending';`,
          );

      // Capacity is always evaluated globally across the entire SQLite queue.
      const globalTotalRow = await db.getFirstAsync<{ total: number }>(
        'SELECT COUNT(*) AS total FROM gps_queue;',
      );
      const globalTotal = globalTotalRow?.total ?? 0;

      let pending = 0;
      let inFlight = 0;
      let rejected = 0;
      let expiredTrip = 0;

      for (const row of statusRows) {
        if (row.status === 'pending') pending = row.count;
        else if (row.status === 'in_flight') inFlight = row.count;
        else if (row.status === 'rejected') rejected = row.count;
        else if (row.status === 'expired_trip') expiredTrip = row.count;
      }

      return {
        schemaVersion,
        tripId: cleanTripId,
        pending,
        inFlight,
        rejected,
        expiredTrip,
        total: pending + inFlight + rejected + expiredTrip,
        maxQueueRows,
        isAtCapacity: globalTotal >= maxQueueRows,
        oldestPendingAtMs: boundsRow?.oldest ?? null,
        newestPendingAtMs: boundsRow?.newest ?? null,
      };
    });
  }

  async function pruneExpiredSamples(options?: {
    nowMs?: number;
    retentionDays?: number;
  }): Promise<PruneQueueResult> {
    const nowMs =
      typeof options?.nowMs === 'number' && Number.isFinite(options.nowMs)
        ? Math.trunc(options.nowMs)
        : Date.now();
    const retentionDays =
      typeof options?.retentionDays === 'number' &&
      Number.isFinite(options.retentionDays) &&
      options.retentionDays > 0
        ? options.retentionDays
        : GPS_RAW_RETENTION_DAYS;
    const cutoffMs = Math.trunc(nowMs - retentionDays * MS_PER_DAY);

    const db = await init();
    const deletedCount = await runExclusiveTransaction(db, async () => {
      const res = await db.runAsync(
        `DELETE FROM gps_queue WHERE recorded_at_ms < ?;`,
        [cutoffMs],
      );
      return res.changes;
    });

    return {
      deletedCount,
      cutoffMs,
      retentionDays,
    };
  }

  async function getMeta(key: TrackingMetaKey): Promise<string | null> {
    assertValidMetaKey(key);
    const db = await init();
    return runSerialized(async () => {
      const row = await db.getFirstAsync<{ value: string }>(
        'SELECT value FROM tracking_meta WHERE key = ? LIMIT 1;',
        [key],
      );
      return row?.value ?? null;
    });
  }

  async function setMeta(
    key: TrackingMetaKey,
    value: string,
    nowMs: number = Date.now(),
  ): Promise<void> {
    assertValidMetaKey(key);
    const db = await init();
    await runSerialized(async () => {
      await db.runAsync(
        `INSERT INTO tracking_meta (key, value, updated_at_ms)
         VALUES (?, ?, ?)
         ON CONFLICT(key) DO UPDATE SET
           value = excluded.value,
           updated_at_ms = excluded.updated_at_ms;`,
        [key, value, Math.trunc(nowMs)],
      );
    });
  }

  async function deleteMeta(key: TrackingMetaKey): Promise<void> {
    assertValidMetaKey(key);
    const db = await init();
    await runSerialized(async () => {
      await db.runAsync('DELETE FROM tracking_meta WHERE key = ?;', [key]);
    });
  }

  async function getAllMeta(): Promise<Partial<Record<TrackingMetaKey, string>>> {
    const db = await init();
    return runSerialized(async () => {
      const rows = await db.getAllAsync<{ key: string; value: string }>(
        'SELECT key, value FROM tracking_meta;',
      );
      const result: Partial<Record<TrackingMetaKey, string>> = {};
      for (const row of rows) {
        if (ALLOWED_META_KEYS.has(row.key)) {
          result[row.key as TrackingMetaKey] = row.value;
        }
      }
      return result;
    });
  }

  async function clearTrackingSessionMeta(options?: {
    clearRateLimit?: boolean;
  }): Promise<void> {
    const db = await init();
    // Preserve driver-scoped `rate_limited_until_ms` across same-driver trip
    // transitions (backend rate limit is keyed by driver.id). Clear it only on
    // logout or account switch via `clearRateLimit: true`.
    const keysToClear: TrackingMetaKey[] = [
      'active_trip_id',
      'active_driver_id',
      'active_organization_id',
      'active_session_id',
      'tracking_state',
      'last_error',
      'next_retry_at_ms',
      'consecutive_failures',
    ];
    if (options?.clearRateLimit) {
      keysToClear.push('rate_limited_until_ms', 'rate_limited_driver_id');
    }
    await runExclusiveTransaction(db, async () => {
      const placeholders = buildPlaceholders(keysToClear.length);
      await db.runAsync(
        `DELETE FROM tracking_meta WHERE key IN (${placeholders});`,
        keysToClear,
      );
    });
  }

  return {
    init,
    enqueueSample,
    getPendingSamples,
    claimBatch,
    acknowledgeSamples,
    releaseInFlightSamples,
    quarantineRejectedSamples,
    markTripSamplesExpired,
    recoverInFlightSamples,
    getQueueStatus,
    pruneExpiredSamples,
    getMeta,
    setMeta,
    deleteMeta,
    getAllMeta,
    clearTrackingSessionMeta,
  };
}

// ============================================================
// DEFAULT EXPO SQLITE SINGLETON STORE (`vifleet_tracking.db`)
// ============================================================

async function openExpoTrackingDb(): Promise<TrackingSqlDriver> {
  const SQLite = await import('expo-sqlite');
  const db = await SQLite.openDatabaseAsync(TRACKING_DB_NAME);

  return {
    execAsync: (source) => db.execAsync(source),
    runAsync: async (source, params = []) => {
      const res = await db.runAsync(source, params);
      return {
        changes: res.changes,
        lastInsertRowId: Number(res.lastInsertRowId),
      };
    },
    getFirstAsync: (source, params = []) => db.getFirstAsync(source, params),
    getAllAsync: (source, params = []) => db.getAllAsync(source, params),
    withTransactionAsync: (task) => db.withTransactionAsync(task),
  };
}

export const trackingDb = createTrackingQueueStore(openExpoTrackingDb);

export const initTrackingDatabase = () => trackingDb.init();
export const enqueueGpsSample = (input: GpsSampleInput) =>
  trackingDb.enqueueSample(input);
export const getPendingGpsSamples = (tripId: string, limit?: number) =>
  trackingDb.getPendingSamples(tripId, limit);
export const claimGpsBatch = (tripId: string, limit?: number) =>
  trackingDb.claimBatch(tripId, limit);
export const acknowledgeGpsSamples = (tripId: string, ids: readonly number[]) =>
  trackingDb.acknowledgeSamples(tripId, ids);
export const releaseInFlightGpsSamples = (
  tripId: string,
  ids: readonly number[],
  errorMessage?: string | null,
) => trackingDb.releaseInFlightSamples(tripId, ids, errorMessage);
export const quarantineRejectedGpsSamples = (
  tripId: string,
  items: readonly RejectedSampleUpdate[],
) => trackingDb.quarantineRejectedSamples(tripId, items);
export const markTripGpsSamplesExpired = (
  tripId: string,
  reason?: string | null,
) => trackingDb.markTripSamplesExpired(tripId, reason);
export const recoverInFlightGpsSamples = (tripId?: string) =>
  trackingDb.recoverInFlightSamples(tripId);
export const getGpsQueueStatus = (tripId?: string) =>
  trackingDb.getQueueStatus(tripId);
export const pruneExpiredGpsSamples = (options?: {
  nowMs?: number;
  retentionDays?: number;
}) => trackingDb.pruneExpiredSamples(options);
export const getTrackingMeta = (key: TrackingMetaKey) =>
  trackingDb.getMeta(key);
export const setTrackingMeta = (
  key: TrackingMetaKey,
  value: string,
  nowMs?: number,
) => trackingDb.setMeta(key, value, nowMs);
export const deleteTrackingMeta = (key: TrackingMetaKey) =>
  trackingDb.deleteMeta(key);
export const getAllTrackingMeta = () => trackingDb.getAllMeta();
export const clearTrackingSessionMeta = (options?: {
  clearRateLimit?: boolean;
}) => trackingDb.clearTrackingSessionMeta(options);
