import { SymbolView } from 'expo-symbols';
import { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Linking,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';

import { DriverStatusBadge } from '@/components/StatusBadge';
import { SegmentedControl } from '@/components/ui/SegmentedControl';
import { Colors, Radius, type ThemePreference } from '@/constants/colors';
import { useAuth } from '@/context/AuthContext';
import { useNotifications } from '@/context/NotificationContext';
import { useTheme } from '@/context/ThemeContext';
import { fetchCurrentDriverSession } from '@/services/auth-service';
import type { MobileMeResponse } from '@/types/auth';
import { formatDateTime, formatEnumLabel } from '@/utils/trip-format';

const THEME_OPTIONS: readonly { key: ThemePreference; label: string }[] = [
  { key: 'light', label: 'Light' },
  { key: 'dark', label: 'Dark' },
  { key: 'system', label: 'System' },
];

export default function DriverProfileScreen() {
  const { palette, preference, setPreference } = useTheme();
  const { user, organization, driver, session, signOut, isSigningOut } =
    useAuth();
  const notifications = useNotifications();

  const [freshProfile, setFreshProfile] = useState<MobileMeResponse | null>(
    null,
  );
  const [refreshing, setRefreshing] = useState(false);
  const [refreshError, setRefreshError] = useState<string | null>(null);

  useEffect(() => {
    setFreshProfile(null);
    setRefreshError(null);
  }, [user?.id, session?.id]);

  const handleRefresh = useCallback(async () => {
    const activeUserId = user?.id;
    const activeSessionId = session?.id;
    setRefreshing(true);
    setRefreshError(null);
    try {
      const data = await fetchCurrentDriverSession();
      if (
        activeUserId &&
        activeSessionId &&
        data.user.id === activeUserId &&
        data.session.id === activeSessionId
      ) {
        setFreshProfile(data);
      }
    } catch (err) {
      setRefreshError(
        err instanceof Error
          ? err.message
          : 'Unable to refresh profile information.',
      );
    } finally {
      setRefreshing(false);
    }
  }, [user?.id, session?.id]);

  const validFreshProfile =
    freshProfile &&
    freshProfile.user.id === user?.id &&
    freshProfile.session.id === session?.id
      ? freshProfile
      : null;

  const displayUser = validFreshProfile?.user ?? user;
  const displayOrg = validFreshProfile?.organization ?? organization;
  const displayDriver = validFreshProfile?.driver ?? driver;
  const displaySession = validFreshProfile?.session ?? session;

  const initials = displayDriver
    ? `${displayDriver.firstName[0] ?? ''}${displayDriver.lastName[0] ?? ''}`.toUpperCase()
    : (displayUser?.name?.[0] ?? 'D').toUpperCase();

  return (
    <ScrollView
      style={[styles.screen, { backgroundColor: palette.background }]}
      contentContainerStyle={styles.scrollContent}
      showsVerticalScrollIndicator={false}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={() => {
            void handleRefresh();
          }}
          tintColor={palette.link}
          colors={[palette.link]}
        />
      }
    >
      {refreshError ? (
        <View
          style={[
            styles.errorBanner,
            {
              backgroundColor: palette.dangerBg,
              borderColor: palette.dangerBorder,
            },
          ]}
        >
          <Text style={[styles.errorText, { color: palette.dangerText }]}>
            {refreshError}
          </Text>
        </View>
      ) : null}

      {/* Identity Card */}
      <View
        style={[
          styles.card,
          { backgroundColor: palette.surface, borderColor: palette.border },
        ]}
      >
        <View style={styles.identityRow}>
          <View style={styles.avatar}>
            <Text style={styles.avatarText}>{initials}</Text>
          </View>
          <View style={styles.identityText}>
            <Text
              style={[styles.driverName, { color: palette.text }]}
              numberOfLines={1}
            >
              {displayDriver
                ? `${displayDriver.firstName} ${displayDriver.lastName}`.trim()
                : (displayUser?.name ?? 'Driver')}
            </Text>
            <Text
              style={[styles.orgName, { color: palette.textSecondary }]}
              numberOfLines={1}
            >
              {displayOrg?.name ?? '—'}
            </Text>
          </View>
          {displayDriver?.status ? (
            <DriverStatusBadge
              status={displayDriver.status}
              palette={palette}
            />
          ) : null}
        </View>

        <View style={[styles.divider, { backgroundColor: palette.border }]} />

        <View style={styles.rowsBlock}>
          <InfoRow
            label="License"
            value={displayDriver?.licenseNumber ?? '—'}
            palette={palette}
          />
          <InfoRow
            label="Phone"
            value={displayDriver?.phone ?? 'Not recorded'}
            palette={palette}
          />
          <InfoRow
            label="Email"
            value={displayUser?.email ?? '—'}
            palette={palette}
          />
          <InfoRow
            label="Role"
            value={formatEnumLabel(displayUser?.role)}
            palette={palette}
          />
        </View>
      </View>

      {/* Appearance / Theme */}
      <View
        style={[
          styles.card,
          { backgroundColor: palette.surface, borderColor: palette.border },
        ]}
      >
        <Text style={[styles.sectionTitle, { color: palette.textSecondary }]}>
          Appearance
        </Text>
        <SegmentedControl
          options={THEME_OPTIONS}
          value={preference}
          onChange={setPreference}
          palette={palette}
        />
      </View>

      {/* Notifications */}
      <View
        style={[
          styles.card,
          { backgroundColor: palette.surface, borderColor: palette.border },
        ]}
      >
        <Text style={[styles.sectionTitle, { color: palette.textSecondary }]}>
          Notifications
        </Text>
        <View style={styles.rowsBlock}>
          <InfoRow
            label="Push Status"
            value={
              notifications.permission.status === 'granted'
                ? 'Enabled'
                : notifications.permission.status === 'denied'
                  ? 'Disabled in Settings'
                  : notifications.permission.status === 'unavailable'
                    ? 'Unavailable'
                    : 'Not Enabled'
            }
            palette={palette}
          />
          <InfoRow
            label="Unread Alerts"
            value={String(notifications.unreadCount)}
            palette={palette}
          />
        </View>
        {notifications.permission.status !== 'granted' ? (
          <Pressable
            onPress={() => {
              if (
                notifications.permission.status === 'denied' &&
                !notifications.permission.canAskAgain
              ) {
                void Linking.openSettings();
              } else {
                void notifications.enableNotifications();
              }
            }}
            disabled={notifications.isRegistering}
            accessibilityRole="button"
            style={({ pressed }) => [
              styles.notifActionBtn,
              {
                backgroundColor: palette.badgeBackground,
                borderColor: palette.border,
                opacity: notifications.isRegistering
                  ? 0.65
                  : pressed
                    ? 0.85
                    : 1,
              },
            ]}
          >
            <Text style={[styles.notifActionText, { color: palette.badgeText }]}>
              {notifications.permission.status === 'denied' &&
              !notifications.permission.canAskAgain
                ? 'Open Notification Settings'
                : notifications.isRegistering
                  ? 'Enabling...'
                  : 'Enable Notifications'}
            </Text>
          </Pressable>
        ) : null}
      </View>

      {/* Session Info */}
      <View
        style={[
          styles.card,
          { backgroundColor: palette.surface, borderColor: palette.border },
        ]}
      >
        <Text style={[styles.sectionTitle, { color: palette.textSecondary }]}>
          Active Session
        </Text>
        <View style={styles.rowsBlock}>
          <InfoRow
            label="Device"
            value={displaySession?.deviceName ?? 'Mobile Device'}
            palette={palette}
          />
          <InfoRow
            label="Platform"
            value={formatEnumLabel(displaySession?.platform)}
            palette={palette}
          />
          <InfoRow
            label="Version"
            value={displaySession?.appVersion ?? '—'}
            palette={palette}
          />
          <InfoRow
            label="Expires"
            value={formatDateTime(displaySession?.expiresAt)}
            palette={palette}
          />
        </View>
      </View>

      {/* Sign Out */}
      <Pressable
        onPress={() => {
          void signOut();
        }}
        disabled={isSigningOut}
        accessibilityRole="button"
        style={({ pressed }) => [
          styles.logoutButton,
          {
            backgroundColor: palette.dangerBg,
            borderColor: palette.dangerBorder,
            opacity: isSigningOut ? 0.65 : pressed ? 0.85 : 1,
          },
        ]}
      >
        {isSigningOut ? (
          <ActivityIndicator color={palette.dangerText} size="small" />
        ) : (
          <View style={styles.logoutInner}>
            <SymbolView
              name={{
                ios: 'rectangle.portrait.and.arrow.right',
                android: 'logout',
                web: 'logout',
              }}
              tintColor={palette.dangerText}
              size={18}
            />
            <Text style={[styles.logoutText, { color: palette.dangerText }]}>
              Sign Out
            </Text>
          </View>
        )}
      </Pressable>
    </ScrollView>
  );
}

