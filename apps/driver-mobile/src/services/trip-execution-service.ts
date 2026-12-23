import { File as ExpoFile } from 'expo-file-system';
import { Platform } from 'react-native';

import { API_ROUTES } from '@/constants/config';
import { authenticatedRequest } from '@/services/api-client';
import { ApiError } from '@/types/auth';
import type {
  CompleteTripPayload,
  CompleteTripResponse,
  CompletionRevisionResponse,
  CreateCompletionRevisionPayload,
  CreateInterruptionPayload,
  EvidenceAssetInput,
  StartTripPayload,
  StartTripResponse,
  TripEvidenceResponse,
  TripInterruptionResponse,
  UploadEvidenceInput,
} from '@/types/driver';
import {
  MAX_EVIDENCE_FILE_SIZE_BYTES,
  MAX_EVIDENCE_FILE_SIZE_MB,
  validateEvidenceFile,
} from '@/utils/trip-execution';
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

/**
 * Multipart file part compatible with both:
 * - Expo SDK 58's default `expo/fetch` (`convertFormDataAsync` checks `'bytes' in entry`
 *   and reads `name` / `type` for part headers, avoiding `Unsupported FormDataPart implementation`).
 * - React Native's legacy `FormData.getParts()` fallback (`uri`, `name`, `type`).
 */
export interface EvidenceFormDataFilePart {
  uri: string;
  name: string;
  type: string;
  bytes: () => Promise<Uint8Array>;
}

function assertEvidenceByteSize(byteLength: number): void {
  if (byteLength <= 0) {
    throw new ApiError('The selected image file is empty.', 422, 'EMPTY_FILE');
  }
  if (byteLength > MAX_EVIDENCE_FILE_SIZE_BYTES) {
    const sizeMb = (byteLength / (1024 * 1024)).toFixed(2);
    throw new ApiError(
      `Image is ${sizeMb} MB, which exceeds the ${MAX_EVIDENCE_FILE_SIZE_MB} MB limit. Please choose a smaller photo.`,
      413,
      'PAYLOAD_TOO_LARGE',
    );
  }
}

function readNativeFileMetadata(nativeFile: ExpoFile): void {
  let exists = false;
  try {
    exists = nativeFile.exists;
  } catch {
    exists = false;
  }
  if (!exists) {
    throw new ApiError(
      'The selected image file could not be found or accessed on this device. Please select the photo again.',
      422,
      'FILE_NOT_ACCESSIBLE',
    );
  }

  let size: number | null = null;
  try {
    size = nativeFile.size;
  } catch {
    size = null;
  }
  if (typeof size === 'number' && Number.isFinite(size)) {
    assertEvidenceByteSize(size);
  }
}

async function readValidatedNativeFileBytes(
  uri: string,
): Promise<Uint8Array> {
  const nativeFile = new ExpoFile(uri);
  readNativeFileMetadata(nativeFile);

  let data: Uint8Array;
  try {
    data = await nativeFile.bytes();
  } catch (err) {
    if (err instanceof ApiError) throw err;
    throw new ApiError(
      'Unable to read the selected image file from device storage. Please select the photo again.',
      422,
      'FILE_NOT_ACCESSIBLE',
    );
  }

  assertEvidenceByteSize(data.byteLength);
  return data;
}

export function createEvidenceFilePart(
  file: EvidenceAssetInput,
): EvidenceFormDataFilePart {
  const check = validateEvidenceFile({
    uri: file.uri,
    fileName: file.fileName,
    mimeType: file.mimeType,
    fileSizeBytes: file.fileSizeBytes ?? null,
  });
  if (!check.valid || !check.normalizedMimeType || !check.normalizedFileName) {
    const isOversized =
      typeof file.fileSizeBytes === 'number' &&
      file.fileSizeBytes > MAX_EVIDENCE_FILE_SIZE_BYTES;
    throw new ApiError(
      check.error ?? 'Selected image is not supported.',
      isOversized ? 413 : 422,
      isOversized ? 'PAYLOAD_TOO_LARGE' : 'UNPROCESSABLE_ENTITY',
    );
  }

  return {
    uri: file.uri,
    name: check.normalizedFileName,
    type: check.normalizedMimeType,
    bytes: () => readValidatedNativeFileBytes(file.uri),
  };
}

export function buildEvidenceFormData(
  input: UploadEvidenceInput,
  filePart?: Blob | EvidenceFormDataFilePart,
): FormData {
  const formData = new FormData();
  const part = filePart ?? createEvidenceFilePart(input.file);
  if (typeof Blob !== 'undefined' && part instanceof Blob) {
    const check = validateEvidenceFile({
      uri: input.file.uri,
      fileName: input.file.fileName,
      mimeType: input.file.mimeType,
      fileSizeBytes: part.size,
    });
    const fileName = check.normalizedFileName ?? input.file.fileName;
    formData.append('file', part, fileName);
  } else {
    // React Native / Expo FormData preserves object parts with `bytes()` (expo/fetch)
    // and `uri` / `name` / `type` (RN Networking fallback).
    formData.append('file', part as unknown as Blob);
  }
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

  let formData: FormData;
  if (Platform.OS === 'web') {
    const check = validateEvidenceFile({
      uri: input.file.uri,
      fileName: input.file.fileName,
      mimeType: input.file.mimeType,
      fileSizeBytes: input.file.fileSizeBytes ?? null,
    });
    if (!check.valid || !check.normalizedMimeType || !check.normalizedFileName) {
      const isOversized =
        typeof input.file.fileSizeBytes === 'number' &&
        input.file.fileSizeBytes > MAX_EVIDENCE_FILE_SIZE_BYTES;
      throw new ApiError(
        check.error ?? 'Selected image is not supported.',
        isOversized ? 413 : 422,
        isOversized ? 'PAYLOAD_TOO_LARGE' : 'UNPROCESSABLE_ENTITY',
      );
    }
    let blob: Blob;
    try {
      const fileResponse = await fetch(input.file.uri);
      if (!fileResponse.ok) {
        throw new Error(`HTTP ${fileResponse.status}`);
      }
      blob = await fileResponse.blob();
    } catch {
      throw new ApiError(
        'Unable to read the selected image file. Please select the photo again.',
        422,
        'FILE_NOT_ACCESSIBLE',
      );
    }
    assertEvidenceByteSize(blob.size);
    const typedBlob =
      blob.type === check.normalizedMimeType
        ? blob
        : new Blob([blob], { type: check.normalizedMimeType });
    formData = buildEvidenceFormData(
      {
        ...input,
        file: {
          ...input.file,
          fileName: check.normalizedFileName,
          mimeType: check.normalizedMimeType,
          fileSizeBytes: blob.size,
        },
      },
      typedBlob,
    );
  } else {
    const filePart = createEvidenceFilePart(input.file);
    // Validate local file existence and size eagerly before initiating the HTTP request.
    readNativeFileMetadata(new ExpoFile(filePart.uri));
    formData = buildEvidenceFormData(input, filePart);
  }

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
