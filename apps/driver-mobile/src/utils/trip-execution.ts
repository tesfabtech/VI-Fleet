import { ApiError } from '@/types/auth';
import type {
  CompleteTripPayload,
  CreateCompletionRevisionPayload,
  CreateInterruptionPayload,
  DriverTripDetailResponse,
  TripCompletionOutcome,
  TripEvidenceType,
  TripInterruptionCategory,
  TripStatus,
} from '@/types/driver';

export const ALLOWED_EVIDENCE_MIME_TYPES = [
  'image/jpeg',
  'image/png',
  'image/webp',
] as const;

export const MAX_EVIDENCE_FILE_SIZE_MB = 15;
export const MAX_EVIDENCE_FILE_SIZE_BYTES =
  MAX_EVIDENCE_FILE_SIZE_MB * 1024 * 1024; // 15 MB

// Must match the backend's authoritative business timezone in `lib/request-schedule.ts`
// (`ADDIS_ABABA_TIMEZONE = "Africa/Addis_Ababa"`).
// The backend remains the authoritative enforcer of the departure-date rule.
export const BUSINESS_TIMEZONE = 'Africa/Addis_Ababa';
export const FUTURE_TRIP_START_ERROR_CODE = 'FUTURE_SCHEDULED_DATE';
export const FUTURE_TRIP_START_MESSAGE =
  'This trip cannot be started before its scheduled departure date.';

const businessDateFormatter = new Intl.DateTimeFormat('en-US', {
  timeZone: BUSINESS_TIMEZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});
export const MAX_ODOMETER_VALUE = 9_999_999;
export const SUSPICIOUS_ODOMETER_DELTA_KM = 1500;
export const MIN_INTERRUPTION_DESCRIPTION_LENGTH = 5;
export const MIN_COMPLETION_ISSUE_DESCRIPTION_LENGTH = 5;
export const MIN_ODOMETER_UNAVAILABLE_REASON_LENGTH = 10;
export const MIN_REVISION_DESCRIPTION_LENGTH = 5;

export interface InterruptionCategoryOption {
  value: TripInterruptionCategory;
  label: string;
  hint: string;
}

export const INTERRUPTION_CATEGORIES: readonly InterruptionCategoryOption[] = [
  {
    value: 'VEHICLE_BREAKDOWN',
    label: 'Vehicle Breakdown',
    hint: 'Engine, tire, battery, or mechanical issue',
  },
  {
    value: 'ACCIDENT_OR_INCIDENT',
    label: 'Accident or Incident',
    hint: 'Traffic collision or safety incident',
  },
  {
    value: 'ROAD_BLOCKED',
    label: 'Road Blocked',
    hint: 'Closure, construction, or impassable detour',
  },
  {
    value: 'WEATHER_CONDITIONS',
    label: 'Weather Conditions',
    hint: 'Heavy rain, flooding, or poor visibility',
  },
  {
    value: 'DRIVER_UNAVAILABLE',
    label: 'Driver Unavailable',
    hint: 'Health issue or personal emergency',
  },
  {
    value: 'PASSENGER_OR_CARGO_ISSUE',
    label: 'Passenger or Cargo Issue',
    hint: 'Boarding, schedule, or cargo problem',
  },
  {
    value: 'OTHER',
    label: 'Other',
    hint: 'Other operational issue',
  },
] as const;

const INTERRUPTION_CATEGORY_SET = new Set<string>(
  INTERRUPTION_CATEGORIES.map((item) => item.value),
);

export interface CompletionOutcomeOption {
  value: TripCompletionOutcome;
  label: string;
  hint: string;
}

export const COMPLETION_OUTCOMES: readonly CompletionOutcomeOption[] = [
  {
    value: 'SUCCESSFUL',
    label: 'Successful',
    hint: 'Completed as planned',
  },
  {
    value: 'COMPLETED_WITH_ISSUES',
    label: 'With Issues',
    hint: 'Delays or minor issues',
  },
  {
    value: 'NOT_COMPLETED',
    label: 'Not Completed',
    hint: 'Stopped or aborted',
  },
] as const;

