import { API_ROUTES, getApiBaseUrl } from '@/constants/config';
import {
  clearSessionTokens,
  loadSessionTokens,
  saveSessionTokens,
} from '@/services/token-storage';
import {
  ApiError,
  ORGANIZATION_RESTRICTED_CODES,
  UNRECOVERABLE_AUTH_CODES,
  type ApiEnvelope,
  type ApiErrorEnvelope,
  type MobileAuthResponse,
  type StoredSessionTokens,
} from '@/types/auth';

const REFRESH_SKEW_MS = 30 * 1000;

type SessionInvalidatedHandler = (reason: string) => void;

let activeTokens: StoredSessionTokens | null = null;
let tokensLoaded = false;
let sessionEpoch = 0;
let inFlightRefresh: Promise<StoredSessionTokens> | null = null;
let onSessionInvalidated: SessionInvalidatedHandler | null = null;

export function registerSessionInvalidatedHandler(
  handler: SessionInvalidatedHandler | null,
): void {
  onSessionInvalidated = handler;
}

export async function getLoadedTokens(): Promise<StoredSessionTokens | null> {
  if (!tokensLoaded) {
    activeTokens = await loadSessionTokens();
    tokensLoaded = true;
  }
  return activeTokens;
}

export function hasActiveSession(): boolean {
  return activeTokens !== null;
}

export function getSessionEpoch(): number {
  return sessionEpoch;
}

export async function setActiveSessionTokens(
  tokens: StoredSessionTokens,
): Promise<void> {
  sessionEpoch += 1;
  activeTokens = tokens;
  tokensLoaded = true;
  await saveSessionTokens(tokens);
}

export async function clearActiveSessionTokens(): Promise<void> {
  sessionEpoch += 1;
  activeTokens = null;
  tokensLoaded = true;
  await clearSessionTokens();
}

export async function getLogoutCredentials(): Promise<{
  accessToken: string | null;
  refreshToken: string | null;
}> {
  const tokens = await getLoadedTokens();
  return {
    accessToken: tokens?.accessToken ?? null,
    refreshToken: tokens?.refreshToken ?? null,
  };
}

function buildUrl(path: string): string {
  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  return `${getApiBaseUrl()}${normalizedPath}`;
}

export async function parseApiResponse<T>(response: Response): Promise<T> {
  let json: unknown = null;
  try {
    json = await response.json();
  } catch {
    if (!response.ok) {
      throw new ApiError(
        `Request failed with status ${response.status}.`,
        response.status,
      );
    }
    throw new ApiError('Invalid JSON response from server.', response.status);
  }

  if (
    response.ok &&
    json &&
    typeof json === 'object' &&
    (json as Partial<ApiEnvelope<T>>).ok === true
  ) {
    return (json as ApiEnvelope<T>).data;
  }

  const errBody = json as Partial<ApiErrorEnvelope> | null;
  const message =
    typeof errBody?.error === 'string' && errBody.error.trim()
      ? errBody.error
      : `Request failed with status ${response.status}.`;
  const code =
    typeof errBody?.code === 'string' && errBody.code.trim()
      ? errBody.code
      : 'API_ERROR';

  throw new ApiError(message, response.status, code, errBody?.details);
}

function isTokenExpiringSoon(expiresAtIso: string): boolean {
  const expiresAtMs = Date.parse(expiresAtIso);
  if (!Number.isFinite(expiresAtMs)) return true;
  return expiresAtMs <= Date.now() + REFRESH_SKEW_MS;
}

async function invalidateSession(
  reason: string,
  expectedEpoch: number,
): Promise<void> {
  // Ignore stale 401s from a session that has already been replaced or signed out.
  if (sessionEpoch !== expectedEpoch) {
    return;
  }
  await clearActiveSessionTokens();
  onSessionInvalidated?.(reason);
}

async function refreshTokensSingleFlight(
  staleAccessToken?: string,
): Promise<StoredSessionTokens> {
  const current = await getLoadedTokens();
  if (!current?.refreshToken) {
    throw new ApiError(
      'No active mobile session found.',
      401,
      'SESSION_REVOKED',
    );
  }

  // If another concurrent call already rotated the token while we waited, reuse it.
  if (
    staleAccessToken &&
    current.accessToken !== staleAccessToken &&
    !isTokenExpiringSoon(current.accessTokenExpiresAt)
  ) {
    return current;
  }

  if (inFlightRefresh) {
    return inFlightRefresh;
  }

  const refreshTokenSnapshot = current.refreshToken;
  const epochAtStart = sessionEpoch;

  inFlightRefresh = (async () => {
    try {
      const response = await fetch(buildUrl(API_ROUTES.mobileRefresh), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify({ refreshToken: refreshTokenSnapshot }),
      });

      const refreshed = await parseApiResponse<MobileAuthResponse>(response);

      // Do not resurrect tokens if sign-out or a newer login happened mid-refresh.
      if (sessionEpoch !== epochAtStart) {
        throw new ApiError(
          'Session changed during token refresh.',
          401,
          'SESSION_REVOKED',
        );
      }

      const nextTokens: StoredSessionTokens = {
        accessToken: refreshed.accessToken,
        accessTokenExpiresAt: refreshed.accessTokenExpiresAt,
        refreshToken: refreshed.refreshToken,
        refreshTokenExpiresAt: refreshed.refreshTokenExpiresAt,
      };

      await setActiveSessionTokens(nextTokens);
      return nextTokens;
    } catch (err) {
      // Preserve tokens on 409 REFRESH_CONFLICT (concurrent rotation already won).
      if (
        err instanceof ApiError &&
        (err.status === 401 || err.status === 403)
      ) {
        await invalidateSession(err.message, epochAtStart);
      }
      throw err;
    } finally {
      inFlightRefresh = null;
    }
  })();

  return inFlightRefresh;
}