function InfoRow({
  label,
  value,
  palette,
}: {
  label: string;
  value: string;
  palette: ReturnType<typeof useTheme>['palette'];
}) {
  return (
    <View style={styles.infoRow}>
      <Text style={[styles.infoLabel, { color: palette.textSecondary }]}>
        {label}
      </Text>
      <Text
        style={[styles.infoValue, { color: palette.text }]}
        numberOfLines={1}
      >
        {value}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
  },
  scrollContent: {
    paddingHorizontal: 16,
    paddingTop: 14,
    paddingBottom: 28,
    gap: 14,
  },
  errorBanner: {
    borderRadius: Radius.md,
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  errorText: {
    fontSize: 13,
    fontWeight: '500',
  },
  card: {
    borderRadius: Radius.lg,
    borderWidth: 1,
    padding: 16,
    gap: 12,
  },
  identityRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  avatar: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: Colors.brand.navy,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: {
    color: Colors.brand.white,
    fontSize: 18,
    fontWeight: '800',
  },
  identityText: {
    flex: 1,
    gap: 2,
  },
  driverName: {
    fontSize: 17,
    fontWeight: '800',
  },
  orgName: {
    fontSize: 13,
    fontWeight: '500',
  },
  divider: {
    height: 1,
  },
  sectionTitle: {
    fontSize: 11,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.6,
  },
  rowsBlock: {
    gap: 10,
  },
  infoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  infoLabel: {
    fontSize: 13,
    fontWeight: '500',
  },
  infoValue: {
    fontSize: 13,
    fontWeight: '600',
    flexShrink: 1,
    textAlign: 'right',
  },
  notifActionBtn: {
    minHeight: 40,
    borderRadius: Radius.md,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 14,
  },
  notifActionText: {
    fontSize: 13,
    fontWeight: '700',
  },
  logoutButton: {
    borderRadius: Radius.md,
    borderWidth: 1,
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 4,
  },
  logoutInner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  logoutText: {
    fontSize: 15,
    fontWeight: '700',
  },
});
