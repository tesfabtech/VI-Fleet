import { Image } from 'expo-image';
import { StyleSheet, View } from 'react-native';

import { Colors, Radius } from '@/constants/colors';

const LOGO_SOURCE = require('../../../assets/images/vi-fleet-logo.jpg');

export function AppBrandLogo({
  size = 36,
  borderColor,
}: {
  size?: number;
  borderColor?: string;
}) {
  return (
    <View
      style={[
        styles.frame,
        {
          width: size,
          height: size,
          borderRadius: Math.max(Radius.sm, Math.round(size * 0.24)),
          borderColor: borderColor ?? 'rgba(255, 255, 255, 0.22)',
        },
      ]}
    >
      <Image
        source={LOGO_SOURCE}
        style={styles.image}
        contentFit="contain"
        accessibilityLabel="VI-Fleet logo"
      />
    </View>
  );
}

const styles = StyleSheet.create({
  frame: {
    backgroundColor: Colors.brand.white,
    borderWidth: 1,
    padding: 3,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  image: {
    width: '100%',
    height: '100%',
  },
});
