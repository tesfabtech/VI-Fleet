import { useFocusEffect, useRouter, type Href } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useColorScheme,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { NotificationPromptCard } from '@/components/notifications/NotificationPromptCard';
import {
  EmptyState,
  ErrorState,
  LoadingState,
} from '@/components/StateViews';
import { DriverStatusBadge } from '@/components/StatusBadge';
import { TripTrackingStatusCard } from '@/components/tracking/TripTrackingStatusCard';
import { TripSummaryCard } from '@/components/TripSummaryCard';
import { Colors } from '@/constants/colors';
import { useAuth } from '@/context/AuthContext';
import { useNotifications } from '@/context/NotificationContext';
import { useTripTrackingStatus } from '@/hooks/useTripTrackingStatus';
import { fetchDriverDashboard } from '@/services/driver-service';
import type { DriverDashboardResponse } from '@/types/driver';
import { resolveTripContact } from '@/utils/trip-format';

export default function DriverDashboardScreen() {
  const router = useRouter();
  const colorScheme = useColorScheme();
  const palette = colorScheme === 'dark' ? Colors.dark : Colors.light;
  const { user, organization, driver: authDriver } = useAuth();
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
          : 'Unable to load dashboard information. Please try again.',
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
  const driverFullName = driver
    ? `${driver.firstName} ${driver.lastName}`.trim()
    : (user?.name ?? 'Driver');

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
              void loadDashboard('refresh');
            }}
            tintColor={Colors.brand.blue}
            colors={[Colors.brand.blue]}
          />
        }
      >
        {/* Driver Header Summary */}
        <View
          style={[
            styles.headerCard,
            { backgroundColor: palette.surface, borderColor: palette.border },
          ]}
        >
          <View style={styles.headerBadges}>
            {driver?.licenseNumber ? (
              <View
                style={[
                  styles.licensePill,
                  { backgroundColor: palette.badgeBackground },
                ]}
              >
                <Text
                  style={[styles.licenseText, { color: palette.badgeText }]}
                >
                  License #{driver.licenseNumber}
                </Text>
              </View>
            ) : null}
            {driver?.status ? (
              <DriverStatusBadge status={driver.status} palette={palette} />
            ) : null}
            <Pressable
              onPress={() => router.push('/notifications' as Href)}
              accessibilityRole="button"
              accessibilityLabel="Notifications"
              style={({ pressed }) => [
                styles.notifButton,
                {
                  backgroundColor: palette.badgeBackground,
                  opacity: pressed ? 0.75 : 1,
                },
              ]}
            >
              <Text style={[styles.notifButtonText, { color: palette.badgeText }]}>
                {notifications.unreadCount > 0
                  ? `Alerts (${notifications.unreadCount})`
                  : 'Alerts'}
              </Text>
            </Pressable>
          </View>

          <Text style={[styles.greeting, { color: palette.text }]}>
            {driverFullName}
          </Text>
          <Text style={[styles.orgText, { color: palette.textSecondary }]}>
            {organization?.name ?? 'VI-Fleet Organization'}
          </Text>

          {/* Backend-provided operational counts */}
          {scopedDashboard ? (
            <View style={styles.countsRow}>
              <CountTile
                label="Active"
                value={scopedDashboard.counts.inProgress}
                accentColor={Colors.brand.blue}
                palette={palette}
              />
              <CountTile
                label="Upcoming"
                value={scopedDashboard.counts.scheduled}
                accentColor={Colors.brand.amber}
                palette={palette}
              />
              <CountTile
                label="Completed"
                value={scopedDashboard.counts.completed}
                accentColor={palette.successText}
                palette={palette}
              />
              <CountTile
                label="Total"
                value={scopedDashboard.counts.total}
                accentColor={palette.text}
                palette={palette}
              />
            </View>
          ) : null}
        </View>

        {loading && !scopedDashboard ? (
          <LoadingState label="Loading driver dashboard..." palette={palette} />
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
                retryLabel="Retry Refresh"
                palette={palette}
              />
            ) : null}

            {/* Optional notification opt-in prompt (only shown after auth) */}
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

            {/* Active or Next Scheduled Trip */}
            <View style={styles.section}>
              <Text
                style={[styles.sectionTitle, { color: palette.textSecondary }]}
              >
                {scopedDashboard?.activeTrip
                  ? 'Current Active Trip'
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
                  title="No Active or Upcoming Trips"
                  message="When your transport manager assigns a trip to you, it will appear here."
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

            {/* Other Upcoming Trips */}
            {otherScheduledTrips.length > 0 ? (
              <View style={styles.section}>
                <View style={styles.sectionHeaderRow}>
                  <Text
                    style={[
                      styles.sectionTitle,
                      { color: palette.textSecondary },
                    ]}
                  >
                    Upcoming Trips ({otherScheduledTrips.length})
                  </Text>
                  <Pressable
                    onPress={() => router.push('/(tabs)/trips')}
                    accessibilityRole="button"
                    hitSlop={8}
                  >
                    <Text
                      style={[styles.viewAllText, { color: palette.badgeText }]}
                    >
                      View All
                    </Text>
                  </Pressable>
                </View>

                <View style={styles.listGap}>
                  {otherScheduledTrips.slice(0, 3).map((trip) => (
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

            {/* Recent Completed Trips */}
            {scopedDashboard && scopedDashboard.completedTrips.length > 0 ? (
              <View style={styles.section}>
                <View style={styles.sectionHeaderRow}>
                  <Text
                    style={[
                      styles.sectionTitle,
                      { color: palette.textSecondary },
                    ]}
                  >
                    Recent Completed
                  </Text>
                  <Pressable
                    onPress={() => router.push('/(tabs)/trips')}
                    accessibilityRole="button"
                    hitSlop={8}
                  >
                    <Text
                      style={[styles.viewAllText, { color: palette.badgeText }]}
                    >
                      View All
                    </Text>
                  </Pressable>
                </View>

                <View style={styles.listGap}>
                  {scopedDashboard.completedTrips.slice(0, 3).map((trip) => (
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
    </SafeAreaView>
  );
}

function CountTile({
  label,
  value,
  accentColor,
  palette,
}: {
  label: string;
  value: number;
  accentColor: string;
  palette: typeof Colors.light | typeof Colors.dark;
}) {
  return (
    <View
      style={[
        styles.countTile,
        { backgroundColor: palette.background, borderColor: palette.border },
      ]}
    >
      <Text style={[styles.countValue, { color: accentColor }]}>{value}</Text>
      <Text
        style={[styles.countLabel, { color: palette.textMuted }]}
        numberOfLines={1}
        adjustsFontSizeToFit
        minimumFontScale={0.75}
      >
        {label}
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
    gap: 20,
  },
  headerCard: {
    borderRadius: 18,
    borderWidth: 1,
    padding: 18,
    gap: 6,
  },
  headerBadges: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 8,
    marginBottom: 4,
  },
  licensePill: {
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  licenseText: {
    fontSize: 11,
    fontWeight: '700',
  },
  notifButton: {
    marginLeft: 'auto',
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  notifButtonText: {
    fontSize: 11,
    fontWeight: '700',
  },
  greeting: {
    fontSize: 22,
    fontWeight: '800',
    letterSpacing: -0.3,
  },
  orgText: {
    fontSize: 14,
    fontWeight: '500',
  },
  countsRow: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 14,
  },
  countTile: {
    flex: 1,
    borderRadius: 12,
    borderWidth: 1,
    paddingVertical: 10,
    paddingHorizontal: 4,
    alignItems: 'center',
    gap: 2,
  },
  countValue: {
    fontSize: 20,
    fontWeight: '800',
  },
  countLabel: {
    fontSize: 10,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.2,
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
    fontSize: 12,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.6,
  },
  viewAllText: {
    fontSize: 13,
    fontWeight: '700',
  },
  listGap: {
    gap: 12,
  },
});
