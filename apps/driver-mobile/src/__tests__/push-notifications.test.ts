import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';

import {
  ANDROID_NOTIFICATION_CHANNEL_CONFIG,
  createPushNotificationManager,
  isValidExpoPushTokenFormat,
  parseSafeNotificationDestination,
  type PushNotificationManagerDeps,
} from '@/services/push-notifications';
import {
  createTrackingController,
  type TrackingLocationAdapter,
} from '@/services/tracking-controller';
import {
  createTrackingQueueStore,
  type SqlBindValue,
  type TrackingSqlDriver,
} from '@/services/tracking-db';
import { createTrackingSyncWorker } from '@/services/tracking-sync';
import type { NotificationPermissionSnapshot } from '@/types/notifications';

const VALID_TRIP_ID = '11111111-2222-4333-8444-555555555555';
const VALID_NOTIF_ID = 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee';
const TOKEN_1 = 'ExponentPushToken[mobile_test_token_111111]';
const TOKEN_2 = 'ExponentPushToken[mobile_test_token_222222]';

function makeManagerDeps(overrides?: Partial<PushNotificationManagerDeps>) {
  const registered: Array<{ token: string; platform: string }> = [];
  const deactivated: Array<{ token?: string | null; reason?: string }> = [];
  let perm: NotificationPermissionSnapshot = {
    status: 'undetermined',
    canAskAgain: true,
  };
  let requestCalls = 0;
  let tokenValue: string | null = TOKEN_1;
  let sessionActive = true;

  const deps: PushNotificationManagerDeps = {
    getPermissionsAsync: async () => perm,
    requestPermissionsAsync: async () => {
      requestCalls += 1;
      return perm;
    },
    getExpoPushTokenAsync: async () => tokenValue,
    getProjectId: () => '0b80e7bd-6c8c-429c-bd1f-68e6e7681eff',
    getPlatform: () => 'ANDROID',
    getDeviceName: () => 'Pixel Test',
    getAppVersion: () => '1.0.0',
    registerTokenWithBackend: async (payload) => {
      registered.push({ token: payload.expoPushToken, platform: payload.platform });
    },
    deactivateTokenWithBackend: async (params) => {
      deactivated.push({ token: params.expoPushToken, reason: params.reason });
    },
    hasActiveSession: () => sessionActive,
    ...overrides,
  };

  return {
    deps,
    registered,
    deactivated,
    setPerm: (next: NotificationPermissionSnapshot) => {
      perm = next;
    },
    setToken: (next: string | null) => {
      tokenValue = next;
    },
    setSessionActive: (next: boolean) => {
      sessionActive = next;
    },
    getRequestCalls: () => requestCalls,
  };
}

test('push token format check and safe notification destination parsing block invalid/untrusted routes', () => {
  assert.equal(isValidExpoPushTokenFormat(TOKEN_1), true);
  assert.equal(isValidExpoPushTokenFormat('invalid'), false);
  // Omitting `sound` uses Android's default notification sound in Expo SDK 58
  // instead of searching for a custom raw resource file named 'default'.
  assert.equal('sound' in ANDROID_NOTIFICATION_CHANNEL_CONFIG, false);
  assert.equal(ANDROID_NOTIFICATION_CHANNEL_CONFIG.importance, 4);

  assert.deepEqual(
    parseSafeNotificationDestination({
      notificationId: VALID_NOTIF_ID,
      route: `/trips/${VALID_TRIP_ID}`,
    }),
    { kind: 'trip', tripId: VALID_TRIP_ID, notificationId: VALID_NOTIF_ID },
  );

  assert.deepEqual(
    parseSafeNotificationDestination({
      notificationId: VALID_NOTIF_ID,
      entityType: 'TRIP',
      entityId: VALID_TRIP_ID,
    }),
    { kind: 'trip', tripId: VALID_TRIP_ID, notificationId: VALID_NOTIF_ID },
  );

  // Reject arbitrary external URLs, admin paths, and malformed UUIDs.
  assert.deepEqual(
    parseSafeNotificationDestination({
      notificationId: 'bad-id',
      route: 'https://evil.example/steal',
    }),
    { kind: 'notifications', notificationId: null },
  );
  assert.deepEqual(
    parseSafeNotificationDestination({
      route: '/organization/users',
    }),
    { kind: 'notifications', notificationId: null },
  );
  assert.deepEqual(
    parseSafeNotificationDestination(null),
    { kind: 'notifications', notificationId: null },
  );
});

