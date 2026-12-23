import { SymbolView } from 'expo-symbols';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';

import { Radius, type AppPalette } from '@/constants/colors';

export function LoadingState({
  label = 'Loading...',
  palette,
}: {
  label?: string;
  palette: AppPalette;
}) {
  return (
    <View style={styles.centerBlock}>
      <ActivityIndicator size="large" color={palette.link} />
      <Text style={[styles.mutedText, { color: palette.textSecondary }]}>
        {label}
      </Text>
    </View>
  );
}

export function ErrorState({
  title = 'Something went wrong',
  message,
  onRetry,
  retryLabel = 'Try Again',
  palette,
}: {
  title?: string;
  message: string;
  onRetry?: () => void;
  retryLabel?: string;
  palette: AppPalette;
}) {
  return (
    <View
      style={[
        styles.card,
        {
          backgroundColor: palette.surface,
          borderColor: palette.dangerBorder,
        },
      ]}
    >
      <View style={[styles.iconCircle, { backgroundColor: palette.dangerBg }]}>
        <SymbolView
          name={{
            ios: 'exclamationmark.triangle.fill',
            android: 'error_outline',
            web: 'error_outline',
          }}
          tintColor={palette.dangerText}
          size={22}
        />
      </View>
      <Text style={[styles.title, { color: palette.text }]}>{title}</Text>
      <Text style={[styles.message, { color: palette.textSecondary }]}>
        {message}
      </Text>
      {onRetry ? (
        <Pressable
          onPress={onRetry}
          accessibilityRole="button"
          style={({ pressed }) => [
            styles.retryButton,
            {
              backgroundColor: palette.primaryBg,
              opacity: pressed ? 0.88 : 1,
            },
          ]}
        >
          <Text style={[styles.retryText, { color: palette.primaryText }]}>
            {retryLabel}
          </Text>
        </Pressable>
      ) : null}
    </View>
  );
}

export function EmptyState({
  title,
  message,
  iosIcon = 'tray',
  androidIcon = 'inbox',
  actionLabel,
  onAction,
  palette,
}: {
  title: string;
  message: string;
  iosIcon?: string;
  androidIcon?: string;
  actionLabel?: string;
  onAction?: () => void;
  palette: AppPalette;
}) {
  return (
    <View
      style={[
        styles.emptyCard,
        {
          backgroundColor: palette.surface,
          borderColor: palette.border,
        },
      ]}
    >
      <View style={[styles.iconCircle, { backgroundColor: palette.surfaceMuted }]}>
        <SymbolView
          name={{
            ios: iosIcon as never,
            android: androidIcon as never,
            web: androidIcon as never,
          }}
          tintColor={palette.textMuted}
          size={22}
        />
      </View>
      <Text style={[styles.title, { color: palette.text }]}>{title}</Text>
      <Text style={[styles.message, { color: palette.textSecondary }]}>
        {message}
      </Text>
      {actionLabel && onAction ? (
        <Pressable
          onPress={onAction}
          accessibilityRole="button"
          style={({ pressed }) => [
            styles.actionButton,
            {
              backgroundColor: palette.badgeBackground,
              borderColor: palette.border,
              opacity: pressed ? 0.82 : 1,
            },
          ]}
        >
          <Text style={[styles.actionText, { color: palette.badgeText }]}>
            {actionLabel}
          </Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  centerBlock: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 48,
    paddingHorizontal: 24,
    gap: 12,
  },
  mutedText: {
    fontSize: 14,
    fontWeight: '500',
  },
  iconCircle: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 2,
  },
  card: {
    borderRadius: Radius.lg,
    borderWidth: 1,
    padding: 18,
    alignItems: 'center',
    gap: 8,
  },
  emptyCard: {
    borderRadius: Radius.lg,
    borderWidth: 1,
    paddingVertical: 26,
    paddingHorizontal: 20,
    alignItems: 'center',
    gap: 6,
  },
  title: {
    fontSize: 15,
    fontWeight: '700',
    textAlign: 'center',
  },
  message: {
    fontSize: 13,
    lineHeight: 19,
    textAlign: 'center',
    maxWidth: 320,
  },
  retryButton: {
    marginTop: 6,
    borderRadius: Radius.md,
    paddingHorizontal: 20,
    paddingVertical: 11,
    minHeight: 42,
    alignItems: 'center',
    justifyContent: 'center',
  },
  retryText: {
    fontSize: 13,
    fontWeight: '700',
  },
  actionButton: {
    marginTop: 8,
    borderRadius: Radius.md,
    borderWidth: 1,
    paddingHorizontal: 16,
    paddingVertical: 9,
    minHeight: 38,
    alignItems: 'center',
    justifyContent: 'center',
  },
  actionText: {
    fontSize: 13,
    fontWeight: '700',
  },
});
