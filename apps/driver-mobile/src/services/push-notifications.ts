import Constants from 'expo-constants';
import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';

import { hasActiveSession } from '@/services/api-client';
import {
  deactivatePushDeviceToken,
  registerPushDeviceToken,
} from '@/services/notifications-api';
import type {
  NotificationPermissionSnapshot,
  PushTokenRegistrationPayload,
  SafeNotificationDestination,
} from '@/types/notifications';

export const DRIVER_NOTIFICATION_CHANNEL_ID = 'vifleet-driver-alerts';

/**
 * Android notification channel configuration for Expo SDK 58.
 * `sound` is intentionally omitted: in `expo-notifications`, passing
 * `sound: 'default'` triggers a lookup for a custom raw resource named
 * `default`, whereas omitting `sound` uses Android's
 * `Settings.System.DEFAULT_NOTIFICATION_URI` (and `sound: null` silences it).
 */
export const ANDROID_NOTIFICATION_CHANNEL_CONFIG: Notifications.NotificationChannelInput = {
  name: 'Trip & Dispatch Alerts',
  description:
    'New trip assignments, schedule changes, cancellations, and manager requests.',
  importance: Notifications.AndroidImportance.HIGH,
  vibrationPattern: [0, 250, 150, 250],
  lightColor: '#142B45',
};

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const EXPO_PUSH_TOKEN_REGEX =
  /^(ExponentPushToken|ExpoPushToken)\[[A-Za-z0-9._-]{8,220}\]$/;
const TRIP_ROUTE_REGEX =
  /^\/trips\/([0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12})$/i;

function isValidUuid(value: unknown): value is string {
  return typeof value === 'string' && UUID_REGEX.test(value.trim());
}

export function isValidExpoPushTokenFormat(token: unknown): token is string {
  return typeof token === 'string' && EXPO_PUSH_TOKEN_REGEX.test(token.trim());
}

/**
 * Strictly validates notification tap payload data before navigation.
 * Never trusts notification payload as authorization or navigates to
 * arbitrary URLs/paths. The destination screen always re-fetches from the
 * authenticated backend.
 */
export function parseSafeNotificationDestination(
  rawData: unknown,
): SafeNotificationDestination {
  if (!rawData || typeof rawData !== 'object' || Array.isArray(rawData)) {
    return { kind: 'notifications', notificationId: null };
  }

  const data = rawData as Record<string, unknown>;
  const notificationId = isValidUuid(data.notificationId)
    ? data.notificationId.trim()
    : null;

  if (typeof data.route === 'string') {
    const match = TRIP_ROUTE_REGEX.exec(data.route.trim());
    if (match?.[1]) {
      return { kind: 'trip', tripId: match[1], notificationId };
    }
  }

  if (
    typeof data.entityType === 'string' &&
    data.entityType.toUpperCase() === 'TRIP' &&
    isValidUuid(data.entityId)
  ) {
    return { kind: 'trip', tripId: data.entityId.trim(), notificationId };
  }

  return { kind: 'notifications', notificationId };
}

export interface PushManagerUserContext {
  userId: string;
  organizationId: string;
}

export interface PushRegistrationCache {
  userId: string;
  organizationId: string;
  expoPushToken: string;
}

export interface PushNotificationManagerDeps {
  getPermissionsAsync: () => Promise<NotificationPermissionSnapshot>;
  requestPermissionsAsync: () => Promise<NotificationPermissionSnapshot>;
  getExpoPushTokenAsync: (projectId: string) => Promise<string | null>;
  getProjectId: () => string | null;
  getPlatform: () => 'ANDROID' | 'IOS' | null;
  getDeviceName: () => string | null;
  getAppVersion: () => string | null;
  registerTokenWithBackend: (
    payload: PushTokenRegistrationPayload,
  ) => Promise<unknown>;
  deactivateTokenWithBackend: (params: {
    expoPushToken?: string | null;
    reason?: string;
  }) => Promise<unknown>;
  hasActiveSession: () => boolean;
  logoutTimeoutMs?: number;
}

export type PushRegistrationResult =
  | { status: 'registered'; token: string }
  | { status: 'already_registered'; token: string }
  | { status: 'permission_required' }
  | { status: 'unsupported_platform' }
  | { status: 'missing_project_id' }
  | { status: 'token_unavailable' }
  | { status: 'skipped_session_changed' }
  | { status: 'error'; error: string };

