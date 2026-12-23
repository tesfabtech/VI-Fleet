import { SymbolView } from 'expo-symbols';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import {
  ReviewStatusBadge,
  StatusPill,
  TripStatusBadge,
} from '@/components/StatusBadge';
import { Colors, Radius, type AppPalette } from '@/constants/colors';
import type {
  DriverDashboardTrip,
  DriverTripListItem,
} from '@/types/driver';
import {
  formatScheduleRange,
  formatTripReference,
} from '@/utils/trip-format';

type CardTrip = DriverDashboardTrip | DriverTripListItem;

export function TripSummaryCard({
  trip,
  palette,
  onPress,
  prominent = false,
  isUrgent = false,
}: {
  trip: CardTrip;
  palette: AppPalette;
  onPress: () => void;
  prominent?: boolean;
  isUrgent?: boolean;
}) {
  const req = trip.transportationRequest;

  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`View trip ${formatTripReference(trip.id)}, ${req.origin} to ${req.destination}`}
      style={({ pressed }) => [
        styles.card,
        {
          backgroundColor: palette.surface,
          borderColor: prominent ? Colors.brand.blue : palette.border,
          borderWidth: prominent ? 1.5 : 1,
          opacity: pressed ? 0.9 : 1,
        },
      ]}
    >
      {/* Top status & reference */}
      <View style={styles.topRow}>
        <View style={styles.badgesRow}>
          <TripStatusBadge status={trip.status} palette={palette} />
          {isUrgent ? (
            <StatusPill label="Urgent" tone="danger" palette={palette} />
          ) : null}
        </View>
        <Text style={[styles.refText, { color: palette.textMuted }]}>
          {formatTripReference(trip.id)}
        </Text>
      </View>

      {/* Purpose */}
      <Text
        style={[styles.purpose, { color: palette.text }]}
        numberOfLines={1}
      >
        {req.purpose}
      </Text>

      {/* Compact route connector */}
      <View
        style={[
          styles.routeStrip,
          { backgroundColor: palette.surfaceSubtle, borderColor: palette.border },
        ]}
      >
        <View style={styles.connectorColumn}>
          <View style={[styles.dot, { backgroundColor: Colors.brand.blue }]} />
          <View style={[styles.connectorLine, { backgroundColor: palette.borderStrong }]} />
          <View style={[styles.dot, { backgroundColor: Colors.brand.amber }]} />
        </View>
        <View style={styles.routeNames}>
          <Text
            style={[styles.routeText, { color: palette.text }]}
            numberOfLines={1}
          >
            {req.origin}
          </Text>
          <Text
            style={[styles.routeText, { color: palette.text }]}
            numberOfLines={1}
          >
            {req.destination}
          </Text>
        </View>
      </View>

      {/* Compact inline meta */}
      <View style={styles.metaRow}>
        <View style={styles.metaChip}>
          <SymbolView
            name={{ ios: 'clock', android: 'schedule', web: 'schedule' }}
            tintColor={palette.textMuted}
            size={13}
          />
          <Text
            style={[styles.metaText, { color: palette.textSecondary }]}
            numberOfLines={1}
          >
            {formatScheduleRange(trip.scheduledStart, trip.scheduledEnd)}
          </Text>
        </View>
      </View>

      {/* Footer */}
      <View style={[styles.footerRow, { borderTopColor: palette.border }]}>
        <View style={styles.footerLeft}>
          <View style={styles.metaChip}>
            <SymbolView
              name={{ ios: 'car.fill', android: 'directions_car', web: 'directions_car' }}
              tintColor={palette.textMuted}
              size={13}
            />
            <Text style={[styles.vehicleText, { color: palette.text }]}>
              {trip.vehicle.registrationNumber}
            </Text>
          </View>
          {trip.completionReport ? (
            <ReviewStatusBadge
              status={trip.completionReport.reviewStatus}
              palette={palette}
            />
          ) : null}
        </View>

        <View style={styles.detailsRow}>
          <Text style={[styles.detailsLink, { color: palette.link }]}>
            Open
          </Text>
          <SymbolView
            name={{ ios: 'chevron.right', android: 'chevron_right', web: 'chevron_right' }}
            tintColor={palette.link}
            size={14}
          />
        </View>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: Radius.lg,
    padding: 14,
    gap: 10,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  badgesRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 6,
  },
  refText: {
    fontSize: 11,
    fontWeight: '700',
  },
  purpose: {
    fontSize: 15,
    fontWeight: '700',
    letterSpacing: -0.1,
  },
  routeStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: Radius.md,
    borderWidth: 1,
    paddingHorizontal: 11,
    paddingVertical: 9,
    gap: 10,
  },
  connectorColumn: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
    paddingVertical: 2,
  },
  dot: {
    width: 7,
    height: 7,
    borderRadius: 4,
  },
  connectorLine: {
    width: 1.5,
    height: 12,
  },
  routeNames: {
    flex: 1,
    gap: 5,
  },
  routeText: {
    fontSize: 13,
    fontWeight: '600',
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  metaChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    flexShrink: 1,
  },
  metaText: {
    fontSize: 12,
    fontWeight: '500',
  },
  footerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    paddingTop: 9,
    borderTopWidth: 1,
  },
  footerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 8,
    flex: 1,
  },
  vehicleText: {
    fontSize: 12,
    fontWeight: '700',
  },
  detailsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
  },
  detailsLink: {
    fontSize: 12,
    fontWeight: '700',
  },
});
