import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Animated,
  AppState,
  Easing,
  Platform,
  View,
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { QueryClient, QueryClientProvider, focusManager } from '@tanstack/react-query';
import { ApiClientError } from '@repo/api-client';
import { LaunchSplash } from './src/components/LaunchSplash';
import { UpdatePrompt } from './src/components/UpdatePrompt';
import { apiClient } from './src/lib/api';
import { AppNavigator } from './src/navigation/AppNavigator';
import { useAuthStore } from './src/store/authStore';
import { ThemeProvider, useAppTheme } from './src/theme/ThemeProvider';
import { createThemedStyles } from './src/theme/tokens';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 1,
      staleTime: 0,
      refetchOnMount: 'always',
      refetchOnWindowFocus: true,
      refetchOnReconnect: true,
      refetchInterval: 8_000,
      refetchIntervalInBackground: false,
    },
  },
});

const useStyles = createThemedStyles((c) => ({
  root: {
    flex: 1,
    backgroundColor: c.background,
  },
  appLayer: {
    flex: 1,
  },
}));

function AppShell() {
  const { resolved } = useAppTheme();
  const styles = useStyles();
  const initialized = useAuthStore((s) => s.initialized);
  const hydrateTokens = useAuthStore((s) => s.hydrateTokens);
  const setUser = useAuthStore((s) => s.setUser);
  const clearSession = useAuthStore((s) => s.clearSession);
  const setInitialized = useAuthStore((s) => s.setInitialized);

  const [splashDismissed, setSplashDismissed] = useState(false);
  const [darkSplashBg, setDarkSplashBg] = useState(false);

  const appScale = useRef(new Animated.Value(0.95)).current;
  const appOpacity = useRef(new Animated.Value(0)).current;

  const handleRevealStart = useCallback(() => {
    Animated.parallel([
      Animated.spring(appScale, {
        toValue: 1,
        friction: 8,
        tension: 58,
        useNativeDriver: true,
      }),
      Animated.timing(appOpacity, {
        toValue: 1,
        duration: 380,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
    ]).start();
  }, [appOpacity, appScale]);

  const handleSplashComplete = useCallback(() => {
    appScale.setValue(1);
    appOpacity.setValue(1);
    setSplashDismissed(true);
  }, [appOpacity, appScale]);

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (status) => {
      if (Platform.OS !== 'web') {
        focusManager.setFocused(status === 'active');
      }
    });
    return () => subscription.remove();
  }, []);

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
      } catch (error) {
        if (
          !cancelled &&
          error instanceof ApiClientError &&
          (error.statusCode === 401 || error.statusCode === 403)
        ) {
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

  const statusBarStyle =
    !splashDismissed && darkSplashBg
      ? 'light'
      : resolved === 'dark'
        ? 'light'
        : 'dark';

  return (
    <QueryClientProvider client={queryClient}>
      <StatusBar style={statusBarStyle} />
      <View style={styles.root}>
        <Animated.View
          style={[
            styles.appLayer,
            !splashDismissed
              ? {
                  opacity: appOpacity,
                  transform: [{ scale: appScale }],
                }
              : null,
          ]}
        >
          {initialized ? <AppNavigator /> : null}
          {initialized ? <UpdatePrompt /> : null}
        </Animated.View>

        {!splashDismissed ? (
          <LaunchSplash
            initialized={initialized}
            onPhaseChange={setDarkSplashBg}
            onRevealStart={handleRevealStart}
            onComplete={handleSplashComplete}
          />
        ) : null}
      </View>
    </QueryClientProvider>
  );
}

export default function App() {
  return (
    <SafeAreaProvider>
      <ThemeProvider>
        <AppShell />
      </ThemeProvider>
    </SafeAreaProvider>
  );
}
