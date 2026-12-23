import * as Location from 'expo-location';
import { AppState, Platform, type AppStateStatus } from 'react-native';

import {
  getSessionEpoch,
  hasActiveSession,
} from '@/services/api-client';
import { fetchDriverDashboard } from '@/services/driver-service';
import { sendTrackingHeartbeat } from '@/services/tracking-api';
import { trackingDb, type TrackingQueueStore } from '@/services/tracking-db';
import {
  LOCATION_TASK_NAME,
  TRACKING_CONFIG,
  generateStableSessionKey,
  normalizeExpoLocationToSample,
  type RawLocationObject,
} from '@/services/tracking-normalize';
import {
  bindTrackingSyncCallbacks,
  trackingSyncWorker,
  type TrackingSyncWorker,
} from '@/services/tracking-sync';
import {
  registerBackgroundLocationListener,
  stopNativeBackgroundLocationUpdates,
} from '@/services/tracking-task';
import type {
  ActiveTripTrackingContext,
  DriverTrackingUiState,
  LocationPermissionSnapshot,
  TrackingHeartbeatAction,
  TrackingHeartbeatResponse,
  TrackingStatusSnapshot,
} from '@/types/tracking';

export interface TrackingLocationAdapter {
  getPermissionSnapshot(): Promise<LocationPermissionSnapshot>;
  requestForegroundPermissions(): Promise<{
    granted: boolean;
    canAskAgain: boolean;
  }>;
  requestBackgroundPermissions(): Promise<{
    granted: boolean;
    canAskAgain: boolean;
  }>;
  isBackgroundTrackingActive(): Promise<boolean>;
  startBackgroundUpdates(): Promise<void>;
  stopBackgroundUpdates(): Promise<void>;
  startForegroundWatch(
    onLocation: (location: RawLocationObject) => void,
    onError?: (message: string) => void,
  ): Promise<void>;
  stopForegroundWatch(): Promise<void>;
}

export interface TrackingControllerDeps {
  store: TrackingQueueStore;
  syncWorker: TrackingSyncWorker;
  location: TrackingLocationAdapter;
  sendHeartbeat: (payload: {
    action: TrackingHeartbeatAction;
    clientSessionKey: string;
  }) => Promise<TrackingHeartbeatResponse>;
  fetchActiveTrip: () => Promise<ActiveTripTrackingContext | null>;
  hasActiveSession: () => boolean;
  getSessionEpoch: () => number;
  getAppState?: () => AppStateStatus | string;
  logoutHeartbeatTimeoutMs?: number;
  now?: () => number;
}

export interface TrackingController {
  getSnapshot(): TrackingStatusSnapshot;
  subscribe(listener: (snapshot: TrackingStatusSnapshot) => void): () => void;
  startTrackingForTrip(context: ActiveTripTrackingContext): Promise<void>;
  pauseTracking(): Promise<void>;
  resumeTracking(): Promise<void>;
  requestPermissionUpgrade(): Promise<void>;
  handleTripCompleted(tripId: string): Promise<void>;
  handleTripEndedRemotely(tripId: string, reason?: string): Promise<void>;
  handleLogout(): Promise<void>;
  handleAuthInvalidated(): Promise<void>;
  reconcileWithBackend(authContext: {
    driverId: string;
    organizationId: string;
  }): Promise<void>;
  handleNetworkReconnected(): Promise<void>;
  handleAppBackgrounded(): Promise<void>;
  triggerSyncNow(): Promise<void>;
  refreshSnapshot(): Promise<void>;
}

function defaultSnapshot(): TrackingStatusSnapshot {
  return {
    state: 'stopped',
    activeTripId: null,
    routeLabel: null,
    sessionId: null,
    foregroundGranted: false,
    backgroundGranted: false,
    servicesEnabled: true,
    canAskAgainForeground: true,
    canAskAgainBackground: true,
    isUserPaused: false,
    syncInProgress: false,
    pendingCount: 0,
    inFlightCount: 0,
    rejectedCount: 0,
    expiredCount: 0,
    maxQueueRows: TRACKING_CONFIG.maxQueueRows,
    isNearCapacity: false,
    isAtCapacity: false,
    lastCollectedAtMs: null,
    lastSyncAtMs: null,
    nextRetryAtMs: null,
    lastError: null,
  };
}