test('permission flow handles granted, denied, already granted, and locked denial without repeated prompts', async () => {
  const h = makeManagerDeps();
  const mgr = createPushNotificationManager(h.deps);

  // Already granted -> never calls OS request dialog again.
  h.setPerm({ status: 'granted', canAskAgain: true });
  const already = await mgr.requestPermission();
  assert.equal(already.status, 'granted');
  assert.equal(h.getRequestCalls(), 0);

  // Denied and locked (canAskAgain: false) -> never re-prompts.
  h.setPerm({ status: 'denied', canAskAgain: false });
  const locked = await mgr.requestPermission();
  assert.equal(locked.status, 'denied');
  assert.equal(h.getRequestCalls(), 0);

  // Undetermined -> prompts once.
  h.setPerm({ status: 'undetermined', canAskAgain: true });
  await mgr.requestPermission();
  assert.equal(h.getRequestCalls(), 1);
});

test('token registration deduplicates repeated launches, supports token refresh, and rejects permission denied', async () => {
  const h = makeManagerDeps();
  const mgr = createPushNotificationManager(h.deps);
  const user = { userId: 'u-1', organizationId: 'org-1' };

  // Denied permission skips token registration cleanly.
  h.setPerm({ status: 'denied', canAskAgain: false });
  const deniedRes = await mgr.syncRegistrationForUser(user);
  assert.equal(deniedRes.status, 'permission_required');
  assert.equal(h.registered.length, 0);

  // Granted -> registers once, repeated sync returns already_registered without hitting backend.
  h.setPerm({ status: 'granted', canAskAgain: true });
  const first = await mgr.syncRegistrationForUser(user);
  assert.equal(first.status, 'registered');
  assert.equal(h.registered.length, 1);

  const second = await mgr.syncRegistrationForUser(user);
  assert.equal(second.status, 'already_registered');
  assert.equal(h.registered.length, 1);

  // Token refresh re-registers the new token.
  h.setToken(TOKEN_2);
  const refreshed = await mgr.syncRegistrationForUser(user, {
    force: true,
    explicitToken: TOKEN_2,
  });
  assert.equal(refreshed.status, 'registered');
  assert.equal(h.registered.length, 2);
  assert.equal(h.registered[1].token, TOKEN_2);
});

test('logout deactivates token without hanging offline, and stale registration never overwrites new account', async () => {
  let releaseOldReg!: () => void;
  let oldRegStarted!: () => void;
  const oldRegStartedPromise = new Promise<void>((r) => {
    oldRegStarted = r;
  });
  let delayFirst = true;

  const h = makeManagerDeps({
    logoutTimeoutMs: 40,
    registerTokenWithBackend: async () => {
      if (delayFirst) {
        delayFirst = false;
        oldRegStarted();
        await new Promise<void>((resolve) => {
          releaseOldReg = resolve;
        });
      }
    },
    deactivateTokenWithBackend: () => new Promise(() => undefined), // hung network
  });
  h.setPerm({ status: 'granted', canAskAgain: true });

  const mgr = createPushNotificationManager(h.deps);

  // Start slow registration for User 1.
  const oldPromise = mgr.syncRegistrationForUser({
    userId: 'u-1',
    organizationId: 'org-1',
  });
  await oldRegStartedPromise;

  // Logout finishes quickly even with hung deactivate network.
  await mgr.deactivateForLogout();
  assert.equal(mgr.getCurrentRegistrationCache(), null);

  // Old User 1 registration finishes late -> must NOT repopulate cache.
  releaseOldReg();
  const oldRes = await oldPromise;
  assert.equal(oldRes.status, 'skipped_session_changed');
  assert.equal(mgr.getCurrentRegistrationCache(), null);

  // User 2 signs in and registers cleanly on the same device.
  const u2Res = await mgr.syncRegistrationForUser({
    userId: 'u-2',
    organizationId: 'org-2',
  });
  assert.equal(u2Res.status, 'registered');
  assert.equal(mgr.getCurrentRegistrationCache()?.userId, 'u-2');
  assert.equal(mgr.getCurrentRegistrationCache()?.organizationId, 'org-2');
});

