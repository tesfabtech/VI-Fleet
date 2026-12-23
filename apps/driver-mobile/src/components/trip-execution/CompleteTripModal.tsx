import { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';

import { Colors, type AppPalette } from '@/constants/colors';
import { hasActiveSession } from '@/services/api-client';
import { trackingController } from '@/services/tracking-controller';
import {
  completeDriverTrip,
  uploadDriverEvidence,
} from '@/services/trip-execution-service';
import type {
  EvidenceAssetInput,
  TripCompletionOutcome,
} from '@/types/driver';
import {
  COMPLETION_OUTCOMES,
  type CachedUploadedEvidence,
  isStaleModalRequest,
  mapApiErrorMessage,
  shouldCloseModalOnAuthError,
  shouldResetModalForm,
  shouldReuseUploadedEvidence,
  validateCompleteTripForm,
} from '@/utils/trip-execution';
import {
  formatDistanceKm,
  formatEnumLabel,
  formatOdometerKm,
} from '@/utils/trip-format';

import { EvidencePhotoPicker } from './EvidencePhotoPicker';
import { ExecutionModalShell } from './ExecutionModalShell';

export function CompleteTripModal({
  visible,
  tripId,
  startOdometer,
  palette,
  onClose,
  onSuccess,
}: {
  visible: boolean;
  tripId: string;
  startOdometer: number | null;
  palette: AppPalette;
  onClose: () => void;
  onSuccess: (message: string) => void;
}) {
  const [step, setStep] = useState<'form' | 'confirm'>('form');
  const [outcome, setOutcome] = useState<TripCompletionOutcome>('SUCCESSFUL');
  const [odometerRaw, setOdometerRaw] = useState('');
  const [odometerUnavailable, setOdometerUnavailable] = useState(false);
  const [unavailableReason, setUnavailableReason] = useState('');
  const [description, setDescription] = useState('');
  const [photo, setPhoto] = useState<EvidenceAssetInput | null>(null);
  const [uploadedEvidence, setUploadedEvidence] =
    useState<CachedUploadedEvidence | null>(null);
  const [pickerResetKey, setPickerResetKey] = useState(0);
  const [fieldErrors, setFieldErrors] = useState<{
    outcome?: string;
    endOdometer?: string;
    odometerUnavailableReason?: string;
    description?: string;
  }>({});
  const [warning, setWarning] = useState<string | null>(null);
  const [estimatedDistanceKm, setEstimatedDistanceKm] = useState<number | null>(
    null,
  );
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submittingPhase, setSubmittingPhase] = useState<
    null | 'uploading' | 'completing'
  >(null);

  const submittingRef = useRef(false);
  const mountedRef = useRef(true);
  const prevVisibleRef = useRef(false);
  const prevTripIdRef = useRef<string | null>(null);
  const activeTripIdRef = useRef(tripId);
  const openSeqRef = useRef(0);

  activeTripIdRef.current = tripId;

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
    setStep('form');
    setOutcome('SUCCESSFUL');
    setOdometerRaw('');
    setOdometerUnavailable(false);
    setUnavailableReason('');
    setDescription('');
    setPhoto(null);
    setUploadedEvidence(null);
    setPickerResetKey((k) => k + 1);
    setFieldErrors({});
    setWarning(null);
    setEstimatedDistanceKm(null);
    setSubmitError(null);
    setSubmittingPhase(null);
    submittingRef.current = false;
  }, [visible, tripId]);

  const isSubmitting = submittingPhase !== null;

  const runValidation = () =>
    validateCompleteTripForm({
      outcome,
      endOdometerRaw: odometerRaw,
      odometerUnavailable,
      odometerUnavailableReason: unavailableReason,
      description,
      startOdometer,
    });

  const handleContinueToConfirm = () => {
    const validation = runValidation();
    setFieldErrors(validation.fieldErrors);
    setWarning(validation.warning);
    setEstimatedDistanceKm(validation.estimatedDistanceKm);
    setSubmitError(null);

    if (!validation.valid || !validation.payload) {
      return;
    }
    setStep('confirm');
  };

  const handleConfirmSubmit = async () => {
    if (submittingRef.current) return;

    const validation = runValidation();
    if (!validation.valid || !validation.payload) {
      setFieldErrors(validation.fieldErrors);
      setStep('form');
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

    setSubmitError(null);
    submittingRef.current = true;
    try {
      let evidenceId: string | null = null;
      const currentOdo = validation.payload.endOdometer ?? null;

      if (photo) {
        if (shouldReuseUploadedEvidence(uploadedEvidence, photo.uri, currentOdo)) {
          evidenceId = uploadedEvidence!.id;
        } else {
          setSubmittingPhase('uploading');
          const uploaded = await uploadDriverEvidence(requestTripId, {
            evidenceType: 'COMPLETION_ODOMETER_PHOTO',
            file: photo,
            odometerReading: currentOdo,
          });
          if (isStale()) return;
          evidenceId = uploaded.id;
          setUploadedEvidence({
            id: uploaded.id,
            photoUri: photo.uri,
            odometerReading: currentOdo,
          });
        }
      }

      setSubmittingPhase('completing');
      const result = await completeDriverTrip(requestTripId, {
        ...validation.payload,
        evidenceId,
      });
      if (isStale()) return;

      // Stop native GPS tracking and expire remaining buffered samples ONLY
      // after the backend confirms trip completion.
      await trackingController.handleTripCompleted(requestTripId);

      onSuccess(
        result.alreadyCompleted
          ? 'Trip was already completed.'
          : 'Trip completed and completion report submitted for manager review.',
      );
    } catch (err) {
      if (isStale()) return;
      const mapped = mapApiErrorMessage(err, 'Unable to complete this trip.');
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
      title={step === 'confirm' ? 'Confirm Trip Completion' : 'Complete Trip'}
      subtitle={
        step === 'confirm'
          ? 'Review your final trip report before submitting.'
          : 'Enter ending details to conclude the trip and submit for review.'
      }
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
            Your completion photo was uploaded successfully. Retrying with the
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

      {step === 'form' ? (
        <>
          <View style={styles.field}>
            <Text style={[styles.label, { color: palette.text }]}>
              Trip Outcome *
            </Text>
            <View style={styles.outcomeRow}>
              {COMPLETION_OUTCOMES.map((opt) => {
                const selected = outcome === opt.value;
                return (
                  <Pressable
                    key={opt.value}
                    onPress={() => {
                      setOutcome(opt.value);
                      if (fieldErrors.outcome || fieldErrors.description) {
                        setFieldErrors((prev) => ({
                          ...prev,
                          outcome: undefined,
                          description: undefined,
                        }));
                      }
                    }}
                    accessibilityRole="radio"
                    accessibilityState={{ selected }}
                    style={({ pressed }) => [
                      styles.outcomeCard,
                      {
                        backgroundColor: selected
                          ? palette.badgeBackground
                          : palette.background,
                        borderColor: selected
                          ? Colors.brand.blue
                          : palette.border,
                        opacity: pressed ? 0.85 : 1,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.outcomeLabel,
                        { color: selected ? palette.badgeText : palette.text },
                      ]}
                    >
                      {opt.label}
                    </Text>
                    <Text
                      style={[styles.outcomeHint, { color: palette.textMuted }]}
                    >
                      {opt.hint}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
            {fieldErrors.outcome ? (
              <Text style={[styles.fieldError, { color: palette.dangerText }]}>
                {fieldErrors.outcome}
              </Text>
            ) : null}
          </View>

          <View
            style={[
              styles.switchRow,
              {
                backgroundColor: palette.background,
                borderColor: palette.border,
              },
            ]}
          >
            <Text style={[styles.switchLabel, { color: palette.text }]}>
              Odometer is faulty, broken, or unavailable
            </Text>
            <Switch
              value={odometerUnavailable}
              onValueChange={(next) => {
                setOdometerUnavailable(next);
                setUploadedEvidence(null);
                setFieldErrors((prev) => ({
                  ...prev,
                  endOdometer: undefined,
                  odometerUnavailableReason: undefined,
                }));
              }}
              trackColor={{ false: palette.border, true: Colors.brand.amber }}
              thumbColor="#FFFFFF"
            />
          </View>

          {!odometerUnavailable ? (
            <View style={styles.field}>
              <Text style={[styles.label, { color: palette.text }]}>
                Ending Odometer (km) *
              </Text>
              <TextInput
                value={odometerRaw}
                onChangeText={(text) => {
                  setOdometerRaw(text);
                  setUploadedEvidence(null);
                  if (fieldErrors.endOdometer) {
                    setFieldErrors((prev) => ({
                      ...prev,
                      endOdometer: undefined,
                    }));
                  }
                }}
                keyboardType="decimal-pad"
                placeholder="e.g. 45320"
                placeholderTextColor={palette.placeholder}
                style={[
                  styles.input,
                  styles.numberInput,
                  {
                    color: palette.text,
                    backgroundColor: palette.inputBg,
                    borderColor: fieldErrors.endOdometer
                      ? palette.dangerBorder
                      : palette.inputBorder,
                  },
                ]}
              />
              {startOdometer != null ? (
                <Text style={[styles.helper, { color: palette.textMuted }]}>
                  Starting odometer: {formatOdometerKm(startOdometer)}
                </Text>
              ) : null}
              {fieldErrors.endOdometer ? (
                <Text
                  style={[styles.fieldError, { color: palette.dangerText }]}
                >
                  {fieldErrors.endOdometer}
                </Text>
              ) : null}
            </View>
          ) : (
            <View style={styles.field}>
              <View style={styles.labelRow}>
                <Text style={[styles.label, { color: palette.dangerText }]}>
                  Odometer Unavailable Reason *
                </Text>
                <Text style={[styles.counter, { color: palette.textMuted }]}>
                  {unavailableReason.length}/300
                </Text>
              </View>
              <TextInput
                value={unavailableReason}
                onChangeText={(text) => {
                  setUnavailableReason(text);
                  if (fieldErrors.odometerUnavailableReason) {
                    setFieldErrors((prev) => ({
                      ...prev,
                      odometerUnavailableReason: undefined,
                    }));
                  }
                }}
                maxLength={300}
                multiline
                placeholder="Explain why the odometer cannot be read (at least 10 characters)..."
                placeholderTextColor={palette.textMuted}
                style={[
                  styles.input,
                  styles.textArea,
                  {
                    color: palette.text,
                    backgroundColor: palette.background,
                    borderColor: fieldErrors.odometerUnavailableReason
                      ? palette.dangerBorder
                      : palette.border,
                  },
                ]}
              />
              {fieldErrors.odometerUnavailableReason ? (
                <Text
                  style={[styles.fieldError, { color: palette.dangerText }]}
                >
                  {fieldErrors.odometerUnavailableReason}
                </Text>
              ) : null}
            </View>
          )}

          <EvidencePhotoPicker
            label="Completion Odometer Photo (Optional)"
            value={photo}
            onChange={(next) => {
              setPhoto(next);
              setUploadedEvidence(null);
            }}
            resetKey={pickerResetKey}
            palette={palette}
          />

          <View style={styles.field}>
            <View style={styles.labelRow}>
              <Text style={[styles.label, { color: palette.text }]}>
                {outcome === 'SUCCESSFUL'
                  ? 'Completion Notes (Optional)'
                  : 'Issues / Reason Description *'}
              </Text>
              <Text style={[styles.counter, { color: palette.textMuted }]}>
                {description.length}/500
              </Text>
            </View>
            <TextInput
              value={description}
              onChangeText={(text) => {
                setDescription(text);
                if (fieldErrors.description) {
                  setFieldErrors((prev) => ({
                    ...prev,
                    description: undefined,
                  }));
                }
              }}
              maxLength={500}
              multiline
              placeholder={
                outcome === 'SUCCESSFUL'
                  ? 'Optional summary, e.g. passengers arrived safely.'
                  : 'Explain the issues encountered or why the trip was not completed...'
              }
              placeholderTextColor={palette.textMuted}
              style={[
                styles.input,
                styles.textArea,
                {
                  color: palette.text,
                  backgroundColor: palette.background,
                  borderColor: fieldErrors.description
                    ? palette.dangerBorder
                    : palette.border,
                },
              ]}
            />
            {fieldErrors.description ? (
              <Text style={[styles.fieldError, { color: palette.dangerText }]}>
                {fieldErrors.description}
              </Text>
            ) : null}
          </View>

          <View style={styles.actionsRow}>
            <Pressable
              onPress={onClose}
              accessibilityRole="button"
              style={({ pressed }) => [
                styles.secondaryBtn,
                {
                  borderColor: palette.border,
                  backgroundColor: palette.surface,
                  opacity: pressed ? 0.8 : 1,
                },
              ]}
            >
              <Text style={[styles.secondaryBtnText, { color: palette.text }]}>
                Cancel
              </Text>
            </Pressable>
            <Pressable
              onPress={handleContinueToConfirm}
              accessibilityRole="button"
              style={({ pressed }) => [
                styles.primaryBtn,
                {
                  backgroundColor: '#047857',
                  opacity: pressed ? 0.88 : 1,
                },
              ]}
            >
              <Text style={styles.primaryBtnText}>Review & Continue</Text>
            </Pressable>
          </View>
        </>
      ) : (
        <>
          <View
            style={[
              styles.summaryCard,
              {
                backgroundColor: palette.background,
                borderColor: palette.border,
              },
            ]}
          >
            <SummaryRow
              label="Outcome"
              value={formatEnumLabel(outcome)}
              palette={palette}
            />
            {odometerUnavailable ? (
              <SummaryRow
                label="Ending Odometer"
                value={`Unavailable (${unavailableReason.trim()})`}
                palette={palette}
              />
            ) : (
              <>
                <SummaryRow
                  label="Ending Odometer"
                  value={formatOdometerKm(Number(odometerRaw.replace(/,/g, '')))}
                  palette={palette}
                />
                {estimatedDistanceKm !== null ? (
                  <SummaryRow
                    label="Calculated Distance"
                    value={formatDistanceKm(estimatedDistanceKm)}
                    palette={palette}
                  />
                ) : null}
              </>
            )}
            <SummaryRow
              label="Photo Evidence"
              value={photo ? photo.fileName : 'None attached'}
              palette={palette}
            />
            <SummaryRow
              label="Notes"
              value={description.trim() || 'None'}
              palette={palette}
            />
          </View>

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
              Completing this trip will mark it Completed and submit your report
              for manager review. You will only be able to revise it if a
              manager requests clarification.
            </Text>
          </View>

          <View style={styles.actionsRow}>
            <Pressable
              onPress={() => setStep('form')}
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
                Edit
              </Text>
            </Pressable>
            <Pressable
              onPress={() => {
                void handleConfirmSubmit();
              }}
              disabled={isSubmitting}
              accessibilityRole="button"
              style={({ pressed }) => [
                styles.primaryBtn,
                {
                  backgroundColor: '#047857',
                  opacity: isSubmitting ? 0.75 : pressed ? 0.88 : 1,
                },
              ]}
            >
              {isSubmitting ? (
                <View style={styles.loadingBtnInner}>
                  <ActivityIndicator size="small" color="#FFFFFF" />
                  <Text style={styles.primaryBtnText}>
                    {submittingPhase === 'uploading'
                      ? 'Uploading Photo...'
                      : 'Completing Trip...'}
                  </Text>
                </View>
              ) : (
                <Text style={styles.primaryBtnText}>Confirm Complete</Text>
              )}
            </Pressable>
          </View>
        </>
      )}
    </ExecutionModalShell>
  );
}

function SummaryRow({
  label,
  value,
  palette,
}: {
  label: string;
  value: string;
  palette: AppPalette;
}) {
  return (
    <View style={styles.summaryRow}>
      <Text style={[styles.summaryLabel, { color: palette.textMuted }]}>
        {label}
      </Text>
      <Text style={[styles.summaryValue, { color: palette.text }]}>{value}</Text>
    </View>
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
  outcomeRow: {
    flexDirection: 'row',
    gap: 8,
  },
  outcomeCard: {
    flex: 1,
    borderRadius: 12,
    borderWidth: 1,
    paddingVertical: 10,
    paddingHorizontal: 6,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
    minHeight: 62,
  },
  outcomeLabel: {
    fontSize: 12,
    fontWeight: '800',
    textAlign: 'center',
  },
  outcomeHint: {
    fontSize: 10,
    textAlign: 'center',
  },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  switchLabel: {
    flex: 1,
    fontSize: 13,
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
    minHeight: 86,
    textAlignVertical: 'top',
  },
  summaryCard: {
    borderRadius: 14,
    borderWidth: 1,
    padding: 14,
    gap: 10,
  },
  summaryRow: {
    gap: 2,
  },
  summaryLabel: {
    fontSize: 11,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.4,
  },
  summaryValue: {
    fontSize: 14,
    fontWeight: '600',
    lineHeight: 20,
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
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '700',
  },
  loadingBtnInner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
});
