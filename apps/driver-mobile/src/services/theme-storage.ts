import * as SecureStore from 'expo-secure-store';

import type { ThemePreference } from '@/constants/colors';

const THEME_PREFERENCE_KEY = 'vifleet.mobile.theme_preference';

const SECURE_STORE_OPTIONS: SecureStore.SecureStoreOptions = {
  keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY,
};

let memoryFallback: ThemePreference = 'system';
let availabilityPromise: Promise<boolean> | null = null;

function isValidThemePreference(value: unknown): value is ThemePreference {
  return value === 'system' || value === 'light' || value === 'dark';
}

async function isSecureStoreAvailable(): Promise<boolean> {
  if (!availabilityPromise) {
    availabilityPromise = SecureStore.isAvailableAsync().catch(() => false);
  }
  return availabilityPromise;
}

export async function loadThemePreference(): Promise<ThemePreference> {
  const available = await isSecureStoreAvailable();
  if (!available) {
    return memoryFallback;
  }

  try {
    const raw = await SecureStore.getItemAsync(
      THEME_PREFERENCE_KEY,
      SECURE_STORE_OPTIONS,
    );
    if (isValidThemePreference(raw)) {
      memoryFallback = raw;
      return raw;
    }
    return 'system';
  } catch {
    return memoryFallback;
  }
}

export async function saveThemePreference(
  preference: ThemePreference,
): Promise<void> {
  memoryFallback = preference;
  const available = await isSecureStoreAvailable();
  if (!available) {
    return;
  }

  try {
    await SecureStore.setItemAsync(
      THEME_PREFERENCE_KEY,
      preference,
      SECURE_STORE_OPTIONS,
    );
  } catch {
    // Non-fatal: keep preference applied in memory for the current session.
  }
}
