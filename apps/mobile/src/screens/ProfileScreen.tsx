import React, { useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { DISPLAY_TIMEZONE, PERMISSION_KEYS } from '@repo/shared-types';
import { changePasswordSchema } from '@repo/validation';
import { ApiClientError } from '@repo/api-client';
import {
  Badge,
  Button,
  Card,
  ModalDialog,
  SafeTopHeader,
  TextField,
  getInitials,
} from '../components/ui';
import { apiClient } from '../lib/api';
import { hasPermission, useAuthStore } from '../store/authStore';
import { colors, radii, spacing } from '../theme/tokens';

export function ProfileScreen({
  navigation,
}: {
  navigation: { navigate: (route: string) => void };
}) {
  const user = useAuthStore((s) => s.user);
  const refreshToken = useAuthStore((s) => s.refreshToken);
  const clearSession = useAuthStore((s) => s.clearSession);

  const [pwdVisible, setPwdVisible] = useState(false);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [pwdError, setPwdError] = useState<string | null>(null);
  const [savingPwd, setSavingPwd] = useState(false);

  const canFieldVisits = hasPermission(user, PERMISSION_KEYS.VISITS_START);

  async function handleLogout() {
    try {
      if (refreshToken) {
        await apiClient.auth.logout(refreshToken);
      }
    } catch {
      // Ignore network error on logout
    } finally {
      await clearSession();
    }
  }

  async function handleChangePassword() {
    setPwdError(null);
    const parsed = changePasswordSchema.safeParse({
      currentPassword,
      newPassword,
      confirmPassword,
    });
    if (!parsed.success) {
      setPwdError(parsed.error.errors[0]?.message ?? 'Invalid password fields.');
      return;
    }

    setSavingPwd(true);
    try {
      await apiClient.auth.changePassword(parsed.data);
      setPwdVisible(false);
      await clearSession();
    } catch (error) {
      setPwdError(error instanceof ApiClientError ? error.message : 'Password change failed.');
    } finally {
      setSavingPwd(false);
    }
  }

  return (
    <View style={styles.root}>
      <SafeTopHeader>
        <View style={{ flex: 1 }}>
          <Text style={styles.headerTitle}>Profile</Text>
          <Text style={styles.headerSub}>Account &amp; session settings</Text>
        </View>
      </SafeTopHeader>
      <ScrollView contentContainerStyle={styles.body}>
      <Card style={styles.identityCard}>
        <View style={styles.avatar}>
          <Text style={styles.avatarText}>{getInitials(user?.fullName ?? 'ET')}</Text>
        </View>
        <Text style={styles.name}>{user?.fullName}</Text>
        <Text style={styles.contact}>
          {[user?.email, user?.phoneE164].filter(Boolean).join(' · ')}
        </Text>
        <View style={styles.rolesWrap}>
          {(user?.roles ?? []).map((r) => (
            <Badge key={r.id} label={r.name} variant="primary" />
          ))}
        </View>
      </Card>

      <Card style={{ gap: spacing.sm }}>
        <View style={styles.kvRow}>
          <Text style={styles.k}>Calendar &amp; Time</Text>
          <Text style={styles.v}>Ethiopian Calendar · {DISPLAY_TIMEZONE}</Text>
        </View>
        <View style={styles.kvRow}>
          <Text style={styles.k}>Location Collection</Text>
          <Text style={styles.v}>Disabled (Manual entry only)</Text>
        </View>
        <View style={styles.kvRow}>
          <Text style={styles.k}>Effective Permissions</Text>
          <Text style={styles.v}>{user?.permissions.length ?? 0} granted</Text>
        </View>
      </Card>

      {canFieldVisits ? (
        <Button
          label="My Field Site Visits"
          variant="secondary"
          icon="engineering"
          onPress={() => navigation.navigate('EmployeeFieldHome')}
        />
      ) : null}

      <Button
        label="Change Password"
        variant="secondary"
        icon="lock-outline"
        onPress={() => {
          setPwdError(null);
          setCurrentPassword('');
          setNewPassword('');
          setConfirmPassword('');
          setPwdVisible(true);
        }}
      />

      <Button
        label="Sign Out"
        variant="destructive"
        icon="logout"
        onPress={() => void handleLogout()}
      />

      <ModalDialog
        visible={pwdVisible}
        title="Change Password"
        subtitle="Changing your password revokes all active sessions."
        onClose={() => setPwdVisible(false)}
        footer={
          <>
            <Button label="Cancel" variant="secondary" onPress={() => setPwdVisible(false)} />
            <Button label="Update Password" loading={savingPwd} onPress={handleChangePassword} />
          </>
        }
      >
        <TextField
          label="Current Password"
          secureTextEntry
          value={currentPassword}
          onChangeText={setCurrentPassword}
        />
        <TextField
          label="New Password"
          secureTextEntry
          value={newPassword}
          onChangeText={setNewPassword}
        />
        <TextField
          label="Confirm New Password"
          secureTextEntry
          value={confirmPassword}
          onChangeText={setConfirmPassword}
          error={pwdError}
        />
      </ModalDialog>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
  headerTitle: { fontSize: 18, fontWeight: '700', color: colors.onSurface },
  headerSub: { fontSize: 12, color: colors.onSurfaceVariant },
  body: { padding: spacing.md, gap: spacing.md },
  identityCard: { alignItems: 'center', gap: 6, paddingVertical: spacing.lg },
  avatar: {
    width: 60,
    height: 60,
    borderRadius: radii.full,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
  },
  avatarText: { color: colors.onPrimary, fontSize: 20, fontWeight: '700' },
  name: { fontSize: 18, fontWeight: '700', color: colors.onSurface },
  contact: { fontSize: 13, color: colors.onSurfaceVariant },
  rolesWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 4 },
  kvRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 6,
    borderBottomWidth: 1,
    borderBottomColor: colors.surfaceContainer,
  },
  k: { fontSize: 13, color: colors.onSurfaceVariant },
  v: { fontSize: 13, fontWeight: '600', color: colors.onSurface },
});
