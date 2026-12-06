import React, { useState } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { MaterialIcons } from '@expo/vector-icons';
import { APP_NAME, DEFAULT_SUB_CITY } from '@repo/shared-types';
import { loginSchema } from '@repo/validation';
import { ApiClientError } from '@repo/api-client';
import { Badge, Button, Card, NoticeBanner, TextField } from '../components/ui';
import { API_BASE_URL, apiClient } from '../lib/api';
import { useAuthStore } from '../store/authStore';
import { useResponsiveLayout } from '../theme/responsive';
import { cardShadow, colors, radii, spacing } from '../theme/tokens';

export function LoginScreen() {
  const setSession = useAuthStore((s) => s.setSession);
  const insets = useSafeAreaInsets();
  const { horizontalPadding, isTablet, isLandscape, scaleSize } = useResponsiveLayout();

  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [identifierError, setIdentifierError] = useState<string | null>(null);
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSignIn() {
    setIdentifierError(null);
    setPasswordError(null);
    setSubmitError(null);

    const parsed = loginSchema.safeParse({ identifier, password });
    if (!parsed.success) {
      const flat = parsed.error.flatten().fieldErrors;
      setIdentifierError(flat.identifier?.[0] ?? null);
      setPasswordError(flat.password?.[0] ?? null);
      return;
    }

    setSubmitting(true);
    try {
      const tokens = await apiClient.auth.login(parsed.data);
      await setSession(tokens);
    } catch (error) {
      if (error instanceof ApiClientError) {
        setSubmitError(error.message);
      } else {
        setSubmitError(
          `Unable to reach server (${API_BASE_URL}). Check your Wi-Fi connection and try again.`,
        );
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <KeyboardAvoidingView
      style={styles.root}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <View
        style={[
          styles.topBackdrop,
          { height: isLandscape && !isTablet ? 140 : isTablet ? 260 : 220 },
        ]}
      />
      <ScrollView
        contentContainerStyle={[
          styles.scrollContent,
          {
            paddingTop: Math.max(insets.top, 16) + spacing.md,
            paddingBottom: Math.max(insets.bottom, 16) + spacing.md,
            paddingLeft: Math.max(insets.left, horizontalPadding),
            paddingRight: Math.max(insets.right, horizontalPadding),
          },
        ]}
        keyboardShouldPersistTaps="handled"
      >
        <View style={[styles.container, { maxWidth: isTablet ? 440 : 400 }]}>
          <View style={styles.brandHeader}>
            <View style={[styles.brandBadge, cardShadow]}>
              <MaterialIcons name="domain-verification" size={30} color={colors.onPrimary} />
            </View>
            <Badge label={`${DEFAULT_SUB_CITY} Sub-City`} variant="primary" />
            <Text style={[styles.brandTitle, { fontSize: scaleSize(25) }]}>{APP_NAME}</Text>
            <Text style={styles.brandSubtitle}>
              Field inspection &amp; permit governance portal
            </Text>
          </View>

          <Card tone="primary" style={styles.authCard}>
            <View style={styles.cardIntro}>
              <Text style={styles.cardTitle}>Sign in to continue</Text>
              <Text style={styles.cardHint}>
                Use your organization email or Ethiopian phone number
              </Text>
            </View>

            <TextField
              label="Email or phone number"
              icon="person-outline"
              value={identifier}
              onChangeText={setIdentifier}
              autoCapitalize="none"
              autoCorrect={false}
              placeholder="name@aacpa.gov.et or 09..."
              error={identifierError}
            />

            <TextField
              label="Password"
              icon="lock-outline"
              value={password}
              onChangeText={setPassword}
              secureTextEntry={!showPassword}
              autoCapitalize="none"
              placeholder="Enter your password"
              error={passwordError}
              rightElement={
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={showPassword ? 'Hide password' : 'Show password'}
                  onPress={() => setShowPassword((prev) => !prev)}
                  style={styles.eyeButton}
                >
                  <MaterialIcons
                    name={showPassword ? 'visibility-off' : 'visibility'}
                    size={20}
                    color={colors.onSurfaceVariant}
                  />
                </Pressable>
              }
            />

            {submitError ? (
              <NoticeBanner variant="error" icon="error-outline" message={submitError} />
            ) : null}

            <Button label="Sign In" icon="login" onPress={handleSignIn} loading={submitting} />
          </Card>

          <View style={styles.footerPill}>
            <MaterialIcons name="schedule" size={14} color={colors.secondary} />
            <Text style={styles.footerText}>
              Ethiopian Calendar &amp; Time (UTC+3)
            </Text>
          </View>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: colors.background,
  },
  topBackdrop: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    backgroundColor: colors.primaryContainer,
    borderBottomLeftRadius: 32,
    borderBottomRightRadius: 32,
  },
  scrollContent: {
    flexGrow: 1,
    justifyContent: 'center',
  },
  container: {
    width: '100%',
    alignSelf: 'center',
    gap: spacing.lg,
  },
  brandHeader: {
    alignItems: 'center',
    gap: spacing.xs,
  },
  brandBadge: {
    width: 64,
    height: 64,
    borderRadius: radii.lg,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
  },
  brandTitle: {
    fontWeight: '700',
    color: colors.primary,
    letterSpacing: -0.4,
    textAlign: 'center',
    marginTop: 2,
  },
  brandSubtitle: {
    fontSize: 13,
    lineHeight: 18,
    color: colors.onSurfaceVariant,
    textAlign: 'center',
  },
  authCard: {
    padding: spacing.lg,
    gap: spacing.md,
  },
  cardIntro: {
    gap: 2,
    paddingBottom: spacing.xs,
    borderBottomWidth: 1,
    borderBottomColor: colors.surfaceContainer,
  },
  cardTitle: {
    fontSize: 17,
    fontWeight: '700',
    color: colors.onSurface,
  },
  cardHint: {
    fontSize: 12,
    color: colors.onSurfaceVariant,
  },
  eyeButton: {
    padding: 8,
  },
  footerPill: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    alignSelf: 'center',
    backgroundColor: colors.surfaceLowest,
    borderWidth: 1,
    borderColor: colors.outlineVariant,
    borderRadius: radii.full,
    paddingHorizontal: 14,
    paddingVertical: 6,
  },
  footerText: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.onSurfaceVariant,
  },
});
