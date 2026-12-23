import { getSessionEpoch, hasActiveSession } from '@/services/api-client';
import { uploadTrackingLocationsBatch } from '@/services/tracking-api';
import { trackingDb, type TrackingQueueStore } from '@/services/tracking-db';
import {
  TRACKING_CONFIG,
  computeBackoffDelayMs,
  isTripEndedRejectionReason,
  parseRetryAfterHeader,
} from '@/services/tracking-normalize';
import { ApiError, UNRECOVERABLE_AUTH_CODES } from '@/types/auth';
import type {
  GpsQueueRecord,
  RejectedSampleUpdate,
  TrackingLocationPingPayload,
  TrackingLocationsBatchPayload,
  TrackingLocationsBatchResponse,
} from '@/types/tracking';

export interface TrackingSyncOutcome {
  status:
    | 'idle'
    | 'synced'
    | 'partial'
    | 'rejected_all'
    | 'unconfirmed_batch'
    | 'trip_ended'
    | 'auth_invalidated'
    | 'rate_limited'
    | 'backoff'
    | 'error'
    | 'skipped_ownership_mismatch';
  tripId: string | null;
  accepted: number;
  deduplicated: number;
  rejected: number;
  released: number;
  remainingPending: number;
  nextRetryAtMs: number | null;
  error: string | null;
}

export interface TrackingSyncDeps {
  store: Pick<
    TrackingQueueStore,
    | 'claimBatch'
    | 'acknowledgeSamples'
    | 'releaseInFlightSamples'
    | 'quarantineRejectedSamples'
    | 'markTripSamplesExpired'
    | 'recoverInFlightSamples'
    | 'getQueueStatus'
    | 'getMeta'
    | 'setMeta'
  >;
  uploadBatch: (payload: TrackingLocationsBatchPayload) => Promise<{
    httpStatus: number;
    data: TrackingLocationsBatchResponse;
    retryAfterSeconds: number | null;
  }>;
  hasActiveSession: () => boolean;
  getSessionEpoch: () => number;
  now?: () => number;
  random?: () => number;
  onTripEnded?: (tripId: string, reason: string) => void | Promise<void>;
  onAuthInvalidated?: (reason: string) => void | Promise<void>;
  onSyncChanged?: () => void;
}

function recordToPingPayload(record: GpsQueueRecord): TrackingLocationPingPayload {
  return {
    latitude: record.latitude,
    longitude: record.longitude,
    timestamp: record.recordedAt,
    speedKmh: record.speedKmh,
    headingDeg: record.headingDeg,
    altitudeM: record.altitudeM,
    accuracyM: record.accuracyM,
    externalEventId: record.externalEventId,
  };
}

export interface SyncRequestOptions {
  /** Override backoff wait check (still respects active 429 Retry-After window). */
  force?: boolean;
  /** Optional authenticated owner guard checked before claiming/uploading. */
  expectedDriverId?: string;
  expectedOrganizationId?: string;
}

export interface TrackingSyncWorker {
  isSyncing(): boolean;
  syncActiveTrip(options?: SyncRequestOptions): Promise<TrackingSyncOutcome>;
}