export interface PushNotificationManager {
  getPermissionSnapshot(): Promise<NotificationPermissionSnapshot>;
  requestPermission(): Promise<NotificationPermissionSnapshot>;
  syncRegistrationForUser(
    userContext: PushManagerUserContext,
    options?: { force?: boolean; explicitToken?: string | null },
  ): Promise<PushRegistrationResult>;
  deactivateForLogout(): Promise<void>;
  clearLocalRegistrationState(): void;
  getCurrentRegistrationCache(): PushRegistrationCache | null;
}

export function createPushNotificationManager(
  deps: PushNotificationManagerDeps,
): PushNotificationManager {
  const logoutTimeoutMs = deps.logoutTimeoutMs ?? 2_500;
  let registrationEpoch = 0;
  let cachedRegistration: PushRegistrationCache | null = null;
  let inFlightKey: string | null = null;
  let inFlightPromise: Promise<PushRegistrationResult> | null = null;

  async function syncSingle(
    userContext: PushManagerUserContext,
    options?: { force?: boolean; explicitToken?: string | null },
  ): Promise<PushRegistrationResult> {
    if (!deps.hasActiveSession()) {
      return { status: 'skipped_session_changed' };
    }

    const platform = deps.getPlatform();
    if (!platform) {
      return { status: 'unsupported_platform' };
    }

    const epochAtStart = registrationEpoch;

    const perms = await deps.getPermissionsAsync();
    if (epochAtStart !== registrationEpoch || !deps.hasActiveSession()) {
      return { status: 'skipped_session_changed' };
    }
    if (perms.status !== 'granted') {
      return { status: 'permission_required' };
    }

    let token: string | null = null;
    if (options?.explicitToken !== undefined) {
      token = isValidExpoPushTokenFormat(options.explicitToken)
        ? options.explicitToken.trim()
        : null;
    } else {
      const projectId = deps.getProjectId();
      if (!projectId) {
        return { status: 'missing_project_id' };
      }
      try {
        const fetched = await deps.getExpoPushTokenAsync(projectId);
        token = isValidExpoPushTokenFormat(fetched) ? fetched.trim() : null;
      } catch {
        token = null;
      }
    }

    if (epochAtStart !== registrationEpoch || !deps.hasActiveSession()) {
      return { status: 'skipped_session_changed' };
    }

    if (!token) {
      return { status: 'token_unavailable' };
    }

    if (
      !options?.force &&
      cachedRegistration &&
      cachedRegistration.userId === userContext.userId &&
      cachedRegistration.organizationId === userContext.organizationId &&
      cachedRegistration.expoPushToken === token
    ) {
      return { status: 'already_registered', token };
    }

    try {
      await deps.registerTokenWithBackend({
        expoPushToken: token,
        platform,
        deviceName: deps.getDeviceName(),
        appVersion: deps.getAppVersion(),
      });

      // Guard against stale async registration completing after logout or account switch.
      if (epochAtStart !== registrationEpoch || !deps.hasActiveSession()) {
        return { status: 'skipped_session_changed' };
      }

      cachedRegistration = {
        userId: userContext.userId,
        organizationId: userContext.organizationId,
        expoPushToken: token,
      };
      return { status: 'registered', token };
    } catch (err) {
      if (epochAtStart !== registrationEpoch || !deps.hasActiveSession()) {
        return { status: 'skipped_session_changed' };
      }
      return {
        status: 'error',
        error:
          err instanceof Error
            ? err.message
            : 'Unable to register push notification device.',
      };
    }
  }

  return {
    getPermissionSnapshot: () => deps.getPermissionsAsync(),

    requestPermission: async () => {
      const current = await deps.getPermissionsAsync();
      if (current.status === 'granted') {
        return current;
      }
      if (!current.canAskAgain) {
        return current;
      }
      return deps.requestPermissionsAsync();
    },

    syncRegistrationForUser: (userContext, options) => {
      const requestKey = `${userContext.organizationId}:${userContext.userId}:${options?.explicitToken ?? ''}:${Boolean(options?.force)}`;
      if (inFlightPromise && inFlightKey === requestKey) {
        return inFlightPromise;
      }

      // If switching accounts, immediately invalidate prior in-flight registration epoch.
      if (
        cachedRegistration &&
        (cachedRegistration.userId !== userContext.userId ||
          cachedRegistration.organizationId !== userContext.organizationId)
      ) {
        registrationEpoch += 1;
        cachedRegistration = null;
      }

      inFlightKey = requestKey;
      const run = syncSingle(userContext, options).finally(() => {
        if (inFlightPromise === run) {
          inFlightPromise = null;
          inFlightKey = null;
        }
      });
      inFlightPromise = run;
      return run;
    },

    deactivateForLogout: async () => {
      registrationEpoch += 1;
      const tokenToDeactivate = cachedRegistration?.expoPushToken ?? null;
      cachedRegistration = null;

      if (!deps.hasActiveSession()) {
        return;
      }

      let timer: ReturnType<typeof setTimeout> | undefined;
      try {
        await Promise.race([
          deps
            .deactivateTokenWithBackend({
              expoPushToken: tokenToDeactivate,
              reason: 'USER_LOGOUT',
            })
            .catch(() => undefined),
          new Promise<void>((resolve) => {
            timer = setTimeout(resolve, logoutTimeoutMs);
          }),
        ]);
      } finally {
        if (timer) clearTimeout(timer);
      }
    },

    clearLocalRegistrationState: () => {
      registrationEpoch += 1;
      cachedRegistration = null;
    },

    getCurrentRegistrationCache: () => cachedRegistration,
  };
}

