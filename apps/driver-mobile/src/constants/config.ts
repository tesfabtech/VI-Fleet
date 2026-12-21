export function getApiBaseUrl(): string {
  const raw = process.env.EXPO_PUBLIC_API_BASE_URL?.trim();
  if (!raw) {
    throw new Error(
      'EXPO_PUBLIC_API_BASE_URL is not configured. Copy .env.example to .env and set your VI-Fleet server URL.',
    );
  }
  return raw.replace(/\/+$/, '');
}

export const API_ROUTES = {
  mobileLogin: '/api/v1/mobile/auth/login',
  mobileRefresh: '/api/v1/mobile/auth/refresh',
  mobileLogout: '/api/v1/mobile/auth/logout',
  mobileMe: '/api/v1/mobile/auth/me',
  driverDashboard: '/api/v1/driver/dashboard',
  driverTrips: '/api/v1/driver/trips',
  driverTripDetail: (tripId: string) =>
    `/api/v1/driver/trips/${encodeURIComponent(tripId)}`,
  driverTripStart: (tripId: string) =>
    `/api/v1/driver/trips/${encodeURIComponent(tripId)}/start`,
  driverTripComplete: (tripId: string) =>
    `/api/v1/driver/trips/${encodeURIComponent(tripId)}/complete`,
  driverTripInterruptions: (tripId: string) =>
    `/api/v1/driver/trips/${encodeURIComponent(tripId)}/interruptions`,
  driverTripEvidence: (tripId: string) =>
    `/api/v1/driver/trips/${encodeURIComponent(tripId)}/evidence`,
  driverTripCompletionReport: (tripId: string) =>
    `/api/v1/driver/trips/${encodeURIComponent(tripId)}/completion-report`,
  driverTripCompletionRevisions: (tripId: string) =>
    `/api/v1/driver/trips/${encodeURIComponent(tripId)}/completion-report/revisions`,
  driverTrackingHeartbeat: '/api/v1/driver/tracking/heartbeat',
  driverTrackingLocations: '/api/v1/driver/tracking/locations',
  driverPushTokens: '/api/v1/driver/push-tokens',
  driverNotifications: '/api/v1/driver/notifications',
} as const;