export function createTrackingSyncWorker(
  deps: TrackingSyncDeps,
): TrackingSyncWorker {
  const now = deps.now ?? Date.now;
  const random = deps.random ?? Math.random;

  let activePromise: Promise<TrackingSyncOutcome> | null = null;
  let activeExpectedDriverId: string | undefined;
  let activeExpectedOrgId: string | undefined;
  let pendingFollowUpOptions: SyncRequestOptions | null = null;
  let lastBatchRequestMs = 0;

  async function runSingleSync(
    options?: SyncRequestOptions,
  ): Promise<TrackingSyncOutcome> {
    if (!deps.hasActiveSession()) {
      return {
        status: 'auth_invalidated',
        tripId: null,
        accepted: 0,
        deduplicated: 0,
        rejected: 0,
        released: 0,
        remainingPending: 0,
        nextRetryAtMs: null,
        error: 'Authentication session is not active.',
      };
    }

    const activeTripId = await deps.store.getMeta('active_trip_id');
    const activeDriverId = await deps.store.getMeta('active_driver_id');
    const activeOrgId = await deps.store.getMeta('active_organization_id');
    const clientSessionKey = await deps.store.getMeta('client_session_key');

    if (!activeTripId || !activeDriverId || !activeOrgId || !clientSessionKey) {
      return {
        status: 'idle',
        tripId: activeTripId,
        accepted: 0,
        deduplicated: 0,
        rejected: 0,
        released: 0,
        remainingPending: 0,
        nextRetryAtMs: null,
        error: null,
      };
    }

    if (
      (options?.expectedDriverId &&
        options.expectedDriverId !== activeDriverId) ||
      (options?.expectedOrganizationId &&
        options.expectedOrganizationId !== activeOrgId)
    ) {
      return {
        status: 'skipped_ownership_mismatch',
        tripId: activeTripId,
        accepted: 0,
        deduplicated: 0,
        rejected: 0,
        released: 0,
        remainingPending: (await deps.store.getQueueStatus(activeTripId)).pending,
        nextRetryAtMs: null,
        error: 'Queued trip belongs to a different driver or organization.',
      };
    }

    const currentNow = now();
    // Server HTTP 429 Retry-After window is driver-scoped and MUST be respected
    // even on manual Sync Now (`force: true`), but never leaked across drivers.
    const [rateLimitedRaw, rateLimitedDriverId] = await Promise.all([
      deps.store.getMeta('rate_limited_until_ms'),
      deps.store.getMeta('rate_limited_driver_id'),
    ]);
    if (rateLimitedDriverId && rateLimitedDriverId !== activeDriverId) {
      await deps.store.setMeta('rate_limited_until_ms', '0', currentNow);
      await deps.store.setMeta('rate_limited_driver_id', '', currentNow);
    } else {
      const rateLimitedUntilMs = rateLimitedRaw ? Number(rateLimitedRaw) : null;
      if (
        rateLimitedUntilMs !== null &&
        Number.isFinite(rateLimitedUntilMs) &&
        currentNow < rateLimitedUntilMs
      ) {
        return {
          status: 'rate_limited',
          tripId: activeTripId,
          accepted: 0,
          deduplicated: 0,
          rejected: 0,
          released: 0,
          remainingPending: (await deps.store.getQueueStatus(activeTripId)).pending,
          nextRetryAtMs: rateLimitedUntilMs,
          error: await deps.store.getMeta('last_error'),
        };
      }
    }

    const nextRetryRaw = await deps.store.getMeta('next_retry_at_ms');
    const nextRetryAtMs = nextRetryRaw ? Number(nextRetryRaw) : null;
    if (
      !options?.force &&
      nextRetryAtMs !== null &&
      Number.isFinite(nextRetryAtMs) &&
      currentNow < nextRetryAtMs
    ) {
      return {
        status: 'backoff',
        tripId: activeTripId,
        accepted: 0,
        deduplicated: 0,
        rejected: 0,
        released: 0,
        remainingPending: (await deps.store.getQueueStatus(activeTripId)).pending,
        nextRetryAtMs,
        error: await deps.store.getMeta('last_error'),
      };
    }

    // Pace consecutive batch uploads to stay below the 60 req/min backend limit.
    if (
      lastBatchRequestMs > 0 &&
      currentNow - lastBatchRequestMs < TRACKING_CONFIG.minBatchIntervalMs
    ) {
      const waitUntil = lastBatchRequestMs + TRACKING_CONFIG.minBatchIntervalMs;
      return {
        status: 'backoff',
        tripId: activeTripId,
        accepted: 0,
        deduplicated: 0,
        rejected: 0,
        released: 0,
        remainingPending: (await deps.store.getQueueStatus(activeTripId)).pending,
        nextRetryAtMs: waitUntil,
        error: null,
      };
    }

    const batch = await deps.store.claimBatch(
      activeTripId,
      TRACKING_CONFIG.maxBatchSize,
    );

    if (batch.length === 0) {
      return {
        status: 'idle',
        tripId: activeTripId,
        accepted: 0,
        deduplicated: 0,
        rejected: 0,
        released: 0,
        remainingPending: 0,
        nextRetryAtMs: null,
        error: null,
      };
    }

    // Defensive isolation check: ensure every claimed row belongs to this trip/owner.
    const mismatched = batch.some(
      (row) =>
        row.tripId !== activeTripId ||
        row.driverId !== activeDriverId ||
        row.organizationId !== activeOrgId,
    );
    if (mismatched) {
      await deps.store.releaseInFlightSamples(
        activeTripId,
        batch.map((r) => r.id),
        'Ownership mismatch detected before upload.',
      );
      return {
        status: 'skipped_ownership_mismatch',
        tripId: activeTripId,
        accepted: 0,
        deduplicated: 0,
        rejected: 0,
        released: batch.length,
        remainingPending: (await deps.store.getQueueStatus(activeTripId)).pending,
        nextRetryAtMs: null,
        error: 'Ownership mismatch detected before upload.',
      };
    }

    const claimedIds = batch.map((row) => row.id);
    // Token rotation increments `sessionEpoch` while keeping the same session
    // active, so ownership checks verify `hasActiveSession()` plus persisted
    // `(active_trip_id, active_driver_id, active_organization_id)`.
    const hasOwnerOrTripChanged = async (): Promise<boolean> => {
      const currentTripId = await deps.store.getMeta('active_trip_id');
      const currentDriverId = await deps.store.getMeta('active_driver_id');
      const currentOrgId = await deps.store.getMeta('active_organization_id');
      return (
        currentTripId !== activeTripId ||
        currentDriverId !== activeDriverId ||
        currentOrgId !== activeOrgId
      );
    };
    const hasSessionOrTripChanged = async (): Promise<boolean> => {
      if (!deps.hasActiveSession()) return true;
      return hasOwnerOrTripChanged();
    };

    try {
      lastBatchRequestMs = now();
      const { data } = await deps.uploadBatch({
        clientSessionKey,
        pings: batch.map(recordToPingPayload),
      });

      if (await hasSessionOrTripChanged()) {
        // Trip ended/switched or user logged out mid-flight: do not acknowledge rows
        // under a different context. Only rows still `in_flight` are released so
        // `expired_trip` rows created by trip completion stay expired.
        const releasedCount = await deps.store.releaseInFlightSamples(
          activeTripId,
          claimedIds,
          'Tracking context changed during upload.',
        );
        return {
          status: 'skipped_ownership_mismatch',
          tripId: activeTripId,
          accepted: 0,
          deduplicated: 0,
          rejected: 0,
          released: releasedCount,
          remainingPending: 0,
          nextRetryAtMs: null,
          error: 'Tracking context changed during upload.',
        };
      }

      // Guard against server associating batch with a different active trip than claimed.
      if (data.tripId && data.tripId !== activeTripId) {
        const mismatchReason = 'Server active trip changed; old trip samples expired.';
        await deps.store.markTripSamplesExpired(activeTripId, mismatchReason);
        if (!(await hasSessionOrTripChanged())) {
          await deps.onTripEnded?.(activeTripId, mismatchReason);
          deps.onSyncChanged?.();
        }
        return {
          status: 'trip_ended',
          tripId: activeTripId,
          accepted: 0,
          deduplicated: 0,
          rejected: 0,
          released: 0,
          remainingPending: 0,
          nextRetryAtMs: null,
          error: mismatchReason,
        };
      }

      const rawResults: unknown = (data as { results?: unknown }).results;
      const resultsArray = Array.isArray(rawResults) ? rawResults : [];
      const indexCounts = new Map<number, number>();
      const outcomesByIndex = new Map<
        number,
        (typeof data.results)[number]
      >();
      for (const item of resultsArray) {
        if (
          !item ||
          typeof item !== 'object' ||
          typeof (item as { index?: unknown }).index !== 'number' ||
          !Number.isInteger((item as { index: number }).index)
        ) {
          continue;
        }
        const idx = (item as { index: number }).index;
        if (idx < 0 || idx >= batch.length) {
          continue;
        }
        const prevCount = indexCounts.get(idx) ?? 0;
        indexCounts.set(idx, prevCount + 1);
        if (prevCount === 0) {
          outcomesByIndex.set(idx, item as (typeof data.results)[number]);
        } else {
          // Duplicate index is ambiguous: never let a later entry overwrite and delete.
          outcomesByIndex.delete(idx);
        }
      }

      const ackIds: number[] = [];
      const rejectedUpdates: RejectedSampleUpdate[] = [];
      const unreleasedIds: number[] = [];
      let accepted = 0;
      let deduplicated = 0;
      let tripEndedReason: string | null = null;

      for (let i = 0; i < batch.length; i++) {
        const row = batch[i];
        const item =
          indexCounts.get(i) === 1 ? outcomesByIndex.get(i) : undefined;

        if (!item || typeof item.status !== 'string') {
          // Missing, duplicate, or malformed server result: NEVER delete; return to pending.
          unreleasedIds.push(row.id);
          continue;
        }

        if (item.status === 'accepted') {
          ackIds.push(row.id);
          accepted += 1;
        } else if (item.status === 'deduplicated') {
          ackIds.push(row.id);
          deduplicated += 1;
        } else if (item.status === 'rejected') {
          if (isTripEndedRejectionReason(item.reason)) {
            tripEndedReason = item.reason ?? 'Trip is no longer IN_PROGRESS.';
            unreleasedIds.push(row.id);
          } else {
            rejectedUpdates.push({
              id: row.id,
              reason: item.reason ?? 'Rejected by server.',
            });
          }
        } else {
          unreleasedIds.push(row.id);
        }
      }

      let ackedCount = 0;
      if (ackIds.length > 0) {
        ackedCount = await deps.store.acknowledgeSamples(activeTripId, ackIds);
      }

      if (rejectedUpdates.length > 0) {
        await deps.store.quarantineRejectedSamples(
          activeTripId,
          rejectedUpdates,
        );
      }

      let releasedCount = 0;
      if (unreleasedIds.length > 0) {
        releasedCount = await deps.store.releaseInFlightSamples(
          activeTripId,
          unreleasedIds,
          tripEndedReason ?? 'Server response did not confirm sample.',
        );
      }

      if (tripEndedReason) {
        await deps.store.markTripSamplesExpired(activeTripId, tripEndedReason);
        const ownerOrTripChangedNow = await hasOwnerOrTripChanged();
        const sessionInactiveNow = !deps.hasActiveSession();
        if (!ownerOrTripChangedNow && !sessionInactiveNow) {
          await deps.onTripEnded?.(activeTripId, tripEndedReason);
          deps.onSyncChanged?.();
        }
        return {
          status:
            ownerOrTripChangedNow || sessionInactiveNow
              ? 'skipped_ownership_mismatch'
              : 'trip_ended',
          tripId: activeTripId,
          accepted,
          deduplicated,
          rejected: rejectedUpdates.length,
          released: releasedCount,
          remainingPending: 0,
          nextRetryAtMs: null,
          error: tripEndedReason,
        };
      }

      // Re-verify ownership/trip/session immediately BEFORE any metadata writes
      // following async SQLite operations to close the completion/logout TOCTOU.
      if (await hasSessionOrTripChanged()) {
        return {
          status: 'skipped_ownership_mismatch',
          tripId: activeTripId,
          accepted,
          deduplicated,
          rejected: rejectedUpdates.length,
          released: releasedCount,
          remainingPending: 0,
          nextRetryAtMs: null,
          error: 'Tracking context changed during upload.',
        };
      }

      const syncTs = now();
      if (data.sessionId) {
        await deps.store.setMeta('active_session_id', data.sessionId, syncTs);
      }

      // Empty, malformed, or all-ambiguous 200 OK response: NEVER reset failure
      // counters or clear active rate-limit deadlines; apply exponential backoff.
      if (
        ackIds.length === 0 &&
        rejectedUpdates.length === 0 &&
        unreleasedIds.length > 0
      ) {
        const prevFailuresRaw = await deps.store.getMeta('consecutive_failures');
        const nextFailures =
          (prevFailuresRaw ? Number(prevFailuresRaw) || 0 : 0) + 1;
        const delayMs = computeBackoffDelayMs(nextFailures, { random });
        const retryAt = syncTs + delayMs;
        const unconfirmedError = `${releasedCount || unreleasedIds.length} sample(s) could not be confirmed from server response.`;

        if (await hasSessionOrTripChanged()) {
          return {
            status: 'skipped_ownership_mismatch',
            tripId: activeTripId,
            accepted: 0,
            deduplicated: 0,
            rejected: 0,
            released: releasedCount,
            remainingPending: 0,
            nextRetryAtMs: null,
            error: 'Tracking context changed during upload.',
          };
        }

        await deps.store.setMeta(
          'consecutive_failures',
          String(nextFailures),
          syncTs,
        );
        await deps.store.setMeta('next_retry_at_ms', String(retryAt), syncTs);
        await deps.store.setMeta('last_error', unconfirmedError, syncTs);

        const remainingPending = (await deps.store.getQueueStatus(activeTripId))
          .pending;
        deps.onSyncChanged?.();

        return {
          status: 'unconfirmed_batch',
          tripId: activeTripId,
          accepted: 0,
          deduplicated: 0,
          rejected: 0,
          released: releasedCount,
          remainingPending,
          nextRetryAtMs: retryAt,
          error: unconfirmedError,
        };
      }

      if (ackedCount > 0) {
        await deps.store.setMeta('last_sync_at_ms', String(syncTs), syncTs);
      }
      await deps.store.setMeta('consecutive_failures', '0', syncTs);
      await deps.store.setMeta('next_retry_at_ms', '0', syncTs);
      await deps.store.setMeta('rate_limited_until_ms', '0', syncTs);
      await deps.store.setMeta('rate_limited_driver_id', '', syncTs);
      await deps.store.setMeta(
        'last_error',
        rejectedUpdates.length > 0
          ? `${rejectedUpdates.length} location sample(s) rejected by server.`
          : '',
        syncTs,
      );

      const remainingPending = (await deps.store.getQueueStatus(activeTripId))
        .pending;
      deps.onSyncChanged?.();

      const outcomeStatus: TrackingSyncOutcome['status'] =
        ackIds.length === 0 && rejectedUpdates.length > 0
          ? 'rejected_all'
          : rejectedUpdates.length > 0 || unreleasedIds.length > 0
            ? 'partial'
            : 'synced';

      return {
        status: outcomeStatus,
        tripId: activeTripId,
        accepted,
        deduplicated,
        rejected: rejectedUpdates.length,
        released: releasedCount,
        remainingPending,
        nextRetryAtMs: null,
        error:
          rejectedUpdates.length > 0
            ? `${rejectedUpdates.length} sample(s) rejected.`
            : unreleasedIds.length > 0
              ? `${unreleasedIds.length} sample(s) awaiting confirmation.`
              : null,
      };
    } catch (err) {
      const errorMessage =
        err instanceof Error ? err.message : 'Unable to sync GPS batch.';
      const ownerOrTripChanged = await hasOwnerOrTripChanged();
      const sessionInactive = !deps.hasActiveSession();

      // 409 Conflict: trip is no longer IN_PROGRESS on the server.
      if (err instanceof ApiError && err.status === 409) {
        // Expiring rows for the original `activeTripId` is always safe and
        // prevents old-trip samples from uploading under another trip.
        await deps.store.markTripSamplesExpired(activeTripId, errorMessage);
        if (!ownerOrTripChanged && !sessionInactive) {
          await deps.onTripEnded?.(activeTripId, errorMessage);
          deps.onSyncChanged?.();
          return {
            status: 'trip_ended',
            tripId: activeTripId,
            accepted: 0,
            deduplicated: 0,
            rejected: 0,
            released: 0,
            remainingPending: 0,
            nextRetryAtMs: null,
            error: errorMessage,
          };
        }
        return {
          status: 'skipped_ownership_mismatch',
          tripId: activeTripId,
          accepted: 0,
          deduplicated: 0,
          rejected: 0,
          released: 0,
          remainingPending: 0,
          nextRetryAtMs: null,
          error: 'Stale 409 ignored after tracking context changed.',
        };
      }

      // Always return claimed rows that are still `in_flight` for `activeTripId`
      // back to pending on non-409 failures (`expired_trip` rows stay expired).
      const releasedCount = await deps.store.releaseInFlightSamples(
        activeTripId,
        claimedIds,
        errorMessage,
      );

      // Do not pollute a newer trip's or driver's metadata after a trip switch,
      // logout, or account switch while the request was in flight.
      if (ownerOrTripChanged) {
        return {
          status: 'skipped_ownership_mismatch',
          tripId: activeTripId,
          accepted: 0,
          deduplicated: 0,
          rejected: 0,
          released: releasedCount,
          remainingPending: 0,
          nextRetryAtMs: null,
          error: 'Tracking context changed during upload.',
        };
      }

      if (
        err instanceof ApiError &&
        (err.status === 401 || err.status === 403) &&
        (sessionInactive ||
          (err.status === 401 && UNRECOVERABLE_AUTH_CODES.has(err.code)))
      ) {
        await deps.store.setMeta('last_error', errorMessage, now());
        await deps.onAuthInvalidated?.(errorMessage);
        deps.onSyncChanged?.();
        return {
          status: 'auth_invalidated',
          tripId: activeTripId,
          accepted: 0,
          deduplicated: 0,
          rejected: 0,
          released: releasedCount,
          remainingPending: (await deps.store.getQueueStatus(activeTripId)).pending,
          nextRetryAtMs: null,
          error: errorMessage,
        };
      }

      if (sessionInactive) {
        return {
          status: 'auth_invalidated',
          tripId: activeTripId,
          accepted: 0,
          deduplicated: 0,
          rejected: 0,
          released: releasedCount,
          remainingPending: (await deps.store.getQueueStatus(activeTripId)).pending,
          nextRetryAtMs: null,
          error: errorMessage,
        };
      }

      // Access denied (403) with an active session should back off to the max
      // window instead of aggressively retrying forever.
      if (err instanceof ApiError && err.status === 403) {
        const currentTs = now();
        const retryAt = currentTs + TRACKING_CONFIG.maxRateLimitDelayMs;
        await deps.store.setMeta('next_retry_at_ms', String(retryAt), currentTs);
        await deps.store.setMeta('last_error', errorMessage, currentTs);
        deps.onSyncChanged?.();
        return {
          status: 'error',
          tripId: activeTripId,
          accepted: 0,
          deduplicated: 0,
          rejected: 0,
          released: releasedCount,
          remainingPending: (await deps.store.getQueueStatus(activeTripId)).pending,
          nextRetryAtMs: retryAt,
          error: errorMessage,
        };
      }

      const prevFailuresRaw = await deps.store.getMeta('consecutive_failures');
      const nextFailures = (prevFailuresRaw ? Number(prevFailuresRaw) || 0 : 0) + 1;
      const isRateLimited = err instanceof ApiError && err.status === 429;
      const currentTs = now();
      const retryAfterSeconds = isRateLimited
        ? parseRetryAfterHeader(
            typeof err.details === 'object' &&
              err.details !== null &&
              'retryAfterSeconds' in err.details
              ? String(
                  (err.details as { retryAfterSeconds?: unknown })
                    .retryAfterSeconds ?? '',
                )
              : null,
            currentTs,
          ) ?? 60
        : null;

      const delayMs = computeBackoffDelayMs(nextFailures, {
        retryAfterSeconds,
        random,
      });
      const retryAt = currentTs + delayMs;

      await deps.store.setMeta('consecutive_failures', String(nextFailures), currentTs);
      await deps.store.setMeta('next_retry_at_ms', String(retryAt), currentTs);
      if (isRateLimited) {
        await deps.store.setMeta('rate_limited_until_ms', String(retryAt), currentTs);
        await deps.store.setMeta('rate_limited_driver_id', activeDriverId, currentTs);
      }
      await deps.store.setMeta('last_error', errorMessage, currentTs);
      deps.onSyncChanged?.();

      return {
        status: isRateLimited ? 'rate_limited' : 'error',
        tripId: activeTripId,
        accepted: 0,
        deduplicated: 0,
        rejected: 0,
        released: releasedCount,
        remainingPending: (await deps.store.getQueueStatus(activeTripId)).pending,
        nextRetryAtMs: retryAt,
        error: errorMessage,
      };
    }
  }

  function startSingleFlight(options?: SyncRequestOptions): Promise<TrackingSyncOutcome> {
    activeExpectedDriverId = options?.expectedDriverId;
    activeExpectedOrgId = options?.expectedOrganizationId;
    activePromise = runSingleSync(options).finally(() => {
      activePromise = null;
      activeExpectedDriverId = undefined;
      activeExpectedOrgId = undefined;
    });
    return activePromise;
  }

  return {
    isSyncing: () => activePromise !== null,
    syncActiveTrip: (options) => {
      if (!activePromise) {
        return startSingleFlight(options);
      }

      const isDifferentOwner =
        (options?.expectedDriverId !== undefined &&
          options.expectedDriverId !== activeExpectedDriverId) ||
        (options?.expectedOrganizationId !== undefined &&
          options.expectedOrganizationId !== activeExpectedOrgId);

      // Do not run concurrent uploads; queue a single serialized follow-up if
      // a force request or a new authenticated owner arrives mid-upload.
      // Never leak a previous owner's `force: true` flag into a new owner's follow-up.
      if (options?.force || isDifferentOwner) {
        const previousDriverId =
          pendingFollowUpOptions?.expectedDriverId ?? activeExpectedDriverId;
        const previousOrgId =
          pendingFollowUpOptions?.expectedOrganizationId ?? activeExpectedOrgId;
        const followUpOwnerChanged =
          pendingFollowUpOptions !== null &&
          ((options?.expectedDriverId !== undefined &&
            options.expectedDriverId !== previousDriverId) ||
            (options?.expectedOrganizationId !== undefined &&
              options.expectedOrganizationId !== previousOrgId));

        pendingFollowUpOptions = followUpOwnerChanged
          ? {
              ...options,
              force: Boolean(options?.force),
            }
          : {
              ...(pendingFollowUpOptions ?? {}),
              ...options,
              force: Boolean(pendingFollowUpOptions?.force || options?.force),
            };
        return activePromise.then(() => {
          if (activePromise) {
            return activePromise;
          }
          const followUp = pendingFollowUpOptions;
          pendingFollowUpOptions = null;
          return followUp ? startSingleFlight(followUp) : runSingleSync(options);
        });
      }

      return activePromise;
    },
  };
}

