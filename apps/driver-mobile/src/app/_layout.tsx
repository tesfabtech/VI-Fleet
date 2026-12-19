import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  View,
  useColorScheme,
} from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';

import { Colors } from '@/constants/colors';
import { AuthProvider, useAuth } from '@/context/AuthContext';

SplashScreen.preventAutoHideAsync();

function RestoringSessionScreen() {
  const colorScheme = useColorScheme();
  const palette = colorScheme === 'dark' ? Colors.dark : Colors.light;
  const { restoreError, retryRestore, signOut, isSigningOut } = useAuth();

  return (
    <SafeAreaView
      style={[styles.restoreSafeArea, { backgroundColor: palette.background }]}
    >
      <View style={styles.restoreContainer}>
        <Text style={[styles.brandTitle, { color: palette.text }]}>
          VI-Fleet Driver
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
                { backgroundColor: Colors.brand.navy },
              ]}
            >
              <Text style={styles.primaryButtonText}>Retry</Text>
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
            <ActivityIndicator size="large" color={Colors.brand.blue} />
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
  const colorScheme = useColorScheme();
  const palette = colorScheme === 'dark' ? Colors.dark : Colors.light;
  const { status } = useAuth();

  useEffect(() => {
    if (status !== 'restoring') {
      void SplashScreen.hideAsync();
    }
  }, [status]);

  if (status === 'restoring') {
    return <RestoringSessionScreen />;
  }

  const isAuthenticated = status === 'authenticated';

  return (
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
            title: 'Trip Details',
            headerStyle: { backgroundColor: palette.surface },
            headerTintColor: palette.text,
            headerShadowVisible: false,
            headerBackTitle: 'Back',
          }}
        />
      </Stack.Protected>
    </Stack>
  );
}

export default function RootLayout() {
  const colorScheme = useColorScheme();

  return (
    <SafeAreaProvider>
      <StatusBar style={colorScheme === 'dark' ? 'light' : 'dark'} />
      <AuthProvider>
        <RootNavigator />
      </AuthProvider>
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
  },
  brandTitle: {
    fontSize: 28,
    fontWeight: '700',
    letterSpacing: -0.4,
    marginBottom: 24,
  },
  spinnerBlock: {
    alignItems: 'center',
    gap: 12,
  },
  restoringLabel: {
    fontSize: 15,
  },
  errorCard: {
    width: '100%',
    maxWidth: 400,
    borderRadius: 16,
    borderWidth: 1,
    padding: 20,
    gap: 12,
  },
  errorHeading: {
    fontSize: 17,
    fontWeight: '600',
    textAlign: 'center',
  },
  errorMessage: {
    fontSize: 14,
    lineHeight: 20,
    textAlign: 'center',
    marginBottom: 4,
  },
  primaryButton: {
    borderRadius: 12,
    paddingVertical: 14,
    alignItems: 'center',
  },
  primaryButtonText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '600',
  },
  secondaryButton: {
    borderRadius: 12,
    borderWidth: 1,
    paddingVertical: 12,
    alignItems: 'center',
  },
  secondaryButtonText: {
    fontSize: 14,
    fontWeight: '600',
  },
});
