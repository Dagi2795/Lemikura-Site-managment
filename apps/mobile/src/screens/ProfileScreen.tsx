import React, { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import { DEFAULT_SUB_CITY, DISPLAY_TIMEZONE, PERMISSION_KEYS } from '@repo/shared-types';
import { changePasswordSchema } from '@repo/validation';
import { ApiClientError } from '@repo/api-client';
import {
  Button,
  Card,
  InfoRow,
  ModalDialog,
  ResponsiveScrollBody,
  SafeTopHeader,
  TextField,
  getInitials,
} from '../components/ui';
import { apiClient } from '../lib/api';
import { hasPermission, useAuthStore } from '../store/authStore';
import { useResponsiveLayout } from '../theme/responsive';
import { useAppTheme } from '../theme/ThemeProvider';
import { cardShadow, colors, createThemedStyles, radii, spacing } from '../theme/tokens';
import type { ThemePreference } from '../store/themeStore';

export function ProfileScreen({
  navigation,
}: {
  navigation: { navigate: (route: string) => void };
}) {
  const styles = useStyles();
  const { preference, resolved, setPreference } = useAppTheme();
  const user = useAuthStore((s) => s.user);
  const refreshToken = useAuthStore((s) => s.refreshToken);
  const clearSession = useAuthStore((s) => s.clearSession);
  const { scaleSize } = useResponsiveLayout();

  const [pwdVisible, setPwdVisible] = useState(false);
  const [showPasswords, setShowPasswords] = useState(false);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [pwdError, setPwdError] = useState<string | null>(null);
  const [savingPwd, setSavingPwd] = useState(false);

  const canFieldVisits = hasPermission(user, PERMISSION_KEYS.VISITS_START);
  const canMyReport = hasPermission(user, PERMISSION_KEYS.REPORTS_READ_OWN);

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

  const eyeToggle = (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={showPasswords ? 'Hide passwords' : 'Show passwords'}
      onPress={() => setShowPasswords((prev) => !prev)}
      style={{ padding: 6 }}
    >
      <MaterialIcons
        name={showPasswords ? 'visibility-off' : 'visibility'}
        size={20}
        color={colors.onSurfaceVariant}
      />
    </Pressable>
  );

  return (
    <View style={styles.root}>
      <SafeTopHeader
        title="Profile"
        subtitle="Account & session settings"
        icon="person"
        tone="primary"
      />
      <ResponsiveScrollBody form>
        <View style={[styles.heroCard, cardShadow]}>
          <View style={styles.avatar}>
            <Text style={styles.avatarText}>{getInitials(user?.fullName ?? 'LK')}</Text>
          </View>
          <Text style={[styles.name, { fontSize: scaleSize(19) }]}>{user?.fullName}</Text>
          <Text style={styles.contact}>
            {[user?.email, user?.phoneE164].filter(Boolean).join(' · ')}
          </Text>
          <View style={styles.rolesWrap}>
            {(user?.roles ?? []).map((r) => (
              <View key={r.id} style={styles.rolePill}>
                <Text style={styles.rolePillText}>{r.name}</Text>
              </View>
            ))}
          </View>
        </View>

        <Card style={{ gap: 2 }}>
          <Text style={styles.sectionTitle}>Workspace &amp; Policy</Text>
          <InfoRow label="Sub-city Scope" value={DEFAULT_SUB_CITY} icon="location-city" />
          <InfoRow
            label="Calendar & Time"
            value={`Ethiopian (Amharic Dates) · ${DISPLAY_TIMEZONE}`}
            icon="schedule"
          />
          <InfoRow
            label="GPS Collection"
            value="Disabled (Manual entry)"
            icon="location-off"
          />
          <InfoRow
            label="Permissions"
            value={`${user?.permissions.length ?? 0} granted`}
            icon="verified-user"
            valueColor={colors.accent}
            hideDivider
          />
        </Card>

        <Card style={{ gap: spacing.sm }}>
          <Text style={styles.sectionTitle}>Appearance</Text>
          <Text style={styles.appearanceHint}>
            Choose Light, Dark, or match your device setting (currently{' '}
            {resolved === 'dark' ? 'Dark' : 'Light'}).
          </Text>
          <View style={styles.themeRow}>
            {(
              [
                { key: 'system', label: 'Device', icon: 'phone-android' },
                { key: 'light', label: 'Light', icon: 'light-mode' },
                { key: 'dark', label: 'Dark', icon: 'dark-mode' },
              ] as Array<{
                key: ThemePreference;
                label: string;
                icon: keyof typeof MaterialIcons.glyphMap;
              }>
            ).map((opt) => {
              const active = preference === opt.key;
              return (
                <Pressable
                  key={opt.key}
                  style={[styles.themeOption, active ? styles.themeOptionActive : null]}
                  onPress={() => void setPreference(opt.key)}
                >
                  <MaterialIcons
                    name={opt.icon}
                    size={18}
                    color={active ? '#FFFFFF' : colors.onSurfaceVariant}
                  />
                  <Text
                    style={[
                      styles.themeOptionText,
                      active ? styles.themeOptionTextActive : null,
                    ]}
                  >
                    {opt.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </Card>

        <Card style={{ gap: spacing.sm }}>
          <Text style={styles.sectionTitle}>Account Actions</Text>
          {canFieldVisits ? (
            <Button
              label="My Field Site Visits"
              variant="secondary"
              icon="engineering"
              onPress={() => navigation.navigate('EmployeeFieldHome')}
            />
          ) : null}

          {canMyReport ? (
            <Button
              label="My Activity Report"
              variant="secondary"
              icon="assignment"
              onPress={() => navigation.navigate('MyReport')}
            />
          ) : null}

          <Button
            label="Change Password"
            variant="secondary"
            icon="lock-outline"
            onPress={() => {
              setPwdError(null);
              setShowPasswords(false);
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
        </Card>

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
            icon="vpn-key"
            secureTextEntry={!showPasswords}
            value={currentPassword}
            onChangeText={(text) => {
              setCurrentPassword(text);
              if (pwdError) setPwdError(null);
            }}
            rightElement={eyeToggle}
          />
          <TextField
            label="New Password"
            icon="lock-outline"
            secureTextEntry={!showPasswords}
            value={newPassword}
            onChangeText={(text) => {
              setNewPassword(text);
              if (pwdError) setPwdError(null);
            }}
          />
          <TextField
            label="Confirm New Password"
            icon="verified-user"
            secureTextEntry={!showPasswords}
            value={confirmPassword}
            onChangeText={(text) => {
              setConfirmPassword(text);
              if (pwdError) setPwdError(null);
            }}
            error={pwdError}
          />
        </ModalDialog>
      </ResponsiveScrollBody>
    </View>
  );
}

const useStyles = createThemedStyles((colors) => ({
  root: { flex: 1, backgroundColor: colors.background },
  heroCard: {
    backgroundColor: colors.heroSurface,
    borderWidth: 1,
    borderColor: colors.heroBorder,
    borderRadius: radii.lg,
    alignItems: 'center',
    gap: 6,
    padding: spacing.lg,
  },
  avatar: {
    width: 66,
    height: 66,
    borderRadius: 33,
    backgroundColor: 'rgba(255,255,255,0.18)',
    borderWidth: 2,
    borderColor: 'rgba(255,255,255,0.35)',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
  },
  avatarText: { color: '#FFFFFF', fontSize: 22, fontWeight: '700' },
  name: { fontWeight: '700', color: '#FFFFFF', textAlign: 'center' },
  contact: { fontSize: 13, color: '#C7D2FE', textAlign: 'center' },
  rolesWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: 6,
    marginTop: 6,
  },
  rolePill: {
    backgroundColor: 'rgba(255,255,255,0.16)',
    borderRadius: radii.full,
    paddingHorizontal: 12,
    paddingVertical: 4,
  },
  rolePillText: { fontSize: 11, fontWeight: '700', color: '#FFFFFF' },
  sectionTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: colors.primary,
    marginBottom: 4,
  },
  appearanceHint: {
    fontSize: 12,
    color: colors.onSurfaceVariant,
    lineHeight: 17,
  },
  themeRow: {
    flexDirection: 'row',
    gap: spacing.xs,
    marginTop: 2,
  },
  themeOption: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    minHeight: 44,
    borderRadius: radii.default,
    borderWidth: 1,
    borderColor: colors.outlineVariant,
    backgroundColor: colors.surfaceLow,
  },
  themeOptionActive: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  themeOptionText: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.onSurface,
  },
  themeOptionTextActive: {
    color: '#FFFFFF',
  },
}));
