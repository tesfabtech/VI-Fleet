import { useFocusEffect, useRouter, type Href } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';

import { NotificationPromptCard } from '@/components/notifications/NotificationPromptCard';
import { EmptyState, ErrorState } from '@/components/StateViews';
import { DriverStatusBadge } from '@/components/StatusBadge';
import { TripTrackingStatusCard } from '@/components/tracking/TripTrackingStatusCard';
import { TripSummaryCard } from '@/components/TripSummaryCard';
import { CardSkeletonList } from '@/components/ui/SkeletonBlock';
import { Colors, Radius } from '@/constants/colors';
import { useAuth } from '@/context/AuthContext';
import { useNotifications } from '@/context/NotificationContext';
import { useTheme } from '@/context/ThemeContext';
import { useTripTrackingStatus } from '@/hooks/useTripTrackingStatus';
import { fetchDriverDashboard } from '@/services/driver-service';
import type { DriverDashboardResponse } from '@/types/driver';
import { resolveTripContact } from '@/utils/trip-format';

export default function DriverDashboardScreen() {
  const router = useRouter();
  const { palette } = useTheme();
  const { user, driver: authDriver } = useAuth();
  const notifications = useNotifications();
  const tracking = useTripTrackingStatus();

  const [dashboard, setDashboard] = useState<DriverDashboardResponse | null>(
    null,
  );
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const requestIdRef = useRef(0);

  const loadDashboard = useCallback(async (mode: 'initial' | 'refresh') => {
    const requestId = ++requestIdRef.current;

    if (mode === 'initial') {
      setLoading(true);
    } else {
      setRefreshing(true);
    }
    setError(null);

    try {
      const data = await fetchDriverDashboard();
      if (requestId !== requestIdRef.current) return;
      setDashboard(data);
    } catch (err) {
      if (requestId !== requestIdRef.current) return;
      setError(
        err instanceof Error
          ? err.message
          : 'Unable to load dashboard right now.',
      );
    } finally {
      if (requestId === requestIdRef.current) {
        setLoading(false);
        setRefreshing(false);
      }
    }
  }, []);

  const hasMountedRef = useRef(false);

  useEffect(() => {
    setDashboard(null);
    void loadDashboard('initial');
  }, [authDriver?.id, loadDashboard]);

  useFocusEffect(
    useCallback(() => {
      if (!hasMountedRef.current) {
        hasMountedRef.current = true;
        return;
      }
      void loadDashboard('refresh');
    }, [loadDashboard]),
  );

  const scopedDashboard =
    dashboard && (!authDriver || dashboard.driver.id === authDriver.id)
      ? dashboard
      : null;

  const driver = scopedDashboard?.driver ?? authDriver;
  const driverFirstName =
    driver?.firstName?.trim() || user?.name?.split(' ')[0] || 'Driver';

  const prominentTrip =
    scopedDashboard?.activeTrip ?? scopedDashboard?.nextScheduledTrip ?? null;
  const prominentIsUrgent = prominentTrip
    ? resolveTripContact(
        prominentTrip.transportationRequest.specialRequirements,
        prominentTrip.transportationRequest.requestedBy,
      ).isUrgent
    : false;

  const otherScheduledTrips = scopedDashboard
    ? prominentTrip
      ? scopedDashboard.scheduledTrips.filter((t) => t.id !== prominentTrip.id)
      : scopedDashboard.scheduledTrips
    : [];

  const openTrip = (tripId: string) => {
    router.push({ pathname: '/trips/[tripId]', params: { tripId } });
  };

  return (
    <ScrollView
      style={[styles.screen, { backgroundColor: palette.background }]}
      contentContainerStyle={styles.scrollContent}
      showsVerticalScrollIndicator={false}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={() => {
            void loadDashboard('refresh');
          }}
          tintColor={palette.link}
          colors={[palette.link]}
        />
      }
    >
      {/* Compact greeting & status row */}
      <View
        style={[
          styles.heroCard,
          { backgroundColor: palette.surface, borderColor: palette.border },
        ]}
      >
        <View style={styles.heroTopRow}>
          <View style={styles.heroIdentity}>
            <Text style={[styles.greeting, { color: palette.text }]}>
              Hello, {driverFirstName}
            </Text>
            <View style={styles.heroMetaRow}>
              {driver?.licenseNumber ? (
                <Text style={[styles.licenseMeta, { color: palette.textSecondary }]}>
                  Lic #{driver.licenseNumber}
                </Text>
              ) : null}
              {driver?.status ? (
                <DriverStatusBadge status={driver.status} palette={palette} />
              ) : null}
            </View>
          </View>

          <Pressable
            onPress={() => router.push('/notifications' as Href)}
            accessibilityRole="button"
            accessibilityLabel="Notifications"
            style={({ pressed }) => [
              styles.bellButton,
              {
                backgroundColor: palette.surfaceMuted,
                borderColor: palette.border,
                opacity: pressed ? 0.78 : 1,
              },
            ]}
          >
            <SymbolView
              name={{ ios: 'bell.fill', android: 'notifications', web: 'notifications' }}
              tintColor={palette.text}
              size={20}
            />
            {notifications.unreadCount > 0 ? (
              <View style={styles.bellBadge}>
                <Text style={styles.bellBadgeText}>
                  {notifications.unreadCount > 9
                    ? '9+'
                    : notifications.unreadCount}
                </Text>
              </View>
            ) : null}
          </Pressable>
        </View>

        {scopedDashboard ? (
          <View style={styles.statsRow}>
            <StatTile
              label="Active"
              value={scopedDashboard.counts.inProgress}
              color={Colors.brand.blue}
              palette={palette}
              onPress={() => router.push('/(tabs)/trips')}
            />
            <StatTile
              label="Upcoming"
              value={scopedDashboard.counts.scheduled}
              color={Colors.brand.amber}
              palette={palette}
              onPress={() => router.push('/(tabs)/trips')}
            />
            <StatTile
              label="Done"
              value={scopedDashboard.counts.completed}
              color={palette.successText}
              palette={palette}
              onPress={() => router.push('/(tabs)/history')}
            />
            <StatTile
              label="Total"
              value={scopedDashboard.counts.total}
              color={palette.text}
              palette={palette}
              onPress={() => router.push('/(tabs)/trips')}
            />
          </View>
        ) : null}
      </View>

      {/* Quick shortcuts */}
      <View style={styles.shortcutsRow}>
        <ShortcutButton
          label="Trips"
          iosIcon="map.fill"
          androidIcon="route"
          palette={palette}
          onPress={() => router.push('/(tabs)/trips')}
        />
        <ShortcutButton
          label="History"
          iosIcon="clock.arrow.circlepath"
          androidIcon="history"
          palette={palette}
          onPress={() => router.push('/(tabs)/history')}
        />
        <ShortcutButton
          label="Requests"
          iosIcon="doc.text.fill"
          androidIcon="assignment"
          palette={palette}
          onPress={() => router.push('/(tabs)/requests')}
        />
        <ShortcutButton
          label="Alerts"
          iosIcon="bell.fill"
          androidIcon="notifications"
          badgeCount={notifications.unreadCount}
          palette={palette}
          onPress={() => router.push('/notifications' as Href)}
        />
      </View>

      {loading && !scopedDashboard ? (
        <CardSkeletonList count={2} palette={palette} />
      ) : error && !scopedDashboard ? (
        <ErrorState
          title="Could Not Load Dashboard"
          message={error}
          onRetry={() => {
            void loadDashboard('initial');
          }}
          palette={palette}
        />
      ) : (
        <>
          {error ? (
            <ErrorState
              title="Refresh Failed"
              message={error}
              onRetry={() => {
                void loadDashboard('refresh');
              }}
              retryLabel="Retry"
              palette={palette}
            />
          ) : null}

          {notifications.permission.status !== 'granted' &&
          !notifications.promptDismissed ? (
            <NotificationPromptCard
              permission={notifications.permission}
              palette={palette}
              busy={notifications.isRegistering}
              onEnable={() => {
                void notifications.enableNotifications();
              }}
              onDismiss={notifications.dismissPrompt}
            />
          ) : null}

          {/* Primary Active or Next Scheduled Trip */}
          <View style={styles.section}>
            <Text style={[styles.sectionTitle, { color: palette.textSecondary }]}>
              {scopedDashboard?.activeTrip
                ? 'Active Trip'
                : 'Next Scheduled Trip'}
            </Text>

            {prominentTrip ? (
              <TripSummaryCard
                trip={prominentTrip}
                palette={palette}
                prominent
                isUrgent={prominentIsUrgent}
                onPress={() => openTrip(prominentTrip.id)}
              />
            ) : (
              <EmptyState
                title="All Clear"
                message="No active or upcoming trips assigned right now."
                iosIcon="checkmark.circle"
                androidIcon="check_circle"
                palette={palette}
              />
            )}
          </View>

          {scopedDashboard?.activeTrip ||
          tracking.status.activeTripId ||
          tracking.status.pendingCount > 0 ? (
            <TripTrackingStatusCard
              status={tracking.status}
              palette={palette}
              onPause={tracking.pause}
              onResume={tracking.resume}
              onSyncNow={tracking.syncNow}
              onRequestPermissions={tracking.requestPermissions}
            />
          ) : null}

          {otherScheduledTrips.length > 0 ? (
            <View style={styles.section}>
              <View style={styles.sectionHeaderRow}>
                <Text
                  style={[styles.sectionTitle, { color: palette.textSecondary }]}
                >
                  Upcoming ({otherScheduledTrips.length})
                </Text>
                <Pressable
                  onPress={() => router.push('/(tabs)/trips')}
                  accessibilityRole="button"
                  hitSlop={8}
                >
                  <Text style={[styles.viewAllText, { color: palette.link }]}>
                    View all
                  </Text>
                </Pressable>
              </View>

              <View style={styles.listGap}>
                {otherScheduledTrips.slice(0, 2).map((trip) => (
                  <TripSummaryCard
                    key={trip.id}
                    trip={trip}
                    palette={palette}
                    onPress={() => openTrip(trip.id)}
                  />
                ))}
              </View>
            </View>
          ) : null}

          {scopedDashboard && scopedDashboard.completedTrips.length > 0 ? (
            <View style={styles.section}>
              <View style={styles.sectionHeaderRow}>
                <Text
                  style={[styles.sectionTitle, { color: palette.textSecondary }]}
                >
                  Recent Completed
                </Text>
                <Pressable
                  onPress={() => router.push('/(tabs)/history')}
                  accessibilityRole="button"
                  hitSlop={8}
                >
                  <Text style={[styles.viewAllText, { color: palette.link }]}>
                    History
                  </Text>
                </Pressable>
              </View>

              <View style={styles.listGap}>
                {scopedDashboard.completedTrips.slice(0, 2).map((trip) => (
                  <TripSummaryCard
                    key={trip.id}
                    trip={trip}
                    palette={palette}
                    onPress={() => openTrip(trip.id)}
                  />
                ))}
              </View>
            </View>
          ) : null}
        </>
      )}
    </ScrollView>
  );
}

