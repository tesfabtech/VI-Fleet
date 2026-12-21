import { Linking, Pressable, StyleSheet, Text, View } from 'react-native';

import { Colors, type AppPalette } from '@/constants/colors';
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
          backgroundColor: palette.surface,
          borderColor: palette.border,
        },
      ]}
    >
      <View style={styles.textBlock}>
        <Text style={[styles.title, { color: palette.text }]}>
          Enable Trip Notifications
        </Text>
        <Text style={[styles.body, { color: palette.textSecondary }]}>
          Stay informed about new trip assignments, manager messages, trip
          updates, and important operational notifications, even when VI-Fleet
          is closed.
        </Text>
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
              backgroundColor: Colors.brand.navy,
              opacity: busy ? 0.65 : pressed ? 0.88 : 1,
            },
          ]}
        >
          <Text style={styles.primaryBtnText}>
            {isDeniedLocked
              ? 'Open Settings'
              : busy
                ? 'Enabling...'
                : 'Enable Notifications'}
          </Text>
        </Pressable>

        <Pressable
          onPress={onDismiss}
          accessibilityRole="button"
          style={({ pressed }) => [
            styles.secondaryBtn,
            {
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
    borderRadius: 16,
    borderWidth: 1,
    padding: 16,
    gap: 12,
  },
  textBlock: {
    gap: 4,
  },
  title: {
    fontSize: 15,
    fontWeight: '700',
  },
  body: {
    fontSize: 13,
    lineHeight: 19,
  },
  actionsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  primaryBtn: {
    minHeight: 40,
    borderRadius: 10,
    paddingHorizontal: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryBtnText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '700',
  },
  secondaryBtn: {
    minHeight: 40,
    borderRadius: 10,
    borderWidth: 1,
    paddingHorizontal: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  secondaryBtnText: {
    fontSize: 13,
    fontWeight: '600',
  },
});
