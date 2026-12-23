import * as Notifications from 'expo-notifications';
import { useRouter, type Href } from 'expo-router';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { AppState } from 'react-native';

import { useAuth } from '@/context/AuthContext';
import {
  fetchDriverNotifications,
  markDriverNotificationRead,
} from '@/services/notifications-api';
import {
  configureNativeNotifications,
  parseSafeNotificationDestination,
  pushNotificationManager,
} from '@/services/push-notifications';
import type {
  NotificationPermissionSnapshot,
  SafeNotificationDestination,
} from '@/types/notifications';

interface NotificationContextValue {
  permission: NotificationPermissionSnapshot;
  unreadCount: number;
  promptDismissed: boolean;
  isRegistering: boolean;
  registrationError: string | null;
  enableNotifications: () => Promise<void>;
  dismissPrompt: () => void;
  refreshUnreadCount: () => Promise<void>;
  setUnreadCount: (count: number) => void;
  refreshPermission: () => Promise<void>;
}

const NotificationContext = createContext<NotificationContextValue | null>(null);

export function NotificationProvider({ children }: { children: ReactNode }) {
  const router = useRouter();
  const { status, user, organization } = useAuth();

  const [permission, setPermission] = useState<NotificationPermissionSnapshot>({
    status: 'undetermined',
    canAskAgain: true,
  });
  const [unreadCount, setUnreadCount] = useState(0);
  const [dismissedForUserId, setDismissedForUserId] = useState<string | null>(
    null,
  );
  const [isRegistering, setIsRegistering] = useState(false);
  const [registrationError, setRegistrationError] = useState<string | null>(
    null,
  );

  const pendingDestinationRef = useRef<SafeNotificationDestination | null>(
    null,
  );
  const handledColdStartIdRef = useRef<string | null>(null);
  const authIdentityRef = useRef<{
    userId: string;
    organizationId: string;
  } | null>(null);

  useEffect(() => {
    authIdentityRef.current =
      status === 'authenticated' && user?.id && organization?.id
        ? { userId: user.id, organizationId: organization.id }
        : null;
  }, [status, user?.id, organization?.id]);

  // Configure foreground display behavior and Android channel once at startup.
  useEffect(() => {
    void configureNativeNotifications();
  }, []);

  const refreshPermission = useCallback(async () => {
    const snap = await pushNotificationManager.getPermissionSnapshot();
    setPermission(snap);
  }, []);

  const refreshUnreadCount = useCallback(async () => {
    if (!authIdentityRef.current) return;
    try {
      const data = await fetchDriverNotifications();
      if (authIdentityRef.current) {
        setUnreadCount(data.unreadCount);
      }
    } catch {
      // Non-fatal: dashboard and inbox retain prior state offline.
    }
  }, []);

  const navigateToDestination = useCallback(
    (dest: SafeNotificationDestination) => {
      if (dest.notificationId) {
        void markDriverNotificationRead(dest.notificationId)
          .then((res) => {
            if (authIdentityRef.current) {
              setUnreadCount(res.unreadCount);
            }
          })
          .catch(() => undefined);
      }

      if (dest.kind === 'trip') {
        router.push(`/trips/${dest.tripId}`);
      } else {
        router.push('/notifications' as Href);
      }
    },
    [router],
  );

  // When authenticated: check permission, silently register token ONLY if already
  // granted (never auto-prompting), and refresh unread count.
  // When unauthenticated: clear user-specific notification state immediately.
  useEffect(() => {
    if (status !== 'authenticated' || !user?.id || !organization?.id) {
      setUnreadCount(0);
      setRegistrationError(null);
      pendingDestinationRef.current = null;
      return;
    }

    const identity = { userId: user.id, organizationId: organization.id };
    let cancelled = false;

    void (async () => {
      const snap = await pushNotificationManager.getPermissionSnapshot();
      if (cancelled) return;
      setPermission(snap);

      if (snap.status === 'granted') {
        const res = await pushNotificationManager.syncRegistrationForUser(
          identity,
        );
        if (!cancelled && res.status === 'error') {
          setRegistrationError(res.error);
        } else if (!cancelled) {
          setRegistrationError(null);
        }
      }

      await refreshUnreadCount();

      // Deliver any cold-start notification tap that waited for authentication.
      if (!cancelled && pendingDestinationRef.current) {
        const dest = pendingDestinationRef.current;
        pendingDestinationRef.current = null;
        navigateToDestination(dest);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [
    status,
    user?.id,
    organization?.id,
    refreshUnreadCount,
    navigateToDestination,
  ]);

  // Re-check permission and refresh unread count when returning from Settings or background.
  useEffect(() => {
    if (status !== 'authenticated' || !user?.id || !organization?.id) {
      return;
    }

    const identity = { userId: user.id, organizationId: organization.id };
    const sub = AppState.addEventListener('change', (nextState) => {
      if (nextState !== 'active') return;
      void (async () => {
        const snap = await pushNotificationManager.getPermissionSnapshot();
        setPermission(snap);
        if (snap.status === 'granted') {
          await pushNotificationManager.syncRegistrationForUser(identity);
        }
        await refreshUnreadCount();
      })();
    });

    return () => {
      sub.remove();
    };
  }, [status, user?.id, organization?.id, refreshUnreadCount]);

  // Listen for incoming foreground notifications, taps, token refreshes, and cold-start tap.
  useEffect(() => {
    const receivedSub = Notifications.addNotificationReceivedListener(() => {
      if (authIdentityRef.current) {
        void refreshUnreadCount();
      }
    });

    const responseSub = Notifications.addNotificationResponseReceivedListener(
      (response) => {
        const dest = parseSafeNotificationDestination(
          response.notification.request.content.data,
        );
        if (authIdentityRef.current) {
          navigateToDestination(dest);
        } else {
          pendingDestinationRef.current = dest;
        }
      },
    );

    const tokenSub = Notifications.addPushTokenListener((tokenObj) => {
      const identity = authIdentityRef.current;
      if (!identity) return;
      const rawToken =
        typeof tokenObj?.data === 'string' ? tokenObj.data : null;
      if (rawToken) {
        void pushNotificationManager.syncRegistrationForUser(identity, {
          force: true,
          explicitToken: rawToken,
        });
      } else {
        void pushNotificationManager.syncRegistrationForUser(identity, {
          force: true,
        });
      }
    });

    // Cold-start tap handling: inspect last notification response once.
    void Notifications.getLastNotificationResponseAsync()
      .then((response) => {
        if (!response) return;
        const responseId = response.notification.request.identifier;
        if (handledColdStartIdRef.current === responseId) return;
        handledColdStartIdRef.current = responseId;

        const dest = parseSafeNotificationDestination(
          response.notification.request.content.data,
        );
        if (authIdentityRef.current) {
          navigateToDestination(dest);
        } else {
          pendingDestinationRef.current = dest;
        }
      })
      .catch(() => undefined);

    return () => {
      receivedSub.remove();
      responseSub.remove();
      tokenSub.remove();
    };
  }, [refreshUnreadCount, navigateToDestination]);

  const enableNotifications = useCallback(async () => {
    const identity = authIdentityRef.current;
    if (!identity) return;

    setIsRegistering(true);
    setRegistrationError(null);
    try {
      const snap = await pushNotificationManager.requestPermission();
      setPermission(snap);
      if (snap.status === 'granted') {
        const res = await pushNotificationManager.syncRegistrationForUser(
          identity,
          { force: true },
        );
        if (res.status === 'error') {
          setRegistrationError(res.error);
        } else if (res.status === 'token_unavailable') {
          setRegistrationError(
            'Push token is only available on a physical device with FCM/APNs configured.',
          );
        }
      } else if (snap.status === 'denied') {
        setDismissedForUserId(identity.userId);
      }
    } finally {
      setIsRegistering(false);
    }
  }, []);

  const dismissPrompt = useCallback(() => {
    if (user?.id) {
      setDismissedForUserId(user.id);
    }
  }, [user?.id]);

  const promptDismissed = Boolean(
    user?.id && dismissedForUserId === user.id,
  );

  const value = useMemo<NotificationContextValue>(
    () => ({
      permission,
      unreadCount,
      promptDismissed,
      isRegistering,
      registrationError,
      enableNotifications,
      dismissPrompt,
      refreshUnreadCount,
      setUnreadCount,
      refreshPermission,
    }),
    [
      permission,
      unreadCount,
      promptDismissed,
      isRegistering,
      registrationError,
      enableNotifications,
      dismissPrompt,
      refreshUnreadCount,
      refreshPermission,
    ],
  );

  return (
    <NotificationContext.Provider value={value}>
      {children}
    </NotificationContext.Provider>
  );
}

export function useNotifications(): NotificationContextValue {
  const ctx = useContext(NotificationContext);
  if (!ctx) {
    throw new Error(
      'useNotifications must be used within a NotificationProvider.',
    );
  }
  return ctx;
}
