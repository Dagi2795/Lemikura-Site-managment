import React, { createContext, useContext, useEffect } from 'react';
import { useColorScheme } from 'react-native';
import { useThemeStore, type ThemePreference } from '../store/themeStore';
import {
  applyThemeColors,
  notifyThemeListeners,
  type ResolvedTheme,
} from './tokens';

interface ThemeContextValue {
  preference: ThemePreference;
  resolved: ResolvedTheme;
  setPreference: (pref: ThemePreference) => Promise<void>;
}

const ThemeContext = createContext<ThemeContextValue>({
  preference: 'system',
  resolved: 'light',
  setPreference: async () => undefined,
});

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const preference = useThemeStore((s) => s.preference);
  const setPreference = useThemeStore((s) => s.setPreference);
  const hydrateTheme = useThemeStore((s) => s.hydrateTheme);
  const systemScheme = useColorScheme();

  useEffect(() => {
    void hydrateTheme();
  }, [hydrateTheme]);

  const resolved: ResolvedTheme =
    preference === 'system'
      ? systemScheme === 'dark'
        ? 'dark'
        : 'light'
      : preference;

  // Apply palette synchronously so newly mounted trees see the right colors immediately
  applyThemeColors(resolved);

  // Notify already-mounted screens using `createThemedStyles` after render completes
  useEffect(() => {
    notifyThemeListeners();
  }, [resolved]);

  return (
    <ThemeContext.Provider value={{ preference, resolved, setPreference }}>
      {children}
    </ThemeContext.Provider>
  );
}

export function useAppTheme(): ThemeContextValue {
  return useContext(ThemeContext);
}
