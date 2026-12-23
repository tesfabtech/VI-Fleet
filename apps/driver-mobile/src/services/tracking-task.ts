import * as Location from 'expo-location';
import * as TaskManager from 'expo-task-manager';

import { getLoadedTokens } from '@/services/api-client';
import { trackingDb, type TrackingQueueStore } from '@/services/tracking-db';
import {
  LOCATION_TASK_NAME,
  normalizeExpoLocationToSample,
  type RawLocationObject,
} from '@/services/tracking-normalize';
import {
  setDefaultTrackingSyncCallbacks,
  trackingSyncWorker,
  type TrackingSyncWorker,
} from '@/services/tracking-sync';

export interface BackgroundTaskPayload {
  locations?: RawLocationObject[];
}

export interface BackgroundTaskDeps {
  store: Pick<TrackingQueueStore, 'getMeta' | 'setMeta' | 'enqueueSample'>;
  hasAuthTokens: () => Promise<boolean>;
  stopLocationUpdates: () => Promise<void>;
  triggerSync: () => Promise<unknown>;
  now?: () => number;
  onSamplesStored?: () => void;
}

export interface BackgroundTaskProcessResult {
  status:
    | 'no_locations'
    | 'stopped_unauthenticated'
    | 'stopped_no_active_trip'
    | 'processed';
  enqueued: number;
  duplicates: number;
  collisions: number;
  invalid: number;
  capacityReached: boolean;
}

/**
 * Headless background location processor safe to run without mounted React
 * components or `AuthContext`. Persists every valid fix to SQLite BEFORE
 * triggering best-effort synchronization.
 */
export async function processBackgroundLocationsPayload(
  data: BackgroundTaskPayload | null | undefined,
  deps: BackgroundTaskDeps,
): Promise<BackgroundTaskProcessResult> {
  const now = deps.now ?? Date.now;
  const locations = data?.locations;

  if (!Array.isArray(locations) || locations.length === 0) {
    return {
      status: 'no_locations',
      enqueued: 0,
      duplicates: 0,
      collisions: 0,
      invalid: 0,
      capacityReached: false,
    };
  }

  const authed = await deps.hasAuthTokens();
  if (!authed) {
    await deps.stopLocationUpdates().catch(() => undefined);
    return {
      status: 'stopped_unauthenticated',
      enqueued: 0,
      duplicates: 0,
      collisions: 0,
      invalid: 0,
      capacityReached: false,
    };
  }

  const [tripId, driverId, organizationId, clientSessionKey] =
    await Promise.all([
      deps.store.getMeta('active_trip_id'),
      deps.store.getMeta('active_driver_id'),
      deps.store.getMeta('active_organization_id'),
      deps.store.getMeta('client_session_key'),
    ]);

  if (!tripId || !driverId || !organizationId || !clientSessionKey) {
    await deps.stopLocationUpdates().catch(() => undefined);
    return {
      status: 'stopped_no_active_trip',
      enqueued: 0,
      duplicates: 0,
      collisions: 0,
      invalid: 0,
      capacityReached: false,
    };
  }

  let enqueued = 0;
  let duplicates = 0;
  let collisions = 0;
  let invalid = 0;
  let capacityReached = false;

  for (const raw of locations) {
    const sample = normalizeExpoLocationToSample(raw, {
      organizationId,
      driverId,
      tripId,
      clientSessionKey,
    });

    if (!sample) {
      invalid += 1;
      continue;
    }

    const res = await deps.store.enqueueSample(sample);
    if (res.status === 'enqueued') {
      enqueued += 1;
    } else if (res.status === 'duplicate') {
      duplicates += 1;
    } else if (res.status === 'timestamp_collision') {
      collisions += 1;
    } else if (res.status === 'capacity_reached') {
      capacityReached = true;
      await deps.store.setMeta('last_error', res.error, now());
      break;
    }
  }

  // Trigger best-effort sync AFTER persistence completes.
  if (enqueued > 0 || duplicates > 0 || collisions > 0) {
    await deps.triggerSync().catch(() => undefined);
  }

  if (enqueued > 0 || duplicates > 0 || collisions > 0 || capacityReached) {
    deps.onSamplesStored?.();
  }

  return {
    status: 'processed',
    enqueued,
    duplicates,
    collisions,
    invalid,
    capacityReached,
  };
}

let onBackgroundUpdateCallback: (() => void) | null = null;

export function registerBackgroundLocationListener(
  listener: (() => void) | null,
): void {
  onBackgroundUpdateCallback = listener;
}

export async function stopNativeBackgroundLocationUpdates(): Promise<void> {
  try {
    const started =
      await Location.hasStartedLocationUpdatesAsync(LOCATION_TASK_NAME);
    if (started) {
      await Location.stopLocationUpdatesAsync(LOCATION_TASK_NAME);
    }
  } catch {
    // Task may not be registered or platform may not support background updates.
  }
}

/**
 * Headless fallback cleanup when `tracking-sync` receives HTTP 409 or an
 * unrecoverable auth error without `tracking-controller.ts` mounted.
 * Never stops native updates belonging to a different active trip and never
 * clears unrelated metadata so the next foreground launch reconciles cleanly.
 */
export function createHeadlessSyncCleanupHandlers(deps: {
  store: Pick<TrackingQueueStore, 'getMeta' | 'setMeta'>;
  stopLocationUpdates: () => Promise<void>;
  now?: () => number;
}) {
  const now = deps.now ?? Date.now;

  return {
    onTripEnded: async (tripId: string, reason: string) => {
      const activeTripId = await deps.store.getMeta('active_trip_id');
      if (activeTripId && activeTripId !== tripId) {
        return;
      }
      await deps.stopLocationUpdates().catch(() => undefined);
      if (activeTripId === tripId) {
        await deps.store.setMeta('last_error', reason, now()).catch(() => undefined);
      }
    },
    onAuthInvalidated: async (reason: string) => {
      await deps.stopLocationUpdates().catch(() => undefined);
      await deps.store.setMeta('last_error', reason, now()).catch(() => undefined);
    },
  };
}

const headlessDefaults = createHeadlessSyncCleanupHandlers({
  store: trackingDb,
  stopLocationUpdates: stopNativeBackgroundLocationUpdates,
});
setDefaultTrackingSyncCallbacks(headlessDefaults);

export function createDefaultBackgroundTaskDeps(
  syncWorker: TrackingSyncWorker = trackingSyncWorker,
): BackgroundTaskDeps {
  return {
    store: trackingDb,
    hasAuthTokens: async () => (await getLoadedTokens()) !== null,
    stopLocationUpdates: stopNativeBackgroundLocationUpdates,
    triggerSync: () => syncWorker.syncActiveTrip(),
    onSamplesStored: () => onBackgroundUpdateCallback?.(),
  };
}

// Register task at module scope so Android headless JS and iOS background
// relaunches can invoke it before any React component mounts.
if (!TaskManager.isTaskDefined(LOCATION_TASK_NAME)) {
  TaskManager.defineTask<BackgroundTaskPayload>(
    LOCATION_TASK_NAME,
    async ({ data, error }) => {
      if (error) {
        await trackingDb
          .setMeta(
            'last_error',
            error.message || 'Background location task error.',
            Date.now(),
          )
          .catch(() => undefined);
        onBackgroundUpdateCallback?.();
        return;
      }

      await processBackgroundLocationsPayload(
        data,
        createDefaultBackgroundTaskDeps(),
      );
    },
  );
}
