import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { useEffect, useState } from 'react';
import {
  Linking,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';

import { Colors, type AppPalette } from '@/constants/colors';
import type { EvidenceAssetInput } from '@/types/driver';
import {
  formatFileSize,
  validateEvidenceFile,
} from '@/utils/trip-execution';

export function EvidencePhotoPicker({
  label = 'Photo Evidence (Optional)',
  helperText = 'JPEG, PNG, or WebP • Max 15 MB',
  value,
  onChange,
  disabled = false,
  resetKey = 0,
  palette,
}: {
  label?: string;
  helperText?: string;
  value: EvidenceAssetInput | null;
  onChange: (asset: EvidenceAssetInput | null) => void;
  disabled?: boolean;
  resetKey?: number;
  palette: AppPalette;
}) {
  const [error, setError] = useState<string | null>(null);
  const [permissionDenied, setPermissionDenied] = useState(false);

  useEffect(() => {
    setError(null);
    setPermissionDenied(false);
  }, [resetKey]);

  const handleResult = (result: ImagePicker.ImagePickerResult) => {
    if (result.canceled || !result.assets?.length) {
      return;
    }

    const asset = result.assets[0];
    const check = validateEvidenceFile({
      uri: asset.uri,
      fileName: asset.fileName,
      mimeType: asset.mimeType,
      fileSizeBytes: asset.fileSize ?? null,
    });

    if (!check.valid || !check.normalizedMimeType || !check.normalizedFileName) {
      setError(check.error ?? 'Selected image is not supported.');
      return;
    }

    setError(null);
    setPermissionDenied(false);
    onChange({
      uri: asset.uri,
      fileName: check.normalizedFileName,
      mimeType: check.normalizedMimeType,
      fileSizeBytes: asset.fileSize ?? null,
    });
  };

  const launchCamera = async () => {
    if (disabled) return;
    setError(null);
    setPermissionDenied(false);

    try {
      const permission = await ImagePicker.requestCameraPermissionsAsync();
      if (!permission.granted) {
        setPermissionDenied(true);
        setError(
          'Camera permission is required to capture trip evidence photos. Enable it in your device settings or choose from your gallery.',
        );
        return;
      }

      const result = await ImagePicker.launchCameraAsync({
        mediaTypes: ['images'],
        allowsEditing: false,
        quality: 0.78,
      });
      handleResult(result);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Unable to open the camera on this device.',
      );
    }
  };

  const launchLibrary = async () => {
    if (disabled) return;
    setError(null);
    setPermissionDenied(false);

    try {
      const permission =
        await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!permission.granted) {
        setPermissionDenied(true);
        setError(
          'Photo library permission is required to select an existing evidence photo.',
        );
        return;
      }

      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsEditing: false,
        quality: 0.78,
      });
      handleResult(result);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Unable to open the photo gallery.',
      );
    }
  };

  return (
    <View style={styles.container}>
      <View style={styles.labelRow}>
        <Text style={[styles.label, { color: palette.text }]}>{label}</Text>
        <Text style={[styles.helper, { color: palette.textMuted }]}>
          {helperText}
        </Text>
      </View>

      {error ? (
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
            {error}
          </Text>
          {permissionDenied ? (
            <Pressable
              onPress={() => {
                void Linking.openSettings();
              }}
              accessibilityRole="button"
              style={styles.settingsLink}
            >
              <Text
                style={[styles.settingsLinkText, { color: palette.dangerText }]}
              >
                Open App Settings
              </Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}

      {value ? (
        <View
          style={[
            styles.previewCard,
            {
              backgroundColor: palette.surfaceSubtle,
              borderColor: palette.border,
            },
          ]}
        >
          <Image
            source={{ uri: value.uri }}
            style={styles.previewImage}
            contentFit="cover"
            accessibilityLabel="Selected evidence photo preview"
          />
          <View style={styles.previewMeta}>
            <Text
              style={[styles.fileName, { color: palette.text }]}
              numberOfLines={1}
            >
              {value.fileName}
            </Text>
            <Text style={[styles.fileDetails, { color: palette.textSecondary }]}>
              {value.mimeType.replace('image/', '').toUpperCase()}
              {value.fileSizeBytes != null
                ? ` • ${formatFileSize(value.fileSizeBytes)}`
                : ''}
            </Text>
            <View style={styles.previewActions}>
              <Pressable
                onPress={() => {
                  void launchCamera();
                }}
                disabled={disabled}
                accessibilityRole="button"
                style={({ pressed }) => [
                  styles.smallBtn,
                  {
                    borderColor: palette.border,
                    backgroundColor: palette.surface,
                    opacity: disabled ? 0.5 : pressed ? 0.8 : 1,
                  },
                ]}
              >
                <Text style={[styles.smallBtnText, { color: palette.text }]}>
                  Retake
                </Text>
              </Pressable>
              <Pressable
                onPress={() => {
                  setError(null);
                  onChange(null);
                }}
                disabled={disabled}
                accessibilityRole="button"
                style={({ pressed }) => [
                  styles.smallBtn,
                  {
                    borderColor: palette.dangerBorder,
                    backgroundColor: palette.dangerBg,
                    opacity: disabled ? 0.5 : pressed ? 0.8 : 1,
                  },
                ]}
              >
                <Text
                  style={[styles.smallBtnText, { color: palette.dangerText }]}
                >
                  Remove
                </Text>
              </Pressable>
            </View>
          </View>
        </View>
      ) : (
        <View style={styles.buttonRow}>
          <Pressable
            onPress={() => {
              void launchCamera();
            }}
            disabled={disabled}
            accessibilityRole="button"
            style={({ pressed }) => [
              styles.pickButton,
              {
                borderColor: Colors.brand.blue,
                backgroundColor: palette.badgeBackground,
                opacity: disabled ? 0.5 : pressed ? 0.85 : 1,
              },
            ]}
          >
            <Text style={[styles.pickButtonText, { color: palette.badgeText }]}>
              Take Photo
            </Text>
          </Pressable>
          <Pressable
            onPress={() => {
              void launchLibrary();
            }}
            disabled={disabled}
            accessibilityRole="button"
            style={({ pressed }) => [
              styles.pickButton,
              {
                borderColor: palette.border,
                backgroundColor: palette.background,
                opacity: disabled ? 0.5 : pressed ? 0.85 : 1,
              },
            ]}
          >
            <Text style={[styles.pickButtonText, { color: palette.text }]}>
              Choose Gallery
            </Text>
          </Pressable>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: 8,
  },
  labelRow: {
    gap: 2,
  },
  label: {
    fontSize: 13,
    fontWeight: '700',
  },
  helper: {
    fontSize: 11,
  },
  buttonRow: {
    flexDirection: 'row',
    gap: 10,
  },
  pickButton: {
    flex: 1,
    minHeight: 46,
    borderRadius: 12,
    borderWidth: 1,
    borderStyle: 'dashed',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 12,
  },
  pickButtonText: {
    fontSize: 13,
    fontWeight: '700',
  },
  errorBox: {
    borderRadius: 10,
    borderWidth: 1,
    padding: 10,
    gap: 6,
  },
  errorText: {
    fontSize: 12,
    lineHeight: 17,
    fontWeight: '500',
  },
  settingsLink: {
    alignSelf: 'flex-start',
  },
  settingsLinkText: {
    fontSize: 12,
    fontWeight: '700',
    textDecorationLine: 'underline',
  },
  previewCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderRadius: 12,
    borderWidth: 1,
    padding: 10,
  },
  previewImage: {
    width: 72,
    height: 72,
    borderRadius: 10,
  },
  previewMeta: {
    flex: 1,
    gap: 4,
  },
  fileName: {
    fontSize: 13,
    fontWeight: '700',
  },
  fileDetails: {
    fontSize: 12,
  },
  previewActions: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 4,
  },
  smallBtn: {
    borderRadius: 8,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 6,
    minHeight: 32,
    alignItems: 'center',
    justifyContent: 'center',
  },
  smallBtnText: {
    fontSize: 12,
    fontWeight: '700',
  },
});
