import { useRouter } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { useState } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';

import { StatusPill } from '@/components/StatusBadge';
import { SegmentedControl } from '@/components/ui/SegmentedControl';
import { Radius } from '@/constants/colors';
import { useTheme } from '@/context/ThemeContext';

type RequestCategory = 'FUEL' | 'MAINTENANCE';

const CATEGORY_OPTIONS: readonly { key: RequestCategory; label: string }[] = [
  { key: 'FUEL', label: 'Fuel' },
  { key: 'MAINTENANCE', label: 'Maintenance' },
];

export default function DriverRequestsScreen() {
  const router = useRouter();
  const { palette } = useTheme();
  const [category, setCategory] = useState<RequestCategory>('FUEL');

  const isFuel = category === 'FUEL';

  return (
    <ScrollView
      style={[styles.screen, { backgroundColor: palette.background }]}
      contentContainerStyle={styles.scrollContent}
      showsVerticalScrollIndicator={false}
    >
      <View style={styles.header}>
        <Text style={[styles.title, { color: palette.text }]}>Requests</Text>
        <Text style={[styles.subtitle, { color: palette.textSecondary }]}>
          Fuel and vehicle maintenance requests.
        </Text>
      </View>

      <SegmentedControl
        options={CATEGORY_OPTIONS}
        value={category}
        onChange={setCategory}
        palette={palette}
      />

      {/* Category summary card */}
      <View
        style={[
          styles.card,
          { backgroundColor: palette.surface, borderColor: palette.border },
        ]}
      >
        <View style={styles.cardTop}>
          <View
            style={[
              styles.iconCircle,
              { backgroundColor: palette.badgeBackground },
            ]}
          >
            <SymbolView
              name={{
                ios: isFuel ? 'fuelpump.fill' : 'wrench.and.screwdriver.fill',
                android: isFuel ? 'local_gas_station' : 'build',
                web: isFuel ? 'local_gas_station' : 'build',
              }}
              tintColor={palette.badgeText}
              size={22}
            />
          </View>
          <StatusPill label="Not Available" tone="neutral" palette={palette} />
        </View>

        <Text style={[styles.cardTitle, { color: palette.text }]}>
          {isFuel ? 'Fuel Requests' : 'Maintenance Requests'}
        </Text>
        <Text style={[styles.cardBody, { color: palette.textSecondary }]}>
          {isFuel
            ? 'Mobile fuel request submission and tracking are not yet enabled on the VI-Fleet backend API.'
            : 'Mobile maintenance request submission and tracking are not yet enabled on the VI-Fleet backend API.'}
        </Text>

        <View
          style={[
            styles.infoNote,
            {
              backgroundColor: palette.surfaceSubtle,
              borderColor: palette.border,
            },
          ]}
        >
          <SymbolView
            name={{ ios: 'info.circle', android: 'info', web: 'info' }}
            tintColor={palette.textMuted}
            size={16}
          />
          <Text style={[styles.infoNoteText, { color: palette.textMuted }]}>
            {isFuel
              ? 'Contact your Transport Office for fuel approvals until the driver API is released.'
              : 'Contact your Transport Office for scheduled service until the driver API is released.'}
          </Text>
        </View>
      </View>

      {/* Supported workflow shortcut */}
      <Pressable
        onPress={() => router.push('/(tabs)/trips')}
        accessibilityRole="button"
        style={({ pressed }) => [
          styles.shortcutCard,
          {
            backgroundColor: palette.surface,
            borderColor: palette.border,
            opacity: pressed ? 0.88 : 1,
          },
        ]}
      >
        <View
          style={[
            styles.shortcutIcon,
            { backgroundColor: palette.warningBg },
          ]}
        >
          <SymbolView
            name={{
              ios: 'exclamationmark.triangle.fill',
              android: 'warning',
              web: 'warning',
            }}
            tintColor={palette.warningText}
            size={20}
          />
        </View>
        <View style={styles.shortcutText}>
          <Text style={[styles.shortcutTitle, { color: palette.text }]}>
            Issue on an active trip?
          </Text>
          <Text
            style={[styles.shortcutBody, { color: palette.textSecondary }]}
          >
            Open your active trip to report a breakdown or interruption.
          </Text>
        </View>
        <SymbolView
          name={{
            ios: 'chevron.right',
            android: 'chevron_right',
            web: 'chevron_right',
          }}
          tintColor={palette.textMuted}
          size={16}
        />
      </Pressable>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
  },
  scrollContent: {
    paddingHorizontal: 16,
    paddingTop: 14,
    paddingBottom: 28,
    gap: 14,
  },
  header: {
    gap: 2,
  },
  title: {
    fontSize: 21,
    fontWeight: '800',
    letterSpacing: -0.3,
  },
  subtitle: {
    fontSize: 13,
    fontWeight: '500',
  },
  card: {
    borderRadius: Radius.lg,
    borderWidth: 1,
    padding: 18,
    gap: 12,
  },
  cardTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  iconCircle: {
    width: 46,
    height: 46,
    borderRadius: Radius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cardTitle: {
    fontSize: 17,
    fontWeight: '700',
  },
  cardBody: {
    fontSize: 13,
    lineHeight: 19,
  },
  infoNote: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    borderRadius: Radius.md,
    borderWidth: 1,
    padding: 12,
  },
  infoNoteText: {
    flex: 1,
    fontSize: 12,
    lineHeight: 17,
  },
  shortcutCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderRadius: Radius.lg,
    borderWidth: 1,
    padding: 14,
  },
  shortcutIcon: {
    width: 40,
    height: 40,
    borderRadius: Radius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  shortcutText: {
    flex: 1,
    gap: 2,
  },
  shortcutTitle: {
    fontSize: 14,
    fontWeight: '700',
  },
  shortcutBody: {
    fontSize: 12,
    lineHeight: 17,
  },
});
