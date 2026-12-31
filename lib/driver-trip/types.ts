import type {
  TripStatus,
  TripInterruptionCategory,
  TripInterruptionReportStatus,
  TripInterruptionDecision,
  TripCompletionOutcome,
  TripCompletionReviewStatus,
  TripEvidenceType,
  UserRole,
  DriverStatus,
  VehicleAvailability,
} from "@prisma/client";

import type { AuthorizationContext } from "@/lib/rbac";
import { ADDIS_ABABA_TIMEZONE } from "@/lib/request-schedule";
import { getAddisDateKey } from "@/lib/trip-scheduling";

export type {
  TripStatus,
  TripInterruptionCategory,
  TripInterruptionReportStatus,
  TripInterruptionDecision,
  TripCompletionOutcome,
  TripCompletionReviewStatus,
  TripEvidenceType,
  UserRole,
  DriverStatus,
  VehicleAvailability,
};

export const TRANSPORT_MANAGERS: UserRole[] = [
  "SYSTEM_ADMINISTRATOR",
  "TRANSPORT_MANAGER",
  "VICE_TRANSPORT_MANAGER",
];

export const ALLOWED_EVIDENCE_MIME_TYPES = ["image/jpeg", "image/png", "image/webp"];
export const MAX_EVIDENCE_FILE_SIZE_MB = 15;
export const MAX_EVIDENCE_FILE_SIZE_BYTES = MAX_EVIDENCE_FILE_SIZE_MB * 1024 * 1024; // 15 MB
export const MAX_EVIDENCE_MULTIPART_OVERHEAD_BYTES = 1 * 1024 * 1024; // 1 MB multipart headers/fields headroom

export function validateEvidenceUploadInput(params: {
  mimeType: string;
  byteLength: number;
}): void {
  if (!ALLOWED_EVIDENCE_MIME_TYPES.includes(params.mimeType)) {
    throw new ValidationError(
      `Unsupported image type "${params.mimeType}". Allowed types: JPEG, PNG, WEBP.`,
    );
  }

  if (params.byteLength > MAX_EVIDENCE_FILE_SIZE_BYTES) {
    throw new ServiceError(
      `Image size (${(params.byteLength / 1024 / 1024).toFixed(2)} MB) exceeds maximum allowed size of ${MAX_EVIDENCE_FILE_SIZE_MB} MB.`,
      413,
      "PAYLOAD_TOO_LARGE",
      {
        maxFileSizeBytes: MAX_EVIDENCE_FILE_SIZE_BYTES,
        actualFileSizeBytes: params.byteLength,
      },
    );
  }

  if (params.byteLength === 0) {
    throw new ValidationError("Uploaded file is empty.");
  }
}

export const TRIP_START_FUTURE_DATE_ERROR_CODE = "FUTURE_SCHEDULED_DATE";
export const TRIP_START_FUTURE_DATE_MESSAGE =
  "This trip cannot be started before its scheduled departure date.";

/**
 * Checks whether a trip's scheduled departure calendar date is after `now`
 * in the established business timezone (`Africa/Addis_Ababa`, fixed UTC+03:00).
 * Yesterday/overdue and today return `false` (start allowed); tomorrow or later return `true`.
 */
export function isTripScheduledForFutureDate(
  scheduledStart: Date | string,
  now: Date = new Date(),
): boolean {
  const startDate =
    typeof scheduledStart === "string"
      ? new Date(scheduledStart)
      : scheduledStart;
  if (Number.isNaN(startDate.getTime())) {
    return false;
  }
  return getAddisDateKey(startDate) > getAddisDateKey(now);
}

/**
 * Authoritative backend guard preventing drivers from starting a trip before
 * its scheduled departure calendar date in `Africa/Addis_Ababa` (UTC+03:00).
 */
export function assertTripStartDateAllowed(
  scheduledStart: Date | string,
  now: Date = new Date(),
): void {
  const startDate =
    typeof scheduledStart === "string"
      ? new Date(scheduledStart)
      : scheduledStart;
  if (Number.isNaN(startDate.getTime())) {
    throw new ValidationError("Trip has an invalid scheduled departure date.");
  }
  const scheduledDateKey = getAddisDateKey(startDate);
  const currentDateKey = getAddisDateKey(now);
  if (scheduledDateKey > currentDateKey) {
    throw new ServiceError(
      TRIP_START_FUTURE_DATE_MESSAGE,
      422,
      TRIP_START_FUTURE_DATE_ERROR_CODE,
      {
        scheduledDate: scheduledDateKey,
        currentDate: currentDateKey,
        timeZone: ADDIS_ABABA_TIMEZONE,
      },
    );
  }
}

