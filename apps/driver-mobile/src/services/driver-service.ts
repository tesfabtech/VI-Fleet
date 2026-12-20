import { API_ROUTES } from '@/constants/config';
import { authenticatedRequest } from '@/services/api-client';
import { ApiError } from '@/types/auth';
import type {
  DriverDashboardResponse,
  DriverTripDetailResponse,
  DriverTripsListResponse,
  TripStatus,
} from '@/types/driver';
import { isValidUuid } from '@/utils/trip-format';

export interface GetDriverTripsParams {
  status?: TripStatus;
  limit?: number;
  offset?: number;
}

export function buildDriverTripsQuery(params?: GetDriverTripsParams): string {
  const searchParams = new URLSearchParams();
  if (params?.status) {
    searchParams.set('status', params.status);
  }
  if (typeof params?.limit === 'number' && Number.isFinite(params.limit)) {
    const clamped = Math.min(Math.max(Math.trunc(params.limit), 1), 100);
    searchParams.set('limit', String(clamped));
  }
  if (typeof params?.offset === 'number' && Number.isFinite(params.offset)) {
    const clamped = Math.max(Math.trunc(params.offset), 0);
    searchParams.set('offset', String(clamped));
  }
  const query = searchParams.toString();
  return query ? `${API_ROUTES.driverTrips}?${query}` : API_ROUTES.driverTrips;
}

function assertObject(value: unknown, message: string): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new ApiError(message, 502, 'INVALID_RESPONSE');
  }
  return value as Record<string, unknown>;
}

export function validateDashboardResponse(
  data: unknown,
): DriverDashboardResponse {
  const obj = assertObject(data, 'Invalid dashboard response from server.');
  if (
    !obj.driver ||
    !obj.counts ||
    !Array.isArray(obj.scheduledTrips) ||
    !Array.isArray(obj.completedTrips)
  ) {
    throw new ApiError('Incomplete dashboard response from server.', 502, 'INVALID_RESPONSE');
  }
  return data as DriverDashboardResponse;
}

export function validateTripsListResponse(
  data: unknown,
): DriverTripsListResponse {
  const obj = assertObject(data, 'Invalid trips list response from server.');
  if (!Array.isArray(obj.trips) || typeof obj.total !== 'number') {
    throw new ApiError('Incomplete trips list response from server.', 502, 'INVALID_RESPONSE');
  }
  return data as DriverTripsListResponse;
}

export function validateTripDetailResponse(
  data: unknown,
): DriverTripDetailResponse {
  const obj = assertObject(data, 'Invalid trip detail response from server.');
  if (
    typeof obj.id !== 'string' ||
    typeof obj.status !== 'string' ||
    !obj.vehicle ||
    !obj.transportationRequest
  ) {
    throw new ApiError('Incomplete trip detail response from server.', 502, 'INVALID_RESPONSE');
  }
  return data as DriverTripDetailResponse;
}

export async function fetchDriverDashboard(): Promise<DriverDashboardResponse> {
  const data = await authenticatedRequest<DriverDashboardResponse>(
    API_ROUTES.driverDashboard,
    { method: 'GET' },
  );
  return validateDashboardResponse(data);
}

export async function fetchDriverTrips(
  params?: GetDriverTripsParams,
): Promise<DriverTripsListResponse> {
  const data = await authenticatedRequest<DriverTripsListResponse>(
    buildDriverTripsQuery(params),
    { method: 'GET' },
  );
  return validateTripsListResponse(data);
}

export async function fetchDriverTripDetail(
  tripId: string,
): Promise<DriverTripDetailResponse> {
  if (!isValidUuid(tripId)) {
    throw new ApiError('Invalid trip identifier.', 422, 'UNPROCESSABLE_ENTITY');
  }
  const data = await authenticatedRequest<DriverTripDetailResponse>(
    API_ROUTES.driverTripDetail(tripId),
    { method: 'GET' },
  );
  return validateTripDetailResponse(data);
}
