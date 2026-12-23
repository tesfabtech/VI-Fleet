import { useLocalSearchParams } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Alert,
  Linking,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ErrorState } from '@/components/StateViews';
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
import { AccordionSection } from '@/components/ui/AccordionSection';
import { CardSkeletonList } from '@/components/ui/SkeletonBlock';
import { Colors, Radius, type AppPalette } from '@/constants/colors';
import { useTheme } from '@/context/ThemeContext';
import { useTripTrackingStatus } from '@/hooks/useTripTrackingStatus';
import { fetchDriverTripDetail } from '@/services/driver-service';
import { ApiError } from '@/types/auth';
import type { DriverTripDetailResponse } from '@/types/driver';
import {
  getInitialTripDetailSections,
  getTripDetailSectionVisibility,
  toggleTripDetailSection,
  type TripDetailSectionKey,
  type TripDetailSectionState,
} from '@/utils/trip-detail-sections';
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
  resolveTripContacts,
  type ActionableTripContact,
} from '@/utils/trip-format';

type ActiveModal =
  | null
  | 'start'
  | 'interruption'
  | 'evidence'
  | 'complete'
  | 'revision';

function pluralize(count: number, singular: string, plural = `${singular}s`): string {
  return `${count} ${count === 1 ? singular : plural}`;
}

