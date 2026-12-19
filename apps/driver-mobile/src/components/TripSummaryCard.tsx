import { Pressable, StyleSheet, Text, View } from 'react-native';

import {
  ReviewStatusBadge,
  StatusPill,
  TripStatusBadge,
} from '@/components/StatusBadge';
import { Colors, type AppPalette } from '@/constants/colors';
import type {
  DriverDashboardTrip,
  DriverTripListItem,
} from '@/types/driver';
import {
  formatScheduleRange,
  formatTripReference,
  formatVehicleTitle,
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
  const vehicleTitle = formatVehicleTitle(trip.vehicle);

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
          opacity: pressed ? 0.92 : 1,
        },
      ]}
    >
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

      <Text
        style={[styles.purpose, { color: palette.text }]}
        numberOfLines={2}
      >
        {req.purpose}
      </Text>

      <View
        style={[
          styles.routeBox,
          { backgroundColor: palette.background, borderColor: palette.border },
        ]}
      >
        <View style={styles.routeLine}>
          <View
            style={[styles.dot, { backgroundColor: Colors.brand.blue }]}
          />
          <Text
            style={[styles.routeText, { color: palette.text }]}
            numberOfLines={1}
          >
            {req.origin}
          </Text>
        </View>
        <View style={styles.routeLine}>
          <View
            style={[styles.dot, { backgroundColor: Colors.brand.amber }]}
          />
          <Text
            style={[styles.routeText, { color: palette.text }]}
            numberOfLines={1}
          >
            {req.destination}
          </Text>
        </View>
      </View>

      <View style={styles.metaGrid}>
        <View style={styles.metaItem}>
          <Text style={[styles.metaLabel, { color: palette.textMuted }]}>
            Schedule
          </Text>
          <Text
            style={[styles.metaValue, { color: palette.textSecondary }]}
            numberOfLines={1}
          >
            {formatScheduleRange(trip.scheduledStart, trip.scheduledEnd)}
          </Text>
        </View>

        <View style={styles.metaRow}>
          <View style={styles.metaHalf}>
            <Text style={[styles.metaLabel, { color: palette.textMuted }]}>
              Vehicle
            </Text>
            <Text
              style={[styles.metaValue, { color: palette.text }]}
              numberOfLines={1}
            >
              {trip.vehicle.registrationNumber}
            </Text>
            <Text
              style={[styles.metaSubValue, { color: palette.textSecondary }]}
              numberOfLines={1}
            >
              {vehicleTitle}
            </Text>
          </View>

          <View style={styles.metaHalf}>
            <Text style={[styles.metaLabel, { color: palette.textMuted }]}>
              Department
            </Text>
            <Text
              style={[styles.metaValue, { color: palette.text }]}
              numberOfLines={1}
            >
              {req.department.name}
            </Text>
          </View>
        </View>
      </View>

      <View style={styles.footerRow}>
        {trip.completionReport ? (
          <ReviewStatusBadge
            status={trip.completionReport.reviewStatus}
            palette={palette}
          />
        ) : (
          <View />
        )}
        <Text style={[styles.detailsLink, { color: palette.badgeText }]}>
          View Details →
        </Text>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: 16,
    padding: 16,
    gap: 12,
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
    fontSize: 12,
    fontWeight: '600',
  },
  purpose: {
    fontSize: 16,
    fontWeight: '700',
    lineHeight: 22,
  },
  routeBox: {
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 10,
    gap: 8,
  },
  routeLine: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  dot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  routeText: {
    fontSize: 14,
    fontWeight: '600',
    flex: 1,
  },
  metaGrid: {
    gap: 8,
  },
  metaItem: {
    gap: 2,
  },
  metaRow: {
    flexDirection: 'row',
    gap: 12,
  },
  metaHalf: {
    flex: 1,
    gap: 2,
  },
  metaLabel: {
    fontSize: 11,
    fontWeight: '600',
    textTransform: 'uppercase',
    letterSpacing: 0.3,
  },
  metaValue: {
    fontSize: 13,
    fontWeight: '600',
  },
  metaSubValue: {
    fontSize: 12,
  },
  footerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: 4,
  },
  detailsLink: {
    fontSize: 13,
    fontWeight: '700',
  },
});