test('background GPS tracking remains fully operational when notifications are denied or registration fails', async () => {
  const rawDb = new DatabaseSync(':memory:');
  try {
    const driver: TrackingSqlDriver = {
      execAsync: async (s) => rawDb.exec(s),
      runAsync: async (s, p: SqlBindValue[] = []) => {
        const res = rawDb.prepare(s).run(...p);
        return { changes: Number(res.changes), lastInsertRowId: Number(res.lastInsertRowid) };
      },
      getFirstAsync: async <T>(s: string, p: SqlBindValue[] = []) =>
        (rawDb.prepare(s).get(...p) as T | undefined) ?? null,
      getAllAsync: async <T>(s: string, p: SqlBindValue[] = []) =>
        rawDb.prepare(s).all(...p) as T[],
      withTransactionAsync: async (task) => {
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
    const store = createTrackingQueueStore(async () => driver);
    let bgRunning = false;
    const location: TrackingLocationAdapter = {
      getPermissionSnapshot: async () => ({
        servicesEnabled: true,
        foregroundGranted: true,
        backgroundGranted: true,
        canAskAgainForeground: true,
        canAskAgainBackground: true,
      }),
      requestForegroundPermissions: async () => ({ granted: true, canAskAgain: true }),
      requestBackgroundPermissions: async () => ({ granted: true, canAskAgain: true }),
      isBackgroundTrackingActive: async () => bgRunning,
      startBackgroundUpdates: async () => {
        bgRunning = true;
      },
      stopBackgroundUpdates: async () => {
        bgRunning = false;
      },
      startForegroundWatch: async () => undefined,
      stopForegroundWatch: async () => undefined,
    };

    // Notifications denied & backend registration failing.
    const notifMgr = createPushNotificationManager(
      makeManagerDeps({
        registerTokenWithBackend: async () => {
          throw new Error('Notification server unavailable');
        },
      }).deps,
    );
    const notifRes = await notifMgr.syncRegistrationForUser({
      userId: 'u-1',
      organizationId: 'org-1',
    });
    assert.equal(notifRes.status, 'permission_required');

    // GPS tracking still starts and runs cleanly.
    const gpsController = createTrackingController({
      store,
      syncWorker: createTrackingSyncWorker({
        store,
        hasActiveSession: () => true,
        getSessionEpoch: () => 1,
        uploadBatch: async () => ({
          httpStatus: 200,
          retryAfterSeconds: null,
          data: {
            total: 0,
            accepted: 0,
            deduplicated: 0,
            outOfOrder: 0,
            rejected: 0,
            results: [],
            sessionId: 'sess-1',
            tripId: VALID_TRIP_ID,
            vehicleId: 'veh-1',
            sourceType: 'SMARTPHONE',
          },
        }),
      }),
      location,
      hasActiveSession: () => true,
      getSessionEpoch: () => 1,
      sendHeartbeat: async () => ({
        tripId: VALID_TRIP_ID,
        vehicleId: 'veh-1',
        status: 'ACTIVE',
      }),
      fetchActiveTrip: async () => null,
    });

    await gpsController.startTrackingForTrip({
      tripId: VALID_TRIP_ID,
      organizationId: 'org-1',
      driverId: 'drv-1',
    });

    assert.equal(bgRunning, true);
    assert.equal(gpsController.getSnapshot().state, 'active');
  } finally {
    await new Promise((r) => setImmediate(r));
    rawDb.close();
  }
});
