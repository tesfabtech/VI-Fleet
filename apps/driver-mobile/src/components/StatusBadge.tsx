import { StyleSheet, Text, View } from 'react-native';

import type { AppPalette } from '@/constants/colors';
import { formatEnumLabel, formatTripStatusLabel } from '@/utils/trip-format';

type BadgeTone = 'info' | 'warning' | 'success' | 'danger' | 'neutral';

function resolveToneColors(tone: BadgeTone, palette: AppPalette) {
  switch (tone) {
    case 'success':
      return {
        bg: palette.successBg,
        text: palette.successText,
        border: palette.successBorder,
      };
    case 'warning':
      return {
        bg: palette.warningBg,
        text: palette.warningText,
        border: palette.warningBorder,
      };
    case 'danger':
      return {
        bg: palette.dangerBg,
        text: palette.dangerText,
        border: palette.dangerBorder,
      };
    case 'info':
      return {
        bg: palette.infoBg,
        text: palette.infoText,
        border: palette.infoBorder,
      };
    default:
      return {
        bg: palette.neutralBg,
        text: palette.neutralText,
        border: palette.neutralBorder,
      };
  }
}

export function StatusPill({
  label,
  tone,
  palette,
}: {
  label: string;
  tone: BadgeTone;
  palette: AppPalette;
}) {
  const colors = resolveToneColors(tone, palette);
  return (
    <View
      style={[
        styles.pill,
        { backgroundColor: colors.bg, borderColor: colors.border },
      ]}
    >
      <Text style={[styles.pillText, { color: colors.text }]}>{label}</Text>
    </View>
  );
}

export function TripStatusBadge({
  status,
  palette,
}: {
  status: string;
  palette: AppPalette;
}) {
  const tone: BadgeTone =
    status === 'IN_PROGRESS'
      ? 'info'
      : status === 'SCHEDULED'
        ? 'warning'
        : status === 'COMPLETED'
          ? 'success'
          : status === 'CANCELLED'
            ? 'danger'
            : 'neutral';

  return (
    <StatusPill
      label={formatTripStatusLabel(status)}
      tone={tone}
      palette={palette}
    />
  );
}

export function DriverStatusBadge({
  status,
  palette,
}: {
  status: string;
  palette: AppPalette;
}) {
  const tone: BadgeTone =
    status === 'ACTIVE'
      ? 'success'
      : status === 'SUSPENDED'
        ? 'danger'
        : 'neutral';

  return (
    <StatusPill label={formatEnumLabel(status)} tone={tone} palette={palette} />
  );
}

export function ReviewStatusBadge({
  status,
  palette,
}: {
  status: string;
  palette: AppPalette;
}) {
  const tone: BadgeTone =
    status === 'APPROVED'
      ? 'success'
      : status === 'NEEDS_CLARIFICATION'
        ? 'danger'
        : 'warning';

  return (
    <StatusPill label={formatEnumLabel(status)} tone={tone} palette={palette} />
  );
}

export function InterruptionStatusBadge({
  status,
  palette,
}: {
  status: string;
  palette: AppPalette;
}) {
  const tone: BadgeTone =
    status === 'RESOLVED'
      ? 'success'
      : status === 'IN_REVIEW'
        ? 'info'
        : 'warning';

  return (
    <StatusPill label={formatEnumLabel(status)} tone={tone} palette={palette} />
  );
}

const styles = StyleSheet.create({
  pill: {
    alignSelf: 'flex-start',
    borderRadius: 999,
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  pillText: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.2,
    textTransform: 'uppercase',
  },
});