const COMPLETION_OUTCOME_SET = new Set<string>(
  COMPLETION_OUTCOMES.map((item) => item.value),
);

export interface EvidenceTypeOption {
  value: TripEvidenceType;
  label: string;
  hint: string;
}

export const EVIDENCE_TYPES: readonly EvidenceTypeOption[] = [
  {
    value: 'START_ODOMETER_PHOTO',
    label: 'Start Odometer',
    hint: 'Photo of dashboard reading before departure',
  },
  {
    value: 'COMPLETION_ODOMETER_PHOTO',
    label: 'Completion Odometer',
    hint: 'Photo of dashboard reading after arrival',
  },
  {
    value: 'OTHER',
    label: 'Other Evidence',
    hint: 'Vehicle condition, receipt, or incident photo',
  },
] as const;

const EVIDENCE_TYPE_SET = new Set<string>(
  EVIDENCE_TYPES.map((item) => item.value),
);

export function canStartTrip(status: TripStatus | string): boolean {
  return status === 'SCHEDULED';
}

export function getBusinessDateKey(instant: Date): string {
  const parts = businessDateFormatter.formatToParts(instant);
  const year = parts.find((part) => part.type === 'year')?.value;
  const month = parts.find((part) => part.type === 'month')?.value;
  const day = parts.find((part) => part.type === 'day')?.value;
  if (!year || !month || !day) {
    throw new Error('Failed to format business date key.');
  }
  return `${year}-${month}-${day}`;
}

export function isTripScheduledForFutureDate(
  scheduledStart?: string | Date | null,
  now: Date = new Date(),
): boolean {
  if (!scheduledStart) return false;
  const startDate =
    typeof scheduledStart === 'string'
      ? new Date(scheduledStart)
      : scheduledStart;
  if (Number.isNaN(startDate.getTime())) return false;
  return getBusinessDateKey(startDate) > getBusinessDateKey(now);
}

export interface StartTripEligibility {
  showAction: boolean;
  canStart: boolean;
  isFutureDate: boolean;
  disabledReason: string | null;
}

export function getStartTripEligibility(
  trip: Pick<DriverTripDetailResponse, 'status' | 'scheduledStart'>,
  now: Date = new Date(),
): StartTripEligibility {
  if (!canStartTrip(trip.status)) {
    return {
      showAction: false,
      canStart: false,
      isFutureDate: false,
      disabledReason: null,
    };
  }

  if (isTripScheduledForFutureDate(trip.scheduledStart, now)) {
    return {
      showAction: true,
      canStart: false,
      isFutureDate: true,
      disabledReason: FUTURE_TRIP_START_MESSAGE,
    };
  }

  return {
    showAction: true,
    canStart: true,
    isFutureDate: false,
    disabledReason: null,
  };
}

export function canReportInterruption(status: TripStatus | string): boolean {
  return status === 'IN_PROGRESS';
}

export function canCompleteTrip(status: TripStatus | string): boolean {
  return status === 'IN_PROGRESS';
}

export function canSubmitRevision(
  trip: Pick<DriverTripDetailResponse, 'completionReport'>,
): boolean {
  return trip.completionReport?.reviewStatus === 'NEEDS_CLARIFICATION';
}

export function canUploadEvidence(
  trip: Pick<DriverTripDetailResponse, 'status' | 'completionReport'>,
): boolean {
  return (
    trip.status === 'SCHEDULED' ||
    trip.status === 'IN_PROGRESS' ||
    trip.completionReport?.reviewStatus === 'NEEDS_CLARIFICATION'
  );
}

export function defaultEvidenceTypeForTrip(
  status: TripStatus | string,
): TripEvidenceType {
  if (status === 'SCHEDULED') return 'START_ODOMETER_PHOTO';
  if (status === 'IN_PROGRESS') return 'COMPLETION_ODOMETER_PHOTO';
  return 'OTHER';
}

