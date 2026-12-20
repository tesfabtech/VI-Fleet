import { API_ROUTES } from '@/constants/config';
import { authenticatedRequest } from '@/services/api-client';
import { ApiError } from '@/types/auth';
import type {
  CompleteTripPayload,
  CompleteTripResponse,
  CompletionRevisionResponse,
  CreateCompletionRevisionPayload,
  CreateInterruptionPayload,
  StartTripPayload,
  StartTripResponse,
  TripEvidenceResponse,
  TripInterruptionResponse,
  UploadEvidenceInput,
} from '@/types/driver';
import { isValidUuid } from '@/utils/trip-format';

function assertValidTripId(tripId: string): void {
  if (!isValidUuid(tripId)) {
    throw new ApiError('Invalid trip identifier.', 422, 'UNPROCESSABLE_ENTITY');
  }
}

function assertObject(value: unknown, message: string): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new ApiError(message, 502, 'INVALID_RESPONSE');
  }
  return value as Record<string, unknown>;
}

export async function startDriverTrip(
  tripId: string,
  payload: StartTripPayload,
): Promise<StartTripResponse> {
  assertValidTripId(tripId);
  const data = await authenticatedRequest<StartTripResponse>(
    API_ROUTES.driverTripStart(tripId),
    {
      method: 'POST',
      body: JSON.stringify(payload),
    },
  );
  const obj = assertObject(data, 'Invalid start trip response from server.');
  if (!obj.trip || typeof obj.trip !== 'object') {
    throw new ApiError('Incomplete start trip response from server.', 502, 'INVALID_RESPONSE');
  }
  return data;
}

export async function completeDriverTrip(
  tripId: string,
  payload: CompleteTripPayload,
): Promise<CompleteTripResponse> {
  assertValidTripId(tripId);
  const data = await authenticatedRequest<CompleteTripResponse>(
    API_ROUTES.driverTripComplete(tripId),
    {
      method: 'POST',
      body: JSON.stringify(payload),
    },
  );
  const obj = assertObject(data, 'Invalid complete trip response from server.');
  if (!obj.trip || !obj.completionReport) {
    throw new ApiError(
      'Incomplete complete trip response from server.',
      502,
      'INVALID_RESPONSE',
    );
  }
  return data;
}

export async function submitDriverInterruption(
  tripId: string,
  payload: CreateInterruptionPayload,
): Promise<TripInterruptionResponse> {
  assertValidTripId(tripId);
  const data = await authenticatedRequest<TripInterruptionResponse>(
    API_ROUTES.driverTripInterruptions(tripId),
    {
      method: 'POST',
      body: JSON.stringify(payload),
    },
  );
  const obj = assertObject(
    data,
    'Invalid interruption report response from server.',
  );
  if (typeof obj.id !== 'string' || typeof obj.category !== 'string') {
    throw new ApiError(
      'Incomplete interruption report response from server.',
      502,
      'INVALID_RESPONSE',
    );
  }
  return data;
}

export function buildEvidenceFormData(input: UploadEvidenceInput): FormData {
  const formData = new FormData();
  // React Native / Hermes FormData accepts { uri, name, type } objects for multipart file uploads.
  const rnFile = {
    uri: input.file.uri,
    name: input.file.fileName,
    type: input.file.mimeType,
  } as unknown as Blob;
  formData.append('file', rnFile);
  formData.append('evidenceType', input.evidenceType);
  if (
    typeof input.odometerReading === 'number' &&
    Number.isFinite(input.odometerReading)
  ) {
    formData.append('odometerReading', String(input.odometerReading));
  }
  return formData;
}

export async function uploadDriverEvidence(
  tripId: string,
  input: UploadEvidenceInput,
): Promise<TripEvidenceResponse> {
  assertValidTripId(tripId);
  const formData = buildEvidenceFormData(input);
  const data = await authenticatedRequest<TripEvidenceResponse>(
    API_ROUTES.driverTripEvidence(tripId),
    {
      method: 'POST',
      body: formData,
    },
  );
  const obj = assertObject(data, 'Invalid evidence upload response from server.');
  if (typeof obj.id !== 'string' || typeof obj.evidenceType !== 'string') {
    throw new ApiError(
      'Incomplete evidence upload response from server.',
      502,
      'INVALID_RESPONSE',
    );
  }
  return data;
}

export async function submitDriverCompletionRevision(
  tripId: string,
  payload: CreateCompletionRevisionPayload,
): Promise<CompletionRevisionResponse> {
  assertValidTripId(tripId);
  const data = await authenticatedRequest<CompletionRevisionResponse>(
    API_ROUTES.driverTripCompletionRevisions(tripId),
    {
      method: 'POST',
      body: JSON.stringify(payload),
    },
  );
  const obj = assertObject(
    data,
    'Invalid completion revision response from server.',
  );
  if (!obj.completionReport || !obj.revision) {
    throw new ApiError(
      'Incomplete completion revision response from server.',
      502,
      'INVALID_RESPONSE',
    );
  }
  return data;
}
