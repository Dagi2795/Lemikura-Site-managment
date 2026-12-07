import React, { useEffect } from 'react';
import { ActivityIndicator, Image, StyleSheet, Text, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { APP_NAME } from '@repo/shared-types';
import { apiClient } from './src/lib/api';
import { AppNavigator } from './src/navigation/AppNavigator';
import { useAuthStore } from './src/store/authStore';
import { colors } from './src/theme/tokens';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 1,
      staleTime: 10_000,
    },
  },
});

export default function App() {
  const initialized = useAuthStore((s) => s.initialized);
  const hydrateTokens = useAuthStore((s) => s.hydrateTokens);
  const setUser = useAuthStore((s) => s.setUser);
  const clearSession = useAuthStore((s) => s.clearSession);
  const setInitialized = useAuthStore((s) => s.setInitialized);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const { accessToken, refreshToken } = await hydrateTokens();
        if (accessToken || refreshToken) {
          const me = await apiClient.auth.me();
          if (!cancelled) {
            setUser(me);
          }
        }
      } catch {
        if (!cancelled) {
          await clearSession();
        }
      } finally {
        if (!cancelled) {
          setInitialized(true);
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [clearSession, hydrateTokens, setInitialized, setUser]);

  return (
    <SafeAreaProvider>
      <QueryClientProvider client={queryClient}>
        <StatusBar style="dark" />
        {!initialized ? (
          <View style={styles.splash}>
            <Image
              source={require('./assets/splash-icon.png')}
              style={styles.splashLogo}
              resizeMode="contain"
            />
            <ActivityIndicator size="large" color={colors.primary} />
            <Text style={styles.splashText}>{APP_NAME}</Text>
          </View>
        ) : (
          <AppNavigator />
        )}
      </QueryClientProvider>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  splash: {
    flex: 1,
    backgroundColor: colors.background,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 14,
  },
  splashLogo: {
    width: 112,
    height: 112,
    borderRadius: 24,
  },
  splashText: {
    fontSize: 18,
    fontWeight: '700',
    color: colors.primary,
  },
});
