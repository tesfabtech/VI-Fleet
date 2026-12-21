import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';

import { registerSessionInvalidatedHandler } from '@/services/api-client';
import {
  clearStoredDriverSession,
  fetchCurrentDriverSession,
  hasStoredSession,
  loginDriver,
  logoutDriver,
} from '@/services/auth-service';
import { pushNotificationManager } from '@/services/push-notifications';
import { trackingController } from '@/services/tracking-controller';
import {
  ApiError,
  type MobileAuthDriver,
  type MobileAuthOrganization,
  type MobileAuthUser,
  type MobileSessionInfo,
} from '@/types/auth';

export type AuthStatus = 'restoring' | 'unauthenticated' | 'authenticated';

interface AuthContextValue {
  status: AuthStatus;
  user: MobileAuthUser | null;
  organization: MobileAuthOrganization | null;
  driver: MobileAuthDriver | null;
  session: MobileSessionInfo | null;
  error: string | null;
  restoreError: string | null;
  isSigningOut: boolean;
  signIn: (email: string, password: string) => Promise<void>;
  signOut: () => Promise<void>;
  retryRestore: () => Promise<void>;
  clearError: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<AuthStatus>('restoring');
  const [user, setUser] = useState<MobileAuthUser | null>(null);
  const [organization, setOrganization] =
    useState<MobileAuthOrganization | null>(null);
  const [driver, setDriver] = useState<MobileAuthDriver | null>(null);
  const [session, setSession] = useState<MobileSessionInfo | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [restoreError, setRestoreError] = useState<string | null>(null);
  const [isSigningOut, setIsSigningOut] = useState(false);

  const resetToUnauthenticated = useCallback((message?: string | null) => {
    setUser(null);
    setOrganization(null);
    setDriver(null);
    setSession(null);
    setRestoreError(null);
    setError(message ?? null);
    setStatus('unauthenticated');
  }, []);

  const restoreSession = useCallback(async () => {
    setStatus('restoring');
    setRestoreError(null);

    try {
      const exists = await hasStoredSession();
      if (!exists) {
        resetToUnauthenticated(null);
        return;
      }

      const current = await fetchCurrentDriverSession();
      setUser(current.user);
      setOrganization(current.organization);
      setDriver(current.driver);
      setSession(current.session);
      setError(null);
      setStatus('authenticated');
      void trackingController.reconcileWithBackend({
        driverId: current.driver.id,
        organizationId: current.organization.id,
      });
    } catch (err) {
      if (err instanceof ApiError && (err.status === 401 || err.status === 403)) {
        pushNotificationManager.clearLocalRegistrationState();
        await trackingController.handleAuthInvalidated();
        await clearStoredDriverSession();
        resetToUnauthenticated(err.message);
        return;
      }

      // Preserve stored tokens on transient network errors so the driver can retry.
      setRestoreError(
        err instanceof Error
          ? err.message
          : 'Unable to verify your session. Check your connection and try again.',
      );
    }
  }, [resetToUnauthenticated]);

  useEffect(() => {
    registerSessionInvalidatedHandler((reason) => {
      pushNotificationManager.clearLocalRegistrationState();
      void trackingController.handleAuthInvalidated();
      resetToUnauthenticated(reason);
    });

    void restoreSession();

    return () => {
      registerSessionInvalidatedHandler(null);
    };
  }, [resetToUnauthenticated, restoreSession]);

  const signIn = useCallback(async (email: string, password: string) => {
    setError(null);
    setRestoreError(null);

    try {
      const result = await loginDriver(email, password);
      setUser(result.user);
      setOrganization(result.organization);
      setDriver(result.driver);
      setSession(result.session);
      setStatus('authenticated');
      void trackingController.reconcileWithBackend({
        driverId: result.driver.id,
        organizationId: result.organization.id,
      });
    } catch (err) {
      const message =
        err instanceof Error
          ? err.message
          : 'Unable to sign in. Please check your credentials and try again.';
      setError(message);
      throw err;
    }
  }, []);

  const signOut = useCallback(async () => {
    setIsSigningOut(true);
    try {
      // Best-effort cleanup while tokens are still valid; neither blocks logout offline.
      await Promise.all([
        trackingController.handleLogout(),
        pushNotificationManager.deactivateForLogout(),
      ]);
      await logoutDriver();
    } finally {
      setIsSigningOut(false);
      resetToUnauthenticated(null);
    }
  }, [resetToUnauthenticated]);

  const clearError = useCallback(() => {
    setError(null);
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      status,
      user,
      organization,
      driver,
      session,
      error,
      restoreError,
      isSigningOut,
      signIn,
      signOut,
      retryRestore: restoreSession,
      clearError,
    }),
    [
      status,
      user,
      organization,
      driver,
      session,
      error,
      restoreError,
      isSigningOut,
      signIn,
      signOut,
      restoreSession,
      clearError,
    ],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used within an AuthProvider.');
  }
  return ctx;
}
