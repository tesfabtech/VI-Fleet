/**
 * Centralized VI-Fleet Mobile Theme Palette.
 *
 * - Light theme reuses the exact VI-Fleet web palette from `app/globals.css`
 *   (`--vi-navy`, `--vi-blue`, `--vi-amber`, `--vi-light`, `--vi-white`,
 *   default `--vi-accent-*` blue scale, and Tailwind slate/semantic values).
 * - Dark theme preserves the existing mobile driver app dark palette.
 */
export const Colors = {
  brand: {
    navy: '#142B45',
    blue: '#245B85',
    amber: '#E6A23C',
    white: '#FFFFFF',
  },
  light: {
    // Backgrounds & surfaces (from web app/globals.css)
    background: '#F4F6F8', // --vi-light
    surface: '#FFFFFF', // --vi-white
    surfaceMuted: '#F1F5F9', // slate-100
    surfaceSubtle: '#F8FAFC', // slate-50
    // Borders & dividers
    border: '#E2E8F0', // slate-200
    borderStrong: '#CBD5E1', // slate-300
    // Typography
    text: '#142B45', // --foreground / --vi-navy
    textSecondary: '#475569', // slate-600
    textMuted: '#64748B', // slate-500
    // Actions
    primaryBg: '#142B45', // --vi-navy
    primaryText: '#FFFFFF',
    secondaryBg: '#FFFFFF',
    secondaryBorder: '#CBD5E1', // slate-300
    secondaryText: '#142B45',
    accentBg: '#2563EB', // --vi-accent-600
    accentPressed: '#1D4ED8', // --vi-accent-700
    accentText: '#FFFFFF',
    link: '#245B85', // --vi-blue
    // Inputs
    inputBg: '#FFFFFF',
    inputBorder: '#CBD5E1', // slate-300
    placeholder: '#94A3B8', // slate-400
    // Header & Navigation
    headerBg: '#142B45', // matches web components/driver/driver-header.tsx
    headerText: '#FFFFFF',
    headerSubtext: '#CBD5E1', // slate-300
    headerBorder: '#1E3A5F',
    headerControlBg: 'rgba(255, 255, 255, 0.12)',
    tabBarBg: '#FFFFFF',
    tabBarBorder: '#E2E8F0',
    tabBarActive: '#142B45',
    tabBarInactive: '#64748B',
    tabBarActivePill: '#EFF6FF', // --vi-accent-50
    // Overlay / modal
    overlay: 'rgba(15, 23, 42, 0.52)',
    // Badges & semantic states
    badgeBackground: '#EFF6FF', // --vi-accent-50
    badgeText: '#1E40AF', // --vi-accent-800
    successBg: '#ECFDF5',
    successText: '#065F46',
    successBorder: '#A7F3D0',
    warningBg: '#FFFBEB',
    warningText: '#92400E',
    warningBorder: '#FDE68A',
    dangerBg: '#FEF2F2',
    dangerText: '#991B1B',
    dangerBorder: '#FECACA',
    infoBg: '#EFF6FF',
    infoText: '#1E40AF',
    infoBorder: '#BFDBFE',
    neutralBg: '#F1F5F9',
    neutralText: '#334155',
    neutralBorder: '#CBD5E1',
  },
  dark: {
    // Existing dark-mode palette preserved
    background: '#0B1220',
    surface: '#142235',
    surfaceMuted: '#1B2D45',
    surfaceSubtle: '#0F1A2B',
    border: '#24364E',
    borderStrong: '#334B69',
    text: '#F4F6F8',
    textSecondary: '#A8B7C7',
    textMuted: '#7E93AA',
    // Actions
    primaryBg: '#245B85',
    primaryText: '#FFFFFF',
    secondaryBg: '#1B2D45',
    secondaryBorder: '#24364E',
    secondaryText: '#F4F6F8',
    accentBg: '#245B85',
    accentPressed: '#1E4D71',
    accentText: '#FFFFFF',
    link: '#8EC5F0',
    // Inputs
    inputBg: '#0B1220',
    inputBorder: '#24364E',
    placeholder: '#7E93AA',
    // Header & Navigation
    headerBg: '#142235',
    headerText: '#F4F6F8',
    headerSubtext: '#A8B7C7',
    headerBorder: '#24364E',
    headerControlBg: 'rgba(255, 255, 255, 0.08)',
    tabBarBg: '#142235',
    tabBarBorder: '#24364E',
    tabBarActive: '#E6A23C',
    tabBarInactive: '#7E93AA',
    tabBarActivePill: '#1C3552',
    // Overlay / modal
    overlay: 'rgba(5, 10, 18, 0.72)',
    // Existing dark badges & semantic states preserved
    badgeBackground: '#1C3552',
    badgeText: '#8EC5F0',
    successBg: '#064E3B',
    successText: '#A7F3D0',
    successBorder: '#065F46',
    warningBg: '#451A03',
    warningText: '#FCD34D',
    warningBorder: '#92400E',
    dangerBg: '#3B1A1E',
    dangerText: '#FCA5A5',
    dangerBorder: '#7F1D1D',
    infoBg: '#172554',
    infoText: '#93C5FD',
    infoBorder: '#1E40AF',
    neutralBg: '#1E293B',
    neutralText: '#CBD5E1',
    neutralBorder: '#334155',
  },
} as const;

export type AppPalette = typeof Colors.light | typeof Colors.dark;
export type ResolvedColorScheme = 'light' | 'dark';
export type ThemePreference = 'system' | 'light' | 'dark';

export const Spacing = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  xxl: 24,
} as const;

export const Radius = {
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  sheet: 24,
  pill: 999,
} as const;

export const Typography = {
  screenTitle: { fontSize: 21, fontWeight: '800' as const, letterSpacing: -0.3 },
  sectionLabel: {
    fontSize: 11,
    fontWeight: '700' as const,
    letterSpacing: 0.6,
    textTransform: 'uppercase' as const,
  },
  cardTitle: { fontSize: 15, fontWeight: '700' as const, lineHeight: 20 },
  body: { fontSize: 14, fontWeight: '400' as const, lineHeight: 20 },
  bodySmall: { fontSize: 13, fontWeight: '400' as const, lineHeight: 18 },
  caption: { fontSize: 11, fontWeight: '600' as const },
} as const;