export function createTrackingSyncCallbackRegistry() {
  let defaultOnTripEnded:
    | ((tripId: string, reason: string) => void | Promise<void>)
    | null = null;
  let defaultOnAuthInvalidated:
    | ((reason: string) => void | Promise<void>)
    | null = null;

  let boundOnTripEnded:
    | ((tripId: string, reason: string) => void | Promise<void>)
    | null = null;
  let boundOnAuthInvalidated:
    | ((reason: string) => void | Promise<void>)
    | null = null;
  let boundOnSyncChanged: (() => void) | null = null;

  return {
    setDefaults(callbacks: {
      onTripEnded?: (tripId: string, reason: string) => void | Promise<void>;
      onAuthInvalidated?: (reason: string) => void | Promise<void>;
    }): void {
      defaultOnTripEnded = callbacks.onTripEnded ?? null;
      defaultOnAuthInvalidated = callbacks.onAuthInvalidated ?? null;
    },
    bind(callbacks: {
      onTripEnded?: (tripId: string, reason: string) => void | Promise<void>;
      onAuthInvalidated?: (reason: string) => void | Promise<void>;
      onSyncChanged?: () => void;
    }): void {
      boundOnTripEnded = callbacks.onTripEnded ?? null;
      boundOnAuthInvalidated = callbacks.onAuthInvalidated ?? null;
      boundOnSyncChanged = callbacks.onSyncChanged ?? null;
    },
    onTripEnded: (tripId: string, reason: string) =>
      (boundOnTripEnded ?? defaultOnTripEnded)?.(tripId, reason),
    onAuthInvalidated: (reason: string) =>
      (boundOnAuthInvalidated ?? defaultOnAuthInvalidated)?.(reason),
    onSyncChanged: () => boundOnSyncChanged?.(),
  };
}

