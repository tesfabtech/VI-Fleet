import * as SecureStore from 'expo-secure-store';

import type { StoredSessionTokens } from '@/types/auth';

const ACCESS_TOKEN_KEY = 'vifleet.mobile.access_token';
const REFRESH_TOKEN_KEY = 'vifleet.mobile.refresh_token';
const TOKEN_META_KEY = 'vifleet.mobile.token_meta';

const SECURE_STORE_OPTIONS: SecureStore.SecureStoreOptions = {
  keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY,
};

// In-memory fallback only if native SecureStore is unavailable (never AsyncStorage/localStorage).
let memoryFallback: StoredSessionTokens | null = null;
let secureStoreAvailabilityPromise: Promise<boolean> | null = null;

async function isSecureStoreAvailable(): Promise<boolean> {
  if (!secureStoreAvailabilityPromise) {
    secureStoreAvailabilityPromise = SecureStore.isAvailableAsync().catch(
      () => false,
    );
  }
  return secureStoreAvailabilityPromise;
}

export async function saveSessionTokens(
  tokens: StoredSessionTokens,
): Promise<void> {
  const available = await isSecureStoreAvailable();
  if (!available) {
    memoryFallback = tokens;
    return;
  }

  const meta = JSON.stringify({
    accessTokenExpiresAt: tokens.accessTokenExpiresAt,
    refreshTokenExpiresAt: tokens.refreshTokenExpiresAt,
  });

  await Promise.all([
    SecureStore.setItemAsync(
      ACCESS_TOKEN_KEY,
      tokens.accessToken,
      SECURE_STORE_OPTIONS,
    ),
    SecureStore.setItemAsync(
      REFRESH_TOKEN_KEY,
      tokens.refreshToken,
      SECURE_STORE_OPTIONS,
    ),
    SecureStore.setItemAsync(TOKEN_META_KEY, meta, SECURE_STORE_OPTIONS),
  ]);
  memoryFallback = null;
}

export async function loadSessionTokens(): Promise<StoredSessionTokens | null> {
  const available = await isSecureStoreAvailable();
  if (!available) {
    return memoryFallback;
  }

  const [accessToken, refreshToken, rawMeta] = await Promise.all([
    SecureStore.getItemAsync(ACCESS_TOKEN_KEY, SECURE_STORE_OPTIONS),
    SecureStore.getItemAsync(REFRESH_TOKEN_KEY, SECURE_STORE_OPTIONS),
    SecureStore.getItemAsync(TOKEN_META_KEY, SECURE_STORE_OPTIONS),
  ]);

  if (!accessToken || !refreshToken || !rawMeta) {
    return null;
  }

  try {
    const parsed = JSON.parse(rawMeta) as {
      accessTokenExpiresAt?: unknown;
      refreshTokenExpiresAt?: unknown;
    };
    if (
      typeof parsed.accessTokenExpiresAt !== 'string' ||
      typeof parsed.refreshTokenExpiresAt !== 'string'
    ) {
      await clearSessionTokens();
      return null;
    }

    return {
      accessToken,
      refreshToken,
      accessTokenExpiresAt: parsed.accessTokenExpiresAt,
      refreshTokenExpiresAt: parsed.refreshTokenExpiresAt,
    };
  } catch {
    await clearSessionTokens();
    return null;
  }
}

export async function clearSessionTokens(): Promise<void> {
  memoryFallback = null;
  const available = await isSecureStoreAvailable();
  if (!available) {
    return;
  }

  await Promise.all([
    SecureStore.deleteItemAsync(ACCESS_TOKEN_KEY, SECURE_STORE_OPTIONS),
    SecureStore.deleteItemAsync(REFRESH_TOKEN_KEY, SECURE_STORE_OPTIONS),
    SecureStore.deleteItemAsync(TOKEN_META_KEY, SECURE_STORE_OPTIONS),
  ]);
}
