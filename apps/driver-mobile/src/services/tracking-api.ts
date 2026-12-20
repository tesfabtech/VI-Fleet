import Constants from 'expo-constants';
import * as Device from 'expo-device';
import { Platform } from 'react-native';

import { API_ROUTES } from '@/constants/config';
import {
  authenticatedRequest,
  authenticatedStatusAwareRequest,
} from '@/services/api-client';
import { parseRetryAfterHeader } from '@/services/tracking-normalize';
import { ApiError } from '@/types/auth';
import type {
  TrackingHeartbeatPayload,
  TrackingHeartbeatResponse,
  TrackingLocationsBatchPayload,
  TrackingLocationsBatchResponse,
} from '@/types/tracking';

export function getTrackingDeviceLabel(): string {
  const osLabel = Platform.select({
    ios: 'iOS',
    android: 'Android',
    default: Platform.OS,
  });
  const model = Device.modelName ?? Device.deviceName ?? osLabel;
  const version = Constants.expoConfig?.version;
  const label = version ? `VI-Fleet ${osLabel} (${model}, v${version})` : `VI-Fleet ${osLabel} (${model})`;
  return label.slice(0, 150);
}

export async function sendTrackingHeartbeat(
  payload: TrackingHeartbeatPayload,
): Promise<TrackingHeartbeatResponse> {
  const data = await authenticatedRequest<TrackingHeartbeatResponse>(
    API_ROUTES.driverTrackingHeartbeat,
    {
      method: 'POST',
      body: JSON.stringify({
        action: payload.action,
        clientSessionKey: payload.clientSessionKey,
        clientDeviceLabel:
          payload.clientDeviceLabel ?? getTrackingDeviceLabel(),
      }),
    },
  );

  if (!data || typeof data !== 'object' || typeof data.tripId !== 'string') {
    throw new ApiError(
      'Invalid tracking heartbeat response from server.',
      502,
      'INVALID_RESPONSE',
    );
  }

  return data;
}

export interface TrackingBatchUploadResult {
  httpStatus: number;
  data: TrackingLocationsBatchResponse;
  retryAfterSeconds: number | null;
}

/**
 * Uploads a batch of up to 50 GPS pings using the existing backend endpoint.
 * Preserves the structured `{ ok: true, data: { results: [...] } }` response
 * on both HTTP 200 and HTTP 422 (all-rejected batch).
 */
export async function uploadTrackingLocationsBatch(
  payload: TrackingLocationsBatchPayload,
): Promise<TrackingBatchUploadResult> {
  const result = await authenticatedStatusAwareRequest<TrackingLocationsBatchResponse>(
    API_ROUTES.driverTrackingLocations,
    {
      method: 'POST',
      body: JSON.stringify({
        clientSessionKey: payload.clientSessionKey,
        clientDeviceLabel:
          payload.clientDeviceLabel ?? getTrackingDeviceLabel(),
        pings: payload.pings,
      }),
    },
    [422],
  );

  if (
    !result.data ||
    typeof result.data !== 'object' ||
    !Array.isArray(result.data.results)
  ) {
    throw new ApiError(
      'Invalid tracking locations response from server.',
      502,
      'INVALID_RESPONSE',
    );
  }

  return {
    httpStatus: result.status,
    data: result.data,
    retryAfterSeconds: parseRetryAfterHeader(result.headers.get('retry-after')),
  };
}