export function parseOdometerInput(raw: string): {
  value: number | null;
  error: string | null;
} {
  const cleaned = raw.trim().replace(/,/g, '');
  if (!cleaned) {
    return { value: null, error: null };
  }
  const num = Number(cleaned);
  if (!Number.isFinite(num) || num < 0 || num > MAX_ODOMETER_VALUE) {
    return {
      value: null,
      error: 'Odometer reading must be a valid number between 0 and 9,999,999 km.',
    };
  }
  return { value: Number(num.toFixed(2)), error: null };
}

export function calculatePreviewDistanceKm(
  startOdometer: number | null | undefined,
  endOdometer: number | null | undefined,
): number | null {
  if (
    typeof startOdometer !== 'number' ||
    !Number.isFinite(startOdometer) ||
    typeof endOdometer !== 'number' ||
    !Number.isFinite(endOdometer) ||
    endOdometer < startOdometer
  ) {
    return null;
  }
  return Number((endOdometer - startOdometer).toFixed(2));
}

export interface StartTripValidationResult {
  valid: boolean;
  startOdometer: number | null;
  notes: string | null;
  fieldErrors: {
    startOdometer?: string;
    notes?: string;
  };
  warning: string | null;
}

export function validateStartTripForm(params: {
  startOdometerRaw: string;
  notes?: string;
  vehicleCurrentOdometer?: number | null;
}): StartTripValidationResult {
  const fieldErrors: StartTripValidationResult['fieldErrors'] = {};
  const parsed = parseOdometerInput(params.startOdometerRaw);
  let warning: string | null = null;

  if (parsed.error) {
    fieldErrors.startOdometer = parsed.error;
  } else if (parsed.value === null) {
    fieldErrors.startOdometer =
      'Enter the starting odometer reading to begin the trip.';
  } else if (
    typeof params.vehicleCurrentOdometer === 'number' &&
    Number.isFinite(params.vehicleCurrentOdometer)
  ) {
    if (parsed.value < params.vehicleCurrentOdometer) {
      fieldErrors.startOdometer = `Starting odometer (${parsed.value.toLocaleString('en-US')} km) cannot be less than the vehicle's last recorded odometer (${params.vehicleCurrentOdometer.toLocaleString('en-US')} km).`;
    } else if (
      parsed.value - params.vehicleCurrentOdometer >
      SUSPICIOUS_ODOMETER_DELTA_KM
    ) {
      const diff = Number(
        (parsed.value - params.vehicleCurrentOdometer).toFixed(2),
      );
      warning = `This reading is ${diff.toLocaleString('en-US')} km higher than the last recorded vehicle odometer. Please double-check before starting.`;
    }
  }

  const trimmedNotes = (params.notes ?? '').trim();
  if (trimmedNotes.length > 200) {
    fieldErrors.notes = 'Departure notes must be 200 characters or fewer.';
  }

  return {
    valid: Object.keys(fieldErrors).length === 0,
    startOdometer: fieldErrors.startOdometer ? null : parsed.value,
    notes: trimmedNotes || null,
    fieldErrors,
    warning,
  };
}

export interface InterruptionValidationResult {
  valid: boolean;
  payload: CreateInterruptionPayload | null;
  fieldErrors: {
    category?: string;
    description?: string;
  };
}

export function validateInterruptionForm(params: {
  category: string;
  description: string;
}): InterruptionValidationResult {
  const fieldErrors: InterruptionValidationResult['fieldErrors'] = {};
  const category = params.category.trim();
  const description = params.description.trim();

  if (!category || !INTERRUPTION_CATEGORY_SET.has(category)) {
    fieldErrors.category = 'Select an interruption category.';
  }

  if (description.length < MIN_INTERRUPTION_DESCRIPTION_LENGTH) {
    fieldErrors.description = `Describe what happened (at least ${MIN_INTERRUPTION_DESCRIPTION_LENGTH} characters).`;
  } else if (description.length > 500) {
    fieldErrors.description = 'Description must be 500 characters or fewer.';
  }

  const valid = Object.keys(fieldErrors).length === 0;
  return {
    valid,
    payload: valid
      ? {
          category: category as TripInterruptionCategory,
          description,
        }
      : null,
    fieldErrors,
  };
}

