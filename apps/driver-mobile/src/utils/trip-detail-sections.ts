import type { DriverTripDetailResponse } from '@/types/driver';

export type TripDetailSectionKey =
  | 'info'
  | 'tracking'
  | 'events'
  | 'evidence'
  | 'completion'
  | 'revisions';

export type TripDetailSectionState = Record<TripDetailSectionKey, boolean>;

export interface TripDetailSectionVisibility {
  info: boolean;
  tracking: boolean;
  events: boolean;
  evidence: boolean;
  completion: boolean;
  revisions: boolean;
}

export function getTripDetailSectionVisibility(
  trip: Pick<
    DriverTripDetailResponse,
    'status' | 'statusHistory' | 'interruptionReports' | 'evidence' | 'completionReport'
  >,
  hasActiveTracking: boolean,
): TripDetailSectionVisibility {
  return {
    info: true,
    tracking: trip.status === 'IN_PROGRESS' || hasActiveTracking,
    events:
      trip.statusHistory.length > 0 || trip.interruptionReports.length > 0,
    evidence: trip.evidence.length > 0,
    completion: trip.completionReport !== null,
    revisions: Boolean(
      trip.completionReport && trip.completionReport.revisions.length > 0,
    ),
  };
}

/**
 * Sensible initial accordion states:
 * - Trip Information starts expanded so schedule, vehicle, and Call Contact are immediately reachable.
 * - Tracking & GPS starts expanded when active/in-progress.
 * - Completion & Review starts expanded only when manager clarification is requested.
 * - History, evidence, and revision sections start collapsed with compact summary subtitles.
 */
export function getInitialTripDetailSections(
  trip: Pick<DriverTripDetailResponse, 'status' | 'completionReport'>,
  hasActiveTracking: boolean,
): TripDetailSectionState {
  return {
    info: true,
    tracking: trip.status === 'IN_PROGRESS' || hasActiveTracking,
    events: false,
    evidence: false,
    completion: trip.completionReport?.reviewStatus === 'NEEDS_CLARIFICATION',
    revisions: false,
  };
}

export function toggleTripDetailSection(
  current: TripDetailSectionState,
  key: TripDetailSectionKey,
): TripDetailSectionState {
  return {
    ...current,
    [key]: !current[key],
  };
}