const trackingSyncCallbacks = createTrackingSyncCallbackRegistry();

/**
 * Registers headless fallback callbacks (e.g. from `tracking-task.ts`) used
 * when `tracking-controller.ts` has not mounted/bound UI-aware callbacks.
 */
export function setDefaultTrackingSyncCallbacks(callbacks: {
  onTripEnded?: (tripId: string, reason: string) => void | Promise<void>;
  onAuthInvalidated?: (reason: string) => void | Promise<void>;
}): void {
  trackingSyncCallbacks.setDefaults(callbacks);
}

export function bindTrackingSyncCallbacks(callbacks: {
  onTripEnded?: (tripId: string, reason: string) => void | Promise<void>;
  onAuthInvalidated?: (reason: string) => void | Promise<void>;
  onSyncChanged?: () => void;
}): void {
  trackingSyncCallbacks.bind(callbacks);
}

export const trackingSyncWorker = createTrackingSyncWorker({
  store: trackingDb,
  uploadBatch: uploadTrackingLocationsBatch,
  hasActiveSession,
  getSessionEpoch,
  onTripEnded: (tripId, reason) =>
    trackingSyncCallbacks.onTripEnded(tripId, reason),
  onAuthInvalidated: (reason) =>
    trackingSyncCallbacks.onAuthInvalidated(reason),
  onSyncChanged: () => trackingSyncCallbacks.onSyncChanged(),
});
