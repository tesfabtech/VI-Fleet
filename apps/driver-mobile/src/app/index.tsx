import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  View,
  useColorScheme,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Colors } from '@/constants/colors';
import { useAuth } from '@/context/AuthContext';

export default function AuthenticatedPlaceholderScreen() {
  const colorScheme = useColorScheme();
  const palette = colorScheme === 'dark' ? Colors.dark : Colors.light;
  const { user, organization, driver, signOut, isSigningOut } = useAuth();

  return (
    <SafeAreaView
      style={[styles.safeArea, { backgroundColor: palette.background }]}
    >
      <View style={styles.container}>
        <View
          style={[
            styles.card,
            {
              backgroundColor: palette.surface,
              borderColor: palette.border,
            },
          ]}
        >
          <View
            style={[
              styles.badge,
              { backgroundColor: palette.badgeBackground },
            ]}
          >
            <Text style={[styles.badgeText, { color: palette.badgeText }]}>
              Session Active
            </Text>
          </View>

          <Text style={[styles.title, { color: palette.text }]}>
            VI-Fleet Driver
          </Text>

          <Text style={[styles.subtitle, { color: palette.textSecondary }]}>
            Signed in successfully. Driver dashboard and trip workflows will be
            added in subsequent phases.
          </Text>

          <View
            style={[
              styles.infoBox,
              {
                backgroundColor: palette.background,
                borderColor: palette.border,
              },
            ]}
          >
            <InfoRow
              label="Driver"
              value={
                driver
                  ? `${driver.firstName} ${driver.lastName}`.trim()
                  : (user?.name ?? '—')
              }
              textColor={palette.text}
              labelColor={palette.textSecondary}
            />
            <InfoRow
              label="Email"
              value={user?.email ?? '—'}
              textColor={palette.text}
              labelColor={palette.textSecondary}
            />
            <InfoRow
              label="Organization"
              value={organization?.name ?? '—'}
              textColor={palette.text}
              labelColor={palette.textSecondary}
            />
            <InfoRow
              label="License"
              value={driver?.licenseNumber ?? '—'}
              textColor={palette.text}
              labelColor={palette.textSecondary}
            />
          </View>

          <Pressable
            onPress={() => {
              void signOut();
            }}
            disabled={isSigningOut}
            accessibilityRole="button"
            style={({ pressed }) => [
              styles.logoutButton,
              {
                backgroundColor: Colors.brand.navy,
                opacity: isSigningOut ? 0.7 : pressed ? 0.88 : 1,
              },
            ]}
          >
            {isSigningOut ? (
              <ActivityIndicator color="#FFFFFF" size="small" />
            ) : (
              <Text style={styles.logoutText}>Sign Out</Text>
            )}
          </Pressable>

          <View style={styles.accentBar} />
        </View>
      </View>
    </SafeAreaView>
  );
}

function InfoRow({
  label,
  value,
  textColor,
  labelColor,
}: {
  label: string;
  value: string;
  textColor: string;
  labelColor: string;
}) {
  return (
    <View style={styles.infoRow}>
      <Text style={[styles.infoLabel, { color: labelColor }]}>{label}</Text>
      <Text style={[styles.infoValue, { color: textColor }]} numberOfLines={1}>
        {value}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
  },
  container: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 24,
  },
  card: {
    width: '100%',
    maxWidth: 420,
    borderRadius: 20,
    borderWidth: 1,
    paddingHorizontal: 24,
    paddingVertical: 32,
    alignItems: 'center',
  },
  badge: {
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 6,
    marginBottom: 14,
  },
  badgeText: {
    fontSize: 12,
    fontWeight: '600',
    letterSpacing: 0.4,
    textTransform: 'uppercase',
  },
  title: {
    fontSize: 28,
    fontWeight: '700',
    letterSpacing: -0.5,
    textAlign: 'center',
    marginBottom: 10,
  },
  subtitle: {
    fontSize: 14,
    lineHeight: 20,
    textAlign: 'center',
    marginBottom: 20,
  },
  infoBox: {
    width: '100%',
    borderRadius: 14,
    borderWidth: 1,
    padding: 16,
    gap: 10,
    marginBottom: 22,
  },
  infoRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 12,
  },
  infoLabel: {
    fontSize: 13,
    fontWeight: '500',
  },
  infoValue: {
    fontSize: 13,
    fontWeight: '600',
    flexShrink: 1,
    textAlign: 'right',
  },
  logoutButton: {
    width: '100%',
    borderRadius: 12,
    paddingVertical: 14,
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 50,
  },
  logoutText: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '600',
  },
  accentBar: {
    width: 48,
    height: 4,
    borderRadius: 2,
    backgroundColor: Colors.brand.amber,
    marginTop: 24,
  },
});
