import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { useColorScheme } from 'react-native';

import {
  Colors,
  type AppPalette,
  type ResolvedColorScheme,
  type ThemePreference,
} from '@/constants/colors';
import {
  loadThemePreference,
  saveThemePreference,
} from '@/services/theme-storage';

interface ThemeContextValue {
  preference: ThemePreference;
  scheme: ResolvedColorScheme;
  isDark: boolean;
  palette: AppPalette;
  hydrated: boolean;
  setPreference: (next: ThemePreference) => void;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);

export function resolveColorScheme(
  preference: ThemePreference,
  systemScheme: 'light' | 'dark' | null | undefined,
): ResolvedColorScheme {
  if (preference === 'light' || preference === 'dark') {
    return preference;
  }
  return systemScheme === 'dark' ? 'dark' : 'light';
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const systemScheme = useColorScheme();
  const [preference, setPreferenceState] = useState<ThemePreference>('system');
  const [hydrated, setHydrated] = useState(false);

  useEffect(() => {
    let active = true;
    void loadThemePreference().then((stored) => {
      if (!active) return;
      setPreferenceState(stored);
      setHydrated(true);
    });
    return () => {
      active = false;
    };
  }, []);

  const setPreference = useCallback((next: ThemePreference) => {
    setPreferenceState(next);
    void saveThemePreference(next);
  }, []);

  const scheme = resolveColorScheme(preference, systemScheme);
  const isDark = scheme === 'dark';
  const palette = isDark ? Colors.dark : Colors.light;

  const value = useMemo<ThemeContextValue>(
    () => ({
      preference,
      scheme,
      isDark,
      palette,
      hydrated,
      setPreference,
    }),
    [preference, scheme, isDark, palette, hydrated, setPreference],
  );

  return (
    <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>
  );
}

export function useTheme(): ThemeContextValue {
  const ctx = useContext(ThemeContext);
  if (!ctx) {
    throw new Error('useTheme must be used within a ThemeProvider.');
  }
  return ctx;
}
