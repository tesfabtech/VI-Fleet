import { SymbolView } from 'expo-symbols';
import { useEffect, useRef, type ReactNode } from 'react';
import {
  Animated,
  LayoutAnimation,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';

import { Radius, type AppPalette } from '@/constants/colors';

export function AccordionSection({
  title,
  subtitle,
  iosIcon,
  androidIcon,
  right,
  expanded,
  onToggle,
  palette,
  children,
}: {
  title: string;
  subtitle?: string;
  iosIcon?: string;
  androidIcon?: string;
  right?: ReactNode;
  expanded: boolean;
  onToggle: () => void;
  palette: AppPalette;
  children: ReactNode;
}) {
  const rotation = useRef(new Animated.Value(expanded ? 1 : 0)).current;

  useEffect(() => {
    Animated.timing(rotation, {
      toValue: expanded ? 1 : 0,
      duration: 180,
      useNativeDriver: true,
    }).start();
  }, [expanded, rotation]);

  const chevronStyle = {
    transform: [
      {
        rotate: rotation.interpolate({
          inputRange: [0, 1],
          outputRange: ['0deg', '180deg'],
        }),
      },
    ],
  };

  const handlePress = () => {
    try {
      LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
    } catch {
      // Gracefully skip layout animation if unavailable on a runtime.
    }
    onToggle();
  };

  return (
    <View
      style={[
        styles.container,
        {
          backgroundColor: palette.surface,
          borderColor: palette.border,
        },
      ]}
    >
      <Pressable
        onPress={handlePress}
        accessibilityRole="button"
        accessibilityState={{ expanded }}
        accessibilityLabel={`${title}${subtitle ? `, ${subtitle}` : ''}. ${expanded ? 'Collapse' : 'Expand'} section`}
        style={({ pressed }) => [
          styles.header,
          {
            backgroundColor: pressed ? palette.surfaceSubtle : 'transparent',
          },
        ]}
      >
        <View style={styles.headerLeft}>
          {iosIcon || androidIcon ? (
            <View
              style={[
                styles.iconWrap,
                { backgroundColor: palette.badgeBackground },
              ]}
            >
              <SymbolView
                name={{
                  ios: (iosIcon ?? androidIcon) as never,
                  android: (androidIcon ?? iosIcon) as never,
                  web: (androidIcon ?? iosIcon) as never,
                }}
                tintColor={palette.badgeText}
                size={16}
              />
            </View>
          ) : null}
          <View style={styles.titleBlock}>
            <Text
              style={[styles.title, { color: palette.text }]}
              numberOfLines={1}
            >
              {title}
            </Text>
            {subtitle ? (
              <Text
                style={[styles.subtitle, { color: palette.textMuted }]}
                numberOfLines={1}
              >
                {subtitle}
              </Text>
            ) : null}
          </View>
        </View>

        <View style={styles.headerRight}>
          {right ?? null}
          <Animated.View style={chevronStyle}>
            <SymbolView
              name={{
                ios: 'chevron.down',
                android: 'expand_more',
                web: 'expand_more',
              }}
              tintColor={palette.textSecondary}
              size={20}
            />
          </Animated.View>
        </View>
      </Pressable>

      {expanded ? (
        <View
          style={[
            styles.body,
            { borderTopColor: palette.border },
          ]}
        >
          {children}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    borderRadius: Radius.lg,
    borderWidth: 1,
    overflow: 'hidden',
  },
  header: {
    minHeight: 56,
    paddingHorizontal: 14,
    paddingVertical: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  headerLeft: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  iconWrap: {
    width: 32,
    height: 32,
    borderRadius: Radius.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  titleBlock: {
    flex: 1,
    gap: 1,
  },
  title: {
    fontSize: 14,
    fontWeight: '700',
  },
  subtitle: {
    fontSize: 12,
    fontWeight: '500',
  },
  headerRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  body: {
    borderTopWidth: 1,
    padding: 14,
    gap: 12,
  },
});