export function isValidEvidenceType(value: string): value is TripEvidenceType {
  return EVIDENCE_TYPE_SET.has(value);
}

function inferMimeTypeFromFileName(fileName?: string | null): string | null {
  if (!fileName) return null;
  const lower = fileName.toLowerCase();
  if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) return 'image/jpeg';
  if (lower.endsWith('.png')) return 'image/png';
  if (lower.endsWith('.webp')) return 'image/webp';
  return null;
}

function extensionForMimeType(mimeType: string): string {
  switch (mimeType) {
    case 'image/png':
      return 'png';
    case 'image/webp':
      return 'webp';
    default:
      return 'jpg';
  }
}

export interface EvidenceValidationResult {
  valid: boolean;
  normalizedMimeType: string | null;
  normalizedFileName: string | null;
  error: string | null;
}

export function validateEvidenceFile(params: {
  uri?: string | null;
  fileName?: string | null;
  mimeType?: string | null;
  fileSizeBytes?: number | null;
}): EvidenceValidationResult {
  if (!params.uri || !params.uri.trim()) {
    return {
      valid: false,
      normalizedMimeType: null,
      normalizedFileName: null,
      error: 'No photo selected.',
    };
  }

  const rawMime = (params.mimeType ?? '').trim().toLowerCase();
  const normalizedRawMime = rawMime === 'image/jpg' ? 'image/jpeg' : rawMime;
  const inferredMime =
    normalizedRawMime ||
    inferMimeTypeFromFileName(params.fileName) ||
    inferMimeTypeFromFileName(params.uri);

  if (
    !inferredMime ||
    !(ALLOWED_EVIDENCE_MIME_TYPES as readonly string[]).includes(inferredMime)
  ) {
    return {
      valid: false,
      normalizedMimeType: null,
      normalizedFileName: null,
      error: 'Only JPEG, PNG, and WebP images are supported.',
    };
  }

  if (typeof params.fileSizeBytes === 'number') {
    if (params.fileSizeBytes <= 0) {
      return {
        valid: false,
        normalizedMimeType: null,
        normalizedFileName: null,
        error: 'The selected image file is empty.',
      };
    }
    if (params.fileSizeBytes > MAX_EVIDENCE_FILE_SIZE_BYTES) {
      const sizeMb = (params.fileSizeBytes / (1024 * 1024)).toFixed(2);
      return {
        valid: false,
        normalizedMimeType: null,
        normalizedFileName: null,
        error: `Image is ${sizeMb} MB, which exceeds the ${MAX_EVIDENCE_FILE_SIZE_MB} MB limit. Please choose a smaller photo.`,
      };
    }
  }

  const fallbackExt = extensionForMimeType(inferredMime);
  const rawName = (params.fileName ?? '').trim();
  const normalizedFileName = rawName
    ? rawName.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 120)
    : `evidence_${Date.now()}.${fallbackExt}`;

  return {
    valid: true,
    normalizedMimeType: inferredMime,
    normalizedFileName,
    error: null,
  };
}

