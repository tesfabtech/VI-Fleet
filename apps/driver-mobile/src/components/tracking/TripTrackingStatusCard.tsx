import {
  ActivityIndicator,
  Linking,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';

import { StatusPill } from '@/components/StatusBadge';
import { Colors, type AppPalette } from '@/constants/colors';
import type {
  DriverTrackingUiState,
  TrackingStatusSnapshot,
} from '@/types/tracking';

function resolveBadge(state: DriverTrackingUiState): {
  label: string;
  tone: 'success' | 'info' | 'warning' | 'danger' | 'neutral';
} {
  switch (state) {
    case 'active':
      return { label: 'Active', tone: 'success' };
    case 'foreground_only':
      return { label: 'Foreground Only', tone: 'warning' };
    case 'permission_required':
      return { label: 'Permission Required', tone: 'danger' };
    case 'paused':
      return { label: 'Paused', tone: 'neutral' };
    case 'sync_pending':
      return { label: 'Sync Pending', tone: 'info' };
    case 'offline_backoff':
      return { label: 'Delayed / Offline', tone: 'warning' };
    case 'starting':
      return { label: 'Starting', tone: 'info' };
    default:
      return { label: 'Stopped', tone: 'neutral' };
  }
}

function formatClock(timestampMs: number | null): string {
  if (!timestampMs || !Number.isFinite(timestampMs)) return '—';
  const date = new Date(timestampMs);
  if (Number.isNaN(date.getTime())) return '—';
  try {
    return date.toLocaleTimeString('en-US', {
      hour: 'numeric',
      minute: '2-digit',
      second: '2-digit',
    });
  } catch {
    return '—';
  }
}

export function TripTrackingStatusCard({
  status,
  palette,
  onPause,
  onResume,
  onSyncNow,
  onRequestPermissions,
}: {
  status: TrackingStatusSnapshot;
  palette: AppPalette;
  onPause: () => void;
  onResume: () => void;
  onSyncNow: () => void;
  onRequestPermissions: () => void;
}) {
  const badge = resolveBadge(status.state);
  const queuedTotal = status.pendingCount + status.inFlightCount;

  const needsForegroundPerm = !status.foregroundGranted || !status.servicesEnabled;
  const needsBackgroundPerm =
    status.foregroundGranted && !status.backgroundGranted;
  const canOpenSettings =
    (needsForegroundPerm && !status.canAskAgainForeground) ||
    (needsBackgroundPerm && !status.canAskAgainBackground) ||
    !status.servicesEnabled;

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
      <View style={styles.headerRow}>
        <Text style={[styles.title, { color: palette.textSecondary }]}>
          Trip GPS Tracking
        </Text>
        <StatusPill label={badge.label} tone={badge.tone} palette={palette} />
      </View>

      {status.routeLabel ? (
        <Text
          style={[styles.routeText, { color: palette.text }]}
          numberOfLines={1}
        >
          {status.routeLabel}
        </Text>
      ) : null}

      <View style={styles.gridRow}>
        <Metric
          label="Pending Sync"
          value={String(queuedTotal)}
          palette={palette}
        />
        <Metric
          label="Last Fix"
          value={formatClock(status.lastCollectedAtMs)}
          palette={palette}
        />
        <Metric
          label="Last Sync"
          value={formatClock(status.lastSyncAtMs)}
          palette={palette}
        />
      </View>

      <Text style={[styles.permLine, { color: palette.textSecondary }]}>
        Background Permission:{' '}
        <Text style={[styles.permValue, { color: palette.text }]}>
          {!status.servicesEnabled
            ? 'Location Services Off'
            : status.backgroundGranted
              ? 'Granted'
              : status.foregroundGranted
                ? 'While App Open Only'
                : 'Not Granted'}
        </Text>
      </Text>

      {needsBackgroundPerm ? (
        <View
          style={[
            styles.noticeBox,
            {
              backgroundColor: palette.warningBg,
              borderColor: palette.warningBorder,
            },
          ]}
        >
          <Text style={[styles.noticeText, { color: palette.warningText }]}>
            Background location is not granted. GPS is only recorded while the
            app stays open.
          </Text>
        </View>
      ) : null}

      {status.isAtCapacity || status.isNearCapacity ? (
        <View
          style={[
            styles.noticeBox,
            {
              backgroundColor: status.isAtCapacity
                ? palette.dangerBg
                : palette.warningBg,
              borderColor: status.isAtCapacity
                ? palette.dangerBorder
                : palette.warningBorder,
            },
          ]}
        >
          <Text
            style={[
              styles.noticeText,
              {
                color: status.isAtCapacity
                  ? palette.dangerText
                  : palette.warningText,
              },
            ]}
          >
            {status.isAtCapacity
              ? 'Local GPS storage is full. Reconnect to sync pending samples.'
              : 'Local GPS storage is nearing capacity. Reconnect soon to sync.'}
          </Text>
        </View>
      ) : null}

      {status.lastError && status.state !== 'active' ? (
        <Text style={[styles.errorText, { color: palette.textSecondary }]}>
          {status.lastError}
        </Text>
      ) : null}

      <View style={styles.actionsRow}>
        {status.activeTripId ? (
          status.isUserPaused ? (
            <Pressable
              onPress={onResume}
              accessibilityRole="button"
              style={({ pressed }) => [
                styles.actionBtn,
                {
                  backgroundColor: palette.primaryBg,
                  borderColor: palette.primaryBg,
                  opacity: pressed ? 0.85 : 1,
                },
              ]}
            >
              <Text style={styles.actionBtnLightText}>Resume Tracking</Text>
            </Pressable>
          ) : (
            <Pressable
              onPress={onPause}
              accessibilityRole="button"
              style={({ pressed }) => [
                styles.actionBtn,
                {
                  backgroundColor: palette.surfaceSubtle,
                  borderColor: palette.border,
                  opacity: pressed ? 0.85 : 1,
                },
              ]}
            >
              <Text style={[styles.actionBtnText, { color: palette.text }]}>
                Pause
              </Text>
            </Pressable>
          )
        ) : null}

        {queuedTotal > 0 ? (
          <Pressable
            onPress={onSyncNow}
            disabled={status.syncInProgress}
            accessibilityRole="button"
            style={({ pressed }) => [
              styles.actionBtn,
              {
                backgroundColor: palette.badgeBackground,
                borderColor: Colors.brand.blue,
                opacity: status.syncInProgress ? 0.65 : pressed ? 0.85 : 1,
              },
            ]}
          >
            {status.syncInProgress ? (
              <View style={styles.inlineSpinner}>
                <ActivityIndicator size="small" color={palette.badgeText} />
                <Text
                  style={[styles.actionBtnText, { color: palette.badgeText }]}
                >
                  Syncing
                </Text>
              </View>
            ) : (
              <Text
                style={[styles.actionBtnText, { color: palette.badgeText }]}
              >
                Sync Now
              </Text>
            )}
          </Pressable>
        ) : null}

        {needsForegroundPerm || needsBackgroundPerm ? (
          <Pressable
            onPress={() => {
              if (canOpenSettings) {
                void Linking.openSettings();
              } else {
                onRequestPermissions();
              }
            }}
            accessibilityRole="button"
            style={({ pressed }) => [
              styles.actionBtn,
              {
                backgroundColor: Colors.brand.amber,
                borderColor: Colors.brand.amber,
                opacity: pressed ? 0.85 : 1,
              },
            ]}
          >
            <Text style={styles.actionBtnNavyText}>
              {canOpenSettings ? 'Open Settings' : 'Enable Background'}
            </Text>
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

function Metric({
  label,
  value,
  palette,
}: {
  label: string;
  value: string;
  palette: AppPalette;
}) {
  return (
    <View style={styles.metric}>
      <Text style={[styles.metricLabel, { color: palette.textMuted }]}>
        {label}
      </Text>
      <Text
        style={[styles.metricValue, { color: palette.text }]}
        numberOfLines={1}
      >
        {value}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 14,
    gap: 10,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  title: {
    fontSize: 12,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.6,
  },
  routeText: {
    fontSize: 13,
    fontWeight: '700',
  },
  gridRow: {
    flexDirection: 'row',
    gap: 8,
  },
  metric: {
    flex: 1,
    gap: 2,
  },
  metricLabel: {
    fontSize: 10,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.3,
  },
  metricValue: {
    fontSize: 13,
    fontWeight: '700',
  },
  permLine: {
    fontSize: 12,
  },
  permValue: {
    fontWeight: '700',
  },
  noticeBox: {
    borderRadius: 10,
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  noticeText: {
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '600',
  },
  errorText: {
    fontSize: 12,
    lineHeight: 16,
  },
  actionsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  actionBtn: {
    minHeight: 38,
    borderRadius: 10,
    borderWidth: 1,
    paddingHorizontal: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  actionBtnText: {
    fontSize: 12,
    fontWeight: '700',
  },
  actionBtnLightText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '700',
  },
  actionBtnNavyText: {
    color: Colors.brand.navy,
    fontSize: 12,
    fontWeight: '800',
  },
  inlineSpinner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
});
