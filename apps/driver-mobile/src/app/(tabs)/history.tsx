import { useFocusEffect, useRouter } from 'expo-router';
import { SymbolView } from 'expo-symbols';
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
import {
  ReviewStatusBadge,
  TripStatusBadge,
} from '@/components/StatusBadge';
import { SegmentedControl } from '@/components/ui/SegmentedControl';
import { CardSkeletonList } from '@/components/ui/SkeletonBlock';
import { Radius, type AppPalette } from '@/constants/colors';
import { useTheme } from '@/context/ThemeContext';
import {
  fetchDriverTripDetail,
  fetchDriverTrips,
} from '@/services/driver-service';
import type { DriverTripListItem, TripStatus } from '@/types/driver';
import {
  buildTripTimelineFromDetail,
  type TripTimelineEvent,
  type TripTimelineEventKind,
} from '@/utils/history-timeline';
import {
  formatDateTime,
  formatEnumLabel,
  formatTripReference,
} from '@/utils/trip-format';

type HistorySection = 'TRIPS' | 'REQUESTS';
type TripFilter = 'ALL' | TripStatus;
type RequestHistoryFilter = 'ALL' | 'FUEL' | 'MAINTENANCE';

const PAGE_SIZE = 20;

const SECTION_OPTIONS: readonly { key: HistorySection; label: string }[] = [
  { key: 'TRIPS', label: 'Trip History' },
  { key: 'REQUESTS', label: 'Request History' },
];

const TRIP_FILTERS: readonly { key: TripFilter; label: string }[] = [
  { key: 'ALL', label: 'All' },
  { key: 'COMPLETED', label: 'Completed' },
  { key: 'IN_PROGRESS', label: 'Active' },
  { key: 'SCHEDULED', label: 'Scheduled' },
  { key: 'CANCELLED', label: 'Cancelled' },
];

const REQUEST_FILTERS: readonly { key: RequestHistoryFilter; label: string }[] = [
  { key: 'ALL', label: 'All' },
  { key: 'FUEL', label: 'Fuel' },
  { key: 'MAINTENANCE', label: 'Maintenance' },
];

function timelineDotColor(kind: TripTimelineEventKind, palette: AppPalette): string {
  switch (kind) {
    case 'interruption':
      return palette.dangerText;
    case 'completion':
      return palette.successText;
    case 'revision':
      return palette.warningText;
    default:
      return palette.link;
  }
}

