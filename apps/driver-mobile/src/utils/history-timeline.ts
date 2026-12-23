import type { DriverTripDetailResponse } from '@/types/driver';
import { formatEnumLabel, formatOdometerKm } from '@/utils/trip-format';

export type TripTimelineEventKind =
  | 'status'
  | 'interruption'
  | 'completion'
  | 'revision';

export interface TripTimelineEvent {
  id: string;
  kind: TripTimelineEventKind;
  title: string;
  detail: string | null;
  occurredAt: string;
  timestampMs: number;
}

function toTimestampMs(iso?: string | null): number {
  if (!iso) return 0;
  const parsed = Date.parse(iso);
  return Number.isFinite(parsed) ? parsed : 0;
}

/**
 * Builds a chronological timeline strictly from genuine backend records
 * returned by `GET /api/v1/driver/trips/[tripId]`. Never fabricates events
 * from the trip's current status.
 */
export function buildTripTimelineFromDetail(
  detail: Pick<
    DriverTripDetailResponse,
    'statusHistory' | 'interruptionReports' | 'completionReport'
  >,
): TripTimelineEvent[] {
  const events: TripTimelineEvent[] = [];

  for (const entry of detail.statusHistory) {
    const title = entry.previousStatus
      ? `${formatEnumLabel(entry.previousStatus)} → ${formatEnumLabel(entry.newStatus)}`
      : formatEnumLabel(entry.newStatus);
    events.push({
      id: `status-${entry.id}`,
      kind: 'status',
      title,
      detail: entry.reason ?? null,
      occurredAt: entry.createdAt,
      timestampMs: toTimestampMs(entry.createdAt),
    });
  }

  for (const report of detail.interruptionReports) {
    events.push({
      id: `interruption-${report.id}`,
      kind: 'interruption',
      title: `Interruption: ${formatEnumLabel(report.category)} (${formatEnumLabel(report.status)})`,
      detail: report.description || report.resolutionNotes || null,
      occurredAt: report.reportedAt,
      timestampMs: toTimestampMs(report.reportedAt),
    });
  }

  const completion = detail.completionReport;
  if (completion) {
    const odoText =
      completion.submittedEndOdometer != null
        ? ` • ${formatOdometerKm(completion.submittedEndOdometer)}`
        : '';
    events.push({
      id: `completion-${completion.id}`,
      kind: 'completion',
      title: `Completion Report: ${formatEnumLabel(completion.outcome)} (${formatEnumLabel(completion.reviewStatus)})`,
      detail: completion.reviewNotes ?? completion.description ?? (odoText ? odoText.slice(3) : null),
      occurredAt: completion.submittedAt,
      timestampMs: toTimestampMs(completion.submittedAt),
    });

    for (const rev of completion.revisions) {
      const revOdo =
        rev.submittedEndOdometer != null
          ? formatOdometerKm(rev.submittedEndOdometer)
          : rev.odometerUnavailableReason
            ? 'Odometer unavailable'
            : null;
      events.push({
        id: `revision-${rev.id}`,
        kind: 'revision',
        title: `Revision #${rev.revisionNumber}: ${formatEnumLabel(rev.outcome)}`,
        detail: [rev.description, revOdo].filter(Boolean).join(' • ') || null,
        occurredAt: rev.submittedAt,
        timestampMs: toTimestampMs(rev.submittedAt),
      });
    }
  }

  events.sort((a, b) => b.timestampMs - a.timestampMs);
  return events;
}