export function formatFileSize(bytes?: number | null): string {
  if (typeof bytes !== 'number' || !Number.isFinite(bytes) || bytes <= 0) {
    return 'Size unavailable';
  }
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export interface CompletionValidationResult {
  valid: boolean;
  payload: Omit<CompleteTripPayload, 'evidenceId' | 'idempotencyKey'> | null;
  fieldErrors: {
    outcome?: string;
    endOdometer?: string;
    odometerUnavailableReason?: string;
    description?: string;
  };
  estimatedDistanceKm: number | null;
  warning: string | null;
}

export function validateCompleteTripForm(params: {
  outcome: string;
  endOdometerRaw: string;
  odometerUnavailable: boolean;
  odometerUnavailableReason: string;
  description: string;
  startOdometer?: number | null;
  requireDescription?: boolean;
}): CompletionValidationResult {
  const fieldErrors: CompletionValidationResult['fieldErrors'] = {};
  const outcome = params.outcome.trim();
  const description = params.description.trim();
  const unavailableReason = params.odometerUnavailableReason.trim();
  let endOdometer: number | null = null;
  let estimatedDistanceKm: number | null = null;
  let warning: string | null = null;

  if (!outcome || !COMPLETION_OUTCOME_SET.has(outcome)) {
    fieldErrors.outcome = 'Select a trip completion outcome.';
  }

  if (params.odometerUnavailable) {
    if (unavailableReason.length < MIN_ODOMETER_UNAVAILABLE_REASON_LENGTH) {
      fieldErrors.odometerUnavailableReason = `Explain why the odometer is unavailable (at least ${MIN_ODOMETER_UNAVAILABLE_REASON_LENGTH} characters).`;
    }
  } else {
    const parsed = parseOdometerInput(params.endOdometerRaw);
    if (parsed.error) {
      fieldErrors.endOdometer = parsed.error;
    } else if (parsed.value === null) {
      fieldErrors.endOdometer =
        'Enter the ending odometer reading, or mark the odometer as unavailable.';
    } else {
      endOdometer = parsed.value;
      if (
        typeof params.startOdometer === 'number' &&
        Number.isFinite(params.startOdometer)
      ) {
        if (endOdometer < params.startOdometer) {
          fieldErrors.endOdometer = `Ending odometer (${endOdometer.toLocaleString('en-US')} km) cannot be less than starting odometer (${params.startOdometer.toLocaleString('en-US')} km).`;
        } else {
          estimatedDistanceKm = calculatePreviewDistanceKm(
            params.startOdometer,
            endOdometer,
          );
          if (
            estimatedDistanceKm !== null &&
            estimatedDistanceKm > SUSPICIOUS_ODOMETER_DELTA_KM
          ) {
            warning = `Recorded distance (${estimatedDistanceKm.toLocaleString('en-US')} km) is unusually large (>1,500 km). Please verify your reading before submitting.`;
          }
        }
      }
    }
  }

  const mustDescribe =
    Boolean(params.requireDescription) || outcome !== 'SUCCESSFUL';
  const minDescLen = params.requireDescription
    ? MIN_REVISION_DESCRIPTION_LENGTH
    : MIN_COMPLETION_ISSUE_DESCRIPTION_LENGTH;

  if (mustDescribe && description.length < minDescLen) {
    fieldErrors.description = params.requireDescription
      ? `Provide your clarification details (at least ${minDescLen} characters).`
      : `Provide a description of the issues or reason for non-completion (at least ${minDescLen} characters).`;
  } else if (description.length > 500) {
    fieldErrors.description = 'Description must be 500 characters or fewer.';
  }

  const valid = Object.keys(fieldErrors).length === 0;
  return {
    valid,
    payload: valid
      ? {
          outcome: outcome as TripCompletionOutcome,
          endOdometer: params.odometerUnavailable ? null : endOdometer,
          odometerUnavailableReason: params.odometerUnavailable
            ? unavailableReason
            : null,
          description: description || null,
        }
      : null,
    fieldErrors,
    estimatedDistanceKm,
    warning,
  };
}

export function validateRevisionForm(params: {
  outcome: string;
  endOdometerRaw: string;
  odometerUnavailable: boolean;
  odometerUnavailableReason: string;
  description: string;
  startOdometer?: number | null;
}): Omit<CompletionValidationResult, 'payload'> & {
  payload: CreateCompletionRevisionPayload | null;
} {
  return validateCompleteTripForm({
    ...params,
    requireDescription: true,
  });
}

export function shouldResetModalForm(params: {
  prevVisible: boolean;
  prevTripId: string | null;
  visible: boolean;
  tripId: string;
}): boolean {
  if (!params.visible) return false;
  if (!params.prevVisible) return true;
  return params.prevTripId !== params.tripId;
}

export function isStaleModalRequest(params: {
  mounted: boolean;
  activeTripId: string;
  activeOpenSeq: number;
  requestTripId: string;
  requestOpenSeq: number;
}): boolean {
  return (
    !params.mounted ||
    params.activeTripId !== params.requestTripId ||
    params.activeOpenSeq !== params.requestOpenSeq
  );
}

export interface CachedUploadedEvidence {
  id: string;
  photoUri: string;
  odometerReading: number | null;
}

export function shouldReuseUploadedEvidence(
  cached: CachedUploadedEvidence | null,
  currentPhotoUri: string | null,
  currentOdometer: number | null,
): boolean {
  if (!cached || !currentPhotoUri) return false;
  return (
    cached.photoUri === currentPhotoUri &&
    cached.odometerReading === currentOdometer
  );
}

export function shouldCloseModalOnAuthError(
  err: unknown,
  sessionStillActive: boolean,
): boolean {
  return (
    err instanceof ApiError &&
    (err.status === 401 || err.status === 403) &&
    !sessionStillActive
  );
}

export function mapApiErrorMessage(
  err: unknown,
  fallback = 'Something went wrong. Please try again.',
): { title: string; message: string; isAuthError: boolean } {
  if (err instanceof ApiError) {
    if (err.status === 401) {
      return {
        title: 'Session Expired',
        message:
          err.message || 'Your session has expired. Please sign in again.',
        isAuthError: true,
      };
    }
    if (err.status === 403) {
      return {
        title: 'Not Authorized',
        message:
          err.message || 'You are not authorized to perform this action.',
        isAuthError: false,
      };
    }
    if (err.status === 404) {
      return {
        title: 'Not Found',
        message: err.message || 'This trip or record could not be found.',
        isAuthError: false,
      };
    }
    if (err.status === 409) {
      return {
        title: 'Action Conflict',
        message:
          err.message ||
          'This trip has already changed state. Refresh and try again.',
        isAuthError: false,
      };
    }
    if (err.status === 413) {
      return {
        title: 'File Too Large',
        message:
          err.message ||
          `Image exceeds the maximum allowed size of ${MAX_EVIDENCE_FILE_SIZE_MB} MB. Please choose a smaller photo.`,
        isAuthError: false,
      };
    }
    if (err.status === 422 || err.status === 400) {
      if (err.code === FUTURE_TRIP_START_ERROR_CODE) {
        return {
          title: 'Cannot Start Yet',
          message: err.message || FUTURE_TRIP_START_MESSAGE,
          isAuthError: false,
        };
      }
      return {
        title: 'Validation Error',
        message: err.message || 'Please check the entered details and try again.',
        isAuthError: false,
      };
    }
    if (err.status >= 500) {
      return {
        title: 'Server Unavailable',
        message:
          'The server could not complete your request right now. Please try again shortly.',
        isAuthError: false,
      };
    }
    return {
      title: 'Request Failed',
      message: err.message || fallback,
      isAuthError: false,
    };
  }

  if (err instanceof Error) {
    const lower = err.message.toLowerCase();
    if (
      err.name === 'AbortError' ||
      lower.includes('network request failed') ||
      lower.includes('failed to fetch') ||
      lower.includes('timed out') ||
      lower.includes('network error') ||
      lower.includes('request aborted') ||
      lower.includes('fetch aborted') ||
      lower.includes('operation was aborted')
    ) {
      return {
        title: 'Connection Error',
        message:
          'Unable to reach the VI-Fleet server. Check your internet connection and try again.',
        isAuthError: false,
      };
    }
    return {
      title: 'Request Failed',
      message: err.message || fallback,
      isAuthError: false,
    };
  }

  return {
    title: 'Request Failed',
    message: fallback,
    isAuthError: false,
  };
}
