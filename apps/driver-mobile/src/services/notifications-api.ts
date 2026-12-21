import { API_ROUTES } from '@/constants/config';
import { authenticatedRequest } from '@/services/api-client';
import type {
  DriverNotificationsResponse,
  PushTokenRegistrationPayload,
  PushTokenRegistrationResponse,
} from '@/types/notifications';

export async function fetchDriverNotifications(): Promise<DriverNotificationsResponse> {
  return authenticatedRequest<DriverNotificationsResponse>(
    API_ROUTES.driverNotifications,
    { method: 'GET' },
  );
}

export async function markDriverNotificationRead(
  notificationId: string,
): Promise<{ unreadCount: number }> {
  return authenticatedRequest<{ unreadCount: number }>(
    API_ROUTES.driverNotifications,
    {
      method: 'PATCH',
      body: JSON.stringify({ notificationId }),
    },
  );
}

export async function markAllDriverNotificationsRead(): Promise<{
  unreadCount: number;
}> {
  return authenticatedRequest<{ unreadCount: number }>(
    API_ROUTES.driverNotifications,
    {
      method: 'PATCH',
      body: JSON.stringify({ markAll: true }),
    },
  );
}

export async function registerPushDeviceToken(
  payload: PushTokenRegistrationPayload,
): Promise<PushTokenRegistrationResponse> {
  return authenticatedRequest<PushTokenRegistrationResponse>(
    API_ROUTES.driverPushTokens,
    {
      method: 'POST',
      body: JSON.stringify(payload),
    },
  );
}

export async function deactivatePushDeviceToken(params: {
  expoPushToken?: string | null;
  reason?: string;
}): Promise<{ deactivatedCount: number }> {
  return authenticatedRequest<{ deactivatedCount: number }>(
    API_ROUTES.driverPushTokens,
    {
      method: 'DELETE',
      body: JSON.stringify({
        ...(params.expoPushToken ? { expoPushToken: params.expoPushToken } : {}),
        reason: params.reason ?? 'USER_LOGOUT',
      }),
    },
  );
}