export async function publicRequest<T>(
  path: string,
  init: RequestInit = {},
): Promise<T> {
  const headers = new Headers(init.headers);
  if (!headers.has('Accept')) {
    headers.set('Accept', 'application/json');
  }
  if (init.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const response = await fetch(buildUrl(path), {
    ...init,
    headers,
  });

  return parseApiResponse<T>(response);
}

async function executeAuthenticatedFetch<T>(
  path: string,
  init: RequestInit = {},
): Promise<{ response: Response; currentEpoch: number }> {
  let tokens = await getLoadedTokens();
  if (!tokens) {
    throw new ApiError(
      'Please sign in to continue.',
      401,
      'UNAUTHORIZED',
    );
  }

  // Proactively refresh if the access token is expired or close to expiring.
  if (isTokenExpiringSoon(tokens.accessTokenExpiresAt)) {
    tokens = await refreshTokensSingleFlight(tokens.accessToken);
  }

  let currentEpoch = sessionEpoch;

  const isFormDataBody = (body: BodyInit | null | undefined): boolean =>
    typeof FormData !== 'undefined' && body instanceof FormData;

  const execute = async (accessToken: string): Promise<Response> => {
    const headers = new Headers(init.headers);
    headers.set('Authorization', `Bearer ${accessToken}`);
    if (!headers.has('Accept')) {
      headers.set('Accept', 'application/json');
    }
    if (isFormDataBody(init.body)) {
      // Let fetch generate the multipart boundary automatically.
      headers.delete('Content-Type');
    } else if (init.body && !headers.has('Content-Type')) {
      headers.set('Content-Type', 'application/json');
    }

    return fetch(buildUrl(path), {
      ...init,
      headers,
    });
  };

  let response = await execute(tokens.accessToken);

  if (response.status === 401) {
    let parsedError: ApiError | null = null;
    try {
      await parseApiResponse<T>(response.clone());
    } catch (err) {
      if (err instanceof ApiError) {
        parsedError = err;
      }
    }

    // If the session is already permanently invalid, clear tokens immediately without refreshing.
    if (parsedError && UNRECOVERABLE_AUTH_CODES.has(parsedError.code)) {
      await invalidateSession(parsedError.message, currentEpoch);
      throw parsedError;
    }

    // Single refresh-and-retry cycle (strictly bounded to 1 retry to avoid infinite loops).
    if (parsedError?.code === 'ACCESS_TOKEN_EXPIRED') {
      const refreshedTokens = await refreshTokensSingleFlight(tokens.accessToken);
      currentEpoch = sessionEpoch;
      response = await execute(refreshedTokens.accessToken);
    }
  }

  return { response, currentEpoch };
}

export async function authenticatedRequest<T>(
  path: string,
  init: RequestInit = {},
): Promise<T> {
  const { response, currentEpoch } = await executeAuthenticatedFetch<T>(
    path,
    init,
  );

  try {
    return await parseApiResponse<T>(response);
  } catch (err) {
    if (
      err instanceof ApiError &&
      ((err.status === 401 && UNRECOVERABLE_AUTH_CODES.has(err.code)) ||
        (err.status === 403 && ORGANIZATION_RESTRICTED_CODES.has(err.code)))
    ) {
      await invalidateSession(err.message, currentEpoch);
    }
    throw err;
  }
}

export interface StatusAwareApiResult<T> {
  status: number;
  data: T;
  headers: Headers;
}

/**
 * Narrowly scoped authenticated request helper for endpoints that return a
 * structured `{ ok: true, data }` envelope on specific non-2xx statuses
 * (such as HTTP 422 from `POST /api/v1/driver/tracking/locations` when all
 * pings in a batch are rejected). Preserves the exact auth/refresh/invalidation
 * rules of `authenticatedRequest()`.
 */
export async function authenticatedStatusAwareRequest<T>(
  path: string,
  init: RequestInit = {},
  allowedNonOkStatuses: readonly number[] = [],
): Promise<StatusAwareApiResult<T>> {
  const { response, currentEpoch } = await executeAuthenticatedFetch<T>(
    path,
    init,
  );

  if (allowedNonOkStatuses.includes(response.status)) {
    let json: unknown = null;
    try {
      json = await response.clone().json();
    } catch {
      json = null;
    }

    if (
      json &&
      typeof json === 'object' &&
      (json as Partial<ApiEnvelope<T>>).ok === true &&
      'data' in json
    ) {
      return {
        status: response.status,
        data: (json as ApiEnvelope<T>).data,
        headers: response.headers,
      };
    }
  }

  try {
    const data = await parseApiResponse<T>(response);
    return {
      status: response.status,
      data,
      headers: response.headers,
    };
  } catch (err) {
    if (err instanceof ApiError && err.status === 429) {
      const retryAfter = response.headers.get('retry-after');
      if (retryAfter) {
        const parsedSeconds = Number(retryAfter.trim());
        const existingDetails =
          err.details && typeof err.details === 'object' && !Array.isArray(err.details)
            ? (err.details as Record<string, unknown>)
            : {};
        throw new ApiError(err.message, err.status, err.code, {
          ...existingDetails,
          retryAfterSeconds: Number.isFinite(parsedSeconds)
            ? Math.ceil(parsedSeconds)
            : retryAfter,
        });
      }
    }
    if (
      err instanceof ApiError &&
      ((err.status === 401 && UNRECOVERABLE_AUTH_CODES.has(err.code)) ||
        (err.status === 403 && ORGANIZATION_RESTRICTED_CODES.has(err.code)))
    ) {
      await invalidateSession(err.message, currentEpoch);
    }
    throw err;
  }
}