let notificationHandlerConfigured = false;

export async function configureNativeNotifications(): Promise<void> {
  if (!notificationHandlerConfigured) {
    notificationHandlerConfigured = true;
    Notifications.setNotificationHandler({
      handleNotification: async () => ({
        shouldShowBanner: true,
        shouldShowList: true,
        shouldPlaySound: true,
        shouldSetBadge: false,
      }),
    });
  }

  if (Platform.OS === 'android') {
    try {
      await Notifications.setNotificationChannelAsync(
        DRIVER_NOTIFICATION_CHANNEL_ID,
        ANDROID_NOTIFICATION_CHANNEL_CONFIG,
      );
    } catch {
      // Never break app startup or GPS tracking if channel setup fails.
    }
  }
}

function mapExpoPermission(
  res: Notifications.NotificationPermissionsStatus,
): NotificationPermissionSnapshot {
  if (res.granted) {
    return { status: 'granted', canAskAgain: res.canAskAgain };
  }
  if (res.status === 'denied') {
    return { status: 'denied', canAskAgain: res.canAskAgain };
  }
  return { status: 'undetermined', canAskAgain: res.canAskAgain };
}

function resolveEasProjectId(): string | null {
  const fromExpoConfig = (
    Constants.expoConfig?.extra as { eas?: { projectId?: unknown } } | undefined
  )?.eas?.projectId;
  if (typeof fromExpoConfig === 'string' && fromExpoConfig.trim()) {
    return fromExpoConfig.trim();
  }
  const fromEasConfig = (Constants.easConfig as { projectId?: unknown } | null)
    ?.projectId;
  if (typeof fromEasConfig === 'string' && fromEasConfig.trim()) {
    return fromEasConfig.trim();
  }
  return null;
}

export const pushNotificationManager = createPushNotificationManager({
  getPermissionsAsync: async () => {
    try {
      return mapExpoPermission(await Notifications.getPermissionsAsync());
    } catch {
      return { status: 'unavailable', canAskAgain: false };
    }
  },
  requestPermissionsAsync: async () => {
    try {
      return mapExpoPermission(await Notifications.requestPermissionsAsync());
    } catch {
      return { status: 'unavailable', canAskAgain: false };
    }
  },
  getExpoPushTokenAsync: async (projectId) => {
    if (!Device.isDevice) {
      return null;
    }
    const tokenRes = await Notifications.getExpoPushTokenAsync({ projectId });
    return typeof tokenRes.data === 'string' ? tokenRes.data : null;
  },
  getProjectId: resolveEasProjectId,
  getPlatform: () => {
    if (Platform.OS === 'android') return 'ANDROID';
    if (Platform.OS === 'ios') return 'IOS';
    return null;
  },
  getDeviceName: () => Device.deviceName ?? Device.modelName ?? null,
  getAppVersion: () => Constants.expoConfig?.version ?? null,
  registerTokenWithBackend: registerPushDeviceToken,
  deactivateTokenWithBackend: deactivatePushDeviceToken,
  hasActiveSession,
});
