// Import top-level background GPS task definition before any React mounts.
import '@/services/tracking-task';

import * as Network from 'expo-network';
import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useRef } from 'react';
import {
  ActivityIndicator,
  AppState,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';

import { AppHeader } from '@/components/AppHeader';
import { AppBrandLogo } from '@/components/ui/AppBrandLogo';
import { Radius } from '@/constants/colors';
import { AuthProvider, useAuth } from '@/context/AuthContext';
import { NotificationProvider } from '@/context/NotificationContext';
import { ThemeProvider, useTheme } from '@/context/ThemeContext';
import { trackingController } from '@/services/tracking-controller';

SplashScreen.preventAutoHideAsync();

function RestoringSessionScreen() {
  const { palette } = useTheme();
  const { restoreError, retryRestore, signOut, isSigningOut } = useAuth();

  return (
    <SafeAreaView
      style={[styles.restoreSafeArea, { backgroundColor: palette.background }]}
    >
      <View style={styles.restoreContainer}>
        <AppBrandLogo size={64} borderColor={palette.border} />
        <Text style={[styles.brandTitle, { color: palette.text }]}>
          VI-Fleet
        </Text>

        {restoreError ? (
          <View
            style={[
              styles.errorCard,
              {
                backgroundColor: palette.surface,
                borderColor: palette.border,
              },
            ]}
          >
            <Text style={[styles.errorHeading, { color: palette.text }]}>
              Connection Issue
            </Text>
            <Text style={[styles.errorMessage, { color: palette.textSecondary }]}>
              {restoreError}
            </Text>

            <Pressable
              onPress={() => {
                void retryRestore();
              }}
              style={[
                styles.primaryButton,
                { backgroundColor: palette.primaryBg },
              ]}
            >
              <Text
                style={[styles.primaryButtonText, { color: palette.primaryText }]}
              >
                Retry
              </Text>
            </Pressable>

            <Pressable
              onPress={() => {
                void signOut();
              }}
              disabled={isSigningOut}
              style={[
                styles.secondaryButton,
                { borderColor: palette.border },
              ]}
            >
              <Text
                style={[styles.secondaryButtonText, { color: palette.text }]}
              >
                {isSigningOut ? 'Signing Out...' : 'Sign Out'}
              </Text>
            </Pressable>
          </View>
        ) : (
          <View style={styles.spinnerBlock}>
            <ActivityIndicator size="large" color={palette.link} />
            <Text
              style={[styles.restoringLabel, { color: palette.textSecondary }]}
            >
              Restoring session...
            </Text>
          </View>
        )}
      </View>
    </SafeAreaView>
  );
}

function RootNavigator() {
  const { palette, isDark } = useTheme();
  const { status, driver, organization } = useAuth();
  const wasConnectedRef = useRef<boolean | null>(null);

  useEffect(() => {
    if (status !== 'restoring') {
      void SplashScreen.hideAsync();
    }
  }, [status]);

  // Reconcile tracking state whenever the app returns to the foreground or
  // connectivity is restored while authenticated.
  useEffect(() => {
    if (status !== 'authenticated' || !driver?.id || !organization?.id) {
      return;
    }

    const authCtx = {
      driverId: driver.id,
      organizationId: organization.id,
    };

    const appStateSub = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active') {
        void trackingController.reconcileWithBackend(authCtx);
      } else if (nextState === 'background') {
        void trackingController.handleAppBackgrounded();
      }
    });

    const netSub = Network.addNetworkStateListener((state) => {
      const connected = Boolean(
        state.isConnected && state.isInternetReachable !== false,
      );
      if (connected && wasConnectedRef.current === false) {
        void trackingController.handleNetworkReconnected();
      }
      wasConnectedRef.current = connected;
    });

    return () => {
      appStateSub.remove();
      netSub.remove();
    };
  }, [status, driver?.id, organization?.id]);

  if (status === 'restoring') {
    return (
      <>
        <StatusBar style={isDark ? 'light' : 'dark'} />
        <RestoringSessionScreen />
      </>
    );
  }

  const isAuthenticated = status === 'authenticated';

  return (
    <>
      <StatusBar style={isAuthenticated || isDark ? 'light' : 'dark'} />
      <Stack
        screenOptions={{
          headerShown: false,
          contentStyle: { backgroundColor: palette.background },
        }}
      >
        <Stack.Protected guard={!isAuthenticated}>
          <Stack.Screen name="login" />
        </Stack.Protected>

        <Stack.Protected guard={isAuthenticated}>
          <Stack.Screen name="(tabs)" />
          <Stack.Screen
            name="trips/[tripId]"
            options={{
              headerShown: true,
              header: () => <AppHeader showBack />,
            }}
          />
          <Stack.Screen
            name="notifications"
            options={{
              headerShown: true,
              header: () => <AppHeader showBack />,
            }}
          />
        </Stack.Protected>
      </Stack>
    </>
  );
}

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <ThemeProvider>
        <AuthProvider>
          <NotificationProvider>
            <RootNavigator />
          </NotificationProvider>
        </AuthProvider>
      </ThemeProvider>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  restoreSafeArea: {
    flex: 1,
  },
  restoreContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 24,
    gap: 12,
  },
  brandTitle: {
    fontSize: 26,
    fontWeight: '800',
    letterSpacing: -0.4,
    marginBottom: 8,
  },
  spinnerBlock: {
    alignItems: 'center',
    gap: 12,
  },
  restoringLabel: {
    fontSize: 14,
  },
  errorCard: {
    width: '100%',
    maxWidth: 400,
    borderRadius: Radius.lg,
    borderWidth: 1,
    padding: 20,
    gap: 12,
  },
  errorHeading: {
    fontSize: 17,
    fontWeight: '700',
    textAlign: 'center',
  },
  errorMessage: {
    fontSize: 14,
    lineHeight: 20,
    textAlign: 'center',
    marginBottom: 4,
  },
  primaryButton: {
    borderRadius: Radius.md,
    paddingVertical: 14,
    alignItems: 'center',
  },
  primaryButtonText: {
    fontSize: 15,
    fontWeight: '700',
  },
  secondaryButton: {
    borderRadius: Radius.md,
    borderWidth: 1,
    paddingVertical: 12,
    alignItems: 'center',
  },
  secondaryButtonText: {
    fontSize: 14,
    fontWeight: '600',
  },
});
