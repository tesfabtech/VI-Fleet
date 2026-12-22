import Constants from 'expo-constants';
import * as Device from 'expo-device';
import { Platform } from 'react-native';

import { API_ROUTES } from '@/constants/config';
import {
  authenticatedRequest,
  clearActiveSessionTokens,
  getLoadedTokens,
  getLogoutCredentials,
  publicRequest,
  setActiveSessionTokens,
} from '@/services/api-client';
import type { MobileAuthResponse, MobileMeResponse } from '@/types/auth';

function getDeviceMetadata() {
  const fallbackName = Platform.select({
    ios: 'iOS Device',
    android: 'Android Device',
    default: 'Mobile Device',
  });

  return {
    deviceName: Device.deviceName ?? Device.modelName ?? fallbackName,
    platform: Platform.OS,
    appVersion: Constants.expoConfig?.version ?? null,
  };
}

export async function loginDriver(
  email: string,
  password: string,
): Promise<MobileMeResponse> {
  const result = await publicRequest<MobileAuthResponse>(API_ROUTES.mobileLogin, {
    method: 'POST',
    body: JSON.stringify({
      email: email.trim(),
      password,
      ...getDeviceMetadata(),
    }),
  });

  await setActiveSessionTokens({
    accessToken: result.accessToken,
    accessTokenExpiresAt: result.accessTokenExpiresAt,
    refreshToken: result.refreshToken,
    refreshTokenExpiresAt: result.refreshTokenExpiresAt,
  });

  return {
    session: result.session,
    user: result.user,
    organization: result.organization,
    driver: result.driver,
  };
}

export async function hasStoredSession(): Promise<boolean> {
  const tokens = await getLoadedTokens();
  return tokens !== null;
}

export async function fetchCurrentDriverSession(): Promise<MobileMeResponse> {
  return authenticatedRequest<MobileMeResponse>(API_ROUTES.mobileMe, {
    method: 'GET',
  });
}

export async function logoutDriver(): Promise<void> {
  const { accessToken, refreshToken } = await getLogoutCredentials();

  try {
    if (accessToken || refreshToken) {
      await publicRequest<{ revoked: boolean }>(API_ROUTES.mobileLogout, {
        method: 'POST',
        headers: accessToken
          ? { Authorization: `Bearer ${accessToken}` }
          : undefined,
        body: JSON.stringify({ refreshToken }),
      });
    }
  } catch {
    // Always clear local credentials even if the server is unreachable or already revoked the session.
  } finally {
    await clearActiveSessionTokens();
  }
}

export async function clearStoredDriverSession(): Promise<void> {
  await clearActiveSessionTokens();
}
