import { SymbolView } from 'expo-symbols';
import { useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AppBrandLogo } from '@/components/ui/AppBrandLogo';
import { Colors, Radius } from '@/constants/colors';
import { useAuth } from '@/context/AuthContext';
import { useTheme } from '@/context/ThemeContext';

export default function LoginScreen() {
  const { palette } = useTheme();
  const { signIn, error, clearError } = useAuth();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const displayedError = localError ?? error;

  const handleSubmit = async () => {
    const trimmedEmail = email.trim();
    if (!trimmedEmail || !password) {
      setLocalError('Enter your email and password to continue.');
      return;
    }

    setLocalError(null);
    clearError();
    setSubmitting(true);

    try {
      await signIn(trimmedEmail, password);
    } catch {
      // AuthContext stores and displays the error message.
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <SafeAreaView
      style={[styles.safeArea, { backgroundColor: palette.background }]}
    >
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      >
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.brandBlock}>
            <AppBrandLogo size={68} borderColor={palette.border} />
            <Text style={[styles.title, { color: palette.text }]}>
              VI-Fleet
            </Text>
            <View
              style={[
                styles.roleBadge,
                { backgroundColor: palette.badgeBackground },
              ]}
            >
              <Text style={[styles.roleBadgeText, { color: palette.badgeText }]}>
                Driver App
              </Text>
            </View>
          </View>

          <View
            style={[
              styles.card,
              {
                backgroundColor: palette.surface,
                borderColor: palette.border,
              },
            ]}
          >
            <Text style={[styles.heading, { color: palette.text }]}>
              Sign in
            </Text>
            <Text style={[styles.subtitle, { color: palette.textSecondary }]}>
              Use your organization driver account.
            </Text>

            {displayedError ? (
              <View
                accessibilityRole="alert"
                style={[
                  styles.errorBanner,
                  {
                    backgroundColor: palette.dangerBg,
                    borderColor: palette.dangerBorder,
                  },
                ]}
              >
                <SymbolView
                  name={{
                    ios: 'exclamationmark.circle.fill',
                    android: 'error_outline',
                    web: 'error_outline',
                  }}
                  tintColor={palette.dangerText}
                  size={16}
                />
                <Text style={[styles.errorText, { color: palette.dangerText }]}>
                  {displayedError}
                </Text>
              </View>
            ) : null}

            <View style={styles.fieldGroup}>
              <Text style={[styles.label, { color: palette.text }]}>Email</Text>
              <TextInput
                value={email}
                onChangeText={(text) => {
                  setEmail(text);
                  if (localError) setLocalError(null);
                  if (error) clearError();
                }}
                placeholder="driver@organization.com"
                placeholderTextColor={palette.placeholder}
                autoCapitalize="none"
                autoCorrect={false}
                autoComplete="email"
                keyboardType="email-address"
                textContentType="emailAddress"
                editable={!submitting}
                returnKeyType="next"
                style={[
                  styles.input,
                  {
                    color: palette.text,
                    borderColor: palette.inputBorder,
                    backgroundColor: palette.inputBg,
                  },
                ]}
              />
            </View>

            <View style={styles.fieldGroup}>
              <Text style={[styles.label, { color: palette.text }]}>
                Password
              </Text>
              <View style={styles.passwordRow}>
                <TextInput
                  value={password}
                  onChangeText={(text) => {
                    setPassword(text);
                    if (localError) setLocalError(null);
                    if (error) clearError();
                  }}
                  placeholder="Enter password"
                  placeholderTextColor={palette.placeholder}
                  secureTextEntry={!showPassword}
                  autoCapitalize="none"
                  autoCorrect={false}
                  autoComplete="password"
                  textContentType="password"
                  editable={!submitting}
                  returnKeyType="done"
                  onSubmitEditing={() => {
                    void handleSubmit();
                  }}
                  style={[
                    styles.input,
                    styles.passwordInput,
                    {
                      color: palette.text,
                      borderColor: palette.inputBorder,
                      backgroundColor: palette.inputBg,
                    },
                  ]}
                />
                <Pressable
                  onPress={() => setShowPassword((prev) => !prev)}
                  disabled={submitting}
                  hitSlop={6}
                  style={styles.toggleButton}
                  accessibilityRole="button"
                  accessibilityLabel={
                    showPassword ? 'Hide password' : 'Show password'
                  }
                >
                  <SymbolView
                    name={{
                      ios: showPassword ? 'eye.slash.fill' : 'eye.fill',
                      android: showPassword ? 'visibility_off' : 'visibility',
                      web: showPassword ? 'visibility_off' : 'visibility',
                    }}
                    tintColor={palette.textSecondary}
                    size={20}
                  />
                </Pressable>
              </View>
            </View>

            <Pressable
              onPress={() => {
                void handleSubmit();
              }}
              disabled={submitting}
              accessibilityRole="button"
              style={({ pressed }) => [
                styles.submitButton,
                {
                  backgroundColor: palette.primaryBg,
                  opacity: submitting ? 0.72 : pressed ? 0.88 : 1,
                },
              ]}
            >
              {submitting ? (
                <ActivityIndicator color={palette.primaryText} size="small" />
              ) : (
                <Text
                  style={[styles.submitText, { color: palette.primaryText }]}
                >
                  Sign In
                </Text>
              )}
            </Pressable>

            <View style={styles.accentBar} />
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
  },
  flex: {
    flex: 1,
  },
  scrollContent: {
    flexGrow: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 20,
    paddingVertical: 28,
    gap: 20,
  },
  brandBlock: {
    alignItems: 'center',
    gap: 8,
  },
  title: {
    fontSize: 28,
    fontWeight: '800',
    letterSpacing: -0.5,
  },
  roleBadge: {
    borderRadius: Radius.pill,
    paddingHorizontal: 12,
    paddingVertical: 4,
  },
  roleBadgeText: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.5,
    textTransform: 'uppercase',
  },
  card: {
    width: '100%',
    maxWidth: 420,
    borderRadius: Radius.xl,
    borderWidth: 1,
    paddingHorizontal: 22,
    paddingVertical: 26,
  },
  heading: {
    fontSize: 20,
    fontWeight: '800',
    letterSpacing: -0.3,
  },
  subtitle: {
    fontSize: 13,
    lineHeight: 18,
    marginTop: 4,
    marginBottom: 20,
  },
  errorBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderWidth: 1,
    borderRadius: Radius.md,
    paddingHorizontal: 12,
    paddingVertical: 10,
    marginBottom: 16,
  },
  errorText: {
    flex: 1,
    fontSize: 13,
    lineHeight: 18,
    fontWeight: '500',
  },
  fieldGroup: {
    marginBottom: 14,
  },
  label: {
    fontSize: 13,
    fontWeight: '700',
    marginBottom: 6,
  },
  input: {
    borderWidth: 1,
    borderRadius: Radius.md,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 15,
    minHeight: 48,
  },
  passwordRow: {
    position: 'relative',
    justifyContent: 'center',
  },
  passwordInput: {
    paddingRight: 50,
  },
  toggleButton: {
    position: 'absolute',
    right: 8,
    width: 38,
    height: 38,
    alignItems: 'center',
    justifyContent: 'center',
  },
  submitButton: {
    borderRadius: Radius.md,
    paddingVertical: 14,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 8,
    minHeight: 50,
  },
  submitText: {
    fontSize: 15,
    fontWeight: '700',
  },
  accentBar: {
    alignSelf: 'center',
    width: 44,
    height: 4,
    borderRadius: 2,
    backgroundColor: Colors.brand.amber,
    marginTop: 22,
  },
});
