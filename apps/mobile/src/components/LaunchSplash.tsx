import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  Easing,
  Image,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import { APP_NAME, DEFAULT_SUB_CITY } from '@repo/shared-types';
import { colors, createThemedStyles, radii } from '../theme/tokens';

const FRAME_SIZE = 128;
const STROKE = 3.5;
const CIRCLE_BASE = 88;

export function LaunchSplash({
  initialized,
  onPhaseChange,
  onRevealStart,
  onComplete,
}: {
  initialized: boolean;
  onPhaseChange?: (darkBackground: boolean) => void;
  onRevealStart?: () => void;
  onComplete: () => void;
}) {
  const styles = useStyles();
  const { width, height } = useWindowDimensions();
  const [introDone, setIntroDone] = useState(false);
  const [brandActive, setBrandActive] = useState(false);
  const exitingRef = useRef(false);

  // Compute exact circle scale needed to flood the farthest screen corner
  const targetCircleScale = useMemo(() => {
    const diagonal = Math.hypot(width, height);
    return Math.ceil((diagonal / CIRCLE_BASE) * 1.12);
  }, [width, height]);

  // Stage 1: Border draw segments (top -> right -> bottom -> left)
  const drawTop = useRef(new Animated.Value(0)).current;
  const drawRight = useRef(new Animated.Value(0)).current;
  const drawBottom = useRef(new Animated.Value(0)).current;
  const drawLeft = useRef(new Animated.Value(0)).current;

  // Stage 1: Logo reveal curtain & settle
  const logoReveal = useRef(new Animated.Value(0)).current;
  const logoScale = useRef(new Animated.Value(0.84)).current;
  const ringScale = useRef(new Animated.Value(0.88)).current;
  const ringOpacity = useRef(new Animated.Value(0)).current;
  const textOpacity = useRef(new Animated.Value(0)).current;
  const textTranslateY = useRef(new Animated.Value(12)).current;

  // Stage 2: Expanding brand color wave
  const waveScale = useRef(new Animated.Value(0)).current;
  const trailScale = useRef(new Animated.Value(0)).current;
  const waveOpacity = useRef(new Animated.Value(0)).current;
  const darkTextOpacity = useRef(new Animated.Value(1)).current;
  const lightTextOpacity = useRef(new Animated.Value(0)).current;
  const logoPop = useRef(new Animated.Value(1)).current;

  // Stage 3: Exit & login open reveal
  const overlayOpacity = useRef(new Animated.Value(1)).current;
  const overlayScale = useRef(new Animated.Value(1)).current;
  const overlayLift = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const drawSegment = (val: Animated.Value, duration = 145) =>
      Animated.timing(val, {
        toValue: 1,
        duration,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      });

    // Stage 1: Draw the logo frame clockwise & sweep the logo in
    const stage1 = Animated.parallel([
      Animated.sequence([
        drawSegment(drawTop, 140),
        drawSegment(drawRight, 140),
        drawSegment(drawBottom, 140),
        drawSegment(drawLeft, 140),
      ]),
      Animated.sequence([
        Animated.delay(140),
        Animated.parallel([
          Animated.timing(logoReveal, {
            toValue: 1,
            duration: 460,
            easing: Easing.out(Easing.cubic),
            useNativeDriver: true,
          }),
          Animated.spring(logoScale, {
            toValue: 1,
            friction: 7,
            tension: 65,
            useNativeDriver: true,
          }),
        ]),
      ]),
      Animated.sequence([
        Animated.delay(320),
        Animated.parallel([
          Animated.timing(textOpacity, {
            toValue: 1,
            duration: 300,
            easing: Easing.out(Easing.cubic),
            useNativeDriver: true,
          }),
          Animated.timing(textTranslateY, {
            toValue: 0,
            duration: 320,
            easing: Easing.out(Easing.cubic),
            useNativeDriver: true,
          }),
        ]),
      ]),
      Animated.sequence([
        Animated.delay(520),
        Animated.parallel([
          Animated.timing(ringOpacity, {
            toValue: 0.75,
            duration: 120,
            useNativeDriver: true,
          }),
          Animated.timing(ringScale, {
            toValue: 1.48,
            duration: 420,
            easing: Easing.out(Easing.cubic),
            useNativeDriver: true,
          }),
          Animated.sequence([
            Animated.delay(120),
            Animated.timing(ringOpacity, {
              toValue: 0,
              duration: 300,
              useNativeDriver: true,
            }),
          ]),
        ]),
      ]),
    ]);

    // Stage 2: Expand primary brand color radially across the entire screen
    const stage2 = Animated.parallel([
      Animated.timing(waveOpacity, {
        toValue: 1,
        duration: 80,
        useNativeDriver: true,
      }),
      Animated.timing(trailScale, {
        toValue: targetCircleScale,
        duration: 480,
        easing: Easing.inOut(Easing.cubic),
        useNativeDriver: true,
      }),
      Animated.sequence([
        Animated.delay(55),
        Animated.timing(waveScale, {
          toValue: targetCircleScale,
          duration: 500,
          easing: Easing.inOut(Easing.cubic),
          useNativeDriver: true,
        }),
      ]),
      Animated.sequence([
        Animated.delay(90),
        Animated.parallel([
          Animated.timing(darkTextOpacity, {
            toValue: 0,
            duration: 180,
            useNativeDriver: true,
          }),
          Animated.timing(lightTextOpacity, {
            toValue: 1,
            duration: 240,
            useNativeDriver: true,
          }),
          Animated.sequence([
            Animated.timing(logoPop, {
              toValue: 1.07,
              duration: 180,
              easing: Easing.out(Easing.cubic),
              useNativeDriver: true,
            }),
            Animated.spring(logoPop, {
              toValue: 1,
              friction: 6,
              tension: 80,
              useNativeDriver: true,
            }),
          ]),
        ]),
      ]),
    ]);

    const brandTimer = setTimeout(() => {
      setBrandActive(true);
      onPhaseChange?.(true);
    }, 840);

    const sequence = Animated.sequence([
      stage1,
      Animated.delay(60),
      stage2,
      Animated.delay(140),
    ]);

    sequence.start(({ finished }) => {
      if (finished) {
        setIntroDone(true);
      }
    });

    return () => {
      clearTimeout(brandTimer);
      sequence.stop();
    };
  }, []);

  // Stage 3: Smoothly open into Login / Home once both intro and auth hydration complete
  useEffect(() => {
    if (!introDone || !initialized || exitingRef.current) {
      return;
    }
    exitingRef.current = true;
    onPhaseChange?.(false);
    onRevealStart?.();

    Animated.parallel([
      Animated.timing(overlayOpacity, {
        toValue: 0,
        duration: 420,
        easing: Easing.inOut(Easing.cubic),
        useNativeDriver: true,
      }),
      Animated.timing(overlayScale, {
        toValue: 1.06,
        duration: 420,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
      Animated.timing(overlayLift, {
        toValue: -26,
        duration: 420,
        easing: Easing.inOut(Easing.cubic),
        useNativeDriver: true,
      }),
    ]).start(({ finished }) => {
      if (finished) {
        onComplete();
      }
    });
  }, [
    initialized,
    introDone,
    onComplete,
    onPhaseChange,
    onRevealStart,
    overlayLift,
    overlayOpacity,
    overlayScale,
  ]);

  const drawTopTx = drawTop.interpolate({
    inputRange: [0, 1],
    outputRange: [-FRAME_SIZE / 2, 0],
  });
  const drawBottomTx = drawBottom.interpolate({
    inputRange: [0, 1],
    outputRange: [FRAME_SIZE / 2, 0],
  });
  const drawRightTy = drawRight.interpolate({
    inputRange: [0, 1],
    outputRange: [-FRAME_SIZE / 2, 0],
  });
  const drawLeftTy = drawLeft.interpolate({
    inputRange: [0, 1],
    outputRange: [FRAME_SIZE / 2, 0],
  });

  // Curtain slides upward out of the logo frame to create a crisp reveal effect
  const curtainTranslateY = logoReveal.interpolate({
    inputRange: [0, 1],
    outputRange: [0, -FRAME_SIZE],
  });

  return (
    <Animated.View
      pointerEvents={introDone && initialized ? 'none' : 'auto'}
      style={[
        StyleSheet.absoluteFill,
        styles.overlay,
        {
          opacity: overlayOpacity,
          transform: [{ scale: overlayScale }, { translateY: overlayLift }],
        },
      ]}
    >
      {/* Expanding radial brand color waves */}
      <Animated.View
        style={[
          styles.waveCircle,
          {
            backgroundColor: colors.secondary,
            opacity: waveOpacity,
            transform: [{ scale: trailScale }],
          },
        ]}
      />
      <Animated.View
        style={[
          styles.waveCircle,
          {
            backgroundColor: colors.primary,
            opacity: waveOpacity,
            transform: [{ scale: waveScale }],
          },
        ]}
      />

      {/* Logo draw-reveal stage */}
      <Animated.View
        style={[
          styles.logoStage,
          { transform: [{ scale: Animated.multiply(logoScale, logoPop) }] },
        ]}
      >
        <Animated.View
          style={[
            styles.pulseRing,
            {
              opacity: ringOpacity,
              transform: [{ scale: ringScale }],
            },
          ]}
        />

        <View style={[styles.logoFrame, brandActive ? styles.logoFrameOnBrand : null]}>
          <Image
            source={require('../../assets/splash-icon.png')}
            style={styles.logoImage}
            resizeMode="contain"
          />
          {/* Mask curtain revealing logo smoothly bottom-to-top */}
          <Animated.View
            style={[
              styles.revealCurtain,
              { transform: [{ translateY: curtainTranslateY }] },
            ]}
          />
        </View>

        {/* Four animated border strokes tracing clockwise around the logo */}
        <View pointerEvents="none" style={styles.strokeOverlay}>
          <Animated.View
            style={[
              styles.strokeTop,
              {
                backgroundColor: brandActive ? '#A5B4FC' : colors.secondary,
                transform: [{ translateX: drawTopTx }, { scaleX: drawTop }],
              },
            ]}
          />
          <Animated.View
            style={[
              styles.strokeRight,
              {
                backgroundColor: brandActive ? '#34D399' : colors.accent,
                transform: [{ translateY: drawRightTy }, { scaleY: drawRight }],
              },
            ]}
          />
          <Animated.View
            style={[
              styles.strokeBottom,
              {
                backgroundColor: brandActive ? '#A5B4FC' : colors.primary,
                transform: [{ translateX: drawBottomTx }, { scaleX: drawBottom }],
              },
            ]}
          />
          <Animated.View
            style={[
              styles.strokeLeft,
              {
                backgroundColor: brandActive ? '#34D399' : colors.secondary,
                transform: [{ translateY: drawLeftTy }, { scaleY: drawLeft }],
              },
            ]}
          />
        </View>
      </Animated.View>

      {/* Wordmark swaps smoothly from dark indigo to crisp white as brand wave fills */}
      <Animated.View
        style={[
          styles.wordmarkWrap,
          { transform: [{ translateY: textTranslateY }] },
        ]}
      >
        <Animated.View style={[styles.wordmarkLayer, { opacity: Animated.multiply(textOpacity, darkTextOpacity) }]}>
          <Text style={styles.titleDark}>{APP_NAME}</Text>
          <Text style={styles.subDark}>{DEFAULT_SUB_CITY} Sub-City · Field Governance</Text>
        </Animated.View>

        <Animated.View
          style={[
            styles.wordmarkLayer,
            styles.wordmarkAbs,
            { opacity: lightTextOpacity },
          ]}
        >
          <Text style={styles.titleLight}>{APP_NAME}</Text>
          <Text style={styles.subLight}>{DEFAULT_SUB_CITY} Sub-City · Field Governance</Text>
        </Animated.View>
      </Animated.View>

      {!initialized ? (
        <ActivityIndicator
          size="small"
          color={brandActive ? '#C7D2FE' : colors.primary}
          style={styles.loader}
        />
      ) : null}
    </Animated.View>
  );
}

const useStyles = createThemedStyles((colors) => ({
  overlay: {
    backgroundColor: colors.background,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    zIndex: 50,
    gap: 22,
  },
  waveCircle: {
    position: 'absolute',
    width: CIRCLE_BASE,
    height: CIRCLE_BASE,
    borderRadius: CIRCLE_BASE / 2,
  },
  logoStage: {
    width: FRAME_SIZE + 12,
    height: FRAME_SIZE + 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pulseRing: {
    position: 'absolute',
    width: FRAME_SIZE + 10,
    height: FRAME_SIZE + 10,
    borderRadius: 32,
    borderWidth: 2,
    borderColor: colors.secondary,
    backgroundColor: 'rgba(79, 70, 229, 0.08)',
  },
  logoFrame: {
    width: FRAME_SIZE,
    height: FRAME_SIZE,
    borderRadius: 26,
    backgroundColor: colors.surfaceLowest,
    padding: 8,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#312E81',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.14,
    shadowRadius: 18,
    elevation: 8,
  },
  logoFrameOnBrand: {
    borderWidth: 2,
    borderColor: 'rgba(255, 255, 255, 0.25)',
  },
  logoImage: {
    width: '100%',
    height: '100%',
    borderRadius: radii.lg,
  },
  revealCurtain: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: colors.surfaceLowest,
  },
  strokeOverlay: {
    position: 'absolute',
    width: FRAME_SIZE,
    height: FRAME_SIZE,
    borderRadius: 26,
    overflow: 'hidden',
  },
  strokeTop: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: STROKE,
  },
  strokeRight: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    width: STROKE,
  },
  strokeBottom: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    height: STROKE,
  },
  strokeLeft: {
    position: 'absolute',
    top: 0,
    left: 0,
    bottom: 0,
    width: STROKE,
  },
  wordmarkWrap: {
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 54,
  },
  wordmarkLayer: {
    alignItems: 'center',
    gap: 4,
  },
  wordmarkAbs: {
    position: 'absolute',
    left: -120,
    right: -120,
    alignItems: 'center',
  },
  titleDark: {
    fontSize: 24,
    fontWeight: '700',
    color: colors.onSurface,
    letterSpacing: -0.4,
  },
  subDark: {
    fontSize: 12.5,
    fontWeight: '600',
    color: colors.onSurfaceVariant,
  },
  titleLight: {
    fontSize: 24,
    fontWeight: '700',
    color: '#FFFFFF',
    letterSpacing: -0.4,
  },
  subLight: {
    fontSize: 12.5,
    fontWeight: '600',
    color: '#C7D2FE',
  },
  loader: {
    marginTop: 6,
  },
}));
