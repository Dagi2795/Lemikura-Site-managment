import React, { useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { changePasswordSchema } from '@repo/validation';
import { ApiClientError } from '@repo/api-client';
import { Button, Card, NoticeBanner, TextField } from '../components/ui';
import { apiClient } from '../lib/api';
import { useAuthStore } from '../store/authStore';
import { colors, spacing } from '../theme/tokens';

export function ForceChangePasswordScreen() {
  const user = useAuthStore((s) => s.user);
  const refreshToken = useAuthStore((s) => s.refreshToken);
  const clearSession = useAuthStore((s) => s.clearSession);

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [fieldErrors, setFieldErrors] = useState<Record<string, string | undefined>>({});
  const [serverError, setServerError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function handleSubmit() {
    setFieldErrors({});
    setServerError(null);

    const parsed = changePasswordSchema.safeParse({
      currentPassword,
      newPassword,
      confirmPassword,
    });

    if (!parsed.success) {
      const flat = parsed.error.flatten().fieldErrors;
      setFieldErrors({
        currentPassword: flat.currentPassword?.[0],
        newPassword: flat.newPassword?.[0],
        confirmPassword: flat.confirmPassword?.[0],
      });
      return;
    }

    setLoading(true);
    try {
      await apiClient.auth.changePassword(parsed.data);
      // Password change revokes prior sessions; ask user to sign in cleanly with their new password
      await clearSession();
    } catch (error) {
      if (error instanceof ApiClientError) {
        setServerError(error.message);
      } else {
        setServerError('Failed to update password. Please try again.');
      }
    } finally {
      setLoading(false);
    }
  }

  async function handleLogout() {
    try {
      if (refreshToken) {
        await apiClient.auth.logout(refreshToken);
      }
    } catch {
      // Ignore network errors on logout
    } finally {
      await clearSession();
    }
  }

  return (
    <ScrollView style={styles.root} contentContainerStyle={styles.content}>
      <View style={styles.container}>
        <Text style={styles.title}>Password Change Required</Text>
        <Text style={styles.subtitle}>
          Welcome, {user?.fullName ?? 'Team Member'}. Set a new personal password before accessing{' '}
          Lemikura Site Tracker.
        </Text>

        <NoticeBanner
          variant="warning"
          icon="security"
          title="First-Login / Reset Policy"
          message="Passwords require at least 8 characters with uppercase, lowercase, and a number. You will sign in again after updating."
        />

        <Card style={{ gap: spacing.md }}>
          <TextField
            label="Temporary / Current Password"
            required
            secureTextEntry
            value={currentPassword}
            onChangeText={setCurrentPassword}
            error={fieldErrors.currentPassword}
          />
          <TextField
            label="New Password"
            required
            secureTextEntry
            value={newPassword}
            onChangeText={setNewPassword}
            error={fieldErrors.newPassword}
          />
          <TextField
            label="Confirm New Password"
            required
            secureTextEntry
            value={confirmPassword}
            onChangeText={setConfirmPassword}
            error={fieldErrors.confirmPassword}
          />

          {serverError ? <Text style={styles.serverErr}>{serverError}</Text> : null}

          <Button label="Update Password & Continue" onPress={handleSubmit} loading={loading} />
          <Button label="Sign Out" variant="secondary" onPress={handleLogout} />
        </Card>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: colors.background,
  },
  content: {
    flexGrow: 1,
    justifyContent: 'center',
    padding: spacing.md,
  },
  container: {
    width: '100%',
    maxWidth: 420,
    alignSelf: 'center',
    gap: spacing.md,
  },
  title: {
    fontSize: 22,
    fontWeight: '700',
    color: colors.onSurface,
  },
  subtitle: {
    fontSize: 14,
    color: colors.onSurfaceVariant,
    lineHeight: 20,
  },
  serverErr: {
    fontSize: 13,
    color: colors.error,
  },
});
