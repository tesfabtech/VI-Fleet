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
} from 'react-native';

import { EmptyState, ErrorState } from '@/components/StateViews';
import { TripSummaryCard } from '@/components/TripSummaryCard';
import { CardSkeletonList } from '@/components/ui/SkeletonBlock';
import { Radius } from '@/constants/colors';
import { useTheme } from '@/context/ThemeContext';
import { fetchDriverTrips } from '@/services/driver-service';
import type { DriverTripListItem, TripStatus } from '@/types/driver';

const PAGE_SIZE = 20;

type FilterOption = {
  key: 'ALL' | TripStatus;
  label: string;
};

const FILTER_OPTIONS: FilterOption[] = [
  { key: 'ALL', label: 'All' },
  { key: 'IN_PROGRESS', label: 'Active' },
  { key: 'SCHEDULED', label: 'Scheduled' },
  { key: 'COMPLETED', label: 'Completed' },
  { key: 'CANCELLED', label: 'Cancelled' },
];

export default function DriverTripsScreen() {
  const router = useRouter();
  const { palette } = useTheme();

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
            : 'Unable to load assigned trips.',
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
    <View style={[styles.screen, { backgroundColor: palette.background }]}>
      <View style={styles.headerBlock}>
        <View style={styles.headerTitleRow}>
          <Text style={[styles.title, { color: palette.text }]}>Trips</Text>
          {!loading ? (
            <View
              style={[
                styles.totalBadge,
                { backgroundColor: palette.badgeBackground },
              ]}
            >
              <Text style={[styles.totalText, { color: palette.badgeText }]}>
                {total}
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
                      ? palette.primaryBg
                      : palette.surface,
                    borderColor: active ? palette.primaryBg : palette.border,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.filterChipText,
                    {
                      color: active
                        ? palette.primaryText
                        : palette.textSecondary,
                    },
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
        <View style={styles.skeletonWrap}>
          <CardSkeletonList count={3} palette={palette} />
        </View>
      ) : (
        <FlatList
          data={trips}
          keyExtractor={(item) => item.id}
          contentContainerStyle={styles.listContent}
          showsVerticalScrollIndicator={false}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => {
                void loadTrips(selectedFilter, 0, 'refresh');
              }}
              tintColor={palette.link}
              colors={[palette.link]}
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
                    : 'No trips match this filter.'
                }
                iosIcon="map"
                androidIcon="route"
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
                  <ActivityIndicator size="small" color={palette.link} />
                ) : (
                  <Text style={[styles.loadMoreText, { color: palette.link }]}>
                    Load more ({trips.length} of {total})
                  </Text>
                )}
              </Pressable>
            ) : undefined
          }
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
  },
  headerBlock: {
    paddingTop: 14,
    paddingBottom: 10,
    gap: 10,
  },
  headerTitleRow: {
    paddingHorizontal: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  title: {
    fontSize: 21,
    fontWeight: '800',
    letterSpacing: -0.3,
  },
  totalBadge: {
    borderRadius: Radius.pill,
    paddingHorizontal: 10,
    paddingVertical: 3,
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
    borderRadius: Radius.pill,
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 7,
    minHeight: 34,
    justifyContent: 'center',
  },
  filterChipText: {
    fontSize: 12,
    fontWeight: '700',
  },
  skeletonWrap: {
    paddingHorizontal: 16,
    paddingTop: 6,
  },
  listContent: {
    paddingHorizontal: 16,
    paddingTop: 4,
    paddingBottom: 28,
    flexGrow: 1,
  },
  separator: {
    height: 10,
  },
  errorWrapper: {
    marginBottom: 10,
  },
  loadMoreButton: {
    marginTop: 14,
    borderRadius: Radius.md,
    borderWidth: 1,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  loadMoreText: {
    fontSize: 13,
    fontWeight: '700',
  },
});
