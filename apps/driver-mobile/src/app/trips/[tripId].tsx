import { useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useColorScheme,
} from 'react-native';

import { ErrorState, LoadingState } from '@/components/StateViews';
import {
  InterruptionStatusBadge,
  ReviewStatusBadge,
  StatusPill,
  TripStatusBadge,
} from '@/components/StatusBadge';
import { Colors, type AppPalette } from '@/constants/colors';
import { fetchDriverTripDetail } from '@/services/driver-service';
import { ApiError } from '@/types/auth';
import type { DriverTripDetailResponse } from '@/types/driver';
import {
  formatDateTime,
  formatDistanceKm,
  formatEnumLabel,
  formatOdometerKm,
  formatPersonName,
  formatTripReference,
  formatVehicleTitle,
  parseSpecialRequirements,
  resolveTripContact,
} from '@/utils/trip-format';

export default function TripDetailScreen() {
  const { tripId } = useLocalSearchParams<{ tripId?: string }>();
  const colorScheme = useColorScheme();
  const palette = colorScheme === 'dark' ? Colors.dark : Colors.light;

  const [trip, setTrip] = useState<DriverTripDetailResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<{ title: string; message: string } | null>(
    null,
  );
  const requestIdRef = useRef(0);

  const loadDetail = useCallback(
    async (mode: 'initial' | 'refresh') => {
      const requestId = ++requestIdRef.current;

      if (!tripId) {
        setTrip(null);
        setError({
          title: 'Invalid Trip Link',
          message: 'No trip identifier was provided.',
        });
        setLoading(false);
        return;
      }

      if (mode === 'initial') {
        setTrip(null);
        setLoading(true);
      } else {
        setRefreshing(true);
      }
      setError(null);

      try {
        const data = await fetchDriverTripDetail(tripId);
        if (requestId !== requestIdRef.current) return;
        setTrip(data);
      } catch (err) {
        if (requestId !== requestIdRef.current) return;
        if (err instanceof ApiError && err.status === 403) {
          setError({
            title: 'Access Denied',
            message: 'You are not assigned to this trip.',
          });
        } else if (err instanceof ApiError && err.status === 404) {
          setError({
            title: 'Trip Not Found',
            message: 'This trip assignment could not be found.',
          });
        } else {
          setError({
            title: 'Could Not Load Trip',
            message:
              err instanceof Error
                ? err.message
                : 'Unable to load trip details. Please try again.',
          });
        }
      } finally {
        if (requestId === requestIdRef.current) {
          setLoading(false);
          setRefreshing(false);
        }
      }
    },
    [tripId],
  );

  useEffect(() => {
    void loadDetail('initial');
  }, [loadDetail]);

  if (loading && !trip) {
    return (
      <View
        style={[styles.fullScreen, { backgroundColor: palette.background }]}
      >
        <LoadingState label="Loading trip details..." palette={palette} />
      </View>
    );
  }

  if (error && !trip) {
    return (
      <View
        style={[styles.errorScreen, { backgroundColor: palette.background }]}
      >
        <ErrorState
          title={error.title}
          message={error.message}
          onRetry={
            tripId
              ? () => {
                  void loadDetail('initial');
                }
              : undefined
          }
          palette={palette}
        />
      </View>
    );
  }

  if (!trip) return null;

  const req = trip.transportationRequest;
  const meta = parseSpecialRequirements(req.specialRequirements);
  const contact = resolveTripContact(req.specialRequirements, req.requestedBy);
  const hasInstructions = Boolean(
    req.description ||
      meta.cargoDetails ||
      meta.extraRequirements ||
      trip.notes,
  );

  return (
    <ScrollView
      style={[styles.fullScreen, { backgroundColor: palette.background }]}
      contentContainerStyle={styles.scrollContent}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={() => {
            void loadDetail('refresh');
          }}
          tintColor={Colors.brand.blue}
          colors={[Colors.brand.blue]}
        />
      }
    >
      {error ? (
        <ErrorState
          title={error.title}
          message={error.message}
          onRetry={() => {
            void loadDetail('refresh');
          }}
          retryLabel="Retry Refresh"
          palette={palette}
        />
      ) : null}

      {/* Header & Route */}
      <View
        style={[
          styles.card,
          { backgroundColor: palette.surface, borderColor: palette.border },
        ]}
      >
        <View style={styles.topRow}>
          <View style={styles.badgeGroup}>
            <TripStatusBadge status={trip.status} palette={palette} />
            {contact.isUrgent ? (
              <StatusPill label="Urgent" tone="danger" palette={palette} />
            ) : null}
          </View>
          <Text style={[styles.refText, { color: palette.textMuted }]}>
            Trip {formatTripReference(trip.id)}
          </Text>
        </View>

        <Text style={[styles.purpose, { color: palette.text }]}>
          {req.purpose}
        </Text>

        <View
          style={[
            styles.routeBox,
            { backgroundColor: palette.background, borderColor: palette.border },
          ]}
        >
          <View style={styles.routeItem}>
            <View
              style={[styles.routeDot, { backgroundColor: Colors.brand.blue }]}
            />
            <View style={styles.routeTextBlock}>
              <Text style={[styles.fieldLabel, { color: palette.textMuted }]}>
                Origin
              </Text>
              <Text style={[styles.routeValue, { color: palette.text }]}>
                {req.origin}
              </Text>
            </View>
          </View>
          <View style={styles.routeItem}>
            <View
              style={[styles.routeDot, { backgroundColor: Colors.brand.amber }]}
            />
            <View style={styles.routeTextBlock}>
              <Text style={[styles.fieldLabel, { color: palette.textMuted }]}>
                Destination
              </Text>
              <Text style={[styles.routeValue, { color: palette.text }]}>
                {req.destination}
              </Text>
            </View>
          </View>
        </View>

        <View style={styles.gridRow}>
          <Field
            label="Department"
            value={req.department.name}
            palette={palette}
          />
          <Field
            label="Passengers"
            value={String(req.passengerCount)}
            palette={palette}
          />
        </View>
        <View style={styles.gridRow}>
          <Field
            label="Trip Type"
            value={formatEnumLabel(meta.tripType)}
            palette={palette}
          />
          <Field
            label="Contact"
            value={contact.phone ? `${contact.name}\n${contact.phone}` : contact.name}
            palette={palette}
          />
        </View>
      </View>

      {/* Schedule & Timestamps */}
      <SectionCard title="Schedule" palette={palette}>
        <View style={styles.gridRow}>
          <Field
            label="Scheduled Departure"
            value={formatDateTime(trip.scheduledStart)}
            palette={palette}
          />
          <Field
            label="Scheduled Return"
            value={formatDateTime(trip.scheduledEnd)}
            palette={palette}
          />
        </View>
        {trip.actualStart || trip.actualEnd ? (
          <View style={styles.gridRow}>
            <Field
              label="Actual Start"
              value={formatDateTime(trip.actualStart)}
              palette={palette}
            />
            <Field
              label="Actual End"
              value={formatDateTime(trip.actualEnd)}
              palette={palette}
            />
          </View>
        ) : null}
      </SectionCard>

      {/* Vehicle & Odometer */}
      <SectionCard title="Vehicle & Readings" palette={palette}>
        <View style={styles.gridRow}>
          <Field
            label="Registration"
            value={trip.vehicle.registrationNumber}
            palette={palette}
          />
          <Field
            label="Vehicle"
            value={formatVehicleTitle(trip.vehicle)}
            palette={palette}
          />
        </View>
        <View style={styles.gridRow}>
          <Field
            label="Type"
            value={formatEnumLabel(trip.vehicle.vehicleType)}
            palette={palette}
          />
          <Field
            label="Seating Capacity"
            value={
              trip.vehicle.seatingCapacity != null
                ? String(trip.vehicle.seatingCapacity)
                : '—'
            }
            palette={palette}
          />
        </View>
        <View style={styles.gridRow}>
          <Field
            label="Start Odometer"
            value={formatOdometerKm(trip.startOdometer)}
            palette={palette}
          />
          <Field
            label="End Odometer"
            value={formatOdometerKm(trip.endOdometer)}
            palette={palette}
          />
        </View>
        <View style={styles.gridRow}>
          <Field
            label="Distance"
            value={formatDistanceKm(trip.distanceKm)}
            palette={palette}
          />
          <Field
            label="Current Vehicle Odo"
            value={formatOdometerKm(trip.vehicle.currentOdometer)}
            palette={palette}
          />
        </View>
      </SectionCard>

      {/* Instructions & Notes */}
      {hasInstructions ? (
        <SectionCard title="Instructions & Notes" palette={palette}>
          {req.description ? (
            <NoteBlock
              label="Request Description"
              text={req.description}
              palette={palette}
            />
          ) : null}
          {meta.cargoDetails ? (
            <NoteBlock
              label="Cargo Details"
              text={meta.cargoDetails}
              palette={palette}
            />
          ) : null}
          {meta.extraRequirements ? (
            <NoteBlock
              label="Special Instructions"
              text={meta.extraRequirements}
              palette={palette}
            />
          ) : null}
          {trip.notes ? (
            <NoteBlock
              label="Trip Notes"
              text={trip.notes}
              palette={palette}
            />
          ) : null}
        </SectionCard>
      ) : null}

      {/* Completion Report (Read-Only) */}
      {trip.completionReport ? (
        <SectionCard
          title="Completion Report"
          palette={palette}
          right={
            <ReviewStatusBadge
              status={trip.completionReport.reviewStatus}
              palette={palette}
            />
          }
        >
          <View style={styles.gridRow}>
            <Field
              label="Outcome"
              value={formatEnumLabel(trip.completionReport.outcome)}
              palette={palette}
            />
            <Field
              label="Submitted Odometer"
              value={formatOdometerKm(
                trip.completionReport.submittedEndOdometer,
              )}
              palette={palette}
            />
          </View>
          {trip.completionReport.description ? (
            <NoteBlock
              label="Summary"
              text={trip.completionReport.description}
              palette={palette}
            />
          ) : null}
          {trip.completionReport.odometerUnavailableReason ? (
            <NoteBlock
              label="Odometer Exception"
              text={trip.completionReport.odometerUnavailableReason}
              palette={palette}
            />
          ) : null}
          {trip.completionReport.reviewNotes ? (
            <NoteBlock
              label="Manager Review Notes"
              text={trip.completionReport.reviewNotes}
              palette={palette}
            />
          ) : null}
          {trip.completionReport.revisions.length > 0 ? (
            <View style={styles.subList}>
              <Text style={[styles.fieldLabel, { color: palette.textMuted }]}>
                Revisions ({trip.completionReport.revisions.length})
              </Text>
              {trip.completionReport.revisions.map((rev) => (
                <View
                  key={rev.id}
                  style={[
                    styles.subItem,
                    {
                      backgroundColor: palette.background,
                      borderColor: palette.border,
                    },
                  ]}
                >
                  <Text style={[styles.subItemTitle, { color: palette.text }]}>
                    Revision #{rev.revisionNumber} —{' '}
                    {formatEnumLabel(rev.outcome)}
                  </Text>
                  <Text
                    style={[
                      styles.subItemMeta,
                      { color: palette.textSecondary },
                    ]}
                  >
                    {formatDateTime(rev.submittedAt)}
                    {rev.submittedEndOdometer != null
                      ? ` • ${formatOdometerKm(rev.submittedEndOdometer)}`
                      : ''}
                  </Text>
                </View>
              ))}
            </View>
          ) : null}
        </SectionCard>
      ) : null}

      {/* Interruption Reports (Read-Only) */}
      {trip.interruptionReports.length > 0 ? (
        <SectionCard title="Interruption Reports" palette={palette}>
          <View style={styles.subList}>
            {trip.interruptionReports.map((report) => (
              <View
                key={report.id}
                style={[
                  styles.subItem,
                  {
                    backgroundColor: palette.background,
                    borderColor: palette.border,
                  },
                ]}
              >
                <View style={styles.topRow}>
                  <Text style={[styles.subItemTitle, { color: palette.text }]}>
                    {formatEnumLabel(report.category)}
                  </Text>
                  <InterruptionStatusBadge
                    status={report.status}
                    palette={palette}
                  />
                </View>
                <Text
                  style={[
                    styles.subItemBody,
                    { color: palette.textSecondary },
                  ]}
                >
                  {report.description}
                </Text>
                <Text
                  style={[styles.subItemMeta, { color: palette.textMuted }]}
                >
                  Reported {formatDateTime(report.reportedAt)}
                </Text>
                {report.resolutionNotes ? (
                  <Text
                    style={[
                      styles.subItemBody,
                      { color: palette.text },
                    ]}
                  >
                    Resolution: {report.resolutionNotes}
                  </Text>
                ) : null}
              </View>
            ))}
          </View>
        </SectionCard>
      ) : null}

      {/* Evidence Metadata (Read-Only) */}
      {trip.evidence.length > 0 ? (
        <SectionCard title="Recorded Evidence" palette={palette}>
          <View style={styles.subList}>
            {trip.evidence.map((ev) => (
              <View
                key={ev.id}
                style={[
                  styles.subItem,
                  {
                    backgroundColor: palette.background,
                    borderColor: palette.border,
                  },
                ]}
              >
                <Text style={[styles.subItemTitle, { color: palette.text }]}>
                  {formatEnumLabel(ev.evidenceType)}
                </Text>
                <Text
                  style={[
                    styles.subItemMeta,
                    { color: palette.textSecondary },
                  ]}
                >
                  {ev.fileName ?? 'Attachment'} • {formatDateTime(ev.uploadedAt)}
                  {ev.odometerReading != null
                    ? ` • ${formatOdometerKm(ev.odometerReading)}`
                    : ''}
                </Text>
              </View>
            ))}
          </View>
        </SectionCard>
      ) : null}

      {/* Status History */}
      {trip.statusHistory.length > 0 ? (
        <SectionCard title="Status History" palette={palette}>
          <View style={styles.subList}>
            {trip.statusHistory.map((entry) => (
              <View
                key={entry.id}
                style={[
                  styles.subItem,
                  {
                    backgroundColor: palette.background,
                    borderColor: palette.border,
                  },
                ]}
              >
                <Text style={[styles.subItemTitle, { color: palette.text }]}>
                  {entry.previousStatus
                    ? `${formatEnumLabel(entry.previousStatus)} → ${formatEnumLabel(entry.newStatus)}`
                    : formatEnumLabel(entry.newStatus)}
                </Text>
                <Text
                  style={[
                    styles.subItemMeta,
                    { color: palette.textSecondary },
                  ]}
                >
                  {formatPersonName(entry.changedBy)} •{' '}
                  {formatDateTime(entry.createdAt)}
                </Text>
                {entry.reason ? (
                  <Text
                    style={[
                      styles.subItemBody,
                      { color: palette.textSecondary },
                    ]}
                  >
                    {entry.reason}
                  </Text>
                ) : null}
              </View>
            ))}
          </View>
        </SectionCard>
      ) : null}
    </ScrollView>
  );
}

