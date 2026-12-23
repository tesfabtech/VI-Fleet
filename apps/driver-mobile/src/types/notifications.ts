export type NotificationPermissionStatus =
  | 'undetermined'
  | 'granted'
  | 'denied'
  | 'unavailable';

export interface NotificationPermissionSnapshot {
  status: NotificationPermissionStatus;
  canAskAgain: boolean;
}

export interface DriverNotificationItem {
  id: string;
  alertType: string;
  severity: 'INFO' | 'WARNING' | 'CRITICAL' | string;
  title: string;
  message: string;
  entityType: string | null;
  entityId: string | null;
  tripId: string | null;
  readAt: string | null;
  occurredAt: string;
}

export interface DriverNotificationsResponse {
  unreadCount: number;
  notifications: DriverNotificationItem[];
}

export interface PushTokenRegistrationPayload {
  expoPushToken: string;
  platform: 'ANDROID' | 'IOS';
  deviceName?: string | null;
  appVersion?: string | null;
}

export interface PushTokenRegistrationResponse {
  id: string;
  platform: 'ANDROID' | 'IOS';
  deviceName: string | null;
  appVersion: string | null;
  isActive: boolean;
  lastRegisteredAt: string;
}

export type SafeNotificationDestination =
  | {
      kind: 'trip';
      tripId: string;
      notificationId: string | null;
    }
  | {
      kind: 'notifications';
      notificationId: string | null;
    };
