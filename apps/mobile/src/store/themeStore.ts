import * as SecureStore from 'expo-secure-store';
import { create } from 'zustand';

export type ThemePreference = 'system' | 'light' | 'dark';

const THEME_STORAGE_KEY = 'lemikura_theme_preference';

interface ThemeState {
  preference: ThemePreference;
  hydrated: boolean;
  setPreference: (preference: ThemePreference) => Promise<void>;
  hydrateTheme: () => Promise<ThemePreference>;
}

export const useThemeStore = create<ThemeState>((set) => ({
  preference: 'system',
  hydrated: false,
  async setPreference(preference) {
    set({ preference });
    try {
      await SecureStore.setItemAsync(THEME_STORAGE_KEY, preference);
    } catch {
      // Ignore storage write failures (keeps in-memory choice active)
    }
  },
  async hydrateTheme() {
    try {
      const saved = await SecureStore.getItemAsync(THEME_STORAGE_KEY);
      if (saved === 'light' || saved === 'dark' || saved === 'system') {
        set({ preference: saved, hydrated: true });
        return saved;
      }
    } catch {
      // Fall back to system default
    }
    set({ preference: 'system', hydrated: true });
    return 'system';
  },
}));
