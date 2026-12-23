import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Radius, type AppPalette } from '@/constants/colors';

export interface SegmentOption<T extends string> {
  key: T;
  label: string;
  count?: number;
}

export function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
  palette,
  compact = false,
}: {
  options: readonly SegmentOption<T>[];
  value: T;
  onChange: (next: T) => void;
  palette: AppPalette;
  compact?: boolean;
}) {
  return (
    <View
      accessibilityRole="tablist"
      style={[
        styles.track,
        {
          backgroundColor: palette.surfaceMuted,
          borderColor: palette.border,
          padding: compact ? 3 : 4,
        },
      ]}
    >
      {options.map((option) => {
        const active = option.key === value;
        return (
          <Pressable
            key={option.key}
            onPress={() => onChange(option.key)}
            accessibilityRole="tab"
            accessibilityState={{ selected: active }}
            style={({ pressed }) => [
              styles.segment,
              {
                minHeight: compact ? 32 : 38,
                backgroundColor: active ? palette.surface : 'transparent',
                borderColor: active ? palette.border : 'transparent',
                opacity: pressed ? 0.85 : 1,
              },
            ]}
          >
            <Text
              numberOfLines={1}
              style={[
                styles.label,
                {
                  fontSize: compact ? 12 : 13,
                  color: active ? palette.text : palette.textSecondary,
                  fontWeight: active ? '700' : '600',
                },
              ]}
            >
              {option.count != null
                ? `${option.label} (${option.count})`
                : option.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  track: {
    flexDirection: 'row',
    borderRadius: Radius.md,
    borderWidth: 1,
    gap: 4,
  },
  segment: {
    flex: 1,
    borderRadius: Radius.sm,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 8,
  },
  label: {
    textAlign: 'center',
  },
});
