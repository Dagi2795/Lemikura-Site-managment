import React, { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  Easing,
  Image,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { APP_NAME, DEFAULT_SUB_CITY } from '@repo/shared-types';
import { apiClient } from './src/lib/api';
import { AppNavigator } from './src/navigation/AppNavigator';
import { useAuthStore } from './src/store/authStore';
import { cardShadow, colors, radii } from './src/theme/tokens';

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

  const [introFinished, setIntroFinished] = useState(false);
  const [splashDismissed, setSplashDismissed] = useState(false);

  const logoScale = useRef(new Animated.Value(0.76)).current;
  const logoOpacity = useRef(new Animated.Value(0.25)).current;
  const haloScale = useRef(new Animated.Value(0.8)).current;
  const haloOpacity = useRef(new Animated.Value(0.65)).current;
  const textTranslateY = useRef(new Animated.Value(14)).current;
  const textOpacity = useRef(new Animated.Value(0)).current;
  const overlayOpacity = useRef(new Animated.Value(1)).current;
  const overlayScale = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    Animated.parallel([
      Animated.spring(logoScale, {
        toValue: 1,
        friction: 6,
        tension: 68,
        useNativeDriver: true,
      }),
      Animated.timing(logoOpacity, {
        toValue: 1,
        duration: 280,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
      Animated.timing(haloScale, {
        toValue: 1.55,
        duration: 680,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
      Animated.timing(haloOpacity, {
        toValue: 0,
        duration: 680,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
      Animated.sequence([
        Animated.delay(140),
        Animated.parallel([
          Animated.timing(textTranslateY, {
            toValue: 0,
            duration: 340,
            easing: Easing.out(Easing.cubic),
            useNativeDriver: true,
          }),
          Animated.timing(textOpacity, {
            toValue: 1,
            duration: 340,
            easing: Easing.out(Easing.cubic),
            useNativeDriver: true,
          }),
        ]),
      ]),
    ]).start();

    const timer = setTimeout(() => {
      setIntroFinished(true);
    }, 850);

    return () => clearTimeout(timer);
  }, [haloOpacity, haloScale, logoOpacity, logoScale, textOpacity, textTranslateY]);

  useEffect(() => {
    if (!initialized || !introFinished || splashDismissed) {
      return;
    }

    Animated.parallel([
      Animated.timing(overlayOpacity, {
        toValue: 0,
        duration: 260,
        easing: Easing.inOut(Easing.cubic),
        useNativeDriver: true,
      }),
      Animated.timing(overlayScale, {
        toValue: 1.04,
        duration: 260,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
    ]).start(({ finished }) => {
      if (finished) {
        setSplashDismissed(true);
      }
    });
  }, [initialized, introFinished, overlayOpacity, overlayScale, splashDismissed]);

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
        <View style={styles.root}>
          {initialized ? <AppNavigator /> : null}

          {!splashDismissed ? (
            <Animated.View
              pointerEvents={initialized && introFinished ? 'none' : 'auto'}
              style={[
                StyleSheet.absoluteFill,
                styles.splashOverlay,
                {
                  opacity: overlayOpacity,
                  transform: [{ scale: overlayScale }],
                },
              ]}
            >
              <View style={styles.logoStage}>
                <Animated.View
                  style={[
                    styles.haloRing,
                    {
                      opacity: haloOpacity,
                      transform: [{ scale: haloScale }],
                    },
                  ]}
                />
                <Animated.View
                  style={[
                    styles.logoCard,
                    cardShadow,
                    {
                      opacity: logoOpacity,
                      transform: [{ scale: logoScale }],
                    },
                  ]}
                >
                  <Image
                    source={require('./assets/splash-icon.png')}
                    style={styles.splashLogo}
                    resizeMode="contain"
                  />
                </Animated.View>
              </View>

              <Animated.View
                style={[
                  styles.textBlock,
                  {
                    opacity: textOpacity,
                    transform: [{ translateY: textTranslateY }],
                  },
                ]}
              >
                <Text style={styles.splashText}>{APP_NAME}</Text>
                <Text style={styles.splashSub}>{DEFAULT_SUB_CITY} Sub-City · Field Governance</Text>
              </Animated.View>

              {!initialized ? (
                <ActivityIndicator
                  size="small"
                  color={colors.primary}
                  style={styles.loader}
                />
              ) : null}
            </Animated.View>
          ) : null}
        </View>
      </QueryClientProvider>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: colors.background,
  },
  splashOverlay: {
    backgroundColor: colors.background,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 18,
    zIndex: 50,
  },
  logoStage: {
    width: 132,
    height: 132,
    alignItems: 'center',
    justifyContent: 'center',
  },
  haloRing: {
    position: 'absolute',
    width: 118,
    height: 118,
    borderRadius: 34,
    backgroundColor: colors.primaryContainer,
    borderWidth: 2,
    borderColor: '#C7D2FE',
  },
  logoCard: {
    width: 116,
    height: 116,
    borderRadius: 28,
    backgroundColor: colors.surfaceLowest,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 6,
    borderWidth: 1,
    borderColor: colors.outlineVariant,
  },
  splashLogo: {
    width: '100%',
    height: '100%',
    borderRadius: radii.lg,
  },
  textBlock: {
    alignItems: 'center',
    gap: 4,
  },
  splashText: {
    fontSize: 22,
    fontWeight: '700',
    color: colors.primary,
    letterSpacing: -0.3,
  },
  splashSub: {
    fontSize: 12.5,
    fontWeight: '600',
    color: colors.onSurfaceVariant,
  },
  loader: {
    marginTop: 4,
  },
});
