import { useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Pressable,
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
import { TripTrackingStatusCard } from '@/components/tracking/TripTrackingStatusCard';
import { CompleteTripModal } from '@/components/trip-execution/CompleteTripModal';
import { EvidenceUploadModal } from '@/components/trip-execution/EvidenceUploadModal';
import { InterruptionModal } from '@/components/trip-execution/InterruptionModal';
import { RevisionModal } from '@/components/trip-execution/RevisionModal';
import { StartTripModal } from '@/components/trip-execution/StartTripModal';
import { Colors, type AppPalette } from '@/constants/colors';
import { useTripTrackingStatus } from '@/hooks/useTripTrackingStatus';
import { fetchDriverTripDetail } from '@/services/driver-service';
import { ApiError } from '@/types/auth';
import type { DriverTripDetailResponse } from '@/types/driver';
import {
  canCompleteTrip,
  canReportInterruption,
  canSubmitRevision,
  canUploadEvidence,
  defaultEvidenceTypeForTrip,
  formatFileSize,
  getStartTripEligibility,
} from '@/utils/trip-execution';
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

type ActiveModal =
  | null
  | 'start'
  | 'interruption'
  | 'evidence'
  | 'complete'
  | 'revision';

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
  const [feedback, setFeedback] = useState<string | null>(null);
  const [activeModal, setActiveModal] = useState<ActiveModal>(null);
  const tracking = useTripTrackingStatus();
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
    setActiveModal(null);
    setFeedback(null);
    void loadDetail('initial');
  }, [loadDetail]);

  const handleActionSuccess = useCallback(
    (message: string) => {
      setActiveModal(null);
      setFeedback(message);
      void loadDetail('refresh');
    },
    [loadDetail],
  );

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

  const startEligibility = getStartTripEligibility(trip);
  const showStart = startEligibility.showAction;
  const showInterrupt = canReportInterruption(trip.status);
  const showComplete = canCompleteTrip(trip.status);
  const showRevision = canSubmitRevision(trip);
  const showEvidence = canUploadEvidence(trip);
  const suggestedEvidenceOdometer =
    trip.status === 'SCHEDULED'
      ? trip.vehicle.currentOdometer
      : (trip.endOdometer ?? trip.startOdometer ?? trip.vehicle.currentOdometer);

  return (
    <>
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
        {feedback ? (
          <View
            style={[
              styles.feedbackBanner,
              {
                backgroundColor: palette.successBg,
                borderColor: palette.successBorder,
              },
            ]}
          >
            <Text style={[styles.feedbackText, { color: palette.successText }]}>
              {feedback}
            </Text>
            <Pressable
              onPress={() => setFeedback(null)}
              accessibilityRole="button"
              accessibilityLabel="Dismiss message"
              hitSlop={8}
            >
              <Text
                style={[styles.feedbackDismiss, { color: palette.successText }]}
              >
                ✕
              </Text>
            </Pressable>
          </View>
        ) : null}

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

      {/* Trip Execution Actions */}
      <SectionCard title="Trip Actions" palette={palette}>
        {showStart ? (
          <View style={styles.actionsStack}>
            {startEligibility.isFutureDate ? (
              <View
                style={[
                  styles.statusNoteBox,
                  {
                    backgroundColor: palette.infoBg,
                    borderColor: palette.infoBorder,
                  },
                ]}
              >
                <Text
                  style={[styles.statusNoteBody, { color: palette.infoText }]}
                >
                  {startEligibility.disabledReason}
                </Text>
              </View>
            ) : (
              <Text style={[styles.actionHint, { color: palette.textSecondary }]}>
                Ready to depart? Enter the starting odometer reading to begin this
                trip.
              </Text>
            )}
            <Pressable
              onPress={() => {
                if (!startEligibility.canStart) return;
                setFeedback(null);
                setActiveModal('start');
              }}
              disabled={!startEligibility.canStart}
              accessibilityRole="button"
              accessibilityState={{ disabled: !startEligibility.canStart }}
              style={({ pressed }) => [
                styles.primaryActionBtn,
                {
                  backgroundColor: startEligibility.canStart
                    ? Colors.brand.amber
                    : palette.border,
                  opacity: !startEligibility.canStart ? 0.6 : pressed ? 0.88 : 1,
                },
              ]}
            >
              <Text
                style={[
                  styles.primaryActionNavyText,
                  !startEligibility.canStart && { color: palette.textMuted },
                ]}
              >
                Start Trip
              </Text>
            </Pressable>
            {showEvidence ? (
              <Pressable
                onPress={() => {
                  setFeedback(null);
                  setActiveModal('evidence');
                }}
                accessibilityRole="button"
                style={({ pressed }) => [
                  styles.secondaryActionBtn,
                  {
                    borderColor: palette.border,
                    backgroundColor: palette.background,
                    opacity: pressed ? 0.85 : 1,
                  },
                ]}
              >
                <Text
                  style={[styles.secondaryActionText, { color: palette.text }]}
                >
                  Upload Photo Evidence
                </Text>
              </Pressable>
            ) : null}
          </View>
        ) : null}

        {showComplete || showInterrupt ? (
          <View style={styles.actionsStack}>
            <Text style={[styles.actionHint, { color: palette.textSecondary }]}>
              This trip is currently in progress. Record evidence, report an
              interruption if needed, or complete the trip on arrival.
            </Text>
            {showComplete ? (
              <Pressable
                onPress={() => {
                  setFeedback(null);
                  setActiveModal('complete');
                }}
                accessibilityRole="button"
                style={({ pressed }) => [
                  styles.primaryActionBtn,
                  {
                    backgroundColor: '#047857',
                    opacity: pressed ? 0.88 : 1,
                  },
                ]}
              >
                <Text style={styles.primaryActionLightText}>Complete Trip</Text>
              </Pressable>
            ) : null}
            <View style={styles.secondaryActionRow}>
              {showInterrupt ? (
                <Pressable
                  onPress={() => {
                    setFeedback(null);
                    setActiveModal('interruption');
                  }}
                  accessibilityRole="button"
                  style={({ pressed }) => [
                    styles.secondaryActionBtn,
                    styles.secondaryActionHalf,
                    {
                      borderColor: palette.dangerBorder,
                      backgroundColor: palette.dangerBg,
                      opacity: pressed ? 0.85 : 1,
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.secondaryActionText,
                      { color: palette.dangerText },
                    ]}
                  >
                    Report Interruption
                  </Text>
                </Pressable>
              ) : null}
              {showEvidence ? (
                <Pressable
                  onPress={() => {
                    setFeedback(null);
                    setActiveModal('evidence');
                  }}
                  accessibilityRole="button"
                  style={({ pressed }) => [
                    styles.secondaryActionBtn,
                    styles.secondaryActionHalf,
                    {
                      borderColor: palette.border,
                      backgroundColor: palette.background,
                      opacity: pressed ? 0.85 : 1,
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.secondaryActionText,
                      { color: palette.text },
                    ]}
                  >
                    Upload Evidence
                  </Text>
                </Pressable>
              ) : null}
            </View>
          </View>
        ) : null}

        {showRevision && trip.completionReport ? (
          <View style={styles.actionsStack}>
            <View
              style={[
                styles.statusNoteBox,
                {
                  backgroundColor: palette.warningBg,
                  borderColor: palette.warningBorder,
                },
              ]}
            >
              <Text
                style={[styles.statusNoteTitle, { color: palette.warningText }]}
              >
                Clarification Requested
              </Text>
              <Text
                style={[styles.statusNoteBody, { color: palette.warningText }]}
              >
                {trip.completionReport.reviewNotes ||
                  'Your transport manager requested a revised completion report.'}
              </Text>
            </View>
            <Pressable
              onPress={() => {
                setFeedback(null);
                setActiveModal('revision');
              }}
              accessibilityRole="button"
              style={({ pressed }) => [
                styles.primaryActionBtn,
                {
                  backgroundColor: Colors.brand.amber,
                  opacity: pressed ? 0.88 : 1,
                },
              ]}
            >
              <Text style={styles.primaryActionNavyText}>Submit Revision</Text>
            </Pressable>
            {showEvidence ? (
              <Pressable
                onPress={() => {
                  setFeedback(null);
                  setActiveModal('evidence');
                }}
                accessibilityRole="button"
                style={({ pressed }) => [
                  styles.secondaryActionBtn,
                  {
                    borderColor: palette.border,
                    backgroundColor: palette.background,
                    opacity: pressed ? 0.85 : 1,
                  },
                ]}
              >
                <Text
                  style={[styles.secondaryActionText, { color: palette.text }]}
                >
                  Upload Supporting Photo
                </Text>
              </Pressable>
            ) : null}
          </View>
        ) : null}

        {!showStart && !showComplete && !showInterrupt && !showRevision ? (
          <View
            style={[
              styles.statusNoteBox,
              {
                backgroundColor:
                  trip.completionReport?.reviewStatus === 'APPROVED'
                    ? palette.successBg
                    : trip.status === 'CANCELLED'
                      ? palette.dangerBg
                      : palette.infoBg,
                borderColor:
                  trip.completionReport?.reviewStatus === 'APPROVED'
                    ? palette.successBorder
                    : trip.status === 'CANCELLED'
                      ? palette.dangerBorder
                      : palette.infoBorder,
              },
            ]}
          >
            <Text
              style={[
                styles.statusNoteBody,
                {
                  color:
                    trip.completionReport?.reviewStatus === 'APPROVED'
                      ? palette.successText
                      : trip.status === 'CANCELLED'
                        ? palette.dangerText
                        : palette.infoText,
                },
              ]}
            >
              {trip.status === 'CANCELLED'
                ? 'This trip has been cancelled. No further actions are available.'
                : trip.completionReport?.reviewStatus === 'APPROVED'
                  ? 'This trip is completed and its completion report has been approved.'
                  : trip.completionReport?.reviewStatus === 'PENDING_REVIEW'
                    ? 'Trip completed. Your completion report is currently pending manager review.'
                    : 'No execution actions are currently available for this trip.'}
            </Text>
          </View>
        ) : null}
      </SectionCard>

      {trip.status === 'IN_PROGRESS' ||
      tracking.status.activeTripId === trip.id ? (
        <TripTrackingStatusCard
          status={tracking.status}
          palette={palette}
          onPause={tracking.pause}
          onResume={tracking.resume}
          onSyncNow={tracking.syncNow}
          onRequestPermissions={tracking.requestPermissions}
        />
      ) : null}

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
          <View style={styles.gridRow}>
            <Field
              label="Submitted"
              value={formatDateTime(trip.completionReport.submittedAt)}
              palette={palette}
            />
            <Field
              label={
                trip.completionReport.resubmittedAt
                  ? 'Last Revised'
                  : 'Reviewed'
              }
              value={formatDateTime(
                trip.completionReport.resubmittedAt ??
                  trip.completionReport.reviewedAt ??
                  null,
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
                Revision History ({trip.completionReport.revisions.length})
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
                      : rev.odometerUnavailableReason
                        ? ' • Odometer unavailable'
                        : ''}
                  </Text>
                  {rev.odometerUnavailableReason ? (
                    <Text
                      style={[
                        styles.subItemBody,
                        { color: palette.textSecondary },
                      ]}
                    >
                      Odometer exception: {rev.odometerUnavailableReason}
                    </Text>
                  ) : null}
                  {rev.description ? (
                    <Text
                      style={[
                        styles.subItemBody,
                        { color: palette.text },
                      ]}
                    >
                      {rev.description}
                    </Text>
                  ) : null}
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

      {/* Evidence Metadata (Read-Only — Private Storage Keys Never Exposed) */}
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
                  {ev.originalFileName ?? ev.fileName ?? 'Photo Attachment'}
                  {ev.fileSizeBytes != null
                    ? ` • ${formatFileSize(ev.fileSizeBytes)}`
                    : ''}
                  {ev.mimeType
                    ? ` • ${ev.mimeType.replace('image/', '').toUpperCase()}`
                    : ''}
                </Text>
                <Text
                  style={[styles.subItemMeta, { color: palette.textMuted }]}
                >
                  Uploaded {formatDateTime(ev.uploadedAt)}
                  {ev.uploadedBy ? ` by ${formatPersonName(ev.uploadedBy)}` : ''}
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

      <StartTripModal
        visible={activeModal === 'start'}
        tripId={trip.id}
        scheduledStart={trip.scheduledStart}
        vehicleCurrentOdometer={trip.vehicle.currentOdometer}
        trackingContext={{
          tripId: trip.id,
          organizationId: trip.organizationId,
          driverId: trip.driverId,
          vehicleId: trip.vehicleId,
          routeLabel: `${req.origin} → ${req.destination}`,
        }}
        palette={palette}
        onClose={() => setActiveModal(null)}
        onSuccess={handleActionSuccess}
      />

      <InterruptionModal
        visible={activeModal === 'interruption'}
        tripId={trip.id}
        palette={palette}
        onClose={() => setActiveModal(null)}
        onSuccess={handleActionSuccess}
      />

      <EvidenceUploadModal
        visible={activeModal === 'evidence'}
        tripId={trip.id}
        defaultEvidenceType={defaultEvidenceTypeForTrip(trip.status)}
        suggestedOdometer={suggestedEvidenceOdometer}
        palette={palette}
        onClose={() => setActiveModal(null)}
        onSuccess={handleActionSuccess}
      />

      <CompleteTripModal
        visible={activeModal === 'complete'}
        tripId={trip.id}
        startOdometer={trip.startOdometer ?? trip.vehicle.currentOdometer}
        palette={palette}
        onClose={() => setActiveModal(null)}
        onSuccess={handleActionSuccess}
      />

      {trip.completionReport ? (
        <RevisionModal
          visible={activeModal === 'revision'}
          tripId={trip.id}
          startOdometer={trip.startOdometer}
          completionReport={trip.completionReport}
          palette={palette}
          onClose={() => setActiveModal(null)}
          onSuccess={handleActionSuccess}
        />
      ) : null}
    </>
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
  feedbackBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  feedbackText: {
    flex: 1,
    fontSize: 13,
    lineHeight: 18,
    fontWeight: '700',
  },
  feedbackDismiss: {
    fontSize: 14,
    fontWeight: '800',
  },
  actionsStack: {
    gap: 10,
  },
  actionHint: {
    fontSize: 13,
    lineHeight: 18,
  },
  primaryActionBtn: {
    minHeight: 48,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 16,
  },
  primaryActionNavyText: {
    color: Colors.brand.navy,
    fontSize: 15,
    fontWeight: '800',
  },
  primaryActionLightText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '800',
  },
  secondaryActionRow: {
    flexDirection: 'row',
    gap: 10,
  },
  secondaryActionBtn: {
    minHeight: 44,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 12,
  },
  secondaryActionHalf: {
    flex: 1,
  },
  secondaryActionText: {
    fontSize: 13,
    fontWeight: '700',
    textAlign: 'center',
  },
  statusNoteBox: {
    borderRadius: 12,
    borderWidth: 1,
    padding: 12,
    gap: 4,
  },
  statusNoteTitle: {
    fontSize: 12,
    fontWeight: '800',
    textTransform: 'uppercase',
    letterSpacing: 0.4,
  },
  statusNoteBody: {
    fontSize: 13,
    lineHeight: 18,
    fontWeight: '600',
  },
});
