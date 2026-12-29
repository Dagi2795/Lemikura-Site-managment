import { useSyncExternalStore } from 'react';
import { StyleSheet, type ViewStyle, type TextStyle, type ImageStyle } from 'react-native';

export type ResolvedTheme = 'light' | 'dark';

export interface ThemePalette {
  primary: string;
  onPrimary: string;
  primaryContainer: string;
  onPrimaryContainer: string;
  secondary: string;
  onSecondary: string;
  secondaryContainer: string;
  onSecondaryContainer: string;
  accent: string;
  onAccent: string;
  accentContainer: string;
  onAccentContainer: string;
  background: string;
  onBackground: string;
  surface: string;
  surfaceLowest: string;
  surfaceLow: string;
  surfaceContainer: string;
  surfaceHigh: string;
  onSurface: string;
  onSurfaceVariant: string;
  outline: string;
  outlineVariant: string;
  success: string;
  onSuccess: string;
  successContainer: string;
  onSuccessContainer: string;
  warning: string;
  onWarning: string;
  warningContainer: string;
  onWarningContainer: string;
  error: string;
  onError: string;
  errorContainer: string;
  onErrorContainer: string;
  // Semantic subtle borders & hero banner fill tuned per light/dark theme
  primaryBorder: string;
  accentBorder: string;
  warningBorder: string;
  errorBorder: string;
  heroSurface: string;
  heroBorder: string;
}

export const lightColors: ThemePalette = {
  primary: '#312E81',
  onPrimary: '#FFFFFF',
  primaryContainer: '#EEF2FF',
  onPrimaryContainer: '#312E81',
  secondary: '#4F46E5',
  onSecondary: '#FFFFFF',
  secondaryContainer: '#E0E7FF',
  onSecondaryContainer: '#3730A3',
  accent: '#059669',
  onAccent: '#FFFFFF',
  accentContainer: '#D1FAE5',
  onAccentContainer: '#065F46',
  background: '#F8FAFC',
  onBackground: '#0F172A',
  surface: '#F8FAFC',
  surfaceLowest: '#FFFFFF',
  surfaceLow: '#F8FAFC',
  surfaceContainer: '#F1F5F9',
  surfaceHigh: '#E2E8F0',
  onSurface: '#0F172A',
  onSurfaceVariant: '#64748B',
  outline: '#94A3B8',
  outlineVariant: '#E2E8F0',
  success: '#059669',
  onSuccess: '#FFFFFF',
  successContainer: '#D1FAE5',
  onSuccessContainer: '#065F46',
  warning: '#D97706',
  onWarning: '#FFFFFF',
  warningContainer: '#FEF3C7',
  onWarningContainer: '#92400E',
  error: '#E11D48',
  onError: '#FFFFFF',
  errorContainer: '#FFE4E6',
  onErrorContainer: '#9F1239',
  primaryBorder: '#C7D2FE',
  accentBorder: '#A7F3D0',
  warningBorder: '#FDE68A',
  errorBorder: '#FECDD3',
  heroSurface: '#312E81',
  heroBorder: 'rgba(255, 255, 255, 0.14)',
};

// Rich deep slate-navy & indigo dark theme
export const darkColors: ThemePalette = {
  primary: '#6366F1',
  onPrimary: '#FFFFFF',
  primaryContainer: '#1E1B4B',
  onPrimaryContainer: '#C7D2FE',
  secondary: '#818CF8',
  onSecondary: '#0F172A',
  secondaryContainer: '#312E81',
  onSecondaryContainer: '#E0E7FF',
  accent: '#10B981',
  onAccent: '#FFFFFF',
  accentContainer: '#064E3B',
  onAccentContainer: '#A7F3D0',
  background: '#0B1120',
  onBackground: '#F8FAFC',
  surface: '#0B1120',
  surfaceLowest: '#111827',
  surfaceLow: '#0F172A',
  surfaceContainer: '#1E293B',
  surfaceHigh: '#334155',
  onSurface: '#F8FAFC',
  onSurfaceVariant: '#94A3B8',
  outline: '#64748B',
  outlineVariant: '#273449',
  success: '#10B981',
  onSuccess: '#FFFFFF',
  successContainer: '#064E3B',
  onSuccessContainer: '#A7F3D0',
  warning: '#F59E0B',
  onWarning: '#0F172A',
  warningContainer: '#451A03',
  onWarningContainer: '#FDE68A',
  error: '#F43F5E',
  onError: '#FFFFFF',
  errorContainer: '#4C0519',
  onErrorContainer: '#FECDD3',
  primaryBorder: '#3730A3',
  accentBorder: '#065F46',
  warningBorder: '#92400E',
  errorBorder: '#9F1239',
  heroSurface: '#1E1B4B',
  heroBorder: '#312E81',
};

let activeTheme: ResolvedTheme = 'light';
const themeListeners = new Set<() => void>();

function subscribeTheme(listener: () => void): () => void {
  themeListeners.add(listener);
  return () => {
    themeListeners.delete(listener);
  };
}

export function notifyThemeListeners(): void {
  themeListeners.forEach((fn) => fn());
}

// Mutable palette used to read individual color strings (never passed whole as a style object)
export const colors: ThemePalette = { ...lightColors };

export const spacing = {
  xs: 4,
  sm: 8,
  md: 16,
  lg: 24,
  xl: 32,
} as const;

export const radii = {
  sm: 8,
  default: 10,
  md: 14,
  lg: 18,
  full: 9999,
} as const;

// Immutable frozen-safe shadow tokens (never mutate objects passed to `style`)
export const lightCardShadow = Object.freeze({
  shadowColor: '#312E81',
  shadowOffset: { width: 0, height: 3 },
  shadowOpacity: 0.06,
  shadowRadius: 10,
  elevation: 2,
});

export const darkCardShadow = Object.freeze({
  shadowColor: '#000000',
  shadowOffset: { width: 0, height: 4 },
  shadowOpacity: 0.32,
  shadowRadius: 12,
  elevation: 3,
});

export const cardShadow = lightCardShadow;

export function getCardShadow() {
  return activeTheme === 'dark' ? darkCardShadow : lightCardShadow;
}

export function getActiveTheme(): ResolvedTheme {
  return activeTheme;
}

export function applyThemeColors(theme: ResolvedTheme): void {
  activeTheme = theme;
  Object.assign(colors, theme === 'dark' ? darkColors : lightColors);
}

type NamedStyles<T> = { [P in keyof T]: ViewStyle | TextStyle | ImageStyle };

/**
 * Rebuilds a StyleSheet lazily whenever the resolved theme switches
 * (light <-> dark) with zero flicker and zero navigation reset.
 */
export function createThemedStyles<T extends NamedStyles<T>>(
  factory: (c: ThemePalette) => T,
): () => T {
  let cachedTheme: ResolvedTheme | null = null;
  let cachedSheet: T | null = null;

  return () => {
    const theme = useSyncExternalStore(subscribeTheme, getActiveTheme, getActiveTheme);
    if (!cachedSheet || cachedTheme !== theme) {
      cachedTheme = theme;
      cachedSheet = StyleSheet.create(factory(colors));
    }
    return cachedSheet;
  };
}