export default function TripDetailScreen() {
  const { tripId } = useLocalSearchParams<{ tripId?: string }>();
  const { palette } = useTheme();
  const insets = useSafeAreaInsets();

  const [trip, setTrip] = useState<DriverTripDetailResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<{ title: string; message: string } | null>(
    null,
  );
  const [feedback, setFeedback] = useState<string | null>(null);
  const [activeModal, setActiveModal] = useState<ActiveModal>(null);
  const [expandedSections, setExpandedSections] =
    useState<TripDetailSectionState>({
      info: true,
      tracking: false,
      events: false,
      evidence: false,
      completion: false,
      revisions: false,
    });
  const initializedForTripIdRef = useRef<string | null>(null);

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
        if (initializedForTripIdRef.current !== data.id) {
          initializedForTripIdRef.current = data.id;
          setExpandedSections(
            getInitialTripDetailSections(
              data,
              tracking.status.activeTripId === data.id,
            ),
          );
        }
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
    [tripId, tracking.status.activeTripId],
  );

  useEffect(() => {
    setActiveModal(null);
    setFeedback(null);
    initializedForTripIdRef.current = null;
    void loadDetail('initial');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tripId]);

  const handleActionSuccess = useCallback(
    (message: string) => {
      setActiveModal(null);
      setFeedback(message);
      void loadDetail('refresh');
    },
    [loadDetail],
  );

  const handleToggleSection = useCallback((key: TripDetailSectionKey) => {
    setExpandedSections((prev) => toggleTripDetailSection(prev, key));
  }, []);

  const handleCallContact = useCallback(async (contact: ActionableTripContact) => {
    if (!contact.telUri) {
      Alert.alert(
        'Phone Number Unavailable',
        'No valid phone number is available for this contact.',
      );
      return;
    }

    try {
      const supported = await Linking.canOpenURL(contact.telUri);
      if (!supported) {
        Alert.alert(
          'Cannot Open Dialer',
          `Calling ${contact.phone ?? contact.name} is not supported on this device.`,
        );
        return;
      }
      await Linking.openURL(contact.telUri);
    } catch {
      Alert.alert(
        'Could Not Start Call',
        'Unable to open the phone dialer on this device.',
      );
    }
  }, []);

  if (loading && !trip) {
    return (
      <View
        style={[
          styles.fullScreen,
          { backgroundColor: palette.background, padding: 16 },
        ]}
      >
        <CardSkeletonList count={3} palette={palette} />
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
  const primaryContact = resolveTripContact(
    req.specialRequirements,
    req.requestedBy,
  );
  const contacts = resolveTripContacts(
    req.specialRequirements,
    req.requestedBy,
  );
  const hasActiveTracking = tracking.status.activeTripId === trip.id;
  const visibility = getTripDetailSectionVisibility(trip, hasActiveTracking);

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

  const eventParts: string[] = [];
  if (trip.interruptionReports.length > 0) {
    eventParts.push(pluralize(trip.interruptionReports.length, 'interruption'));
  }
  if (trip.statusHistory.length > 0) {
    eventParts.push(pluralize(trip.statusHistory.length, 'status update'));
  }
  const eventsSubtitle = eventParts.join(' • ');

  return (
    <>
      <ScrollView
        style={[styles.fullScreen, { backgroundColor: palette.background }]}
        contentContainerStyle={[
          styles.scrollContent,
          { paddingBottom: 28 + insets.bottom },
        ]}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              void loadDetail('refresh');
            }}
            tintColor={palette.link}
            colors={[palette.link]}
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
            <SymbolView
              name={{
                ios: 'checkmark.circle.fill',
                android: 'check_circle',
                web: 'check_circle',
              }}
              tintColor={palette.successText}
              size={18}
            />
            <Text style={[styles.feedbackText, { color: palette.successText }]}>
              {feedback}
            </Text>
            <Pressable
              onPress={() => setFeedback(null)}
              accessibilityRole="button"
              accessibilityLabel="Dismiss message"
              hitSlop={8}
            >
              <SymbolView
                name={{ ios: 'xmark', android: 'close', web: 'close' }}
                tintColor={palette.successText}
                size={16}
              />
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

        {/* A. Trip Overview Header (always visible) */}
        <View
          style={[
            styles.card,
            { backgroundColor: palette.surface, borderColor: palette.border },
          ]}
        >
          <View style={styles.topRow}>
            <View style={styles.badgeGroup}>
              <TripStatusBadge status={trip.status} palette={palette} />
              {primaryContact.isUrgent ? (
                <StatusPill label="Urgent" tone="danger" palette={palette} />
              ) : null}
            </View>
            <Text style={[styles.refText, { color: palette.textMuted }]}>
              {formatTripReference(trip.id)}
            </Text>
          </View>

          <Text style={[styles.purpose, { color: palette.text }]}>
            {req.purpose}
          </Text>

          <View
            style={[
              styles.routeBox,
              {
                backgroundColor: palette.surfaceSubtle,
                borderColor: palette.border,
              },
            ]}
          >
            <View style={styles.connectorColumn}>
              <View
                style={[styles.routeDot, { backgroundColor: Colors.brand.blue }]}
              />
              <View
                style={[
                  styles.connectorLine,
                  { backgroundColor: palette.borderStrong },
                ]}
              />
              <View
                style={[
                  styles.routeDot,
                  { backgroundColor: Colors.brand.amber },
                ]}
              />
            </View>
            <View style={styles.routeNames}>
              <View style={styles.routeEntry}>
                <Text style={[styles.routeLabel, { color: palette.textMuted }]}>
                  Origin
                </Text>
                <Text
                  style={[styles.routeValue, { color: palette.text }]}
                  numberOfLines={2}
                >
                  {req.origin}
                </Text>
              </View>
              <View style={styles.routeEntry}>
                <Text style={[styles.routeLabel, { color: palette.textMuted }]}>
                  Destination
                </Text>
                <Text
                  style={[styles.routeValue, { color: palette.text }]}
                  numberOfLines={2}
                >
                  {req.destination}
                </Text>
              </View>
            </View>
          </View>

          <View style={styles.overviewMetaRow}>
            <MetaChip
              iosIcon="clock"
              androidIcon="schedule"
              text={formatDateTime(trip.scheduledStart)}
              palette={palette}
            />
            <MetaChip
              iosIcon="car.fill"
              androidIcon="directions_car"
              text={trip.vehicle.registrationNumber}
              palette={palette}
            />
          </View>
          <View style={styles.overviewMetaRow}>
            <MetaChip
              iosIcon="building.2"
              androidIcon="business"
              text={req.department.name}
              palette={palette}
            />
            <MetaChip
              iosIcon="person.2.fill"
              androidIcon="groups"
              text={pluralize(req.passengerCount, 'passenger')}
              palette={palette}
            />
          </View>
        </View>

        {/* B. Trip Actions (always prominent & visible) */}
        <View
          style={[
            styles.card,
            { backgroundColor: palette.surface, borderColor: palette.border },
          ]}
        >
          <Text style={[styles.sectionHeaderLabel, { color: palette.textSecondary }]}>
            Trip Actions
          </Text>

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
                  <SymbolView
                    name={{ ios: 'info.circle.fill', android: 'info', web: 'info' }}
                    tintColor={palette.infoText}
                    size={16}
                  />
                  <Text
                    style={[
                      styles.statusNoteBody,
                      { color: palette.infoText, flex: 1 },
                    ]}
                  >
                    {startEligibility.disabledReason}
                  </Text>
                </View>
              ) : null}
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
                      : palette.surfaceMuted,
                    borderColor: startEligibility.canStart
                      ? Colors.brand.amber
                      : palette.border,
                    borderWidth: startEligibility.canStart ? 0 : 1,
                    opacity: !startEligibility.canStart
                      ? 0.72
                      : pressed
                        ? 0.88
                        : 1,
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
                      backgroundColor: palette.surfaceSubtle,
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
                    Upload Photo Evidence
                  </Text>
                </Pressable>
              ) : null}
            </View>
          ) : null}

          {showComplete || showInterrupt ? (
            <View style={styles.actionsStack}>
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
                  <Text style={styles.primaryActionLightText}>
                    Complete Trip
                  </Text>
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
                        backgroundColor: palette.surfaceSubtle,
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
                  styles.statusNoteBoxCol,
                  {
                    backgroundColor: palette.warningBg,
                    borderColor: palette.warningBorder,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.statusNoteTitle,
                    { color: palette.warningText },
                  ]}
                >
                  Clarification Requested
                </Text>
                <Text
                  style={[
                    styles.statusNoteBody,
                    { color: palette.warningText },
                  ]}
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
                <Text style={styles.primaryActionNavyText}>
                  Submit Revision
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
                      backgroundColor: palette.surfaceSubtle,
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
                  ? 'This trip has been cancelled.'
                  : trip.completionReport?.reviewStatus === 'APPROVED'
                    ? 'Completed and approved by your transport manager.'
                    : trip.completionReport?.reviewStatus === 'PENDING_REVIEW'
                      ? 'Completed — awaiting manager review.'
                      : 'No execution actions are currently available.'}
              </Text>
            </View>
          ) : null}
        </View>

        {/* C. Collapsible Sections */}

        {/* 1. Trip Information */}
        {visibility.info ? (
          <AccordionSection
            title="Trip Information"
            subtitle={`${formatEnumLabel(meta.tripType)} • ${formatVehicleTitle(trip.vehicle)}`}
            iosIcon="info.circle.fill"
            androidIcon="info"
            expanded={expandedSections.info}
            onToggle={() => handleToggleSection('info')}
            palette={palette}
          >
            {/* Actionable Contacts */}
            <View style={styles.subGroup}>
              <Text style={[styles.groupTitle, { color: palette.textMuted }]}>
                Contacts
              </Text>
              {contacts.map((contact, index) => (
                <View
                  key={`${contact.label}-${index}`}
                  style={[
                    styles.contactRow,
                    {
                      backgroundColor: palette.surfaceSubtle,
                      borderColor: palette.border,
                    },
                  ]}
                >
                  <View style={styles.contactInfo}>
                    <Text
                      style={[
                        styles.contactLabel,
                        { color: palette.textMuted },
                      ]}
                    >
                      {contact.label}
                    </Text>
                    <Text
                      style={[styles.contactName, { color: palette.text }]}
                      numberOfLines={1}
                    >
                      {contact.name}
                    </Text>
                    <Text
                      style={[
                        styles.contactPhone,
                        { color: palette.textSecondary },
                      ]}
                      numberOfLines={1}
                    >
                      {contact.phone ?? 'No phone number'}
                    </Text>
                  </View>

                  {contact.telUri ? (
                    <Pressable
                      onPress={() => {
                        void handleCallContact(contact);
                      }}
                      accessibilityRole="button"
                      accessibilityLabel={`Call ${contact.name}`}
                      style={({ pressed }) => [
                        styles.callButton,
                        {
                          backgroundColor: palette.primaryBg,
                          opacity: pressed ? 0.82 : 1,
                        },
                      ]}
                    >
                      <SymbolView
                        name={{
                          ios: 'phone.fill',
                          android: 'call',
                          web: 'call',
                        }}
                        tintColor={palette.primaryText}
                        size={15}
                      />
                      <Text
                        style={[
                          styles.callButtonText,
                          { color: palette.primaryText },
                        ]}
                      >
                        Call Contact
                      </Text>
                    </Pressable>
                  ) : null}
                </View>
              ))}
            </View>

            <View style={[styles.divider, { backgroundColor: palette.border }]} />

            {/* Schedule */}
            <View style={styles.subGroup}>
              <Text style={[styles.groupTitle, { color: palette.textMuted }]}>
                Schedule
              </Text>
              <View style={styles.gridRow}>
                <Field
                  label="Departure"
                  value={formatDateTime(trip.scheduledStart)}
                  palette={palette}
                />
                <Field
                  label="Return"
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
            </View>

            <View style={[styles.divider, { backgroundColor: palette.border }]} />

            {/* Vehicle & Readings */}
            <View style={styles.subGroup}>
              <Text style={[styles.groupTitle, { color: palette.textMuted }]}>
                Vehicle & Readings
              </Text>
              <View style={styles.gridRow}>
                <Field
                  label="Plate"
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
                  label="Seats"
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
                  label="Start Odo"
                  value={formatOdometerKm(trip.startOdometer)}
                  palette={palette}
                />
                <Field
                  label="End Odo"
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
                  label="Vehicle Odo"
                  value={formatOdometerKm(trip.vehicle.currentOdometer)}
                  palette={palette}
                />
              </View>
            </View>

            {hasInstructions ? (
              <>
                <View
                  style={[styles.divider, { backgroundColor: palette.border }]}
                />
                <View style={styles.subGroup}>
                  <Text style={[styles.groupTitle, { color: palette.textMuted }]}>
                    Instructions & Notes
                  </Text>
                  {req.description ? (
                    <NoteBlock
                      label="Request"
                      text={req.description}
                      palette={palette}
                    />
                  ) : null}
                  {meta.cargoDetails ? (
                    <NoteBlock
                      label="Cargo"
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
                </View>
              </>
            ) : null}
          </AccordionSection>
        ) : null}

        {/* 2. Tracking & GPS */}
        {visibility.tracking ? (
          <AccordionSection
            title="Tracking & GPS"
            subtitle={
              tracking.status.pendingCount + tracking.status.inFlightCount > 0
                ? `${pluralize(tracking.status.pendingCount + tracking.status.inFlightCount, 'sample')} pending sync`
                : formatEnumLabel(tracking.status.state)
            }
            iosIcon="location.fill"
            androidIcon="gps_fixed"
            expanded={expandedSections.tracking}
            onToggle={() => handleToggleSection('tracking')}
            palette={palette}
          >
            <TripTrackingStatusCard
              status={tracking.status}
              palette={palette}
              onPause={tracking.pause}
              onResume={tracking.resume}
              onSyncNow={tracking.syncNow}
              onRequestPermissions={tracking.requestPermissions}
            />
          </AccordionSection>
        ) : null}

        {/* 3. Trip Events & Interruptions */}
        {visibility.events ? (
          <AccordionSection
            title="Trip Events & Interruptions"
            subtitle={eventsSubtitle}
            iosIcon="clock.arrow.circlepath"
            androidIcon="history"
            expanded={expandedSections.events}
            onToggle={() => handleToggleSection('events')}
            palette={palette}
          >
            {trip.interruptionReports.length > 0 ? (
              <View style={styles.subGroup}>
                <Text style={[styles.groupTitle, { color: palette.textMuted }]}>
                  Interruptions ({trip.interruptionReports.length})
                </Text>
                <View style={styles.subList}>
                  {trip.interruptionReports.map((report) => (
                    <View
                      key={report.id}
                      style={[
                        styles.subItem,
                        {
                          backgroundColor: palette.surfaceSubtle,
                          borderColor: palette.border,
                        },
                      ]}
                    >
                      <View style={styles.topRow}>
                        <Text
                          style={[styles.subItemTitle, { color: palette.text }]}
                        >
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
                        style={[
                          styles.subItemMeta,
                          { color: palette.textMuted },
                        ]}
                      >
                        Reported {formatDateTime(report.reportedAt)}
                      </Text>
                      {report.resolutionNotes ? (
                        <Text
                          style={[styles.subItemBody, { color: palette.text }]}
                        >
                          Resolution: {report.resolutionNotes}
                        </Text>
                      ) : null}
                    </View>
                  ))}
                </View>
              </View>
            ) : null}

            {trip.interruptionReports.length > 0 &&
            trip.statusHistory.length > 0 ? (
              <View
                style={[styles.divider, { backgroundColor: palette.border }]}
              />
            ) : null}

            {trip.statusHistory.length > 0 ? (
              <View style={styles.subGroup}>
                <Text style={[styles.groupTitle, { color: palette.textMuted }]}>
                  Status History ({trip.statusHistory.length})
                </Text>
                <View style={styles.subList}>
                  {trip.statusHistory.map((entry) => (
                    <View
                      key={entry.id}
                      style={[
                        styles.subItem,
                        {
                          backgroundColor: palette.surfaceSubtle,
                          borderColor: palette.border,
                        },
                      ]}
                    >
                      <Text
                        style={[styles.subItemTitle, { color: palette.text }]}
                      >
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
              </View>
            ) : null}
          </AccordionSection>
        ) : null}

        {/* 4. Evidence & Documents (Metadata Only — Private Storage Keys Never Exposed) */}
        {visibility.evidence ? (
          <AccordionSection
            title="Evidence & Documents"
            subtitle={pluralize(trip.evidence.length, 'photo')}
            iosIcon="photo.on.rectangle"
            androidIcon="photo_library"
            expanded={expandedSections.evidence}
            onToggle={() => handleToggleSection('evidence')}
            palette={palette}
          >
            <View style={styles.subList}>
              {trip.evidence.map((ev) => (
                <View
                  key={ev.id}
                  style={[
                    styles.subItem,
                    {
                      backgroundColor: palette.surfaceSubtle,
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
          </AccordionSection>
        ) : null}

        {/* 5. Completion & Review */}
        {visibility.completion && trip.completionReport ? (
          <AccordionSection
            title="Completion & Review"
            subtitle={formatEnumLabel(trip.completionReport.outcome)}
            iosIcon="checkmark.seal.fill"
            androidIcon="task_alt"
            right={
              <ReviewStatusBadge
                status={trip.completionReport.reviewStatus}
                palette={palette}
              />
            }
            expanded={expandedSections.completion}
            onToggle={() => handleToggleSection('completion')}
            palette={palette}
          >
            <View style={styles.gridRow}>
              <Field
                label="Outcome"
                value={formatEnumLabel(trip.completionReport.outcome)}
                palette={palette}
              />
              <Field
                label="Submitted Odo"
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
                label="Manager Feedback"
                text={trip.completionReport.reviewNotes}
                palette={palette}
              />
            ) : null}
          </AccordionSection>
        ) : null}

        {/* 6. Revision History */}
        {visibility.revisions && trip.completionReport ? (
          <AccordionSection
            title="Revision History"
            subtitle={pluralize(
              trip.completionReport.revisions.length,
              'revision',
            )}
            iosIcon="arrow.triangle.2.circlepath"
            androidIcon="update"
            expanded={expandedSections.revisions}
            onToggle={() => handleToggleSection('revisions')}
            palette={palette}
          >
            <View style={styles.subList}>
              {trip.completionReport.revisions.map((rev) => (
                <View
                  key={rev.id}
                  style={[
                    styles.subItem,
                    {
                      backgroundColor: palette.surfaceSubtle,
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
                    <Text style={[styles.subItemBody, { color: palette.text }]}>
                      {rev.description}
                    </Text>
                  ) : null}
                </View>
              ))}
            </View>
          </AccordionSection>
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

function MetaChip({
  iosIcon,
  androidIcon,
  text,
  palette,
}: {
  iosIcon: string;
  androidIcon: string;
  text: string;
  palette: AppPalette;
}) {
  return (
    <View style={styles.metaChip}>
      <SymbolView
        name={{
          ios: iosIcon as never,
          android: androidIcon as never,
          web: androidIcon as never,
        }}
        tintColor={palette.textMuted}
        size={14}
      />
      <Text
        style={[styles.metaChipText, { color: palette.textSecondary }]}
        numberOfLines={1}
      >
        {text}
      </Text>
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
    paddingTop: 14,
    gap: 12,
  },
  card: {
    borderRadius: Radius.lg,
    borderWidth: 1,
    padding: 15,
    gap: 11,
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
    fontWeight: '700',
  },
  sectionHeaderLabel: {
    fontSize: 11,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.6,
  },
  purpose: {
    fontSize: 17,
    fontWeight: '800',
    lineHeight: 23,
    letterSpacing: -0.2,
  },
  routeBox: {
    flexDirection: 'row',
    borderRadius: Radius.md,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 10,
    gap: 10,
  },
  connectorColumn: {
    alignItems: 'center',
    paddingVertical: 5,
    gap: 4,
  },
  routeDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  connectorLine: {
    flex: 1,
    width: 1.5,
    minHeight: 16,
  },
  routeNames: {
    flex: 1,
    gap: 8,
  },
  routeEntry: {
    gap: 1,
  },
  routeLabel: {
    fontSize: 10,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.3,
  },
  routeValue: {
    fontSize: 14,
    fontWeight: '700',
    lineHeight: 19,
  },
  overviewMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  metaChip: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  metaChipText: {
    fontSize: 12,
    fontWeight: '600',
    flexShrink: 1,
  },
  subGroup: {
    gap: 8,
  },
  groupTitle: {
    fontSize: 11,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  divider: {
    height: 1,
  },
  contactRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    borderRadius: Radius.md,
    borderWidth: 1,
    padding: 11,
  },
  contactInfo: {
    flex: 1,
    gap: 1,
  },
  contactLabel: {
    fontSize: 10,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.3,
  },
  contactName: {
    fontSize: 14,
    fontWeight: '700',
  },
  contactPhone: {
    fontSize: 12,
    fontWeight: '500',
  },
  callButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: 40,
    borderRadius: Radius.sm,
    paddingHorizontal: 12,
    justifyContent: 'center',
  },
  callButtonText: {
    fontSize: 12,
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
    fontSize: 10,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.3,
  },
  fieldValue: {
    fontSize: 13,
    fontWeight: '600',
    lineHeight: 18,
  },
  noteBlock: {
    gap: 2,
  },
  noteText: {
    fontSize: 13,
    lineHeight: 19,
  },
  subList: {
    gap: 8,
  },
  subItem: {
    borderRadius: Radius.md,
    borderWidth: 1,
    padding: 11,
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
    gap: 8,
    borderRadius: Radius.md,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  feedbackText: {
    flex: 1,
    fontSize: 13,
    lineHeight: 18,
    fontWeight: '700',
  },
  actionsStack: {
    gap: 10,
  },
  primaryActionBtn: {
    minHeight: 46,
    borderRadius: Radius.md,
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
    color: Colors.brand.white,
    fontSize: 15,
    fontWeight: '800',
  },
  secondaryActionRow: {
    flexDirection: 'row',
    gap: 10,
  },
  secondaryActionBtn: {
    minHeight: 42,
    borderRadius: Radius.md,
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
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderRadius: Radius.md,
    borderWidth: 1,
    padding: 11,
  },
  statusNoteBoxCol: {
    borderRadius: Radius.md,
    borderWidth: 1,
    padding: 11,
    gap: 4,
  },
  statusNoteTitle: {
    fontSize: 11,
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
