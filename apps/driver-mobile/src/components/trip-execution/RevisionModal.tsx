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
import { submitDriverCompletionRevision } from '@/services/trip-execution-service';
import type {
  TripCompletionDetail,
  TripCompletionOutcome,
} from '@/types/driver';
import {
  COMPLETION_OUTCOMES,
  isStaleModalRequest,
  mapApiErrorMessage,
  shouldCloseModalOnAuthError,
  shouldResetModalForm,
  validateRevisionForm,
} from '@/utils/trip-execution';
import { formatOdometerKm } from '@/utils/trip-format';

import { ExecutionModalShell } from './ExecutionModalShell';

const VALID_OUTCOMES = new Set<string>([
  'SUCCESSFUL',
  'COMPLETED_WITH_ISSUES',
  'NOT_COMPLETED',
]);

export function RevisionModal({
  visible,
  tripId,
  startOdometer,
  completionReport,
  palette,
  onClose,
  onSuccess,
}: {
  visible: boolean;
  tripId: string;
  startOdometer: number | null;
  completionReport: TripCompletionDetail;
  palette: AppPalette;
  onClose: () => void;
  onSuccess: (message: string) => void;
}) {
  const [outcome, setOutcome] = useState<TripCompletionOutcome>('SUCCESSFUL');
  const [odometerRaw, setOdometerRaw] = useState('');
  const [odometerUnavailable, setOdometerUnavailable] = useState(false);
  const [unavailableReason, setUnavailableReason] = useState('');
  const [description, setDescription] = useState('');
  const [fieldErrors, setFieldErrors] = useState<{
    outcome?: string;
    endOdometer?: string;
    odometerUnavailableReason?: string;
    description?: string;
  }>({});
  const [warning, setWarning] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const submittingRef = useRef(false);
  const mountedRef = useRef(true);
  const prevVisibleRef = useRef(false);
  const prevTripIdRef = useRef<string | null>(null);
  const activeTripIdRef = useRef(tripId);
  const openSeqRef = useRef(0);
  const latestReportRef = useRef(completionReport);

  activeTripIdRef.current = tripId;
  latestReportRef.current = completionReport;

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
    const report = latestReportRef.current;
    const initialOutcome = VALID_OUTCOMES.has(report.outcome)
      ? (report.outcome as TripCompletionOutcome)
      : 'SUCCESSFUL';
    setOutcome(initialOutcome);
    setOdometerRaw(
      report.submittedEndOdometer != null
        ? String(report.submittedEndOdometer)
        : '',
    );
    setOdometerUnavailable(
      report.submittedEndOdometer == null &&
        Boolean(report.odometerUnavailableReason),
    );
    setUnavailableReason(report.odometerUnavailableReason ?? '');
    setDescription('');
    setFieldErrors({});
    setWarning(null);
    setSubmitError(null);
    setSubmitting(false);
    submittingRef.current = false;
  }, [visible, tripId]);

  const handleSubmit = async () => {
    if (submittingRef.current) return;

    const validation = validateRevisionForm({
      outcome,
      endOdometerRaw: odometerRaw,
      odometerUnavailable,
      odometerUnavailableReason: unavailableReason,
      description,
      startOdometer,
    });
    setFieldErrors(validation.fieldErrors);
    setWarning(validation.warning);
    setSubmitError(null);

    if (!validation.valid || !validation.payload) {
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
    setSubmitting(true);
    try {
      await submitDriverCompletionRevision(requestTripId, validation.payload);
      if (isStale()) return;
      onSuccess('Revision submitted and returned to pending review.');
    } catch (err) {
      if (isStale()) return;
      const mapped = mapApiErrorMessage(err, 'Unable to submit revision.');
      setSubmitError(mapped.message);
      if (shouldCloseModalOnAuthError(err, hasActiveSession())) {
        onClose();
      }
    } finally {
      if (!isStale()) {
        submittingRef.current = false;
        setSubmitting(false);
      }
    }
  };

  return (
    <ExecutionModalShell
      visible={visible}
      title="Submit Revised Report"
      subtitle="Respond to your transport manager's clarification request."
      palette={palette}
      onClose={onClose}
      disableClose={submitting}
    >
      {completionReport.reviewNotes ? (
        <View
          style={[
            styles.banner,
            {
              backgroundColor: palette.warningBg,
              borderColor: palette.warningBorder,
            },
          ]}
        >
          <Text style={[styles.bannerLabel, { color: palette.warningText }]}>
            Manager Clarification Request
          </Text>
          <Text style={[styles.bannerText, { color: palette.warningText }]}>
            {completionReport.reviewNotes}
          </Text>
        </View>
      ) : null}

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
                  if (fieldErrors.outcome) {
                    setFieldErrors((prev) => ({ ...prev, outcome: undefined }));
                  }
                }}
                disabled={submitting}
                accessibilityRole="radio"
                accessibilityState={{ selected }}
                style={({ pressed }) => [
                  styles.outcomeCard,
                  {
                    backgroundColor: selected
                      ? palette.badgeBackground
                      : palette.background,
                    borderColor: selected ? Colors.brand.blue : palette.border,
                    opacity: submitting ? 0.6 : pressed ? 0.85 : 1,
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
          disabled={submitting}
          onValueChange={(next) => {
            setOdometerUnavailable(next);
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
              if (fieldErrors.endOdometer) {
                setFieldErrors((prev) => ({
                  ...prev,
                  endOdometer: undefined,
                }));
              }
            }}
            keyboardType="decimal-pad"
            editable={!submitting}
            placeholder="Adjusted ending odometer"
            placeholderTextColor={palette.textMuted}
            style={[
              styles.input,
              styles.numberInput,
              {
                color: palette.text,
                backgroundColor: palette.background,
                borderColor: fieldErrors.endOdometer
                  ? palette.dangerBorder
                  : palette.border,
              },
            ]}
          />
          {startOdometer != null ? (
            <Text style={[styles.helper, { color: palette.textMuted }]}>
              Starting odometer: {formatOdometerKm(startOdometer)}
            </Text>
          ) : null}
          {fieldErrors.endOdometer ? (
            <Text style={[styles.fieldError, { color: palette.dangerText }]}>
              {fieldErrors.endOdometer}
            </Text>
          ) : null}
        </View>
      ) : (
        <View style={styles.field}>
          <Text style={[styles.label, { color: palette.dangerText }]}>
            Odometer Unavailable Reason *
          </Text>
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
            editable={!submitting}
            maxLength={300}
            multiline
            placeholder="Explain why the odometer is unavailable (at least 10 characters)..."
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
            <Text style={[styles.fieldError, { color: palette.dangerText }]}>
              {fieldErrors.odometerUnavailableReason}
            </Text>
          ) : null}
        </View>
      )}

      <View style={styles.field}>
        <View style={styles.labelRow}>
          <Text style={[styles.label, { color: palette.text }]}>
            Clarification Explanation *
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
              setFieldErrors((prev) => ({ ...prev, description: undefined }));
            }
          }}
          editable={!submitting}
          maxLength={500}
          multiline
          placeholder="Answer your manager's clarification request and note what changed..."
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
          disabled={submitting}
          accessibilityRole="button"
          style={({ pressed }) => [
            styles.secondaryBtn,
            {
              borderColor: palette.border,
              backgroundColor: palette.surface,
              opacity: submitting ? 0.5 : pressed ? 0.8 : 1,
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
          disabled={submitting}
          accessibilityRole="button"
          style={({ pressed }) => [
            styles.primaryBtn,
            {
              backgroundColor: Colors.brand.amber,
              opacity: submitting ? 0.75 : pressed ? 0.88 : 1,
            },
          ]}
        >
          {submitting ? (
            <View style={styles.loadingBtnInner}>
              <ActivityIndicator size="small" color={Colors.brand.navy} />
              <Text style={styles.primaryBtnText}>Submitting...</Text>
            </View>
          ) : (
            <Text style={styles.primaryBtnText}>Submit Revision</Text>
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
    gap: 4,
  },
  bannerLabel: {
    fontSize: 11,
    fontWeight: '800',
    textTransform: 'uppercase',
    letterSpacing: 0.4,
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
    minHeight: 92,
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
