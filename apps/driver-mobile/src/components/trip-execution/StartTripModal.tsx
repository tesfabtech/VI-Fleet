import { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';

import { Colors, type AppPalette } from '@/constants/colors';
import { hasActiveSession } from '@/services/api-client';
import { trackingController } from '@/services/tracking-controller';
import {
  startDriverTrip,
  uploadDriverEvidence,
} from '@/services/trip-execution-service';
import type { EvidenceAssetInput } from '@/types/driver';
import type { ActiveTripTrackingContext } from '@/types/tracking';
import {
  type CachedUploadedEvidence,
  FUTURE_TRIP_START_MESSAGE,
  isStaleModalRequest,
  isTripScheduledForFutureDate,
  mapApiErrorMessage,
  shouldCloseModalOnAuthError,
  shouldResetModalForm,
  shouldReuseUploadedEvidence,
  validateStartTripForm,
} from '@/utils/trip-execution';
import { formatOdometerKm } from '@/utils/trip-format';

import { EvidencePhotoPicker } from './EvidencePhotoPicker';
import { ExecutionModalShell } from './ExecutionModalShell';

export function StartTripModal({
  visible,
  tripId,
  scheduledStart,
  vehicleCurrentOdometer,
  trackingContext,
  palette,
  onClose,
  onSuccess,
}: {
  visible: boolean;
  tripId: string;
  scheduledStart?: string | null;
  vehicleCurrentOdometer: number | null;
  trackingContext?: ActiveTripTrackingContext | null;
  palette: AppPalette;
  onClose: () => void;
  onSuccess: (message: string) => void;
}) {
  const [odometerRaw, setOdometerRaw] = useState('');
  const [notes, setNotes] = useState('');
  const [photo, setPhoto] = useState<EvidenceAssetInput | null>(null);
  const [uploadedEvidence, setUploadedEvidence] =
    useState<CachedUploadedEvidence | null>(null);
  const [pickerResetKey, setPickerResetKey] = useState(0);
  const [fieldErrors, setFieldErrors] = useState<{
    startOdometer?: string;
    notes?: string;
  }>({});
  const [warning, setWarning] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submittingPhase, setSubmittingPhase] = useState<
    null | 'uploading' | 'starting'
  >(null);

  const submittingRef = useRef(false);
  const mountedRef = useRef(true);
  const prevVisibleRef = useRef(false);
  const prevTripIdRef = useRef<string | null>(null);
  const activeTripIdRef = useRef(tripId);
  const openSeqRef = useRef(0);
  const latestVehicleOdometerRef = useRef(vehicleCurrentOdometer);

  activeTripIdRef.current = tripId;
  latestVehicleOdometerRef.current = vehicleCurrentOdometer;

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      openSeqRef.current += 1;
    };
  }, []);

  useEffect(() => {
    const shouldReset = shouldResetModalForm({
      prevVisible: prevVisibleRef.current,
      prevTripId: prevTripIdRef.current,
      visible,
      tripId,
    });
    prevVisibleRef.current = visible;
    prevTripIdRef.current = tripId;

    if (!shouldReset) return;

    openSeqRef.current += 1;
    const defaultOdo = latestVehicleOdometerRef.current;
    setOdometerRaw(defaultOdo != null ? String(defaultOdo) : '');
    setNotes('');
    setPhoto(null);
    setUploadedEvidence(null);
    setPickerResetKey((k) => k + 1);
    setFieldErrors({});
    setWarning(null);
    setSubmitError(null);
    setSubmittingPhase(null);
    submittingRef.current = false;
  }, [visible, tripId]);

  const isSubmitting = submittingPhase !== null;

  const handlePhotoChange = (nextPhoto: EvidenceAssetInput | null) => {
    setPhoto(nextPhoto);
    setUploadedEvidence(null);
  };

  const handleSubmit = async () => {
    if (submittingRef.current) return;

    if (isTripScheduledForFutureDate(scheduledStart)) {
      setSubmitError(FUTURE_TRIP_START_MESSAGE);
      return;
    }

    const validation = validateStartTripForm({
      startOdometerRaw: odometerRaw,
      notes,
      vehicleCurrentOdometer,
    });
    setFieldErrors(validation.fieldErrors);
    setWarning(validation.warning);
    setSubmitError(null);

    if (!validation.valid || validation.startOdometer === null) {
      return;
    }

    const requestTripId = tripId;
    const requestOpenSeq = openSeqRef.current;
    const isStale = () =>
      isStaleModalRequest({
        mounted: mountedRef.current,
        activeTripId: activeTripIdRef.current,
        activeOpenSeq: openSeqRef.current,
        requestTripId,
        requestOpenSeq,
      });

    submittingRef.current = true;
    try {
      let evidenceId: string | null = null;

      if (photo) {
        if (
          shouldReuseUploadedEvidence(
            uploadedEvidence,
            photo.uri,
            validation.startOdometer,
          )
        ) {
          evidenceId = uploadedEvidence!.id;
        } else {
          setSubmittingPhase('uploading');
          const uploaded = await uploadDriverEvidence(requestTripId, {
            evidenceType: 'START_ODOMETER_PHOTO',
            file: photo,
            odometerReading: validation.startOdometer,
          });
          if (isStale()) return;
          evidenceId = uploaded.id;
          setUploadedEvidence({
            id: uploaded.id,
            photoUri: photo.uri,
            odometerReading: validation.startOdometer,
          });
        }
      }

      setSubmittingPhase('starting');
      const result = await startDriverTrip(requestTripId, {
        startOdometer: validation.startOdometer,
        notes: validation.notes,
        evidenceId,
      });
      if (isStale()) return;

      // Only start native GPS tracking after backend confirms trip start.
      if (trackingContext) {
        void trackingController.startTrackingForTrip({
          ...trackingContext,
          tripId: requestTripId,
        });
      }

      onSuccess(
        result.alreadyStarted
          ? 'Trip was already in progress.'
          : 'Trip started successfully. Drive safely!',
      );
    } catch (err) {
      if (isStale()) return;
      const mapped = mapApiErrorMessage(err, 'Unable to start this trip.');
      setSubmitError(mapped.message);
      if (shouldCloseModalOnAuthError(err, hasActiveSession())) {
        onClose();
      }
    } finally {
      if (!isStale()) {
        submittingRef.current = false;
        setSubmittingPhase(null);
      }
    }
  };

  return (
    <ExecutionModalShell
      visible={visible}
      title="Start Trip"
      subtitle="Enter the starting odometer reading to begin your assigned trip."
      palette={palette}
      onClose={onClose}
      disableClose={isSubmitting}
    >
      {submitError ? (
        <View
          style={[
            styles.banner,
            {
              backgroundColor: palette.dangerBg,
              borderColor: palette.dangerBorder,
            },
          ]}
        >
          <Text style={[styles.bannerText, { color: palette.dangerText }]}>
            {submitError}
          </Text>
        </View>
      ) : null}

      {uploadedEvidence && submitError ? (
        <View
          style={[
            styles.banner,
            {
              backgroundColor: palette.infoBg,
              borderColor: palette.infoBorder,
            },
          ]}
        >
          <Text style={[styles.bannerText, { color: palette.infoText }]}>
            Your odometer photo was uploaded successfully. Retrying with the
            same photo and reading will reuse it without creating a duplicate.
          </Text>
        </View>
      ) : null}

      {warning ? (
        <View
          style={[
            styles.banner,
            {
              backgroundColor: palette.warningBg,
              borderColor: palette.warningBorder,
            },
          ]}
        >
          <Text style={[styles.bannerText, { color: palette.warningText }]}>
            {warning}
          </Text>
        </View>
      ) : null}

      <View style={styles.field}>
        <Text style={[styles.label, { color: palette.text }]}>
          Starting Odometer (km) *
        </Text>
        <TextInput
          value={odometerRaw}
          onChangeText={(text) => {
            setOdometerRaw(text);
            setUploadedEvidence(null);
            if (fieldErrors.startOdometer) {
              setFieldErrors((prev) => ({ ...prev, startOdometer: undefined }));
            }
          }}
          keyboardType="decimal-pad"
          editable={!isSubmitting}
          placeholder="e.g. 45200"
          placeholderTextColor={palette.placeholder}
          style={[
            styles.input,
            styles.numberInput,
            {
              color: palette.text,
              backgroundColor: palette.inputBg,
              borderColor: fieldErrors.startOdometer
                ? palette.dangerBorder
                : palette.inputBorder,
            },
          ]}
        />
        {vehicleCurrentOdometer != null ? (
          <Text style={[styles.helper, { color: palette.textMuted }]}>
            Last recorded vehicle odometer:{' '}
            {formatOdometerKm(vehicleCurrentOdometer)}
          </Text>
        ) : null}
        {fieldErrors.startOdometer ? (
          <Text style={[styles.fieldError, { color: palette.dangerText }]}>
            {fieldErrors.startOdometer}
          </Text>
        ) : null}
      </View>

      <EvidencePhotoPicker
        label="Starting Odometer Photo (Optional)"
        value={photo}
        onChange={handlePhotoChange}
        disabled={isSubmitting}
        resetKey={pickerResetKey}
        palette={palette}
      />

      <View style={styles.field}>
        <View style={styles.labelRow}>
          <Text style={[styles.label, { color: palette.text }]}>
            Departure Notes (Optional)
          </Text>
          <Text style={[styles.counter, { color: palette.textMuted }]}>
            {notes.length}/200
          </Text>
        </View>
        <TextInput
          value={notes}
          onChangeText={(text) => {
            setNotes(text);
            if (fieldErrors.notes) {
              setFieldErrors((prev) => ({ ...prev, notes: undefined }));
            }
          }}
          editable={!isSubmitting}
          maxLength={200}
          multiline
          placeholder="e.g. Passengers boarded, departing on schedule"
          placeholderTextColor={palette.placeholder}
          style={[
            styles.input,
            styles.textArea,
            {
              color: palette.text,
              backgroundColor: palette.inputBg,
              borderColor: fieldErrors.notes
                ? palette.dangerBorder
                : palette.inputBorder,
            },
          ]}
        />
        {fieldErrors.notes ? (
          <Text style={[styles.fieldError, { color: palette.dangerText }]}>
            {fieldErrors.notes}
          </Text>
        ) : null}
      </View>

      <View style={styles.actionsRow}>
        <Pressable
          onPress={onClose}
          disabled={isSubmitting}
          accessibilityRole="button"
          style={({ pressed }) => [
            styles.secondaryBtn,
            {
              borderColor: palette.border,
              backgroundColor: palette.surface,
              opacity: isSubmitting ? 0.5 : pressed ? 0.8 : 1,
            },
          ]}
        >
          <Text style={[styles.secondaryBtnText, { color: palette.text }]}>
            Cancel
          </Text>
        </Pressable>
        <Pressable
          onPress={() => {
            void handleSubmit();
          }}
          disabled={isSubmitting}
          accessibilityRole="button"
          style={({ pressed }) => [
            styles.primaryBtn,
            {
              backgroundColor: Colors.brand.amber,
              opacity: isSubmitting ? 0.75 : pressed ? 0.88 : 1,
            },
          ]}
        >
          {isSubmitting ? (
            <View style={styles.loadingBtnInner}>
              <ActivityIndicator size="small" color={Colors.brand.navy} />
              <Text style={styles.primaryBtnText}>
                {submittingPhase === 'uploading'
                  ? 'Uploading Photo...'
                  : 'Starting Trip...'}
              </Text>
            </View>
          ) : (
            <Text style={styles.primaryBtnText}>Confirm & Start Trip</Text>
          )}
        </Pressable>
      </View>
    </ExecutionModalShell>
  );
}

const styles = StyleSheet.create({
  banner: {
    borderRadius: 12,
    borderWidth: 1,
    padding: 12,
  },
  bannerText: {
    fontSize: 13,
    lineHeight: 18,
    fontWeight: '600',
  },
  field: {
    gap: 6,
  },
  labelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  label: {
    fontSize: 13,
    fontWeight: '700',
  },
  counter: {
    fontSize: 11,
  },
  helper: {
    fontSize: 12,
  },
  fieldError: {
    fontSize: 12,
    fontWeight: '600',
  },
  input: {
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 15,
  },
  numberInput: {
    fontSize: 18,
    fontWeight: '700',
  },
  textArea: {
    minHeight: 76,
    textAlignVertical: 'top',
  },
  actionsRow: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 4,
  },
  secondaryBtn: {
    flex: 1,
    minHeight: 48,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  secondaryBtnText: {
    fontSize: 14,
    fontWeight: '700',
  },
  primaryBtn: {
    flex: 1.5,
    minHeight: 48,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 14,
  },
  primaryBtnText: {
    color: Colors.brand.navy,
    fontSize: 14,
    fontWeight: '800',
  },
  loadingBtnInner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
});
