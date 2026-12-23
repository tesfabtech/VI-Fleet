import { useRouter, type Href } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AppBrandLogo } from '@/components/ui/AppBrandLogo';
import { SegmentedControl } from '@/components/ui/SegmentedControl';
import { Colors, Radius, type ThemePreference } from '@/constants/colors';
import { useAuth } from '@/context/AuthContext';
import { useNotifications } from '@/context/NotificationContext';
import { useTheme } from '@/context/ThemeContext';

const THEME_OPTIONS: readonly { key: ThemePreference; label: string }[] = [
  { key: 'light', label: 'Light' },
  { key: 'dark', label: 'Dark' },
  { key: 'system', label: 'System' },
];

export function AppHeader({
  showBack = false,
  subtitleOverride,
}: {
  showBack?: boolean;
  subtitleOverride?: string;
}) {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { palette, preference, setPreference } = useTheme();
  const { organization, signOut, isSigningOut } = useAuth();
  const notifications = useNotifications();
  const [menuOpen, setMenuOpen] = useState(false);

  const orgLabel =
    subtitleOverride ?? organization?.name ?? 'Driver Workspace';

  const closeMenu = () => setMenuOpen(false);

  const handleOpenNotifications = () => {
    closeMenu();
    router.push('/notifications' as Href);
  };

  const handleOpenProfile = () => {
    closeMenu();
    router.push('/(tabs)/profile');
  };

  const handleSignOut = () => {
    closeMenu();
    void signOut();
  };

  return (
    <>
      <View
        style={[
          styles.container,
          {
            backgroundColor: palette.headerBg,
            borderBottomColor: palette.headerBorder,
            paddingTop: insets.top + 8,
          },
        ]}
      >
        <View style={styles.row}>
          <View style={styles.leftGroup}>
            {showBack ? (
              <Pressable
                onPress={() => {
                  if (router.canGoBack()) {
                    router.back();
                  } else {
                    router.replace('/(tabs)');
                  }
                }}
                accessibilityRole="button"
                accessibilityLabel="Go back"
                hitSlop={8}
                style={({ pressed }) => [
                  styles.iconButton,
                  {
                    backgroundColor: palette.headerControlBg,
                    opacity: pressed ? 0.72 : 1,
                  },
                ]}
              >
                <SymbolView
                  name={{
                    ios: 'chevron.left',
                    android: 'arrow_back',
                    web: 'arrow_back',
                  }}
                  tintColor={palette.headerText}
                  size={20}
                />
              </Pressable>
            ) : null}

            <AppBrandLogo size={36} />

            <View style={styles.brandText}>
              <Text
                style={[styles.brandTitle, { color: palette.headerText }]}
                numberOfLines={1}
              >
                VI-Fleet
              </Text>
              <Text
                style={[styles.orgSubtitle, { color: palette.headerSubtext }]}
                numberOfLines={1}
              >
                {orgLabel}
              </Text>
            </View>
          </View>

          <Pressable
            onPress={() => setMenuOpen(true)}
            accessibilityRole="button"
            accessibilityLabel="Open app menu"
            hitSlop={8}
            style={({ pressed }) => [
              styles.menuButton,
              {
                backgroundColor: menuOpen
                  ? palette.headerControlBg
                  : 'transparent',
                opacity: pressed ? 0.72 : 1,
              },
            ]}
          >
            <View style={styles.dotsColumn}>
              <View style={[styles.dot, { backgroundColor: palette.headerText }]} />
              <View style={[styles.dot, { backgroundColor: palette.headerText }]} />
              <View style={[styles.dot, { backgroundColor: palette.headerText }]} />
            </View>
            {notifications.unreadCount > 0 ? (
              <View style={styles.unreadPip} />
            ) : null}
          </Pressable>
        </View>
      </View>

      <Modal
        visible={menuOpen}
        transparent
        animationType="fade"
        statusBarTranslucent
        onRequestClose={closeMenu}
      >
        <View style={styles.modalRoot}>
          <Pressable
            style={[styles.backdrop, { backgroundColor: palette.overlay }]}
            accessibilityRole="button"
            accessibilityLabel="Close menu"
            onPress={closeMenu}
          />
          <View
            style={[
              styles.menuCard,
              {
                top: insets.top + 58,
                backgroundColor: palette.surface,
                borderColor: palette.border,
              },
            ]}
          >
            {/* Theme Switcher */}
            <View style={styles.menuSection}>
              <Text style={[styles.menuSectionLabel, { color: palette.textMuted }]}>
                Theme
              </Text>
              <SegmentedControl
                options={THEME_OPTIONS}
                value={preference}
                onChange={setPreference}
                palette={palette}
                compact
              />
            </View>

            <View style={[styles.divider, { backgroundColor: palette.border }]} />

            <MenuRow
              label="Notification Settings"
              iosIcon="bell.fill"
              androidIcon="notifications"
              badgeCount={notifications.unreadCount}
              palette={palette}
              onPress={handleOpenNotifications}
            />
            <MenuRow
              label="Account & Profile"
              iosIcon="person.crop.circle.fill"
              androidIcon="person"
              palette={palette}
              onPress={handleOpenProfile}
            />

            <View style={[styles.divider, { backgroundColor: palette.border }]} />

            <Pressable
              onPress={handleSignOut}
              disabled={isSigningOut}
              accessibilityRole="button"
              style={({ pressed }) => [
                styles.menuItem,
                {
                  backgroundColor: pressed ? palette.dangerBg : 'transparent',
                  opacity: isSigningOut ? 0.65 : 1,
                },
              ]}
            >
              <View style={styles.menuItemLeft}>
                {isSigningOut ? (
                  <ActivityIndicator size="small" color={palette.dangerText} />
                ) : (
                  <SymbolView
                    name={{
                      ios: 'rectangle.portrait.and.arrow.right',
                      android: 'logout',
                      web: 'logout',
                    }}
                    tintColor={palette.dangerText}
                    size={19}
                  />
                )}
                <Text
                  style={[
                    styles.menuItemLabel,
                    { color: palette.dangerText, fontWeight: '700' },
                  ]}
                >
                  {isSigningOut ? 'Signing Out...' : 'Sign Out'}
                </Text>
              </View>
            </Pressable>
          </View>
        </View>
      </Modal>
    </>
  );
}

