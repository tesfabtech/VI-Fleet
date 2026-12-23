import { useFocusEffect, useRouter } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  FlatList,
  Linking,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { EmptyState, ErrorState } from '@/components/StateViews';
import { CardSkeletonList } from '@/components/ui/SkeletonBlock';
import { Colors, Radius, type AppPalette } from '@/constants/colors';
import { useAuth } from '@/context/AuthContext';
import { useNotifications } from '@/context/NotificationContext';
import { useTheme } from '@/context/ThemeContext';
import {
  fetchDriverNotifications,
  markAllDriverNotificationsRead,
  markDriverNotificationRead,
} from '@/services/notifications-api';
import { parseSafeNotificationDestination } from '@/services/push-notifications';
import type { DriverNotificationItem } from '@/types/notifications';
import { formatDateTime } from '@/utils/trip-format';

function severityAccent(severity: string, palette: AppPalette): string {
  switch (severity.toUpperCase()) {
    case 'CRITICAL':
      return palette.dangerText;
    case 'WARNING':
      return palette.warningText;
    default:
      return Colors.brand.blue;
  }
}

export default function NotificationsScreen() {
  const router = useRouter();
  const { palette } = useTheme();
  const { user } = useAuth();
  const {
    permission,
    isRegistering,
    registrationError,
    enableNotifications,
    setUnreadCount,
  } = useNotifications();

  const [items, setItems] = useState<DriverNotificationItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [markingAll, setMarkingAll] = useState(false);
  const requestIdRef = useRef(0);

  const loadInbox = useCallback(
    async (mode: 'initial' | 'refresh') => {
      const requestId = ++requestIdRef.current;
      if (mode === 'initial') {
        setLoading(true);
      } else {
        setRefreshing(true);
      }
      setError(null);
      try {
        const res = await fetchDriverNotifications();
        if (requestId !== requestIdRef.current) return;
        setItems(res.notifications);
        setUnreadCount(res.unreadCount);
      } catch (err) {
        if (requestId !== requestIdRef.current) return;
        setError(
          err instanceof Error
            ? err.message
            : 'Unable to load notifications right now.',
        );
      } finally {
        if (requestId === requestIdRef.current) {
          setLoading(false);
          setRefreshing(false);
        }
      }
    },
    [setUnreadCount],
  );

  useEffect(() => {
    setItems([]);
    void loadInbox('initial');
  }, [user?.id, loadInbox]);

  useFocusEffect(
    useCallback(() => {
      void loadInbox('refresh');
    }, [loadInbox]),
  );

  const handleMarkAll = useCallback(async () => {
    setMarkingAll(true);
    try {
      const res = await markAllDriverNotificationsRead();
      const nowIso = new Date().toISOString();
      setItems((prev) =>
        prev.map((item) => (item.readAt ? item : { ...item, readAt: nowIso })),
      );
      setUnreadCount(res.unreadCount);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Unable to mark notifications as read.',
      );
    } finally {
      setMarkingAll(false);
    }
  }, [setUnreadCount]);

  const handleItemPress = useCallback(
    (item: DriverNotificationItem) => {
      if (!item.readAt) {
        void markDriverNotificationRead(item.id)
          .then((res) => {
            setItems((prev) =>
              prev.map((row) =>
                row.id === item.id
                  ? { ...row, readAt: new Date().toISOString() }
                  : row,
              ),
            );
            setUnreadCount(res.unreadCount);
          })
          .catch(() => undefined);
      }

      const dest = parseSafeNotificationDestination({
        notificationId: item.id,
        entityType: item.entityType,
        entityId: item.tripId ?? item.entityId,
      });

      if (dest.kind === 'trip') {
        router.push(`/trips/${dest.tripId}`);
      }
    },
    [router, setUnreadCount],
  );

  const hasUnread = items.some((i) => !i.readAt);
  const showPermBanner = permission.status !== 'granted';
  const deniedLocked = permission.status === 'denied' && !permission.canAskAgain;

  return (
    <SafeAreaView
      edges={['bottom']}
      style={[styles.safeArea, { backgroundColor: palette.background }]}
    >
      <FlatList
        data={items}
        keyExtractor={(item) => item.id}
        contentContainerStyle={styles.listContent}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              void loadInbox('refresh');
            }}
            tintColor={palette.link}
            colors={[palette.link]}
          />
        }
        ListHeaderComponent={
          <View style={styles.headerBlock}>
            <View style={styles.titleRow}>
              <Text style={[styles.screenTitle, { color: palette.text }]}>
                Notifications
              </Text>
              {hasUnread ? (
                <Pressable
                  onPress={() => {
                    void handleMarkAll();
                  }}
                  disabled={markingAll}
                  accessibilityRole="button"
                  style={({ pressed }) => [
                    styles.markAllBtn,
                    {
                      backgroundColor: palette.surface,
                      borderColor: palette.border,
                      opacity: markingAll ? 0.6 : pressed ? 0.8 : 1,
                    },
                  ]}
                >
                  <Text style={[styles.markAllText, { color: palette.link }]}>
                    {markingAll ? 'Updating...' : 'Mark all read'}
                  </Text>
                </Pressable>
              ) : null}
            </View>

            {showPermBanner ? (
              <View
                style={[
                  styles.permCard,
                  {
                    backgroundColor: palette.infoBg,
                    borderColor: palette.infoBorder,
                  },
                ]}
              >
                <Text style={[styles.permTitle, { color: palette.infoText }]}>
                  Push alerts are turned off
                </Text>
                <Text
                  style={[styles.permBody, { color: palette.textSecondary }]}
                >
                  Enable alerts to get trip assignments even when closed.
                </Text>
                <Pressable
                  onPress={() => {
                    if (deniedLocked) {
                      void Linking.openSettings();
                    } else {
                      void enableNotifications();
                    }
                  }}
                  disabled={isRegistering}
                  accessibilityRole="button"
                  style={[
                    styles.permBtn,
                    { backgroundColor: palette.primaryBg },
                  ]}
                >
                  <Text
                    style={[styles.permBtnText, { color: palette.primaryText }]}
                  >
                    {deniedLocked
                      ? 'Open Settings'
                      : isRegistering
                        ? 'Enabling...'
                        : 'Enable'}
                  </Text>
                </Pressable>
              </View>
            ) : null}

            {registrationError ? (
              <View
                style={[
                  styles.warningBox,
                  {
                    backgroundColor: palette.warningBg,
                    borderColor: palette.warningBorder,
                  },
                ]}
              >
                <Text
                  style={[styles.warningText, { color: palette.warningText }]}
                >
                  {registrationError}
                </Text>
              </View>
            ) : null}

            {error ? (
              <ErrorState
                title="Could Not Load Notifications"
                message={error}
                onRetry={() => {
                  void loadInbox('refresh');
                }}
                palette={palette}
              />
            ) : null}
          </View>
        }
        renderItem={({ item }) => {
          const isUnread = !item.readAt;
          const accent = severityAccent(item.severity, palette);
          const hasTripTarget =
            parseSafeNotificationDestination({
              notificationId: item.id,
              entityType: item.entityType,
              entityId: item.tripId ?? item.entityId,
            }).kind === 'trip';

          return (
            <Pressable
              onPress={() => handleItemPress(item)}
              accessibilityRole="button"
              style={({ pressed }) => [
                styles.card,
                {
                  backgroundColor: palette.surface,
                  borderColor: isUnread ? accent : palette.border,
                  opacity: pressed ? 0.85 : 1,
                },
              ]}
            >
              <View style={styles.cardHeader}>
                <View style={styles.cardTitleRow}>
                  {isUnread ? (
                    <View
                      style={[styles.unreadDot, { backgroundColor: accent }]}
                    />
                  ) : null}
                  <Text
                    style={[
                      styles.cardTitle,
                      {
                        color: palette.text,
                        fontWeight: isUnread ? '800' : '600',
                      },
                    ]}
                    numberOfLines={2}
                  >
                    {item.title}
                  </Text>
                </View>
                <Text style={[styles.timestamp, { color: palette.textMuted }]}>
                  {formatDateTime(item.occurredAt)}
                </Text>
              </View>

              <Text
                style={[styles.cardMessage, { color: palette.textSecondary }]}
              >
                {item.message}
              </Text>

              {hasTripTarget ? (
                <View style={styles.linkRow}>
                  <Text style={[styles.linkHint, { color: palette.link }]}>
                    View trip
                  </Text>
                  <SymbolView
                    name={{
                      ios: 'chevron.right',
                      android: 'chevron_right',
                      web: 'chevron_right',
                    }}
                    tintColor={palette.link}
                    size={14}
                  />
                </View>
              ) : null}
            </Pressable>
          );
        }}
        ListEmptyComponent={
          loading ? (
            <CardSkeletonList count={3} palette={palette} />
          ) : !error ? (
            <EmptyState
              title="No Notifications"
              message="Trip assignments and manager updates will appear here."
              iosIcon="bell.slash"
              androidIcon="notifications_none"
              palette={palette}
            />
          ) : undefined
        }
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
  },
  listContent: {
    padding: 16,
    gap: 10,
    flexGrow: 1,
  },
  headerBlock: {
    gap: 12,
    marginBottom: 4,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  screenTitle: {
    fontSize: 21,
    fontWeight: '800',
    letterSpacing: -0.3,
  },
  permCard: {
    borderRadius: Radius.lg,
    borderWidth: 1,
    padding: 14,
    gap: 6,
  },
  permTitle: {
    fontSize: 14,
    fontWeight: '700',
  },
  permBody: {
    fontSize: 12,
    lineHeight: 17,
  },
  permBtn: {
    alignSelf: 'flex-start',
    marginTop: 4,
    minHeight: 36,
    borderRadius: Radius.sm,
    paddingHorizontal: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  permBtnText: {
    fontSize: 12,
    fontWeight: '700',
  },
  warningBox: {
    borderRadius: Radius.md,
    borderWidth: 1,
    padding: 12,
  },
  warningText: {
    fontSize: 12,
    lineHeight: 17,
    fontWeight: '600',
  },
  markAllBtn: {
    minHeight: 34,
    borderRadius: Radius.sm,
    borderWidth: 1,
    paddingHorizontal: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  markAllText: {
    fontSize: 12,
    fontWeight: '700',
  },
  card: {
    borderRadius: Radius.lg,
    borderWidth: 1,
    padding: 14,
    gap: 6,
  },
  cardHeader: {
    gap: 4,
  },
  cardTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  unreadDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  cardTitle: {
    fontSize: 14,
    flex: 1,
  },
  timestamp: {
    fontSize: 11,
  },
  cardMessage: {
    fontSize: 13,
    lineHeight: 18,
  },
  linkRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    marginTop: 2,
  },
  linkHint: {
    fontSize: 12,
    fontWeight: '700',
  },
});
