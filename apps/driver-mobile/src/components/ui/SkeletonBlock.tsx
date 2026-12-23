import { useEffect, useRef } from 'react';
import { Animated, StyleSheet, View, type DimensionValue } from 'react-native';

import { Radius, type AppPalette } from '@/constants/colors';

export function SkeletonBlock({
  width = '100%',
  height = 16,
  borderRadius = Radius.sm,
  palette,
}: {
  width?: DimensionValue;
  height?: number;
  borderRadius?: number;
  palette: AppPalette;
}) {
  const opacity = useRef(new Animated.Value(0.45)).current;

  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(opacity, {
          toValue: 0.9,
          duration: 700,
          useNativeDriver: true,
        }),
        Animated.timing(opacity, {
          toValue: 0.45,
          duration: 700,
          useNativeDriver: true,
        }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [opacity]);

  return (
    <Animated.View
      style={{
        width,
        height,
        borderRadius,
        backgroundColor: palette.surfaceMuted,
        opacity,
      }}
    />
  );
}

export function CardSkeletonList({
  count = 3,
  palette,
}: {
  count?: number;
  palette: AppPalette;
}) {
  return (
    <View style={styles.list}>
      {Array.from({ length: count }).map((_, index) => (
        <View
          key={index}
          style={[
            styles.card,
            { backgroundColor: palette.surface, borderColor: palette.border },
          ]}
        >
          <View style={styles.row}>
            <SkeletonBlock width={86} height={22} borderRadius={Radius.pill} palette={palette} />
            <SkeletonBlock width={64} height={14} palette={palette} />
          </View>
          <SkeletonBlock width="78%" height={18} palette={palette} />
          <SkeletonBlock width="100%" height={48} borderRadius={Radius.md} palette={palette} />
          <View style={styles.row}>
            <SkeletonBlock width="42%" height={14} palette={palette} />
            <SkeletonBlock width="36%" height={14} palette={palette} />
          </View>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  list: {
    gap: 12,
  },
  card: {
    borderRadius: Radius.lg,
    borderWidth: 1,
    padding: 16,
    gap: 12,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
});
