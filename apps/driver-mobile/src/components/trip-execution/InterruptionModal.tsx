import { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';

import type { AppPalette } from '@/constants/colors';
import { hasActiveSession } from '@/services/api-client';
import { submitDriverInterruption } from '@/services/trip-execution-service';
import type { TripInterruptionCategory } from '@/types/driver';
import {
  INTERRUPTION_CATEGORIES,
  isStaleModalRequest,
  mapApiErrorMessage,
  shouldCloseModalOnAuthError,
  shouldResetModalForm,
  validateInterruptionForm,
} from '@/utils/trip-execution';

import { ExecutionModalShell } from './ExecutionModalShell';

export function InterruptionModal({
  visible,
  tripId,
  palette,
  onClose,
  onSuccess,
}: {
  visible: boolean;
  tripId: string;
  palette: AppPalette;
  onClose: () => void;
  onSuccess: (message: string) => void;
}) {
  const [category, setCategory] = useState<TripInterruptionCategory | ''>('');
  const [description, setDescription] = useState('');
  const [fieldErrors, setFieldErrors] = useState<{
    category?: string;
    description?: string;
  }>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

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
    setCategory('');
    setDescription('');
    setFieldErrors({});
    setSubmitError(null);
    setSubmitting(false);
    submittingRef.current = false;
  }, [visible, tripId]);

  const handleSubmit = async () => {
    if (submittingRef.current) return;

    const validation = validateInterruptionForm({ category, description });
    setFieldErrors(validation.fieldErrors);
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
      await submitDriverInterruption(requestTripId, validation.payload);
      if (isStale()) return;
      onSuccess(
        'Interruption report submitted and sent to the transport office for review.',
      );
    } catch (err) {
      if (isStale()) return;
      const mapped = mapApiErrorMessage(
        err,
        'Unable to submit interruption report.',
      );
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
      title="Report Interruption"
      subtitle="Notify your transport manager about an issue during this active trip."
      palette={palette}
      onClose={onClose}
      disableClose={submitting}
    >
      <View
        style={[
          styles.noticeBox,
          {
            backgroundColor: palette.warningBg,
            borderColor: palette.warningBorder,
          },
        ]}
      >
        <Text style={[styles.noticeText, { color: palette.warningText }]}>
          Submitting this report does not cancel your trip. The trip remains In
          Progress until a transport manager reviews the situation.
        </Text>
      </View>

      {submitError ? (
        <View
          style={[
            styles.errorBox,
            {
              backgroundColor: palette.dangerBg,
              borderColor: palette.dangerBorder,
            },
          ]}
        >
          <Text style={[styles.errorText, { color: palette.dangerText }]}>
            {submitError}
          </Text>
        </View>
      ) : null}

      <View style={styles.field}>
        <Text style={[styles.label, { color: palette.text }]}>
          Interruption Category *
        </Text>
        <View style={styles.categoryList}>
          {INTERRUPTION_CATEGORIES.map((item) => {
            const selected = category === item.value;
            return (
              <Pressable
                key={item.value}
                onPress={() => {
                  setCategory(item.value);
                  if (fieldErrors.category) {
                    setFieldErrors((prev) => ({
                      ...prev,
                      category: undefined,
                    }));
                  }
                }}
                disabled={submitting}
                accessibilityRole="radio"
                accessibilityState={{ selected }}
                style={({ pressed }) => [
                  styles.categoryItem,
                  {
                    backgroundColor: selected
                      ? palette.dangerBg
                      : palette.background,
                    borderColor: selected
                      ? palette.dangerBorder
                      : palette.border,
                    opacity: submitting ? 0.6 : pressed ? 0.85 : 1,
                  },
                ]}
              >
                <View style={styles.categoryTextWrap}>
                  <Text
                    style={[
                      styles.categoryLabel,
                      {
                        color: selected ? palette.dangerText : palette.text,
                      },
                    ]}
                  >
                    {item.label}
                  </Text>
                  <Text
                    style={[
                      styles.categoryHint,
                      { color: palette.textSecondary },
                    ]}
                  >
                    {item.hint}
                  </Text>
                </View>
                <View
                  style={[
                    styles.radioOuter,
                    {
                      borderColor: selected
                        ? palette.dangerText
                        : palette.border,
                    },
                  ]}
                >
                  {selected ? (
                    <View
                      style={[
                        styles.radioInner,
                        { backgroundColor: palette.dangerText },
                      ]}
                    />
                  ) : null}
                </View>
              </Pressable>
            );
          })}
        </View>
        {fieldErrors.category ? (
          <Text style={[styles.fieldError, { color: palette.dangerText }]}>
            {fieldErrors.category}
          </Text>
        ) : null}
      </View>

      <View style={styles.field}>
        <View style={styles.labelRow}>
          <Text style={[styles.label, { color: palette.text }]}>
            Situation Description *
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
          editable={!submitting}
          maxLength={500}
          multiline
          placeholder="Describe your location, what happened, and current safety status..."
          placeholderTextColor={palette.placeholder}
          style={[
            styles.textArea,
            {
              color: palette.text,
              backgroundColor: palette.inputBg,
              borderColor: fieldErrors.description
                ? palette.dangerBorder
                : palette.inputBorder,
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
              backgroundColor: '#B91C1C',
              opacity: submitting ? 0.75 : pressed ? 0.88 : 1,
            },
          ]}
        >
          {submitting ? (
            <View style={styles.loadingBtnInner}>
              <ActivityIndicator size="small" color="#FFFFFF" />
              <Text style={styles.primaryBtnText}>Submitting...</Text>
            </View>
          ) : (
            <Text style={styles.primaryBtnText}>Submit Report</Text>
          )}
        </Pressable>
      </View>
    </ExecutionModalShell>
  );
}

const styles = StyleSheet.create({
  noticeBox: {
    borderRadius: 12,
    borderWidth: 1,
    padding: 12,
  },
  noticeText: {
    fontSize: 12,
    lineHeight: 18,
    fontWeight: '600',
  },
  errorBox: {
    borderRadius: 12,
    borderWidth: 1,
    padding: 12,
  },
  errorText: {
    fontSize: 13,
    lineHeight: 18,
    fontWeight: '600',
  },
  field: {
    gap: 8,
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
  categoryList: {
    gap: 8,
  },
  categoryItem: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  categoryTextWrap: {
    flex: 1,
    gap: 2,
  },
  categoryLabel: {
    fontSize: 13,
    fontWeight: '700',
  },
  categoryHint: {
    fontSize: 11,
    lineHeight: 15,
  },
  radioOuter: {
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  radioInner: {
    width: 10,
    height: 10,
    borderRadius: 5,
  },
  textArea: {
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 14,
    minHeight: 96,
    textAlignVertical: 'top',
  },
  fieldError: {
    fontSize: 12,
    fontWeight: '600',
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
