import type { MobileAuthDriver } from '@/types/auth';

export type TripStatus =
  | 'SCHEDULED'
  | 'IN_PROGRESS'
  | 'COMPLETED'
  | 'CANCELLED';

export type TripCompletionReviewStatus =
  | 'PENDING_REVIEW'
  | 'APPROVED'
  | 'NEEDS_CLARIFICATION';

export type TripInterruptionReportStatus =
  | 'PENDING_REVIEW'
  | 'IN_REVIEW'
  | 'RESOLVED';

export interface DriverDashboardCounts {
  scheduled: number;
  inProgress: number;
  completed: number;
  total: number;
}

export interface TripVehicleSummary {
  id: string;
  registrationNumber: string;
  make: string | null;
  model: string | null;
  vehicleType?: string | null;
  seatingCapacity?: number | null;
  currentOdometer: number | null;
}

export interface TripRequesterSummary {
  firstName: string | null;
  lastName: string | null;
  phone: string | null;
  email?: string | null;
}

export interface TripCompletionSummary {
  id?: string;
  reviewStatus: TripCompletionReviewStatus | string;
  outcome: string;
  reviewNotes?: string | null;
}

export interface TripInterruptionSummary {
  id: string;
  category: string;
  status: TripInterruptionReportStatus | string;
  description: string;
  reportedAt: string;
  resolutionNotes?: string | null;
  resolvedAt?: string | null;
}

export interface DriverDashboardTrip {
  id: string;
  organizationId: string;
  transportationRequestId: string;
  vehicleId: string;
  driverId: string;
  scheduledStart: string;
  scheduledEnd: string;
  actualStart: string | null;
  actualEnd: string | null;
  status: TripStatus;
  startOdometer: number | null;
  endOdometer: number | null;
  distanceKm: number | null;
  notes: string | null;
  vehicle: TripVehicleSummary;
  transportationRequest: {
    id: string;
    purpose: string;
    origin: string;
    destination: string;
    passengerCount: number;
    specialRequirements: string | null;
    department: { name: string };
    requestedBy: TripRequesterSummary | null;
  };
  completionReport: TripCompletionSummary | null;
  interruptionReports: TripInterruptionSummary[];
}

export interface DriverDashboardResponse {
  driver: MobileAuthDriver;
  activeTrip: DriverDashboardTrip | null;
  nextScheduledTrip: DriverDashboardTrip | null;
  counts: DriverDashboardCounts;
  scheduledTrips: DriverDashboardTrip[];
  completedTrips: DriverDashboardTrip[];
}

export interface DriverTripListItem {
  id: string;
  organizationId: string;
  transportationRequestId: string;
  vehicleId: string;
  driverId: string;
  scheduledStart: string;
  scheduledEnd: string;
  actualStart: string | null;
  actualEnd: string | null;
  status: TripStatus;
  startOdometer: number | null;
  endOdometer: number | null;
  distanceKm: number | null;
  notes: string | null;
  vehicle: TripVehicleSummary;
  transportationRequest: {
    purpose: string;
    origin: string;
    destination: string;
    department: { name: string };
  };
  completionReport: {
    reviewStatus: TripCompletionReviewStatus | string;
    outcome: string;
  } | null;
}

export interface DriverTripsListResponse {
  trips: DriverTripListItem[];
  total: number;
  limit: number;
  offset: number;
}

export interface TripCompletionRevision {
  id: string;
  revisionNumber: number;
  outcome: string;
  description: string | null;
  submittedEndOdometer: number | null;
  odometerUnavailableReason: string | null;
  submittedAt: string;
}

export interface TripCompletionDetail {
  id: string;
  outcome: string;
  description: string | null;
  submittedEndOdometer: number | null;
  odometerUnavailableReason: string | null;
  reviewStatus: TripCompletionReviewStatus | string;
  reviewNotes: string | null;
  submittedAt: string;
  resubmittedAt: string | null;
  revisions: TripCompletionRevision[];
}

export interface TripEvidenceItem {
  id: string;
  evidenceType: string;
  fileName: string | null;
  mimeType: string | null;
  odometerReading: number | null;
  uploadedAt: string;
  uploadedBy: {
    firstName: string | null;
    lastName: string | null;
  } | null;
}

export interface TripStatusHistoryItem {
  id: string;
  previousStatus: TripStatus | null;
  newStatus: TripStatus;
  reason: string | null;
  createdAt: string;
  changedBy: {
    firstName: string | null;
    lastName: string | null;
    email: string | null;
  } | null;
}

export interface DriverTripDetailResponse {
  id: string;
  organizationId: string;
  transportationRequestId: string;
  vehicleId: string;
  driverId: string;
  scheduledStart: string;
  scheduledEnd: string;
  actualStart: string | null;
  actualEnd: string | null;
  status: TripStatus;
  startOdometer: number | null;
  endOdometer: number | null;
  distanceKm: number | null;
  notes: string | null;
  createdAt: string;
  updatedAt: string;
  vehicle: TripVehicleSummary;
  transportationRequest: {
    id: string;
    purpose: string;
    description: string | null;
    origin: string;
    destination: string;
    passengerCount: number;
    specialRequirements: string | null;
    department: { name: string };
    requestedBy: TripRequesterSummary | null;
  };
  completionReport: TripCompletionDetail | null;
  interruptionReports: TripInterruptionSummary[];
  evidence: TripEvidenceItem[];
  statusHistory: TripStatusHistoryItem[];
}