function deriveUiState(params: {
  activeTripId: string | null;
  isUserPaused: boolean;
  servicesEnabled: boolean;
  foregroundGranted: boolean;
  backgroundGranted: boolean;
  backgroundRunning: boolean;
  foregroundRunning: boolean;
  pendingCount: number;
  nextRetryAtMs: number | null;
  lastError: string | null;
  nowMs: number;
  starting: boolean;
}): DriverTrackingUiState {
  if (!params.activeTripId) return 'stopped';
  if (params.starting) return 'starting';
  if (params.isUserPaused) return 'paused';
  if (!params.servicesEnabled || !params.foregroundGranted) {
    return 'permission_required';
  }
  if (
    params.pendingCount > 0 &&
    params.nextRetryAtMs !== null &&
    params.nextRetryAtMs > params.nowMs
  ) {
    return 'offline_backoff';
  }
  if (!params.backgroundGranted && params.foregroundRunning) {
    return 'foreground_only';
  }
  if (params.pendingCount > 0 && !params.backgroundRunning && !params.foregroundRunning) {
    return 'sync_pending';
  }
  if (params.backgroundRunning) {
    return params.pendingCount > 0 && params.lastError
      ? 'sync_pending'
      : 'active';
  }
  if (params.foregroundRunning) {
    return 'foreground_only';
  }
  return params.pendingCount > 0 ? 'sync_pending' : 'stopped';
}

