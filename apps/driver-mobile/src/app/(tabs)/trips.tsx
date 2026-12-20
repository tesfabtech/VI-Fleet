import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useColorScheme,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import {
  EmptyState,
  ErrorState,
  LoadingState,
} from '@/components/StateViews';
import { TripSummaryCard } from '@/components/TripSummaryCard';
import { Colors } from '@/constants/colors';
import { fetchDriverTrips } from '@/services/driver-service';
import type { DriverTripListItem, TripStatus } from '@/types/driver';

const PAGE_SIZE = 20;

type FilterOption = {
  key: 'ALL' | TripStatus;
  label: string;
};

const FILTER_OPTIONS: FilterOption[] = [
  { key: 'ALL', label: 'All' },
  { key: 'IN_PROGRESS', label: 'In Progress' },
  { key: 'SCHEDULED', label: 'Scheduled' },
  { key: 'COMPLETED', label: 'Completed' },
  { key: 'CANCELLED', label: 'Cancelled' },
];

export default function DriverTripsScreen() {
  const router = useRouter();
  const colorScheme = useColorScheme();
  const palette = colorScheme === 'dark' ? Colors.dark : Colors.light;

  const [selectedFilter, setSelectedFilter] =
    useState<FilterOption['key']>('ALL');
  const [trips, setTrips] = useState<DriverTripListItem[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const requestIdRef = useRef(0);
  const lastFailedRef = useRef<{
    filter: FilterOption['key'];
    offset: number;
    mode: 'initial' | 'refresh' | 'append';
  } | null>(null);

  const loadTrips = useCallback(
    async (
      filter: FilterOption['key'],
      offset: number,
      mode: 'initial' | 'refresh' | 'append',
    ) => {
      const requestId = ++requestIdRef.current;

      if (mode === 'initial') {
        setLoading(true);
        setTrips([]);
        setTotal(0);
      } else if (mode === 'refresh') {
        setRefreshing(true);
      } else {
        setLoadingMore(true);
      }
      setError(null);
      lastFailedRef.current = null;

      try {
        const result = await fetchDriverTrips({
          status: filter === 'ALL' ? undefined : filter,
          limit: PAGE_SIZE,
          offset,
        });

        // Ignore stale responses if the driver changed filters mid-request.
        if (requestId !== requestIdRef.current) return;

        setTotal(result.total);
        setTrips((prev) => {
          if (mode !== 'append') return result.trips;
          const seen = new Set(prev.map((item) => item.id));
          const merged = [...prev];
          for (const item of result.trips) {
            if (!seen.has(item.id)) {
              merged.push(item);
            }
          }
          return merged;
        });
      } catch (err) {
        if (requestId !== requestIdRef.current) return;
        lastFailedRef.current = { filter, offset, mode };
        setError(
          err instanceof Error
            ? err.message
            : 'Unable to load assigned trips. Please try again.',
        );
      } finally {
        if (requestId === requestIdRef.current) {
          setLoading(false);
          setRefreshing(false);
          setLoadingMore(false);
        }
      }
    },
    [],
  );

  const hasMountedRef = useRef(false);

  useEffect(() => {
    void loadTrips(selectedFilter, 0, 'initial');
  }, [selectedFilter, loadTrips]);

  useFocusEffect(
    useCallback(() => {
      if (!hasMountedRef.current) {
        hasMountedRef.current = true;
        return;
      }
      void loadTrips(selectedFilter, 0, 'refresh');
    }, [selectedFilter, loadTrips]),
  );

  const hasMore = trips.length < total;

  const openTrip = (tripId: string) => {
    router.push({ pathname: '/trips/[tripId]', params: { tripId } });
  };

  return (
    <SafeAreaView
      edges={['top']}
      style={[styles.safeArea, { backgroundColor: palette.background }]}
    >
      <View style={styles.headerBlock}>
        <View style={styles.headerTitleRow}>
          <Text style={[styles.title, { color: palette.text }]}>
            My Trips
          </Text>
          {!loading ? (
            <View
              style={[
                styles.totalBadge,
                { backgroundColor: palette.badgeBackground },
              ]}
            >
              <Text style={[styles.totalText, { color: palette.badgeText }]}>
                {total} {total === 1 ? 'Trip' : 'Trips'}
              </Text>
            </View>
          ) : null}
        </View>

        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.filterRow}
        >
          {FILTER_OPTIONS.map((option) => {
            const active = selectedFilter === option.key;
            return (
              <Pressable
                key={option.key}
                onPress={() => setSelectedFilter(option.key)}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
                style={[
                  styles.filterChip,
                  {
                    backgroundColor: active
                      ? Colors.brand.navy
                      : palette.surface,
                    borderColor: active ? Colors.brand.navy : palette.border,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.filterChipText,
                    { color: active ? '#FFFFFF' : palette.textSecondary },
                  ]}
                >
                  {option.label}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>
      </View>

      {loading ? (
        <LoadingState label="Loading trips..." palette={palette} />
      ) : (
        <FlatList
          data={trips}
          keyExtractor={(item) => item.id}
          contentContainerStyle={styles.listContent}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => {
                void loadTrips(selectedFilter, 0, 'refresh');
              }}
              tintColor={Colors.brand.blue}
              colors={[Colors.brand.blue]}
            />
          }
          ListHeaderComponent={
            error ? (
              <View style={styles.errorWrapper}>
                <ErrorState
                  title="Could Not Load Trips"
                  message={error}
                  onRetry={() => {
                    const failed = lastFailedRef.current;
                    if (failed) {
                      void loadTrips(failed.filter, failed.offset, failed.mode);
                    } else {
                      void loadTrips(selectedFilter, 0, 'initial');
                    }
                  }}
                  palette={palette}
                />
              </View>
            ) : undefined
          }
          ListEmptyComponent={
            !error ? (
              <EmptyState
                title="No Trips Found"
                message={
                  selectedFilter === 'ALL'
                    ? 'You have no assigned trips yet.'
                    : 'No trips match the selected status filter.'
                }
                palette={palette}
              />
            ) : undefined
          }
          renderItem={({ item }) => (
            <TripSummaryCard
              trip={item}
              palette={palette}
              onPress={() => openTrip(item.id)}
            />
          )}
          ItemSeparatorComponent={() => <View style={styles.separator} />}
          ListFooterComponent={
            hasMore ? (
              <Pressable
                onPress={() => {
                  if (!loadingMore) {
                    void loadTrips(selectedFilter, trips.length, 'append');
                  }
                }}
                disabled={loadingMore}
                accessibilityRole="button"
                style={[
                  styles.loadMoreButton,
                  {
                    backgroundColor: palette.surface,
                    borderColor: palette.border,
                    opacity: loadingMore ? 0.7 : 1,
                  },
                ]}
              >
                {loadingMore ? (
                  <ActivityIndicator size="small" color={Colors.brand.blue} />
                ) : (
                  <Text
                    style={[styles.loadMoreText, { color: palette.badgeText }]}
                  >
                    Load More ({trips.length} of {total})
                  </Text>
                )}
              </Pressable>
            ) : undefined
          }
        />
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
  },
  headerBlock: {
    paddingTop: 12,
    paddingBottom: 8,
    gap: 12,
  },
  headerTitleRow: {
    paddingHorizontal: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  title: {
    fontSize: 22,
    fontWeight: '800',
    letterSpacing: -0.3,
  },
  totalBadge: {
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  totalText: {
    fontSize: 12,
    fontWeight: '700',
  },
  filterRow: {
    paddingHorizontal: 16,
    gap: 8,
  },
  filterChip: {
    borderRadius: 999,
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 9,
    minHeight: 38,
    justifyContent: 'center',
  },
  filterChipText: {
    fontSize: 13,
    fontWeight: '600',
  },
  listContent: {
    paddingHorizontal: 16,
    paddingTop: 8,
    paddingBottom: 28,
    flexGrow: 1,
  },
  separator: {
    height: 12,
  },
  errorWrapper: {
    marginBottom: 12,
  },
  loadMoreButton: {
    marginTop: 16,
    borderRadius: 12,
    borderWidth: 1,
    minHeight: 46,
    alignItems: 'center',
    justifyContent: 'center',
  },
  loadMoreText: {
    fontSize: 14,
    fontWeight: '700',
  },
});
