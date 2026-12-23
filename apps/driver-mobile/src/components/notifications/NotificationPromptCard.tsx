import { SymbolView } from 'expo-symbols';
import { Linking, Pressable, StyleSheet, Text, View } from 'react-native';

import { Radius, type AppPalette } from '@/constants/colors';
import type { NotificationPermissionSnapshot } from '@/types/notifications';

export function NotificationPromptCard({
  permission,
  palette,
  onEnable,
  onDismiss,
  busy = false,
}: {
  permission: NotificationPermissionSnapshot;
  palette: AppPalette;
  onEnable: () => void;
  onDismiss: () => void;
  busy?: boolean;
}) {
  const isDeniedLocked = permission.status === 'denied' && !permission.canAskAgain;

  return (
    <View
      style={[
        styles.card,
        {
          backgroundColor: palette.infoBg,
          borderColor: palette.infoBorder,
        },
      ]}
    >
      <View style={styles.topRow}>
        <View style={[styles.iconWrap, { backgroundColor: palette.surface }]}>
          <SymbolView
            name={{ ios: 'bell.badge.fill', android: 'notifications_active', web: 'notifications_active' }}
            tintColor={palette.infoText}
            size={18}
          />
        </View>
        <View style={styles.textBlock}>
          <Text style={[styles.title, { color: palette.infoText }]}>
            Turn on trip alerts
          </Text>
          <Text style={[styles.body, { color: palette.textSecondary }]}>
            Get instant assignments and updates even when VI-Fleet is closed.
          </Text>
        </View>
      </View>

      <View style={styles.actionsRow}>
        <Pressable
          onPress={() => {
            if (isDeniedLocked) {
              void Linking.openSettings();
            } else {
              onEnable();
            }
          }}
          disabled={busy}
          accessibilityRole="button"
          style={({ pressed }) => [
            styles.primaryBtn,
            {
              backgroundColor: palette.primaryBg,
              opacity: busy ? 0.65 : pressed ? 0.88 : 1,
            },
          ]}
        >
          <Text style={[styles.primaryBtnText, { color: palette.primaryText }]}>
            {isDeniedLocked
              ? 'Open Settings'
              : busy
                ? 'Enabling...'
                : 'Enable'}
          </Text>
        </Pressable>

        <Pressable
          onPress={onDismiss}
          accessibilityRole="button"
          style={({ pressed }) => [
            styles.secondaryBtn,
            {
              backgroundColor: palette.surface,
              borderColor: palette.border,
              opacity: pressed ? 0.75 : 1,
            },
          ]}
        >
          <Text
            style={[styles.secondaryBtnText, { color: palette.textSecondary }]}
          >
            Not Now
          </Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: Radius.lg,
    borderWidth: 1,
    padding: 14,
    gap: 12,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  iconWrap: {
    width: 36,
    height: 36,
    borderRadius: Radius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  textBlock: {
    flex: 1,
    gap: 2,
  },
  title: {
    fontSize: 14,
    fontWeight: '700',
  },
  body: {
    fontSize: 12,
    lineHeight: 17,
  },
  actionsRow: {
    flexDirection: 'row',
    gap: 8,
  },
  primaryBtn: {
    minHeight: 36,
    borderRadius: Radius.sm,
    paddingHorizontal: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryBtnText: {
    fontSize: 12,
    fontWeight: '700',
  },
  secondaryBtn: {
    minHeight: 36,
    borderRadius: Radius.sm,
    borderWidth: 1,
    paddingHorizontal: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  secondaryBtnText: {
    fontSize: 12,
    fontWeight: '600',
  },
});
