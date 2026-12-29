import React, { useEffect, useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, Switch, Text, View } from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { MaterialIcons } from '@expo/vector-icons';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { APP_NAME, PERMISSION_KEYS } from '@repo/shared-types';
import { formatAddisAbabaDateTime } from '@repo/validation';
import { createUserSchema, passwordPolicySchema, updateUserSchema } from '@repo/validation';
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
import { colors, radii, spacing, createThemedStyles } from '../theme/tokens';

export function UserFormScreen({
  route,
  navigation,
}: NativeStackScreenProps<RootStackParamList, 'UserForm'>) {
  const styles = useStyles();
  const { mode, userId } = route.params;
  const actor = useAuthStore((s) => s.user);
  const queryClient = useQueryClient();
  const { twoColWhenTablet } = useResponsiveLayout();

  const canAssignRoles = hasPermission(actor, PERMISSION_KEYS.USERS_ASSIGN_ROLES);
  const canDeactivate = hasPermission(actor, PERMISSION_KEYS.USERS_DEACTIVATE);
  const canResetPwd = hasPermission(actor, PERMISSION_KEYS.USERS_RESET_PASSWORD);
  const canDeleteUser = hasPermission(actor, PERMISSION_KEYS.USERS_DELETE);
  const canRestoreUser = hasPermission(actor, PERMISSION_KEYS.USERS_RESTORE);
  const canPermanentDeleteUser = hasPermission(actor, PERMISSION_KEYS.USERS_PERMANENT_DELETE);

  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [active, setActive] = useState(true);
  const [selectedRoleIds, setSelectedRoleIds] = useState<string[]>([]);
  const [tempPasswordModal, setTempPasswordModal] = useState<{
    password: string;
    mustChangePassword: boolean;
  } | null>(null);
  const [resetModalOpen, setResetModalOpen] = useState(false);
  const [resetPasswordInput, setResetPasswordInput] = useState('');
  const [resetPasswordConfirm, setResetPasswordConfirm] = useState('');
  const [resetShowPassword, setResetShowPassword] = useState(false);
  const [resetRequireChange, setResetRequireChange] = useState(false);
  const [resetError, setResetError] = useState<string | null>(null);
  const [deleteModalMode, setDeleteModalMode] = useState<'soft' | 'permanent' | null>(null);
  const [deleteReason, setDeleteReason] = useState('');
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
    refetchInterval: false,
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
        setTempPasswordModal({
          password: res.temporaryPassword,
          mustChangePassword: true,
        });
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

  function openResetPasswordModal() {
    setResetPasswordInput('');
    setResetPasswordConfirm('');
    setResetShowPassword(false);
    setResetRequireChange(false);
    setResetError(null);
    setResetModalOpen(true);
  }

  async function handleAdminResetPassword() {
    if (!userId) return;
    setResetError(null);
    setErrorMsg(null);

    const customPassword = resetPasswordInput.trim();
    const isCustom = customPassword.length > 0;

    if (isCustom) {
      const parsed = passwordPolicySchema.safeParse(customPassword);
      if (!parsed.success) {
        setResetError(parsed.error.errors[0]?.message ?? 'Password does not meet policy.');
        return;
      }
      if (customPassword !== resetPasswordConfirm.trim()) {
        setResetError('New password and confirmation do not match.');
        return;
      }
    }

    setSaving(true);
    try {
      const res = await apiClient.users.resetPassword(
        userId,
        isCustom
          ? { password: customPassword, mustChangePassword: resetRequireChange }
          : { mustChangePassword: resetRequireChange },
      );
      await queryClient.invalidateQueries({ queryKey: ['users'] });
      setResetModalOpen(false);
      setTempPasswordModal({
        password: res.temporaryPassword,
        mustChangePassword: res.mustChangePassword,
      });
    } catch (error) {
      setResetError(error instanceof ApiClientError ? error.message : 'Reset failed.');
    } finally {
      setSaving(false);
    }
  }

  async function handleConfirmDeleteOrRestore(action: 'soft' | 'restore' | 'permanent') {
    if (!userId) return;
    setErrorMsg(null);
    setSaving(true);
    try {
      if (action === 'soft') {
        await apiClient.users.softDelete(userId, deleteReason.trim() || undefined);
        setDeleteModalMode(null);
        await Promise.all([
          queryClient.invalidateQueries({ queryKey: ['users'] }),
          queryClient.invalidateQueries({ queryKey: ['visits'] }),
          queryClient.invalidateQueries({ queryKey: ['auditLogs'] }),
        ]);
        navigation.goBack();
      } else if (action === 'restore') {
        const restored = await apiClient.users.restore(userId);
        queryClient.setQueryData(['users', 'detail', userId], restored);
        await Promise.all([
          queryClient.invalidateQueries({ queryKey: ['users'] }),
          queryClient.invalidateQueries({ queryKey: ['auditLogs'] }),
        ]);
      } else {
        await apiClient.users.permanentDelete(userId);
        setDeleteModalMode(null);
        await Promise.all([
          queryClient.invalidateQueries({ queryKey: ['users'] }),
          queryClient.invalidateQueries({ queryKey: ['auditLogs'] }),
        ]);
        navigation.goBack();
      }
    } catch (error) {
      setDeleteModalMode(null);
      setErrorMsg(error instanceof ApiClientError ? error.message : 'Action failed.');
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
  const isDeletedUser = Boolean(mode === 'edit' && userQuery.data?.deletedAt);
  const isSelf = Boolean(mode === 'edit' && userId === actor?.id);

  return (
    <KeyboardAvoidingView
      style={styles.root}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      keyboardVerticalOffset={Platform.OS === 'ios' ? 80 : 80}
    >
      <ResponsiveScrollBody form keyboardShouldPersistTaps="handled">
        {mode === 'edit' && userQuery.data ? (
          <>
            {isDeletedUser ? (
              <NoticeBanner
                variant="error"
                icon="delete-outline"
                title={`In Trash (Deleted by ${userQuery.data.deletedByName ?? 'Admin'})`}
                message={`${
                  userQuery.data.deleteReason
                    ? `Reason: ${userQuery.data.deleteReason}. `
                    : ''
                }Deleted on ${
                  userQuery.data.deletedAt
                    ? formatAddisAbabaDateTime(userQuery.data.deletedAt, 'am')
                    : ''
                }. All completed site visits and projects by this employee remain preserved.`}
              />
            ) : null}
            <Card tone="primary" style={styles.userBanner}>
              <Avatar name={fullName || userQuery.data.fullName} size="md" variant="primary" />
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={styles.bannerName} numberOfLines={1}>{userQuery.data.fullName}</Text>
                <Text style={styles.bannerMeta} numberOfLines={1}>
                  {[userQuery.data.email, userQuery.data.phoneE164].filter(Boolean).join(' · ')}
                </Text>
              </View>
              <Badge
                label={isDeletedUser ? 'Trash' : active ? 'Active' : 'Disabled'}
                variant={isDeletedUser ? 'error' : active ? 'success' : 'error'}
                dot={!isDeletedUser && active}
              />
            </Card>
          </>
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

        {mode === 'edit' && !isDeletedUser && canResetPwd ? (
          <Card style={{ gap: spacing.sm }}>
            <Text style={styles.sectionLabel}>Account Recovery</Text>
            <NoticeBanner
              variant="info"
              icon="lock-reset"
              message="Set your own password for this user, or leave it blank to auto-generate one. Prior sessions are signed out."
            />
            <Button
              label="Reset Password"
              variant="warning"
              icon="key"
              loading={saving}
              onPress={openResetPasswordModal}
            />
          </Card>
        ) : null}

        {mode === 'edit' && !isSelf && (isDeletedUser ? canRestoreUser || canPermanentDeleteUser : canDeleteUser) ? (
          <Card style={{ gap: spacing.sm }}>
            <Text style={[styles.sectionLabel, { color: colors.error }]}>
              {isDeletedUser ? 'Trash Recovery & Removal' : 'Move Employee to Trash'}
            </Text>
            <NoticeBanner
              variant={isDeletedUser ? 'warning' : 'info'}
              icon={isDeletedUser ? 'restore-from-trash' : 'delete-outline'}
              message={
                isDeletedUser
                  ? 'Restore brings this account back to active users. Permanent deletion removes the account forever (blocked if visits/projects reference it).'
                  : 'Moving an employee to Trash disables login cleanly without deleting any visits or projects they created.'
              }
            />
            {isDeletedUser ? (
              <>
                {canRestoreUser ? (
                  <Button
                    label="Restore Employee to Active"
                    icon="restore-from-trash"
                    variant="accent"
                    loading={saving}
                    onPress={() => void handleConfirmDeleteOrRestore('restore')}
                  />
                ) : null}
                {canPermanentDeleteUser ? (
                  <Button
                    label="Permanently Delete Employee"
                    icon="delete-forever"
                    variant="destructive"
                    loading={saving}
                    onPress={() => setDeleteModalMode('permanent')}
                  />
                ) : null}
              </>
            ) : canDeleteUser ? (
              <Button
                label="Move Employee to Trash"
                icon="delete-outline"
                variant="destructive"
                loading={saving}
                onPress={() => {
                  setDeleteReason('');
                  setDeleteModalMode('soft');
                }}
              />
            ) : null}
          </Card>
        ) : null}
      </ResponsiveScrollBody>

      <ModalDialog
        visible={deleteModalMode !== null}
        title={
          deleteModalMode === 'permanent'
            ? `Permanently Delete ${userQuery.data?.fullName ?? 'Employee'}?`
            : `Move ${userQuery.data?.fullName ?? 'Employee'} to Trash`
        }
        titleColor={colors.error}
        subtitle={
          deleteModalMode === 'permanent'
            ? 'This permanently removes the user account and cannot be undone.'
            : 'Visits and projects created by this employee are preserved.'
        }
        onClose={() => {
          if (!saving) setDeleteModalMode(null);
        }}
        footer={
          <>
            <Button
              label="Cancel"
              variant="secondary"
              compact
              disabled={saving}
              onPress={() => setDeleteModalMode(null)}
            />
            <Button
              label={deleteModalMode === 'permanent' ? 'Delete Forever' : 'Move to Trash'}
              variant="destructive"
              icon={deleteModalMode === 'permanent' ? 'delete-forever' : 'delete-outline'}
              compact
              loading={saving}
              onPress={() =>
                void handleConfirmDeleteOrRestore(
                  deleteModalMode === 'permanent' ? 'permanent' : 'soft',
                )
              }
            />
          </>
        }
      >
        {deleteModalMode === 'soft' ? (
          <TextField
            label="Reason (Optional)"
            icon="notes"
            placeholder="e.g. Left department or duplicate account"
            value={deleteReason}
            onChangeText={setDeleteReason}
            multiline
            numberOfLines={2}
          />
        ) : (
          <NoticeBanner
            variant="error"
            icon="warning-amber"
            message="If this user has completed site visits or created projects, leave them in Trash instead so audit history stays intact."
          />
        )}
      </ModalDialog>

      <ModalDialog
        visible={resetModalOpen}
        title="Reset User Password"
        subtitle="Enter a password yourself, or leave blank to let the system generate one."
        onClose={() => {
          if (!saving) setResetModalOpen(false);
        }}
        footer={
          <>
            <Button
              label="Cancel"
              variant="secondary"
              compact
              disabled={saving}
              onPress={() => setResetModalOpen(false)}
            />
            <Button
              label={resetPasswordInput.trim() ? 'Set Password' : 'Generate Password'}
              variant="warning"
              icon="key"
              compact
              loading={saving}
              onPress={() => void handleAdminResetPassword()}
            />
          </>
        }
      >
        <TextField
          label="New Password (Optional)"
          icon="lock-outline"
          placeholder="Leave blank to auto-generate"
          secureTextEntry={!resetShowPassword}
          autoCapitalize="none"
          autoCorrect={false}
          value={resetPasswordInput}
          onChangeText={(text) => {
            setResetPasswordInput(text);
            if (resetError) setResetError(null);
          }}
          rightElement={
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={resetShowPassword ? 'Hide password' : 'Show password'}
              onPress={() => setResetShowPassword((prev) => !prev)}
              style={{ padding: 6 }}
            >
              <MaterialIcons
                name={resetShowPassword ? 'visibility-off' : 'visibility'}
                size={20}
                color={colors.onSurfaceVariant}
              />
            </Pressable>
          }
        />
        {resetPasswordInput.trim().length > 0 ? (
          <TextField
            label="Confirm New Password"
            icon="verified-user"
            placeholder="Re-type new password"
            secureTextEntry={!resetShowPassword}
            autoCapitalize="none"
            autoCorrect={false}
            value={resetPasswordConfirm}
            onChangeText={(text) => {
              setResetPasswordConfirm(text);
              if (resetError) setResetError(null);
            }}
          />
        ) : null}
        <View style={styles.switchRow}>
          <View style={{ flex: 1, paddingRight: 8 }}>
            <Text style={styles.switchLabel}>Require change on next login</Text>
            <Text style={styles.switchSub}>
              Turn off to let the user keep the password you set.
            </Text>
          </View>
          <Switch value={resetRequireChange} onValueChange={setResetRequireChange} />
        </View>
        {resetError ? (
          <NoticeBanner variant="error" icon="error-outline" message={resetError} />
        ) : null}
      </ModalDialog>

      <ModalDialog
        visible={Boolean(tempPasswordModal)}
        title={tempPasswordModal?.mustChangePassword ? 'One-Time Temporary Password' : 'Password Updated'}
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
          variant={tempPasswordModal?.mustChangePassword ? 'warning' : 'success'}
          icon={tempPasswordModal?.mustChangePassword ? 'security' : 'check-circle'}
          message={
            tempPasswordModal?.mustChangePassword
              ? `The user must change this temporary password before accessing ${APP_NAME}.`
              : `The user can sign in right away with this password without being forced to change it.`
          }
        />
        <View style={styles.tempBox}>
          <Text style={styles.tempLabel}>
            {tempPasswordModal?.mustChangePassword ? 'Temporary Password' : 'Assigned Password'}
          </Text>
          <Text selectable style={styles.tempValue}>
            {tempPasswordModal?.password}
          </Text>
        </View>
      </ModalDialog>
    </KeyboardAvoidingView>
  );
}

const useStyles = createThemedStyles((colors) => ({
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
    borderColor: colors.primaryBorder,
    borderRadius: radii.default,
    padding: spacing.md,
    alignItems: 'center',
    gap: 4,
  },
  tempLabel: { fontSize: 11, fontWeight: '700', color: colors.secondary, textTransform: 'uppercase' },
  tempValue: { fontSize: 22, fontWeight: '700', color: colors.primary, letterSpacing: 1.5 },
}));