function StatTile({
  label,
  value,
  color,
  palette,
  onPress,
}: {
  label: string;
  value: number;
  color: string;
  palette: ReturnType<typeof useTheme>['palette'];
  onPress: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      style={({ pressed }) => [
        styles.statTile,
        {
          backgroundColor: palette.surfaceSubtle,
          borderColor: palette.border,
          opacity: pressed ? 0.8 : 1,
        },
      ]}
    >
      <Text style={[styles.statValue, { color }]}>{value}</Text>
      <Text
        style={[styles.statLabel, { color: palette.textMuted }]}
        numberOfLines={1}
      >
        {label}
      </Text>
    </Pressable>
  );
}

function ShortcutButton({
  label,
  iosIcon,
  androidIcon,
  badgeCount = 0,
  palette,
  onPress,
}: {
  label: string;
  iosIcon: string;
  androidIcon: string;
  badgeCount?: number;
  palette: ReturnType<typeof useTheme>['palette'];
  onPress: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      style={({ pressed }) => [
        styles.shortcut,
        {
          backgroundColor: palette.surface,
          borderColor: palette.border,
          opacity: pressed ? 0.82 : 1,
        },
      ]}
    >
      <View
        style={[
          styles.shortcutIconWrap,
          { backgroundColor: palette.badgeBackground },
        ]}
      >
        <SymbolView
          name={{
            ios: iosIcon as never,
            android: androidIcon as never,
            web: androidIcon as never,
          }}
          tintColor={palette.badgeText}
          size={18}
        />
        {badgeCount > 0 ? (
          <View style={styles.shortcutBadge} />
        ) : null}
      </View>
      <Text
        style={[styles.shortcutLabel, { color: palette.text }]}
        numberOfLines={1}
      >
        {label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
  },
  scrollContent: {
    paddingHorizontal: 16,
    paddingTop: 14,
    paddingBottom: 24,
    gap: 16,
  },
  heroCard: {
    borderRadius: Radius.lg,
    borderWidth: 1,
    padding: 16,
    gap: 14,
  },
  heroTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  heroIdentity: {
    flex: 1,
    gap: 4,
  },
  greeting: {
    fontSize: 21,
    fontWeight: '800',
    letterSpacing: -0.3,
  },
  heroMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 8,
  },
  licenseMeta: {
    fontSize: 12,
    fontWeight: '600',
  },
  bellButton: {
    width: 42,
    height: 42,
    borderRadius: Radius.md,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  bellBadge: {
    position: 'absolute',
    top: -4,
    right: -4,
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: Colors.brand.amber,
    paddingHorizontal: 4,
    alignItems: 'center',
    justifyContent: 'center',
  },
  bellBadgeText: {
    color: Colors.brand.navy,
    fontSize: 10,
    fontWeight: '800',
  },
  statsRow: {
    flexDirection: 'row',
    gap: 8,
  },
  statTile: {
    flex: 1,
    borderRadius: Radius.md,
    borderWidth: 1,
    paddingVertical: 9,
    paddingHorizontal: 4,
    alignItems: 'center',
    gap: 2,
  },
  statValue: {
    fontSize: 19,
    fontWeight: '800',
  },
  statLabel: {
    fontSize: 10,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.2,
  },
  shortcutsRow: {
    flexDirection: 'row',
    gap: 8,
  },
  shortcut: {
    flex: 1,
    borderRadius: Radius.md,
    borderWidth: 1,
    paddingVertical: 10,
    paddingHorizontal: 6,
    alignItems: 'center',
    gap: 6,
  },
  shortcutIconWrap: {
    width: 34,
    height: 34,
    borderRadius: Radius.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  shortcutBadge: {
    position: 'absolute',
    top: 4,
    right: 4,
    width: 7,
    height: 7,
    borderRadius: 4,
    backgroundColor: Colors.brand.amber,
  },
  shortcutLabel: {
    fontSize: 11,
    fontWeight: '700',
  },
  section: {
    gap: 10,
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  sectionTitle: {
    fontSize: 11,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.6,
  },
  viewAllText: {
    fontSize: 12,
    fontWeight: '700',
  },
  listGap: {
    gap: 10,
  },
});
