export interface MobileAuthUser {
  id: string;
  name: string;
  email: string | null;
  role: string;
}

export interface MobileAuthOrganization {
  id: string;
  name: string;
}

export interface MobileAuthDriver {
  id: string;
  userId: string;
  organizationId: string;
  firstName: string;
  lastName: string;
  phone: string | null;
  licenseNumber: string;
  status: 'ACTIVE' | 'INACTIVE' | 'SUSPENDED';
  preferredVehicleId: string | null;
}

export interface MobileSessionInfo {
  id: string;
  deviceName: string | null;
  platform: string | null;
  appVersion: string | null;
  expiresAt: string;
  lastRefreshedAt: string | null;
}

export interface MobileMeResponse {
  session: MobileSessionInfo;
  user: MobileAuthUser;
  organization: MobileAuthOrganization;
  driver: MobileAuthDriver;
}

export interface MobileAuthResponse extends MobileMeResponse {
  tokenType: 'Bearer';
  accessToken: string;
  accessTokenExpiresAt: string;
  refreshToken: string;
  refreshTokenExpiresAt: string;
}

export interface StoredSessionTokens {
  accessToken: string;
  accessTokenExpiresAt: string;
  refreshToken: string;
  refreshTokenExpiresAt: string;
}

export interface ApiEnvelope<T> {
  ok: true;
  data: T;
  message?: string;
}

export interface ApiErrorEnvelope {
  ok: false;
  error: string;
  code: string;
  details?: unknown;
}

export class ApiError extends Error {
  public readonly status: number;
  public readonly code: string;
  public readonly details?: unknown;

  constructor(
    message: string,
    status: number,
    code = 'API_ERROR',
    details?: unknown,
  ) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export const UNRECOVERABLE_AUTH_CODES = new Set<string>([
  'REFRESH_TOKEN_REUSE',
  'SESSION_REVOKED',
  'SESSION_EXPIRED',
  'REFRESH_TOKEN_EXPIRED',
  'INVALID_REFRESH_TOKEN',
  'INVALID_TOKEN',
]);

export const ORGANIZATION_RESTRICTED_CODES = new Set<string>([
  'ORGANIZATION_INACTIVE',
  'ORGANIZATION_SUSPENDED',
]);