function MenuRow({
  label,
  iosIcon,
  androidIcon,
  badgeCount = 0,
  palette,
  onPress,
}: {
  label: string;
  iosIcon: string;
  androidIcon: string;
  badgeCount?: number;
  palette: ReturnType<typeof useTheme>['palette'];
  onPress: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      style={({ pressed }) => [
        styles.menuItem,
        {
          backgroundColor: pressed ? palette.surfaceMuted : 'transparent',
        },
      ]}
    >
      <View style={styles.menuItemLeft}>
        <SymbolView
          name={{
            ios: iosIcon as never,
            android: androidIcon as never,
            web: androidIcon as never,
          }}
          tintColor={palette.textSecondary}
          size={19}
        />
        <Text style={[styles.menuItemLabel, { color: palette.text }]}>
          {label}
        </Text>
      </View>
      {badgeCount > 0 ? (
        <View
          style={[
            styles.badge,
            { backgroundColor: Colors.brand.amber },
          ]}
        >
          <Text style={styles.badgeText}>
            {badgeCount > 99 ? '99+' : badgeCount}
          </Text>
        </View>
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  container: {
    borderBottomWidth: 1,
    paddingHorizontal: 16,
    paddingBottom: 10,
  },
  row: {
    minHeight: 42,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  leftGroup: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  iconButton: {
    width: 36,
    height: 36,
    borderRadius: Radius.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  brandText: {
    flex: 1,
    gap: 1,
  },
  brandTitle: {
    fontSize: 16,
    fontWeight: '800',
    letterSpacing: -0.2,
    lineHeight: 19,
  },
  orgSubtitle: {
    fontSize: 12,
    fontWeight: '500',
    lineHeight: 15,
  },
  menuButton: {
    width: 40,
    height: 40,
    borderRadius: Radius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dotsColumn: {
    gap: 4,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dot: {
    width: 4,
    height: 4,
    borderRadius: 2,
  },
  unreadPip: {
    position: 'absolute',
    top: 7,
    right: 7,
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: Colors.brand.amber,
  },
  modalRoot: {
    flex: 1,
  },
  backdrop: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
  },
  menuCard: {
    position: 'absolute',
    right: 14,
    width: 264,
    borderRadius: Radius.lg,
    borderWidth: 1,
    paddingVertical: 8,
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.18,
    shadowRadius: 18,
    elevation: 10,
  },
  menuSection: {
    paddingHorizontal: 14,
    paddingTop: 6,
    paddingBottom: 10,
    gap: 8,
  },
  menuSectionLabel: {
    fontSize: 11,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.6,
  },
  divider: {
    height: 1,
    marginVertical: 4,
  },
  menuItem: {
    minHeight: 44,
    paddingHorizontal: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  menuItemLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    flex: 1,
  },
  menuItemLabel: {
    fontSize: 14,
    fontWeight: '600',
  },
  badge: {
    borderRadius: Radius.pill,
    paddingHorizontal: 7,
    paddingVertical: 2,
    minWidth: 22,
    alignItems: 'center',
  },
  badgeText: {
    color: Colors.brand.navy,
    fontSize: 11,
    fontWeight: '800',
  },
});
