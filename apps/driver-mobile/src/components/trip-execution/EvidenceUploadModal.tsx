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
import { uploadDriverEvidence } from '@/services/trip-execution-service';
import type { EvidenceAssetInput, TripEvidenceType } from '@/types/driver';
import {
  EVIDENCE_TYPES,
  isStaleModalRequest,
  mapApiErrorMessage,
  parseOdometerInput,
  shouldCloseModalOnAuthError,
  shouldResetModalForm,
} from '@/utils/trip-execution';

import { EvidencePhotoPicker } from './EvidencePhotoPicker';
import { ExecutionModalShell } from './ExecutionModalShell';

export function EvidenceUploadModal({
  visible,
  tripId,
  defaultEvidenceType,
  suggestedOdometer,
  palette,
  onClose,
  onSuccess,
}: {
  visible: boolean;
  tripId: string;
  defaultEvidenceType: TripEvidenceType;
  suggestedOdometer?: number | null;
  palette: AppPalette;
  onClose: () => void;
  onSuccess: (message: string) => void;
}) {
  const [evidenceType, setEvidenceType] =
    useState<TripEvidenceType>(defaultEvidenceType);
  const [odometerRaw, setOdometerRaw] = useState('');
  const [photo, setPhoto] = useState<EvidenceAssetInput | null>(null);
  const [pickerResetKey, setPickerResetKey] = useState(0);
  const [fieldError, setFieldError] = useState<string | null>(null);
  const [odometerError, setOdometerError] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);

  const submittingRef = useRef(false);
  const mountedRef = useRef(true);
  const prevVisibleRef = useRef(false);
  const prevTripIdRef = useRef<string | null>(null);
  const activeTripIdRef = useRef(tripId);
  const openSeqRef = useRef(0);
  const latestDefaultTypeRef = useRef(defaultEvidenceType);
  const latestSuggestedOdoRef = useRef(suggestedOdometer);

  activeTripIdRef.current = tripId;
  latestDefaultTypeRef.current = defaultEvidenceType;
  latestSuggestedOdoRef.current = suggestedOdometer;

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
    setEvidenceType(latestDefaultTypeRef.current);
    const defaultOdo = latestSuggestedOdoRef.current;
    setOdometerRaw(defaultOdo != null ? String(defaultOdo) : '');
    setPhoto(null);
    setPickerResetKey((k) => k + 1);
    setFieldError(null);
    setOdometerError(null);
    setSubmitError(null);
    setUploading(false);
    submittingRef.current = false;
  }, [visible, tripId]);

  const handleUpload = async () => {
    if (submittingRef.current) return;

    setFieldError(null);
    setOdometerError(null);
    setSubmitError(null);

    if (!photo) {
      setFieldError('Capture or select a photo before uploading.');
      return;
    }

    const parsedOdo = parseOdometerInput(odometerRaw);
    if (parsedOdo.error) {
      setOdometerError(parsedOdo.error);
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
    setUploading(true);
    try {
      await uploadDriverEvidence(requestTripId, {
        evidenceType,
        file: photo,
        odometerReading: parsedOdo.value,
      });
      if (isStale()) return;
      onSuccess('Photo evidence uploaded securely.');
    } catch (err) {
      if (isStale()) return;
      const mapped = mapApiErrorMessage(err, 'Unable to upload photo evidence.');
      setSubmitError(mapped.message);
      if (shouldCloseModalOnAuthError(err, hasActiveSession())) {
        onClose();
      }
    } finally {
      if (!isStale()) {
        submittingRef.current = false;
        setUploading(false);
      }
    }
  };

  return (
    <ExecutionModalShell
      visible={visible}
      title="Upload Trip Evidence"
      subtitle="Attach a JPEG, PNG, or WebP photo (max 15 MB) to private fleet storage."
      palette={palette}
      onClose={onClose}
      disableClose={uploading}
    >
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
          Evidence Type *
        </Text>
        <View style={styles.typeList}>
          {EVIDENCE_TYPES.map((option) => {
            const selected = evidenceType === option.value;
            return (
              <Pressable
                key={option.value}
                onPress={() => setEvidenceType(option.value)}
                disabled={uploading}
                accessibilityRole="radio"
                accessibilityState={{ selected }}
                style={({ pressed }) => [
                  styles.typeItem,
                  {
                    backgroundColor: selected
                      ? palette.badgeBackground
                      : palette.background,
                    borderColor: selected ? Colors.brand.blue : palette.border,
                    opacity: uploading ? 0.6 : pressed ? 0.85 : 1,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.typeLabel,
                    { color: selected ? palette.badgeText : palette.text },
                  ]}
                >
                  {option.label}
                </Text>
                <Text
                  style={[styles.typeHint, { color: palette.textSecondary }]}
                >
                  {option.hint}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </View>

      <EvidencePhotoPicker
        label="Evidence Photo *"
        value={photo}
        onChange={(next) => {
          setPhoto(next);
          if (fieldError) setFieldError(null);
        }}
        disabled={uploading}
        resetKey={pickerResetKey}
        palette={palette}
      />
      {fieldError ? (
        <Text style={[styles.fieldError, { color: palette.dangerText }]}>
          {fieldError}
        </Text>
      ) : null}

      <View style={styles.field}>
        <Text style={[styles.label, { color: palette.text }]}>
          Odometer Reading (Optional)
        </Text>
        <TextInput
          value={odometerRaw}
          onChangeText={(text) => {
            setOdometerRaw(text);
            if (odometerError) setOdometerError(null);
          }}
          keyboardType="decimal-pad"
          editable={!uploading}
          placeholder="e.g. 45200"
          placeholderTextColor={palette.placeholder}
          style={[
            styles.input,
            {
              color: palette.text,
              backgroundColor: palette.inputBg,
              borderColor: odometerError
                ? palette.dangerBorder
                : palette.inputBorder,
            },
          ]}
        />
        {odometerError ? (
          <Text style={[styles.fieldError, { color: palette.dangerText }]}>
            {odometerError}
          </Text>
        ) : null}
      </View>

      <View style={styles.actionsRow}>
        <Pressable
          onPress={onClose}
          disabled={uploading}
          accessibilityRole="button"
          style={({ pressed }) => [
            styles.secondaryBtn,
            {
              borderColor: palette.border,
              backgroundColor: palette.surface,
              opacity: uploading ? 0.5 : pressed ? 0.8 : 1,
            },
          ]}
        >
          <Text style={[styles.secondaryBtnText, { color: palette.text }]}>
            Cancel
          </Text>
        </Pressable>
        <Pressable
          onPress={() => {
            void handleUpload();
          }}
          disabled={uploading}
          accessibilityRole="button"
          style={({ pressed }) => [
            styles.primaryBtn,
            {
              backgroundColor: palette.primaryBg,
              opacity: uploading ? 0.75 : pressed ? 0.88 : 1,
            },
          ]}
        >
          {uploading ? (
            <View style={styles.loadingBtnInner}>
              <ActivityIndicator size="small" color={palette.primaryText} />
              <Text style={[styles.primaryBtnText, { color: palette.primaryText }]}>
                Uploading Photo...
              </Text>
            </View>
          ) : (
            <Text style={[styles.primaryBtnText, { color: palette.primaryText }]}>
              Upload Evidence
            </Text>
          )}
        </Pressable>
      </View>
    </ExecutionModalShell>
  );
}

const styles = StyleSheet.create({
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
    gap: 6,
  },
  label: {
    fontSize: 13,
    fontWeight: '700',
  },
  typeList: {
    gap: 8,
  },
  typeItem: {
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 10,
    gap: 2,
  },
  typeLabel: {
    fontSize: 13,
    fontWeight: '700',
  },
  typeHint: {
    fontSize: 11,
  },
  input: {
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 16,
    fontWeight: '600',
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
