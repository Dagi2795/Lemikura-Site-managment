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
import { MaterialIcons } from '@expo/vector-icons';
import { APP_NAME } from '@repo/shared-types';
import { loginSchema } from '@repo/validation';
import { ApiClientError } from '@repo/api-client';
import { Button, Card, TextField } from '../components/ui';
import { API_BASE_URL, apiClient } from '../lib/api';
import { useAuthStore } from '../store/authStore';
import { colors, radii, spacing } from '../theme/tokens';

export function LoginScreen() {
  const setSession = useAuthStore((s) => s.setSession);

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
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        keyboardShouldPersistTaps="handled"
      >
        <View style={styles.container}>
          <View style={styles.brandHeader}>
            <View style={styles.brandBadge}>
              <MaterialIcons name="domain-verification" size={26} color={colors.onPrimary} />
            </View>
            <Text style={styles.brandTitle}>{APP_NAME}</Text>
            <Text style={styles.brandSubtitle}>
              Sign in with your organization email or phone number to record site visits.
            </Text>
          </View>

          <Card style={styles.authCard}>
            <TextField
              label="Email or phone number"
              icon="person-outline"
              value={identifier}
              onChangeText={setIdentifier}
              autoCapitalize="none"
              autoCorrect={false}
              placeholder="dawit.tadesse@aacpa.gov.et or +251 9..."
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
              <View style={styles.submitErrorBox}>
                <MaterialIcons name="error-outline" size={18} color={colors.error} />
                <Text style={styles.submitErrorText}>{submitError}</Text>
              </View>
            ) : null}

            <Button label="Sign In" onPress={handleSignIn} loading={submitting} />

            <View style={styles.dividerRow}>
              <Text style={styles.tzTag}>Ethiopian Calendar · Ethiopian Time (UTC+3)</Text>
            </View>
          </Card>

          <Text style={styles.footerText}>Lemi Kura Sub-City Construction &amp; Site Permit Authority</Text>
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
  scrollContent: {
    flexGrow: 1,
    justifyContent: 'center',
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xl,
  },
  container: {
    width: '100%',
    maxWidth: 420,
    alignSelf: 'center',
    gap: spacing.lg,
  },
  brandHeader: {
    gap: spacing.sm,
  },
  brandBadge: {
    width: 48,
    height: 48,
    borderRadius: radii.md,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  brandTitle: {
    fontSize: 28,
    fontWeight: '700',
    color: colors.onSurface,
    letterSpacing: -0.25,
  },
  brandSubtitle: {
    fontSize: 14,
    lineHeight: 20,
    color: colors.onSurfaceVariant,
  },
  authCard: {
    padding: spacing.lg,
    gap: spacing.md,
  },
  eyeButton: {
    padding: 8,
  },
  submitErrorBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: colors.errorContainer,
    borderRadius: radii.default,
    padding: spacing.sm,
  },
  submitErrorText: {
    flex: 1,
    fontSize: 13,
    color: colors.onErrorContainer,
  },
  dividerRow: {
    alignItems: 'center',
    paddingTop: spacing.xs,
    borderTopWidth: 1,
    borderTopColor: colors.outlineVariant,
  },
  tzTag: {
    fontSize: 12,
    color: colors.onSurfaceVariant,
  },
  footerText: {
    textAlign: 'center',
    fontSize: 12,
    color: colors.onSurfaceVariant,
  },
});