export function createTrackingController(
  deps: TrackingControllerDeps,
): TrackingController {
  const now = deps.now ?? Date.now;
  const getAppState = deps.getAppState ?? (() => AppState.currentState);
  const logoutHeartbeatTimeoutMs = deps.logoutHeartbeatTimeoutMs ?? 2_500;
  const listeners = new Set<(snapshot: TrackingStatusSnapshot) => void>();

  let snapshot: TrackingStatusSnapshot = defaultSnapshot();
  let transitionChain: Promise<void> = Promise.resolve();
  let lifecycleSeq = 0;
  let routeLabel: string | null = null;
  let lastCollectedAtMs: number | null = null;
  let foregroundActive = false;
  let isStarting = false;
  let lastHeartbeatKey = '';
  let lastHeartbeatAtMs = 0;
  let cachedPermissions: LocationPermissionSnapshot = {
    foregroundGranted: false,
    backgroundGranted: false,
    servicesEnabled: true,
    canAskAgainForeground: true,
    canAskAgainBackground: true,
  };

  function emit(): void {
    for (const listener of listeners) {
      listener(snapshot);
    }
  }

  function enqueueTransition<T>(task: () => Promise<T>): Promise<T> {
    const run = transitionChain.then(task, task);
    transitionChain = run.then(
      () => undefined,
      () => undefined,
    );
    return run;
  }

  async function ensureStableSessionKey(): Promise<string> {
    const existing = await deps.store.getMeta('client_session_key');
    if (existing && existing.trim().length > 0) {
      return existing.trim();
    }
    const generated = generateStableSessionKey();
    await deps.store.setMeta('client_session_key', generated, now());
    return generated;
  }

  async function refreshPermissions(): Promise<LocationPermissionSnapshot> {
    try {
      cachedPermissions = await deps.location.getPermissionSnapshot();
    } catch {
      // Keep prior cached snapshot on transient native API failure.
    }
    return cachedPermissions;
  }

  async function refreshSnapshot(): Promise<void> {
    try {
      const [
        activeTripId,
        activeDriverId,
        sessionId,
        trackingStateMeta,
        lastSyncRaw,
        nextRetryRaw,
        rateLimitedRaw,
        rateLimitedDriverId,
        lastErrorRaw,
      ] = await Promise.all([
        deps.store.getMeta('active_trip_id'),
        deps.store.getMeta('active_driver_id'),
        deps.store.getMeta('active_session_id'),
        deps.store.getMeta('tracking_state'),
        deps.store.getMeta('last_sync_at_ms'),
        deps.store.getMeta('next_retry_at_ms'),
        deps.store.getMeta('rate_limited_until_ms'),
        deps.store.getMeta('rate_limited_driver_id'),
        deps.store.getMeta('last_error'),
      ]);

      const queueStatus = await deps.store.getQueueStatus(
        activeTripId ?? undefined,
      );
      const backgroundRunning = activeTripId
        ? await deps.location.isBackgroundTrackingActive().catch(() => false)
        : false;
      const isUserPaused = trackingStateMeta === 'paused';
      const lastSyncAtMs = lastSyncRaw ? Number(lastSyncRaw) || null : null;
      const backoffUntilMs =
        nextRetryRaw && Number(nextRetryRaw) > 0 ? Number(nextRetryRaw) : null;
      const rateLimitApplies =
        !rateLimitedDriverId ||
        !activeDriverId ||
        rateLimitedDriverId === activeDriverId;
      const rateLimitedUntilMs =
        rateLimitApplies && rateLimitedRaw && Number(rateLimitedRaw) > 0
          ? Number(rateLimitedRaw)
          : null;
      const nextRetryAtMs =
        backoffUntilMs !== null && rateLimitedUntilMs !== null
          ? Math.max(backoffUntilMs, rateLimitedUntilMs)
          : (rateLimitedUntilMs ?? backoffUntilMs);
      const lastError = lastErrorRaw?.trim() ? lastErrorRaw.trim() : null;

      const currentNow = now();
      const uiState = deriveUiState({
        activeTripId,
        isUserPaused,
        servicesEnabled: cachedPermissions.servicesEnabled,
        foregroundGranted: cachedPermissions.foregroundGranted,
        backgroundGranted: cachedPermissions.backgroundGranted,
        backgroundRunning,
        foregroundRunning: foregroundActive,
        pendingCount: queueStatus.pending + queueStatus.inFlight,
        nextRetryAtMs,
        lastError,
        nowMs: currentNow,
        starting: isStarting,
      });

      const isNearCapacity =
        queueStatus.total >=
        Math.floor(queueStatus.maxQueueRows * TRACKING_CONFIG.nearCapacityRatio);

      snapshot = {
        state: uiState,
        activeTripId,
        routeLabel: activeTripId ? routeLabel : null,
        sessionId,
        foregroundGranted: cachedPermissions.foregroundGranted,
        backgroundGranted: cachedPermissions.backgroundGranted,
        servicesEnabled: cachedPermissions.servicesEnabled,
        canAskAgainForeground: cachedPermissions.canAskAgainForeground,
        canAskAgainBackground: cachedPermissions.canAskAgainBackground,
        isUserPaused,
        syncInProgress: deps.syncWorker.isSyncing(),
        pendingCount: queueStatus.pending,
        inFlightCount: queueStatus.inFlight,
        rejectedCount: queueStatus.rejected,
        expiredCount: queueStatus.expiredTrip,
        maxQueueRows: queueStatus.maxQueueRows,
        isNearCapacity,
        isAtCapacity: queueStatus.isAtCapacity,
        lastCollectedAtMs,
        lastSyncAtMs,
        nextRetryAtMs,
        lastError,
      };
      emit();
    } catch {
      // Never crash caller UI on transient SQLite snapshot read failure.
    }
  }

  async function sendThrottledHeartbeat(
    action: TrackingHeartbeatAction,
    tripId: string,
    clientSessionKey: string,
    force = false,
  ): Promise<void> {
    if (!deps.hasActiveSession()) return;
    const key = `${tripId}:${action}`;
    const currentNow = now();
    if (
      !force &&
      key === lastHeartbeatKey &&
      currentNow - lastHeartbeatAtMs < TRACKING_CONFIG.minHeartbeatIntervalMs
    ) {
      return;
    }

    const seqAtSend = lifecycleSeq;
    try {
      const res = await deps.sendHeartbeat({ action, clientSessionKey });
      if (seqAtSend !== lifecycleSeq || !deps.hasActiveSession()) {
        return;
      }
      lastHeartbeatKey = key;
      lastHeartbeatAtMs = now();
      if (action !== 'STOP' && res.sessionId) {
        await deps.store.setMeta('active_session_id', res.sessionId, now());
      }
    } catch {
      // Heartbeat is best-effort; location sync and later reconciles remain authoritative.
    }
  }

  async function stopAllNativeUpdates(): Promise<void> {
    foregroundActive = false;
    await Promise.all([
      deps.location.stopBackgroundUpdates().catch(() => undefined),
      deps.location.stopForegroundWatch().catch(() => undefined),
    ]);
  }

  async function persistForegroundFix(
    raw: RawLocationObject,
    seqAtStart: number,
  ): Promise<void> {
    if (seqAtStart !== lifecycleSeq || !deps.hasActiveSession()) return;

    const [tripId, driverId, organizationId, clientSessionKey] =
      await Promise.all([
        deps.store.getMeta('active_trip_id'),
        deps.store.getMeta('active_driver_id'),
        deps.store.getMeta('active_organization_id'),
        deps.store.getMeta('client_session_key'),
      ]);

    if (
      seqAtStart !== lifecycleSeq ||
      !tripId ||
      !driverId ||
      !organizationId ||
      !clientSessionKey
    ) {
      return;
    }

    const sample = normalizeExpoLocationToSample(raw, {
      organizationId,
      driverId,
      tripId,
      clientSessionKey,
    });
    if (!sample) return;

    const enqueued = await deps.store.enqueueSample(sample);
    if (enqueued.status === 'enqueued') {
      lastCollectedAtMs = sample.recordedAtMs;
    } else if (enqueued.status === 'capacity_reached') {
      await deps.store.setMeta('last_error', enqueued.error, now());
    }
    await refreshSnapshot();
    void deps.syncWorker.syncActiveTrip();
  }

  async function startCollectorsForPermissions(
    perms: LocationPermissionSnapshot,
    seqAtStart: number,
  ): Promise<'background' | 'foreground' | 'denied'> {
    if (seqAtStart !== lifecycleSeq) return 'denied';
    if (!perms.servicesEnabled || !perms.foregroundGranted) {
      await stopAllNativeUpdates();
      return 'denied';
    }

    if (perms.backgroundGranted) {
      await deps.location.stopForegroundWatch().catch(() => undefined);
      foregroundActive = false;
      const alreadyRunning = await deps.location
        .isBackgroundTrackingActive()
        .catch(() => false);
      if (!alreadyRunning) {
        await deps.location.startBackgroundUpdates();
      }
      return 'background';
    }

    // Foreground-only fallback when background permission is not granted.
    await deps.location.stopBackgroundUpdates().catch(() => undefined);
    if (!foregroundActive) {
      foregroundActive = true;
      await deps.location.startForegroundWatch(
        (loc) => {
          void persistForegroundFix(loc, seqAtStart);
        },
        (msg) => {
          void deps.store.setMeta('last_error', msg, now()).then(refreshSnapshot);
        },
      );
    }
    return 'foreground';
  }

  async function requestPermissionsStepByStep(): Promise<LocationPermissionSnapshot> {
    const initial = await refreshPermissions();
    if (!initial.servicesEnabled) {
      return initial;
    }

    let fgGranted = initial.foregroundGranted;
    let canAskFg = initial.canAskAgainForeground;
    if (!fgGranted && canAskFg) {
      const fgRes = await deps.location.requestForegroundPermissions();
      fgGranted = fgRes.granted;
      canAskFg = fgRes.canAskAgain;
    }

    if (!fgGranted) {
      cachedPermissions = {
        ...initial,
        foregroundGranted: false,
        canAskAgainForeground: canAskFg,
      };
      return cachedPermissions;
    }

    // Android 11+ and iOS require foreground permission FIRST, then a separate
    // background ("Always") permission request.
    let bgGranted = initial.backgroundGranted;
    let canAskBg = initial.canAskAgainBackground;
    if (!bgGranted && canAskBg) {
      const bgRes = await deps.location.requestBackgroundPermissions();
      bgGranted = bgRes.granted;
      canAskBg = bgRes.canAskAgain;
    }

    cachedPermissions = {
      servicesEnabled: initial.servicesEnabled,
      foregroundGranted: fgGranted,
      backgroundGranted: bgGranted,
      canAskAgainForeground: canAskFg,
      canAskAgainBackground: canAskBg,
    };
    return cachedPermissions;
  }

  async function clearEndedTripInternal(
    tripId: string,
    reason: string,
    sendStopHeartbeat: boolean,
  ): Promise<void> {
    const activeTripId = await deps.store.getMeta('active_trip_id');
    await deps.store.markTripSamplesExpired(tripId, reason);

    // Guard against stale callbacks from an ended/superseded trip interrupting
    // a newer active trip or firing a STOP heartbeat for the wrong trip.
    if (!activeTripId || activeTripId !== tripId) {
      await refreshSnapshot();
      return;
    }

    lifecycleSeq += 1;
    await stopAllNativeUpdates();

    if (sendStopHeartbeat && deps.hasActiveSession()) {
      const key = await deps.store.getMeta('client_session_key');
      if (key) {
        await sendThrottledHeartbeat('STOP', tripId, key, true);
      }
    }

    await deps.store.clearTrackingSessionMeta();
    routeLabel = null;
    lastCollectedAtMs = null;
    lastHeartbeatKey = '';
    lastHeartbeatAtMs = 0;
    await refreshSnapshot();
  }

  async function startTrackingForTripInternal(
    context: ActiveTripTrackingContext,
    options?: {
      promptPermissions?: boolean;
      forceHeartbeat?: boolean;
      clearError?: boolean;
    },
  ): Promise<void> {
    if (!deps.hasActiveSession()) return;

    const existingTripId = await deps.store.getMeta('active_trip_id');
    const existingDriverId = await deps.store.getMeta('active_driver_id');
    if (existingDriverId && existingDriverId !== context.driverId) {
      await deps.store.deleteMeta('rate_limited_until_ms');
      await deps.store.deleteMeta('rate_limited_driver_id');
    }
    if (existingTripId && existingTripId !== context.tripId) {
      // Never allow buffered samples from an old trip to mingle with a new trip.
      await deps.store.markTripSamplesExpired(
        existingTripId,
        'Replaced by a new active trip.',
      );
      await stopAllNativeUpdates();
    }

    const seqAtStart = ++lifecycleSeq;
    isStarting = true;
    routeLabel = context.routeLabel ?? routeLabel;
    const sessionKey = await ensureStableSessionKey();

    if (seqAtStart !== lifecycleSeq || !deps.hasActiveSession()) {
      isStarting = false;
      return;
    }

    await Promise.all([
      deps.store.setMeta('active_trip_id', context.tripId, now()),
      deps.store.setMeta('active_driver_id', context.driverId, now()),
      deps.store.setMeta('active_organization_id', context.organizationId, now()),
      deps.store.setMeta('tracking_state', 'active', now()),
      ...(options?.clearError !== false
        ? [deps.store.setMeta('last_error', '', now())]
        : []),
    ]);
    await refreshSnapshot();

    try {
      const perms =
        options?.promptPermissions === false
          ? await refreshPermissions()
          : await requestPermissionsStepByStep();

      if (seqAtStart !== lifecycleSeq || !deps.hasActiveSession()) {
        await stopAllNativeUpdates();
        return;
      }

      const mode = await startCollectorsForPermissions(perms, seqAtStart);

      if (seqAtStart !== lifecycleSeq || !deps.hasActiveSession()) {
        await stopAllNativeUpdates();
        return;
      }

      if (mode === 'denied') {
        const errorMsg = !perms.servicesEnabled
          ? 'Location services are disabled on this device.'
          : 'Location permission is required to record trip GPS.';
        await deps.store.setMeta('last_error', errorMsg, now());
        await sendThrottledHeartbeat(
          'PERMISSION_DENIED',
          context.tripId,
          sessionKey,
          Boolean(options?.forceHeartbeat),
        );
      } else {
        await sendThrottledHeartbeat(
          'HEARTBEAT',
          context.tripId,
          sessionKey,
          Boolean(options?.forceHeartbeat),
        );
      }
    } finally {
      isStarting = false;
    }

    await refreshSnapshot();
    void deps.syncWorker
      .syncActiveTrip({
        expectedDriverId: context.driverId,
        expectedOrganizationId: context.organizationId,
      })
      .catch(() => undefined);
  }

  return {
    getSnapshot: () => snapshot,
    subscribe: (listener) => {
      listeners.add(listener);
      listener(snapshot);
      return () => {
        listeners.delete(listener);
      };
    },

    startTrackingForTrip: (context) =>
      enqueueTransition(() =>
        startTrackingForTripInternal(context, {
          promptPermissions: true,
          forceHeartbeat: true,
        }),
      ),

    pauseTracking: () =>
      enqueueTransition(async () => {
        const tripId = await deps.store.getMeta('active_trip_id');
        if (!tripId) {
          await refreshSnapshot();
          return;
        }
        lifecycleSeq += 1;
        await stopAllNativeUpdates();
        await deps.store.setMeta('tracking_state', 'paused', now());

        const key = await ensureStableSessionKey();
        await sendThrottledHeartbeat('PAUSE', tripId, key, true);
        await refreshSnapshot();
      }),

    resumeTracking: () =>
      enqueueTransition(async () => {
        const [tripId, driverId, organizationId] = await Promise.all([
          deps.store.getMeta('active_trip_id'),
          deps.store.getMeta('active_driver_id'),
          deps.store.getMeta('active_organization_id'),
        ]);
        if (!tripId || !driverId || !organizationId) {
          await refreshSnapshot();
          return;
        }
        await startTrackingForTripInternal(
          { tripId, driverId, organizationId, routeLabel },
          { promptPermissions: true, forceHeartbeat: true },
        );
      }),

    requestPermissionUpgrade: () =>
      enqueueTransition(async () => {
        const [tripId, driverId, organizationId, trackingState] =
          await Promise.all([
            deps.store.getMeta('active_trip_id'),
            deps.store.getMeta('active_driver_id'),
            deps.store.getMeta('active_organization_id'),
            deps.store.getMeta('tracking_state'),
          ]);
        await requestPermissionsStepByStep();
        if (
          tripId &&
          driverId &&
          organizationId &&
          trackingState !== 'paused' &&
          deps.hasActiveSession()
        ) {
          await startTrackingForTripInternal(
            { tripId, driverId, organizationId, routeLabel },
            { promptPermissions: false, forceHeartbeat: true },
          );
        } else {
          await refreshSnapshot();
        }
      }),

    handleTripCompleted: (tripId) =>
      enqueueTransition(() =>
        clearEndedTripInternal(tripId, 'Trip completed.', true),
      ),

    handleTripEndedRemotely: (tripId, reason) =>
      enqueueTransition(() =>
        clearEndedTripInternal(
          tripId,
          reason ?? 'Trip is no longer IN_PROGRESS on server.',
          false,
        ),
      ),

    handleLogout: async () => {
      // Immediately invalidate any in-flight start/reconcile transition and stop
      // native updates so a hung network reconcile cannot block local sign-out.
      lifecycleSeq += 1;
      const [tripId, key] = await Promise.all([
        deps.store.getMeta('active_trip_id'),
        deps.store.getMeta('client_session_key'),
      ]);
      await stopAllNativeUpdates();

      if (tripId && key && deps.hasActiveSession()) {
        let timer: ReturnType<typeof setTimeout> | undefined;
        await Promise.race([
          sendThrottledHeartbeat('STOP', tripId, key, true),
          new Promise<void>((resolve) => {
            timer = setTimeout(resolve, logoutHeartbeatTimeoutMs);
          }),
        ]);
        if (timer) clearTimeout(timer);
      }

      // Preserve any queued pending rows in SQLite scoped by (tripId, driverId, orgId)
      // so they are never silently dropped—and never uploaded under another account.
      // Clear rate-limit metadata on logout so a different driver signing in is unaffected.
      await deps.store.clearTrackingSessionMeta({ clearRateLimit: true });
      routeLabel = null;
      lastCollectedAtMs = null;
      lastHeartbeatKey = '';
      lastHeartbeatAtMs = 0;
      await refreshSnapshot();
    },

    handleAuthInvalidated: () =>
      enqueueTransition(async () => {
        lifecycleSeq += 1;
        await stopAllNativeUpdates();
        routeLabel = null;
        lastHeartbeatKey = '';
        lastHeartbeatAtMs = 0;
        await deps.store.setMeta(
          'last_error',
          'Session expired. Sign in again to resume GPS sync.',
          now(),
        );
        await refreshSnapshot();
      }),

    reconcileWithBackend: (authContext) =>
      enqueueTransition(async () => {
        const seqAtReconcile = lifecycleSeq;
        // Only recover interrupted `in_flight` rows when no active upload is running.
        if (!deps.syncWorker.isSyncing()) {
          await deps.store.recoverInFlightSamples();
        }
        await deps.store.pruneExpiredSamples({ nowMs: now() });
        await refreshPermissions();

        if (seqAtReconcile !== lifecycleSeq || !deps.hasActiveSession()) {
          await stopAllNativeUpdates();
          await refreshSnapshot();
          return;
        }

        const [storedTripId, storedDriverId, storedOrgId, storedState] =
          await Promise.all([
            deps.store.getMeta('active_trip_id'),
            deps.store.getMeta('active_driver_id'),
            deps.store.getMeta('active_organization_id'),
            deps.store.getMeta('tracking_state'),
          ]);

        // If stored active tracking belongs to a different driver/org (account switch),
        // stop immediately and clear active session pointers (including old driver's
        // rate limit) without deleting old queued rows.
        if (
          storedTripId &&
          (storedDriverId !== authContext.driverId ||
            storedOrgId !== authContext.organizationId)
        ) {
          await stopAllNativeUpdates();
          await deps.store.clearTrackingSessionMeta({ clearRateLimit: true });
          routeLabel = null;
        }

        let activeTrip: ActiveTripTrackingContext | null = null;
        try {
          activeTrip = await deps.fetchActiveTrip();
        } catch {
          // Offline during reconcile: keep existing state safe, refresh UI snapshot.
          await refreshSnapshot();
          return;
        }

        if (seqAtReconcile !== lifecycleSeq || !deps.hasActiveSession()) {
          await stopAllNativeUpdates();
          await refreshSnapshot();
          return;
        }
        const currentDriverAfterFetch = await deps.store.getMeta('active_driver_id');
        if (
          currentDriverAfterFetch &&
          currentDriverAfterFetch !== authContext.driverId
        ) {
          await stopAllNativeUpdates();
          await refreshSnapshot();
          return;
        }

        if (!activeTrip) {
          if (
            storedTripId &&
            storedDriverId === authContext.driverId &&
            storedOrgId === authContext.organizationId
          ) {
            await clearEndedTripInternal(
              storedTripId,
              'Trip is no longer IN_PROGRESS on server.',
              false,
            );
          } else {
            await stopAllNativeUpdates();
            await deps.store.clearTrackingSessionMeta();
            routeLabel = null;
            await refreshSnapshot();
          }
          return;
        }

        // Backend confirmed active trip matches stored trip and driver explicitly paused it.
        if (
          storedTripId === activeTrip.tripId &&
          storedDriverId === authContext.driverId &&
          storedOrgId === authContext.organizationId &&
          storedState === 'paused'
        ) {
          routeLabel = activeTrip.routeLabel ?? routeLabel;
          await stopAllNativeUpdates();
          await refreshSnapshot();
          // Still flush already-buffered samples from before the pause if online.
          void deps.syncWorker
            .syncActiveTrip({
              expectedDriverId: authContext.driverId,
              expectedOrganizationId: authContext.organizationId,
            })
            .catch(() => undefined);
          return;
        }

        await startTrackingForTripInternal(activeTrip, {
          promptPermissions: false,
          forceHeartbeat: false,
          clearError: false,
        });
      }),

    handleNetworkReconnected: async () => {
      if (!deps.hasActiveSession()) return;
      const activeTripId = await deps.store.getMeta('active_trip_id');
      if (!activeTripId) return;
      await deps.syncWorker.syncActiveTrip();
      await refreshSnapshot();
    },

    handleAppBackgrounded: () =>
      enqueueTransition(async () => {
        // Check live AppState when the queued handler executes so a delayed
        // background event (e.g. from Android/iOS permission settings) cannot
        // stop a foreground watcher started after returning to foreground.
        const currentState = getAppState();
        if (currentState !== 'background' && currentState !== 'inactive') {
          return;
        }
        if (foregroundActive && !cachedPermissions.backgroundGranted) {
          lifecycleSeq += 1;
          foregroundActive = false;
          await deps.location.stopForegroundWatch().catch(() => undefined);
          await refreshSnapshot();
        }
      }),

    triggerSyncNow: async () => {
      if (!deps.hasActiveSession()) return;
      await deps.syncWorker.syncActiveTrip({ force: true });
      await refreshSnapshot();
    },

    refreshSnapshot,
  };
}

