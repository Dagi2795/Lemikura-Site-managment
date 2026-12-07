import React, { useEffect, useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, StyleSheet, Switch, Text, View } from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { MaterialIcons } from '@expo/vector-icons';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { APP_NAME, PERMISSION_KEYS } from '@repo/shared-types';
import { createUserSchema, updateUserSchema } from '@repo/validation';
import { ApiClientError } from '@repo/api-client';
import {
  Avatar,
  Badge,
  Button,
  Card,
  ModalDialog,
  NoticeBanner,
  ResponsiveGrid,
  ResponsiveScrollBody,
  StateNotice,
  TextField,
} from '../components/ui';
import { apiClient } from '../lib/api';
import type { RootStackParamList } from '../navigation/types';
import { hasPermission, useAuthStore } from '../store/authStore';
import { useResponsiveLayout } from '../theme/responsive';
import { colors, radii, spacing } from '../theme/tokens';

export function UserFormScreen({
  route,
  navigation,
}: NativeStackScreenProps<RootStackParamList, 'UserForm'>) {
  const { mode, userId } = route.params;
  const actor = useAuthStore((s) => s.user);
  const queryClient = useQueryClient();
  const { twoColWhenTablet } = useResponsiveLayout();

  const canAssignRoles = hasPermission(actor, PERMISSION_KEYS.USERS_ASSIGN_ROLES);
  const canDeactivate = hasPermission(actor, PERMISSION_KEYS.USERS_DEACTIVATE);
  const canResetPwd = hasPermission(actor, PERMISSION_KEYS.USERS_RESET_PASSWORD);

  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [active, setActive] = useState(true);
  const [selectedRoleIds, setSelectedRoleIds] = useState<string[]>([]);
  const [tempPasswordModal, setTempPasswordModal] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const rolesQuery = useQuery({
    queryKey: ['roles', 'list'],
    queryFn: () => apiClient.roles.list(),
  });

  const userQuery = useQuery({
    queryKey: ['users', 'detail', userId],
    queryFn: () => apiClient.users.get(userId!),
    enabled: mode === 'edit' && Boolean(userId),
  });

  useEffect(() => {
    if (userQuery.data) {
      setFullName(userQuery.data.fullName);
      setEmail(userQuery.data.email ?? '');
      setPhone(userQuery.data.phoneE164 ?? '');
      setActive(userQuery.data.active);
      setSelectedRoleIds(userQuery.data.roles.map((r) => r.id));
    }
  }, [userQuery.data]);

  function toggleRole(roleId: string) {
    setSelectedRoleIds((prev) =>
      prev.includes(roleId) ? prev.filter((id) => id !== roleId) : [...prev, roleId],
    );
  }

  async function handleSave() {
    setErrorMsg(null);
    setSaving(true);
    try {
      if (mode === 'create') {
        const parsed = createUserSchema.parse({
          fullName,
          email: email.trim() || null,
          phone: phone.trim() || null,
          roleIds: selectedRoleIds,
        });
        const res = await apiClient.users.create(parsed);
        await queryClient.invalidateQueries({ queryKey: ['users'] });
        setTempPasswordModal(res.temporaryPassword);
      } else {
        const parsed = updateUserSchema.parse({
          fullName,
          email: email.trim() || null,
          phone: phone.trim() || null,
          active: canDeactivate ? active : undefined,
          roleIds: canAssignRoles ? selectedRoleIds : undefined,
        });
        await apiClient.users.update(userId!, parsed);
        await queryClient.invalidateQueries({ queryKey: ['users'] });
        navigation.goBack();
      }
    } catch (error) {
      if (error instanceof ApiClientError) {
        setErrorMsg(error.message);
      } else if (error instanceof Error) {
        setErrorMsg(error.message);
      } else {
        setErrorMsg('Failed to save user.');
      }
    } finally {
      setSaving(false);
    }
  }

  async function handleAdminResetPassword() {
    if (!userId) return;
    setErrorMsg(null);
    setSaving(true);
    try {
      const res = await apiClient.users.resetPassword(userId);
      await queryClient.invalidateQueries({ queryKey: ['users'] });
      setTempPasswordModal(res.temporaryPassword);
    } catch (error) {
      setErrorMsg(error instanceof ApiClientError ? error.message : 'Reset failed.');
    } finally {
      setSaving(false);
    }
  }

  if (mode === 'edit' && userQuery.isLoading) {
    return (
      <View style={styles.root}>
        <ResponsiveScrollBody form>
          <StateNotice kind="loading" message="Loading user account..." />
        </ResponsiveScrollBody>
      </View>
    );
  }

  const roles = (rolesQuery.data ?? []).filter((r) => r.isActive);

  return (
    <KeyboardAvoidingView
      style={styles.root}
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      keyboardVerticalOffset={Platform.OS === 'ios' ? 80 : 80}
    >
      <ResponsiveScrollBody form keyboardShouldPersistTaps="handled">
        {mode === 'edit' && userQuery.data ? (
          <Card tone="primary" style={styles.userBanner}>
            <Avatar name={fullName || userQuery.data.fullName} size="md" variant="primary" />
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={styles.bannerName} numberOfLines={1}>{userQuery.data.fullName}</Text>
              <Text style={styles.bannerMeta} numberOfLines={1}>
                {[userQuery.data.email, userQuery.data.phoneE164].filter(Boolean).join(' · ')}
              </Text>
            </View>
            <Badge
              label={active ? 'Active' : 'Disabled'}
              variant={active ? 'success' : 'error'}
              dot={active}
            />
          </Card>
        ) : null}

        <Card style={{ gap: spacing.md }}>
          <Text style={styles.sectionLabel}>Account Identity</Text>

          <TextField
            label="Full name"
            icon="person-outline"
            required
            placeholder="e.g. Rahel Girma"
            value={fullName}
            onChangeText={setFullName}
          />
          <TextField
            label="Organization email"
            icon="mail-outline"
            autoCapitalize="none"
            keyboardType="email-address"
            placeholder="rahel.girma@aacpa.gov.et"
            value={email}
            onChangeText={setEmail}
          />
          <TextField
            label="Phone number (+251 or local 09...)"
            icon="phone"
            keyboardType="phone-pad"
            placeholder="+251 91 234 5678"
            value={phone}
            onChangeText={setPhone}
          />

          {mode === 'edit' && canDeactivate ? (
            <View style={styles.switchRow}>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={styles.switchLabel}>Account Active</Text>
                <Text style={styles.switchSub}>
                  Deactivating immediately revokes active mobile sessions.
                </Text>
              </View>
              <Switch
                value={active}
                onValueChange={setActive}
                trackColor={{ false: colors.outlineVariant, true: colors.secondary }}
                thumbColor="#FFFFFF"
              />
            </View>
          ) : null}
        </Card>

        <Card style={{ gap: spacing.sm }}>
          <View style={styles.roleHeaderRow}>
            <Text style={styles.sectionLabel}>Assigned Roles</Text>
            <Badge label={`${selectedRoleIds.length} selected`} variant="primary" />
          </View>
          <ResponsiveGrid columns={twoColWhenTablet} gap={spacing.xs}>
            {roles.map((role) => {
              const checked = selectedRoleIds.includes(role.id);
              return (
                <Pressable
                  key={role.id}
                  disabled={mode === 'edit' && !canAssignRoles}
                  onPress={() => toggleRole(role.id)}
                  style={[styles.roleOption, checked ? styles.roleOptionChecked : null]}
                >
                  <MaterialIcons
                    name={checked ? 'check-circle' : 'radio-button-unchecked'}
                    size={22}
                    color={checked ? colors.primary : colors.outline}
                  />
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text style={styles.roleName}>{role.name}</Text>
                    <Text style={styles.roleDesc}>{role.description}</Text>
                  </View>
                </Pressable>
              );
            })}
          </ResponsiveGrid>

          {errorMsg ? (
            <NoticeBanner variant="error" icon="error-outline" message={errorMsg} />
          ) : null}

          <Button
            label={mode === 'create' ? 'Create Account & Issue Password' : 'Save User Changes'}
            icon={mode === 'create' ? 'person-add' : 'save'}
            loading={saving}
            onPress={handleSave}
          />
        </Card>

        {mode === 'edit' && canResetPwd ? (
          <Card style={{ gap: spacing.sm }}>
            <Text style={styles.sectionLabel}>Account Recovery</Text>
            <NoticeBanner
              variant="info"
              icon="lock-reset"
              message="Resetting issues a one-time temporary password, revokes prior sessions, and forces password change on next login."
            />
            <Button
              label="Reset Password (Admin-Initiated)"
              variant="warning"
              icon="key"
              loading={saving}
              onPress={handleAdminResetPassword}
            />
          </Card>
        ) : null}
      </ResponsiveScrollBody>

      <ModalDialog
        visible={Boolean(tempPasswordModal)}
        title="One-Time Temporary Password"
        subtitle="Share this credential securely with the user. It will not be shown again."
        onClose={() => {
          setTempPasswordModal(null);
          navigation.goBack();
        }}
        footer={
          <Button
            label="Done"
            icon="check"
            onPress={() => {
              setTempPasswordModal(null);
              navigation.goBack();
            }}
          />
        }
      >
        <NoticeBanner
          variant="warning"
          icon="security"
          message={`The user must change this temporary password before accessing ${APP_NAME}.`}
        />
        <View style={styles.tempBox}>
          <Text style={styles.tempLabel}>Temporary Password</Text>
          <Text selectable style={styles.tempValue}>
            {tempPasswordModal}
          </Text>
        </View>
      </ModalDialog>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
  userBanner: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  bannerName: { fontSize: 16, fontWeight: '700', color: colors.onSurface },
  bannerMeta: { fontSize: 12, color: colors.onSurfaceVariant },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
    paddingTop: spacing.xs,
    borderTopWidth: 1,
    borderTopColor: colors.surfaceContainer,
  },
  switchLabel: { fontSize: 14, fontWeight: '600', color: colors.onSurface },
  switchSub: { fontSize: 12, color: colors.onSurfaceVariant },
  sectionLabel: { fontSize: 14, fontWeight: '700', color: colors.primary },
  roleHeaderRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  roleOption: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    borderWidth: 1,
    borderColor: colors.outlineVariant,
    borderRadius: radii.default,
    padding: 12,
    backgroundColor: colors.surfaceLow,
  },
  roleOptionChecked: {
    borderColor: colors.primary,
    backgroundColor: colors.primaryContainer,
  },
  roleName: { fontSize: 14, fontWeight: '700', color: colors.onSurface },
  roleDesc: { fontSize: 12, color: colors.onSurfaceVariant },
  tempBox: {
    backgroundColor: colors.primaryContainer,
    borderWidth: 1,
    borderColor: '#C7D2FE',
    borderRadius: radii.default,
    padding: spacing.md,
    alignItems: 'center',
    gap: 4,
  },
  tempLabel: { fontSize: 11, fontWeight: '700', color: colors.secondary, textTransform: 'uppercase' },
  tempValue: { fontSize: 22, fontWeight: '700', color: colors.primary, letterSpacing: 1.5 },
});