function SectionCard({
  title,
  right,
  palette,
  children,
}: {
  title: string;
  right?: React.ReactNode;
  palette: AppPalette;
  children: React.ReactNode;
}) {
  return (
    <View
      style={[
        styles.card,
        { backgroundColor: palette.surface, borderColor: palette.border },
      ]}
    >
      <View style={styles.topRow}>
        <Text style={[styles.sectionTitle, { color: palette.textSecondary }]}>
          {title}
        </Text>
        {right ?? null}
      </View>
      {children}
    </View>
  );
}

function Field({
  label,
  value,
  palette,
}: {
  label: string;
  value: string;
  palette: AppPalette;
}) {
  return (
    <View style={styles.fieldBlock}>
      <Text style={[styles.fieldLabel, { color: palette.textMuted }]}>
        {label}
      </Text>
      <Text style={[styles.fieldValue, { color: palette.text }]}>{value}</Text>
    </View>
  );
}

function NoteBlock({
  label,
  text,
  palette,
}: {
  label: string;
  text: string;
  palette: AppPalette;
}) {
  return (
    <View style={styles.noteBlock}>
      <Text style={[styles.fieldLabel, { color: palette.textMuted }]}>
        {label}
      </Text>
      <Text style={[styles.noteText, { color: palette.text }]}>{text}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  fullScreen: {
    flex: 1,
  },
  errorScreen: {
    flex: 1,
    justifyContent: 'center',
    padding: 16,
  },
  scrollContent: {
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 32,
    gap: 14,
  },
  card: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 16,
    gap: 12,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  badgeGroup: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  refText: {
    fontSize: 12,
    fontWeight: '600',
  },
  sectionTitle: {
    fontSize: 12,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.6,
  },
  purpose: {
    fontSize: 19,
    fontWeight: '800',
    lineHeight: 25,
  },
  routeBox: {
    borderRadius: 12,
    borderWidth: 1,
    padding: 12,
    gap: 12,
  },
  routeItem: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
  },
  routeDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    marginTop: 5,
  },
  routeTextBlock: {
    flex: 1,
    gap: 2,
  },
  routeValue: {
    fontSize: 14,
    fontWeight: '700',
  },
  gridRow: {
    flexDirection: 'row',
    gap: 12,
  },
  fieldBlock: {
    flex: 1,
    gap: 2,
  },
  fieldLabel: {
    fontSize: 11,
    fontWeight: '600',
    textTransform: 'uppercase',
    letterSpacing: 0.3,
  },
  fieldValue: {
    fontSize: 14,
    fontWeight: '600',
    lineHeight: 19,
  },
  noteBlock: {
    gap: 3,
  },
  noteText: {
    fontSize: 14,
    lineHeight: 20,
  },
  subList: {
    gap: 8,
  },
  subItem: {
    borderRadius: 12,
    borderWidth: 1,
    padding: 12,
    gap: 4,
  },
  subItemTitle: {
    fontSize: 13,
    fontWeight: '700',
  },
  subItemMeta: {
    fontSize: 12,
  },
  subItemBody: {
    fontSize: 13,
    lineHeight: 18,
  },
});
