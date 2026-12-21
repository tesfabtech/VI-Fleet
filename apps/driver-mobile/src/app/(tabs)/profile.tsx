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
  useColorScheme,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { DriverStatusBadge } from '@/components/StatusBadge';
import { Colors } from '@/constants/colors';
import { useAuth } from '@/context/AuthContext';
import { useNotifications } from '@/context/NotificationContext';
import { fetchCurrentDriverSession } from '@/services/auth-service';
import type { MobileMeResponse } from '@/types/auth';
import { formatDateTime, formatEnumLabel } from '@/utils/trip-format';

export default function DriverProfileScreen() {
  const colorScheme = useColorScheme();
  const palette = colorScheme === 'dark' ? Colors.dark : Colors.light;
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
    <SafeAreaView
      edges={['top']}
      style={[styles.safeArea, { backgroundColor: palette.background }]}
    >
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              void handleRefresh();
            }}
            tintColor={Colors.brand.blue}
            colors={[Colors.brand.blue]}
          />
        }
      >
        <Text style={[styles.title, { color: palette.text }]}>Profile</Text>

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

        {/* Driver Summary Card */}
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

          <View
            style={[styles.divider, { backgroundColor: palette.border }]}
          />

          <View style={styles.rowsBlock}>
            <InfoRow
              label="License Number"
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

        {/* Active Mobile Session */}
        <View
          style={[
            styles.card,
            { backgroundColor: palette.surface, borderColor: palette.border },
          ]}
        >
          <Text
            style={[styles.sectionTitle, { color: palette.textSecondary }]}
          >
            Active Mobile Session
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
              label="App Version"
              value={displaySession?.appVersion ?? '—'}
              palette={palette}
            />
            <InfoRow
              label="Session Expires"
              value={formatDateTime(displaySession?.expiresAt)}
              palette={palette}
            />
          </View>
        </View>

        {/* Push Notifications Preferences */}
        <View
          style={[
            styles.card,
            { backgroundColor: palette.surface, borderColor: palette.border },
          ]}
        >
          <Text
            style={[styles.sectionTitle, { color: palette.textSecondary }]}
          >
            Push Notifications
          </Text>
          <View style={styles.rowsBlock}>
            <InfoRow
              label="Status"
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
                  borderColor: Colors.brand.blue,
                  opacity: notifications.isRegistering
                    ? 0.65
                    : pressed
                      ? 0.85
                      : 1,
                },
              ]}
            >
              <Text
                style={[styles.notifActionText, { color: palette.badgeText }]}
              >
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

        <Pressable
          onPress={() => {
            void signOut();
          }}
          disabled={isSigningOut}
          accessibilityRole="button"
          style={({ pressed }) => [
            styles.logoutButton,
            {
              backgroundColor: Colors.brand.navy,
              opacity: isSigningOut ? 0.7 : pressed ? 0.88 : 1,
            },
          ]}
        >
          {isSigningOut ? (
            <ActivityIndicator color="#FFFFFF" size="small" />
          ) : (
            <Text style={styles.logoutText}>Sign Out</Text>
          )}
        </Pressable>
      </ScrollView>
    </SafeAreaView>
  );
}

function InfoRow({
  label,
  value,
  palette,
}: {
  label: string;
  value: string;
  palette: typeof Colors.light | typeof Colors.dark;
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
  safeArea: {
    flex: 1,
  },
  scrollContent: {
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 28,
    gap: 16,
  },
  title: {
    fontSize: 22,
    fontWeight: '800',
    letterSpacing: -0.3,
  },
  errorBanner: {
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  errorText: {
    fontSize: 13,
    fontWeight: '500',
  },
  card: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 18,
    gap: 14,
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
    color: '#FFFFFF',
    fontSize: 18,
    fontWeight: '800',
  },
  identityText: {
    flex: 1,
    gap: 2,
  },
  driverName: {
    fontSize: 17,
    fontWeight: '700',
  },
  orgName: {
    fontSize: 13,
  },
  divider: {
    height: 1,
  },
  sectionTitle: {
    fontSize: 12,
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
  logoutButton: {
    borderRadius: 12,
    paddingVertical: 14,
    minHeight: 50,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 4,
  },
  notifActionBtn: {
    minHeight: 40,
    borderRadius: 10,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 14,
  },
  notifActionText: {
    fontSize: 13,
    fontWeight: '700',
  },
  logoutText: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '600',
  },
});
