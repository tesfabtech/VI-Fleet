import { Tabs } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { Platform, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AppHeader } from '@/components/AppHeader';
import { Radius } from '@/constants/colors';
import { DRIVER_TABS } from '@/constants/navigation';
import { useTheme } from '@/context/ThemeContext';

export const unstable_settings = {
  anchor: 'index',
};

export default function DriverTabsLayout() {
  const { palette } = useTheme();
  const insets = useSafeAreaInsets();
  const bottomInset = Math.max(insets.bottom, Platform.OS === 'android' ? 10 : 8);

  return (
    <Tabs
      backBehavior="initialRoute"
      screenOptions={{
        headerShown: true,
        header: () => <AppHeader />,
        tabBarHideOnKeyboard: true,
        tabBarActiveTintColor: palette.tabBarActive,
        tabBarInactiveTintColor: palette.tabBarInactive,
        tabBarStyle: {
          backgroundColor: palette.tabBarBg,
          borderTopColor: palette.tabBarBorder,
          borderTopWidth: 1,
          height: 58 + bottomInset,
          paddingTop: 6,
          paddingBottom: bottomInset,
          elevation: 8,
          shadowColor: '#000000',
          shadowOffset: { width: 0, height: -2 },
          shadowOpacity: 0.06,
          shadowRadius: 8,
        },
        tabBarLabelStyle: {
          fontSize: 10,
          fontWeight: '700',
          marginTop: 2,
        },
        tabBarItemStyle: {
          paddingVertical: 2,
        },
      }}
    >
      {DRIVER_TABS.map((tab) => (
        <Tabs.Screen
          key={tab.name}
          name={tab.name}
          options={{
            title: tab.title,
            tabBarIcon: ({ color, focused }) => (
              <View
                style={[
                  styles.iconWrap,
                  tab.isPrimaryCenter && styles.centerIconWrap,
                  focused && {
                    backgroundColor: palette.tabBarActivePill,
                  },
                ]}
              >
                <SymbolView
                  name={{
                    ios: tab.iosIcon as never,
                    android: tab.androidIcon as never,
                    web: tab.androidIcon as never,
                  }}
                  tintColor={color}
                  size={tab.isPrimaryCenter ? 22 : 20}
                />
              </View>
            ),
          }}
        />
      ))}
    </Tabs>
  );
}

const styles = StyleSheet.create({
  iconWrap: {
    minWidth: 42,
    height: 28,
    borderRadius: Radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  centerIconWrap: {
    minWidth: 48,
    height: 30,
  },
});
