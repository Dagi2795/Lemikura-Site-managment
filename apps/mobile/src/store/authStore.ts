import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';
import { create } from 'zustand';
import type { AuthTokensResponse, AuthUserDto, PermissionKey } from '@repo/shared-types';

const ACCESS_TOKEN_KEY = 'ethiositetrack_access_token';
const REFRESH_TOKEN_KEY = 'ethiositetrack_refresh_token';

async function saveSecure(key: string, value: string): Promise<void> {
  if (Platform.OS === 'web') {
    return;
  }
  await SecureStore.setItemAsync(key, value);
}

async function readSecure(key: string): Promise<string | null> {
  if (Platform.OS === 'web') {
    return null;
  }
  return SecureStore.getItemAsync(key);
}

async function deleteSecure(key: string): Promise<void> {
  if (Platform.OS === 'web') {
    return;
  }
  await SecureStore.deleteItemAsync(key);
}

interface AuthState {
  initialized: boolean;
  accessToken: string | null;
  refreshToken: string | null;
  user: AuthUserDto | null;
  setSession: (tokens: AuthTokensResponse) => Promise<void>;
  setUser: (user: AuthUserDto | null) => void;
  markPasswordChanged: () => void;
  clearSession: () => Promise<void>;
  hydrateTokens: () => Promise<{ accessToken: string | null; refreshToken: string | null }>;
  setInitialized: (initialized: boolean) => void;
}

export const useAuthStore = create<AuthState>((set) => ({
  initialized: false,
  accessToken: null,
  refreshToken: null,
  user: null,

  setSession: async (tokens: AuthTokensResponse) => {
    await saveSecure(ACCESS_TOKEN_KEY, tokens.accessToken);
    await saveSecure(REFRESH_TOKEN_KEY, tokens.refreshToken);
    set({
      accessToken: tokens.accessToken,
      refreshToken: tokens.refreshToken,
      user: tokens.user,
      initialized: true,
    });
  },

  setUser: (user) => set({ user }),

  markPasswordChanged: () =>
    set((state) => ({
      user: state.user ? { ...state.user, mustChangePassword: false } : null,
    })),

  clearSession: async () => {
    await deleteSecure(ACCESS_TOKEN_KEY);
    await deleteSecure(REFRESH_TOKEN_KEY);
    set({
      accessToken: null,
      refreshToken: null,
      user: null,
      initialized: true,
    });
  },

  hydrateTokens: async () => {
    const [accessToken, refreshToken] = await Promise.all([
      readSecure(ACCESS_TOKEN_KEY),
      readSecure(REFRESH_TOKEN_KEY),
    ]);
    set({ accessToken, refreshToken });
    return { accessToken, refreshToken };
  },

  setInitialized: (initialized) => set({ initialized }),
}));

export function hasPermission(user: AuthUserDto | null, perm: PermissionKey): boolean {
  if (!user) return false;
  return user.permissions.includes(perm);
}

export function hasAnyPermission(user: AuthUserDto | null, perms: PermissionKey[]): boolean {
  if (!user) return false;
  return perms.some((p) => user.permissions.includes(p));
}