// ============================================================
// DEFAULT EXPO LOCATION ADAPTER & SINGLETON CONTROLLER
// ============================================================

let foregroundSubscription: Location.LocationSubscription | null = null;

const expoLocationAdapter: TrackingLocationAdapter = {
  getPermissionSnapshot: async () => {
    const [servicesEnabled, fg, bg] = await Promise.all([
      Location.hasServicesEnabledAsync().catch(() => false),
      Location.getForegroundPermissionsAsync(),
      Location.getBackgroundPermissionsAsync().catch(() => ({
        granted: false,
        canAskAgain: false,
      })),
    ]);
    return {
      servicesEnabled,
      foregroundGranted: fg.granted,
      backgroundGranted: bg.granted,
      canAskAgainForeground: fg.canAskAgain,
      canAskAgainBackground: bg.canAskAgain,
    };
  },
  requestForegroundPermissions: async () => {
    const res = await Location.requestForegroundPermissionsAsync();
    return { granted: res.granted, canAskAgain: res.canAskAgain };
  },
  requestBackgroundPermissions: async () => {
    const res = await Location.requestBackgroundPermissionsAsync();
    return { granted: res.granted, canAskAgain: res.canAskAgain };
  },
  isBackgroundTrackingActive: async () => {
    try {
      return await Location.hasStartedLocationUpdatesAsync(LOCATION_TASK_NAME);
    } catch {
      return false;
    }
  },
  startBackgroundUpdates: async () => {
    await Location.startLocationUpdatesAsync(LOCATION_TASK_NAME, {
      accuracy: Location.Accuracy.High,
      timeInterval: TRACKING_CONFIG.timeIntervalMs,
      distanceInterval: TRACKING_CONFIG.distanceIntervalMeters,
      deferredUpdatesInterval: TRACKING_CONFIG.deferredUpdatesIntervalMs,
      deferredUpdatesDistance: TRACKING_CONFIG.deferredUpdatesDistanceMeters,
      pausesUpdatesAutomatically: false,
      showsBackgroundLocationIndicator: true,
      ...(Platform.OS === 'android'
        ? {
            foregroundService: {
              notificationTitle: 'VI-Fleet Trip Tracking Active',
              notificationBody:
                'Recording GPS location for your active trip.',
              notificationColor: '#142B45',
              killServiceOnDestroy: false,
            },
          }
        : {}),
    });
  },
  stopBackgroundUpdates: stopNativeBackgroundLocationUpdates,
  startForegroundWatch: async (onLocation, onError) => {
    if (foregroundSubscription) {
      foregroundSubscription.remove();
      foregroundSubscription = null;
    }
    foregroundSubscription = await Location.watchPositionAsync(
      {
        accuracy: Location.Accuracy.High,
        timeInterval: TRACKING_CONFIG.timeIntervalMs,
        distanceInterval: TRACKING_CONFIG.distanceIntervalMeters,
      },
      (loc) => {
        onLocation(loc);
      },
      (message) => {
        onError?.(message);
      },
    );
  },
  stopForegroundWatch: async () => {
    if (foregroundSubscription) {
      foregroundSubscription.remove();
      foregroundSubscription = null;
    }
  },
};

export const trackingController = createTrackingController({
  store: trackingDb,
  syncWorker: trackingSyncWorker,
  location: expoLocationAdapter,
  sendHeartbeat: sendTrackingHeartbeat,
  fetchActiveTrip: async () => {
    const dashboard = await fetchDriverDashboard();
    const active = dashboard.activeTrip;
    if (!active || active.status !== 'IN_PROGRESS') {
      return null;
    }
    return {
      tripId: active.id,
      organizationId: active.organizationId,
      driverId: active.driverId,
      vehicleId: active.vehicleId,
      routeLabel: `${active.transportationRequest.origin} → ${active.transportationRequest.destination}`,
    };
  },
  hasActiveSession,
  getSessionEpoch,
});

// Wire background task & sync callbacks into the singleton controller.
registerBackgroundLocationListener(() => {
  void trackingController.refreshSnapshot();
});

bindTrackingSyncCallbacks({
  onTripEnded: (tripId, reason) =>
    trackingController.handleTripEndedRemotely(tripId, reason),
  onAuthInvalidated: () => trackingController.handleAuthInvalidated(),
  onSyncChanged: () => {
    void trackingController.refreshSnapshot();
  },
});