export interface TripStartEligibility {
  showAction: boolean;
  canStart: boolean;
  isFutureDate: boolean;
  disabledReason: string | null;
}

export function getTripStartEligibility(
  trip: { status: TripStatus | string; scheduledStart: Date | string },
  now: Date = new Date(),
): TripStartEligibility {
  if (trip.status !== "SCHEDULED") {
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
      disabledReason: TRIP_START_FUTURE_DATE_MESSAGE,
    };
  }

  return {
    showAction: true,
    canStart: true,
    isFutureDate: false,
    disabledReason: null,
  };
}

/**
 * Pre-validates trip ownership, existence, and scheduled departure date before
 * uploading starting odometer photo evidence. The authoritative transactional
 * check remains inside `startTrip()`.
 */
export async function precheckStartTripBeforeEvidenceUpload(params: {
  loadTrip: () => Promise<{
    id: string;
    driverId: string;
    status: TripStatus | string;
    scheduledStart: Date | string;
  } | null>;
  driverId: string;
  now?: Date;
}): Promise<void> {
  const trip = await params.loadTrip();
  if (!trip) {
    throw new NotFoundError("Trip assignment not found.");
  }
  if (trip.driverId !== params.driverId) {
    throw new ForbiddenError("You are not the assigned driver for this trip.");
  }
  if (trip.status === "SCHEDULED") {
    assertTripStartDateAllowed(trip.scheduledStart, params.now ?? new Date());
  }
}

export interface AuthenticatedDriverProfile {
  id: string;
  userId: string;
  organizationId: string;
  firstName: string;
  lastName: string;
  phone: string | null;
  licenseNumber: string;
  status: DriverStatus;
  preferredVehicleId: string | null;
}

export interface AuthContext {
  userId: string;
  userName: string;
  userEmail: string | null;
  role: UserRole;
  organizationId: string;
  organizationName: string;
  driver?: AuthenticatedDriverProfile | null;
  permissions?: ReadonlySet<string> | Set<string>;
  rbacContext?: AuthorizationContext | null;
  mobileSessionId?: string | null;
}

export class ServiceError extends Error {
  public statusCode: number;
  public code: string;
  public details?: unknown;

  constructor(message: string, statusCode = 400, code = "BAD_REQUEST", details?: unknown) {
    super(message);
    this.name = "ServiceError";
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
  }
}

export class NotFoundError extends ServiceError {
  constructor(message = "Resource not found") {
    super(message, 404, "NOT_FOUND");
    this.name = "NotFoundError";
  }
}

export class UnauthorizedError extends ServiceError {
  constructor(message = "Authentication required", code = "UNAUTHORIZED") {
    super(message, 401, code);
    this.name = "UnauthorizedError";
  }
}

export class ForbiddenError extends ServiceError {
  constructor(
    message = "You do not have permission to perform this action",
    code = "FORBIDDEN",
  ) {
    super(message, 403, code);
    this.name = "ForbiddenError";
  }
}

export class ConflictError extends ServiceError {
  constructor(message = "Conflicting state or duplicate operation", code = "CONFLICT") {
    super(message, 409, code);
    this.name = "ConflictError";
  }
}

export class ValidationError extends ServiceError {
  constructor(message = "Validation failed", details?: unknown) {
    super(message, 422, "UNPROCESSABLE_ENTITY", details);
    this.name = "ValidationError";
  }
}

// Input DTOs
export interface StartTripInput {
  startOdometer: number;
  notes?: string | null;
  evidenceId?: string | null;
  idempotencyKey?: string | null;
}

export interface CompleteTripInput {
  outcome: TripCompletionOutcome;
  endOdometer?: number | null;
  odometerUnavailableReason?: string | null;
  description?: string | null;
  evidenceId?: string | null;
  idempotencyKey?: string | null;
}

export interface CreateInterruptionReportInput {
  category: TripInterruptionCategory;
  description: string;
}

export interface InterruptionDecisionInput {
  decision: TripInterruptionDecision;
  resolutionNotes?: string | null;
  newVehicleId?: string | null;
  newDriverId?: string | null;
  cancellationReason?: string | null;
}

export interface CompletionReviewInput {
  action: "APPROVE" | "REQUEST_CLARIFICATION";
  reviewNotes?: string | null;
}

export interface CreateRevisionInput {
  outcome: TripCompletionOutcome;
  endOdometer?: number | null;
  odometerUnavailableReason?: string | null;
  description?: string | null;
}

export interface EvidenceUploadParams {
  tripId: string;
  evidenceType: TripEvidenceType;
  fileName: string;
  mimeType: string;
  fileBuffer: Buffer;
  odometerReading?: number | null;
}