export default function DriverHistoryScreen() {
  const router = useRouter();
  const { palette } = useTheme();

  const [section, setSection] = useState<HistorySection>('TRIPS');
  const [tripFilter, setTripFilter] = useState<TripFilter>('ALL');
  const [requestFilter, setRequestFilter] =
    useState<RequestHistoryFilter>('ALL');

  const [trips, setTrips] = useState<DriverTripListItem[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [expandedTripId, setExpandedTripId] = useState<string | null>(null);
  const [timelines, setTimelines] = useState<Record<string, TripTimelineEvent[]>>({});
  const [timelineLoadingId, setTimelineLoadingId] = useState<string | null>(null);
  const [timelineErrors, setTimelineErrors] = useState<Record<string, string>>({});

  const requestIdRef = useRef(0);
  const hasMountedRef = useRef(false);

  const loadTrips = useCallback(
    async (
      filter: TripFilter,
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
            if (!seen.has(item.id)) merged.push(item);
          }
          return merged;
        });
        if (mode === 'refresh') {
          setTimelines({});
          setTimelineErrors({});
        }
      } catch (err) {
        if (requestId !== requestIdRef.current) return;
        setError(
          err instanceof Error
            ? err.message
            : 'Unable to load trip history.',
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

  useEffect(() => {
    void loadTrips(tripFilter, 0, 'initial');
  }, [tripFilter, loadTrips]);

  useFocusEffect(
    useCallback(() => {
      if (!hasMountedRef.current) {
        hasMountedRef.current = true;
        return;
      }
      if (section === 'TRIPS') {
        void loadTrips(tripFilter, 0, 'refresh');
      }
    }, [section, tripFilter, loadTrips]),
  );

  const toggleTimeline = useCallback(
    async (tripId: string) => {
      if (expandedTripId === tripId) {
        setExpandedTripId(null);
        return;
      }
      setExpandedTripId(tripId);
      if (timelines[tripId]) {
        return;
      }
      setTimelineLoadingId(tripId);
      setTimelineErrors((prev) => {
        const next = { ...prev };
        delete next[tripId];
        return next;
      });
      try {
        const detail = await fetchDriverTripDetail(tripId);
        const events = buildTripTimelineFromDetail(detail);
        setTimelines((prev) => ({ ...prev, [tripId]: events }));
      } catch (err) {
        setTimelineErrors((prev) => ({
          ...prev,
          [tripId]:
            err instanceof Error
              ? err.message
              : 'Unable to load timeline events.',
        }));
      } finally {
        setTimelineLoadingId((cur) => (cur === tripId ? null : cur));
      }
    },
    [expandedTripId, timelines],
  );

  const hasMore = trips.length < total;

  return (
    <View style={[styles.screen, { backgroundColor: palette.background }]}>
      <View style={styles.topControls}>
        <View style={styles.titleRow}>
          <Text style={[styles.title, { color: palette.text }]}>History</Text>
          {section === 'TRIPS' && !loading ? (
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

        <SegmentedControl
          options={SECTION_OPTIONS}
          value={section}
          onChange={setSection}
          palette={palette}
        />

        {section === 'TRIPS' ? (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.filterRow}
          >
            {TRIP_FILTERS.map((opt) => {
              const active = opt.key === tripFilter;
              return (
                <Pressable
                  key={opt.key}
                  onPress={() => setTripFilter(opt.key)}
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
                    {opt.label}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>
        ) : (
          <SegmentedControl
            options={REQUEST_FILTERS}
            value={requestFilter}
            onChange={setRequestFilter}
            palette={palette}
            compact
          />
        )}
      </View>

      {section === 'REQUESTS' ? (
        <ScrollView contentContainerStyle={styles.requestEmptyWrap}>
          <EmptyState
            title="Request History Unavailable"
            message={
              requestFilter === 'FUEL'
                ? 'Fuel request history is not yet exposed by the VI-Fleet backend API.'
                : requestFilter === 'MAINTENANCE'
                  ? 'Maintenance request history is not yet exposed by the VI-Fleet backend API.'
                  : 'Fuel and maintenance request history APIs are not yet available for driver accounts.'
            }
            iosIcon="doc.text.magnifyingglass"
            androidIcon="history"
            palette={palette}
          />
        </ScrollView>
      ) : loading ? (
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
                void loadTrips(tripFilter, 0, 'refresh');
              }}
              tintColor={palette.link}
              colors={[palette.link]}
            />
          }
          ListHeaderComponent={
            error ? (
              <View style={styles.errorWrap}>
                <ErrorState
                  title="Could Not Load History"
                  message={error}
                  onRetry={() => {
                    void loadTrips(tripFilter, 0, 'refresh');
                  }}
                  palette={palette}
                />
              </View>
            ) : undefined
          }
          ListEmptyComponent={
            !error ? (
              <EmptyState
                title="No Trip Records"
                message="Your trip records and events will appear here."
                iosIcon="clock"
                androidIcon="history"
                palette={palette}
              />
            ) : undefined
          }
          renderItem={({ item }) => {
            const isExpanded = expandedTripId === item.id;
            const events = timelines[item.id];
            const isLoadingTimeline = timelineLoadingId === item.id;
            const timelineErr = timelineErrors[item.id];
            const req = item.transportationRequest;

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
                <Pressable
                  onPress={() =>
                    router.push({
                      pathname: '/trips/[tripId]',
                      params: { tripId: item.id },
                    })
                  }
                  accessibilityRole="button"
                  style={styles.cardHeaderPress}
                >
                  <View style={styles.badgesRow}>
                    <TripStatusBadge status={item.status} palette={palette} />
                    {item.completionReport ? (
                      <ReviewStatusBadge
                        status={item.completionReport.reviewStatus}
                        palette={palette}
                      />
                    ) : null}
                    <Text style={[styles.refText, { color: palette.textMuted }]}>
                      {formatTripReference(item.id)}
                    </Text>
                  </View>

                  <Text
                    style={[styles.purpose, { color: palette.text }]}
                    numberOfLines={1}
                  >
                    {req.purpose}
                  </Text>
                  <Text
                    style={[styles.route, { color: palette.textSecondary }]}
                    numberOfLines={1}
                  >
                    {req.origin} → {req.destination}
                  </Text>
                  <Text style={[styles.meta, { color: palette.textMuted }]}>
                    {formatDateTime(item.actualEnd ?? item.actualStart ?? item.scheduledStart)}
                    {item.completionReport
                      ? ` • ${formatEnumLabel(item.completionReport.outcome)}`
                      : ''}
                  </Text>
                </Pressable>

                <View
                  style={[styles.cardFooter, { borderTopColor: palette.border }]}
                >
                  <Pressable
                    onPress={() => {
                      void toggleTimeline(item.id);
                    }}
                    accessibilityRole="button"
                    style={styles.timelineToggle}
                  >
                    <SymbolView
                      name={{
                        ios: isExpanded ? 'chevron.up' : 'clock',
                        android: isExpanded ? 'expand_less' : 'history',
                        web: isExpanded ? 'expand_less' : 'history',
                      }}
                      tintColor={palette.link}
                      size={15}
                    />
                    <Text style={[styles.footerLink, { color: palette.link }]}>
                      {isExpanded ? 'Hide timeline' : 'Event timeline'}
                    </Text>
                  </Pressable>

                  <Pressable
                    onPress={() =>
                      router.push({
                        pathname: '/trips/[tripId]',
                        params: { tripId: item.id },
                      })
                    }
                    accessibilityRole="button"
                    style={styles.timelineToggle}
                  >
                    <Text style={[styles.footerLink, { color: palette.textSecondary }]}>
                      Details
                    </Text>
                    <SymbolView
                      name={{
                        ios: 'chevron.right',
                        android: 'chevron_right',
                        web: 'chevron_right',
                      }}
                      tintColor={palette.textSecondary}
                      size={14}
                    />
                  </Pressable>
                </View>

                {isExpanded ? (
                  <View
                    style={[
                      styles.timelineWrap,
                      {
                        backgroundColor: palette.surfaceSubtle,
                        borderTopColor: palette.border,
                      },
                    ]}
                  >
                    {isLoadingTimeline ? (
                      <View style={styles.timelineLoader}>
                        <ActivityIndicator size="small" color={palette.link} />
                        <Text
                          style={[styles.meta, { color: palette.textSecondary }]}
                        >
                          Loading events...
                        </Text>
                      </View>
                    ) : timelineErr ? (
                      <Text
                        style={[styles.meta, { color: palette.dangerText }]}
                      >
                        {timelineErr}
                      </Text>
                    ) : events && events.length > 0 ? (
                      events.map((event) => (
                        <View key={event.id} style={styles.eventRow}>
                          <View
                            style={[
                              styles.eventDot,
                              {
                                backgroundColor: timelineDotColor(
                                  event.kind,
                                  palette,
                                ),
                              },
                            ]}
                          />
                          <View style={styles.eventText}>
                            <Text
                              style={[
                                styles.eventTitle,
                                { color: palette.text },
                              ]}
                            >
                              {event.title}
                            </Text>
                            <Text
                              style={[
                                styles.eventTime,
                                { color: palette.textMuted },
                              ]}
                            >
                              {formatDateTime(event.occurredAt)}
                            </Text>
                            {event.detail ? (
                              <Text
                                style={[
                                  styles.eventDetail,
                                  { color: palette.textSecondary },
                                ]}
                              >
                                {event.detail}
                              </Text>
                            ) : null}
                          </View>
                        </View>
                      ))
                    ) : (
                      <Text style={[styles.meta, { color: palette.textMuted }]}>
                        No recorded timeline events returned by the server yet.
                      </Text>
                    )}
                  </View>
                ) : null}
              </View>
            );
          }}
          ItemSeparatorComponent={() => <View style={styles.separator} />}
          ListFooterComponent={
            hasMore ? (
              <Pressable
                onPress={() => {
                  if (!loadingMore) {
                    void loadTrips(tripFilter, trips.length, 'append');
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
  topControls: {
    paddingHorizontal: 16,
    paddingTop: 14,
    paddingBottom: 10,
    gap: 10,
  },
  titleRow: {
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
    gap: 8,
    paddingVertical: 2,
  },
  filterChip: {
    borderRadius: Radius.pill,
    borderWidth: 1,
    paddingHorizontal: 13,
    paddingVertical: 7,
    minHeight: 34,
    justifyContent: 'center',
  },
  filterChipText: {
    fontSize: 12,
    fontWeight: '700',
  },
  requestEmptyWrap: {
    paddingHorizontal: 16,
    paddingTop: 8,
    paddingBottom: 28,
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
  errorWrap: {
    marginBottom: 10,
  },
  card: {
    borderRadius: Radius.lg,
    borderWidth: 1,
    overflow: 'hidden',
  },
  cardHeaderPress: {
    padding: 14,
    gap: 5,
  },
  badgesRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
  },
  refText: {
    fontSize: 11,
    fontWeight: '700',
    marginLeft: 'auto',
  },
  purpose: {
    fontSize: 15,
    fontWeight: '700',
    marginTop: 2,
  },
  route: {
    fontSize: 13,
    fontWeight: '500',
  },
  meta: {
    fontSize: 12,
  },
  cardFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderTopWidth: 1,
  },
  timelineToggle: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingVertical: 2,
  },
  footerLink: {
    fontSize: 12,
    fontWeight: '700',
  },
  timelineWrap: {
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderTopWidth: 1,
    gap: 10,
  },
  timelineLoader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  eventRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
  },
  eventDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    marginTop: 5,
  },
  eventText: {
    flex: 1,
    gap: 2,
  },
  eventTitle: {
    fontSize: 13,
    fontWeight: '700',
  },
  eventTime: {
    fontSize: 11,
  },
  eventDetail: {
    fontSize: 12,
    lineHeight: 17,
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
