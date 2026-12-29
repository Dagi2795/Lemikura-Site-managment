import React, { useEffect, useMemo, useState } from 'react';
import { KeyboardAvoidingView, Platform, Switch, Text, View } from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  PERMISSION_CATALOG,
  PERMISSION_KEYS,
  type PermissionKey,
} from '@repo/shared-types';
import { ApiClientError } from '@repo/api-client';
import {
  Badge,
  Button,
  Card,
  IconBox,
  ModalDialog,
  NoticeBanner,
  ResponsiveGrid,
  ResponsiveScrollBody,
  SearchBar,
  SectionHeader,
  StateNotice,
  TextField,
} from '../components/ui';
import { apiClient } from '../lib/api';
import type { RootStackParamList } from '../navigation/types';
import { hasPermission, useAuthStore } from '../store/authStore';
import { useResponsiveLayout } from '../theme/responsive';
import { colors, radii, spacing, createThemedStyles } from '../theme/tokens';

export function RoleDetailScreen({
  route,
  navigation,
}: NativeStackScreenProps<RootStackParamList, 'RoleDetail'>) {
  const styles = useStyles();
  const { roleId } = route.params;
  const actor = useAuthStore((s) => s.user);
  const queryClient = useQueryClient();
  const { twoColWhenTablet } = useResponsiveLayout();
  const tabletCardFlex = twoColWhenTablet > 1 ? { flex: 1 } : undefined;

  const canEditRole = hasPermission(actor, PERMISSION_KEYS.ROLES_UPDATE);
  const canManagePerms = hasPermission(actor, PERMISSION_KEYS.ROLES_MANAGE_PERMISSIONS);
  const canDeleteRole = hasPermission(actor, PERMISSION_KEYS.ROLES_DELETE);

  const roleQuery = useQuery({
    queryKey: ['roles', 'detail', roleId],
    queryFn: () => apiClient.roles.get(roleId),
    refetchInterval: false,
  });

  const permissionsQuery = useQuery({
    queryKey: ['permissions', 'catalog'],
    queryFn: () => apiClient.permissions.list(),
    refetchInterval: false,
  });

  const [permSearch, setPermSearch] = useState('');
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [isActive, setIsActive] = useState(true);
  const [selectedCodes, setSelectedCodes] = useState<PermissionKey[]>([]);
  const [saving, setSaving] = useState(false);
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'error' | 'success'; text: string } | null>(null);

  useEffect(() => {
    if (roleQuery.data) {
      setName(roleQuery.data.name);
      setDescription(roleQuery.data.description);
      setIsActive(roleQuery.data.isActive);
      setSelectedCodes(roleQuery.data.permissionCodes);
    }
  }, [roleQuery.data]);

  const allPermissions = useMemo(() => {
    const protectedSet = new Set<PermissionKey>(
      PERMISSION_CATALOG.filter((p) => p.protectedForSuperAdmin).map((p) => p.code),
    );
    const source = permissionsQuery.data?.length ? permissionsQuery.data : PERMISSION_CATALOG;
    return source.map((item) => ({
      code: item.code,
      category: item.category,
      description: item.description,
      protectedForSuperAdmin: protectedSet.has(item.code),
    }));
  }, [permissionsQuery.data]);

  const filteredPermissions = useMemo(() => {
    const q = permSearch.trim().toLowerCase();
    if (!q) return allPermissions;
    return allPermissions.filter(
      (item) =>
        item.code.toLowerCase().includes(q) ||
        item.description.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q),
    );
  }, [allPermissions, permSearch]);

  const groupedCatalog = useMemo(() => {
    const map = new Map<string, typeof allPermissions>();
    for (const item of filteredPermissions) {
      const list = map.get(item.category) ?? [];
      list.push(item);
      map.set(item.category, list);
    }
    return Array.from(map.entries());
  }, [filteredPermissions]);

  function togglePerm(code: PermissionKey) {
    setSelectedCodes((prev) =>
      prev.includes(code) ? prev.filter((c) => c !== code) : [...prev, code],
    );
  }

  async function handleSave() {
    if (!roleQuery.data) return;
    setFeedback(null);
    setSaving(true);
    try {
      if (canEditRole && !roleQuery.data.isSystem) {
        await apiClient.roles.update(roleId, { name, description, isActive });
      } else if (canEditRole && roleQuery.data.isSystem) {
        await apiClient.roles.update(roleId, { description });
      }
      if (canManagePerms) {
        await apiClient.roles.updatePermissions(roleId, selectedCodes);
      }
      await queryClient.invalidateQueries({ queryKey: ['roles'] });
      setFeedback({
        type: 'success',
        text: 'Role and permissions saved. Authorization cache invalidated.',
      });
    } catch (error) {
      setFeedback({
        type: 'error',
        text: error instanceof ApiClientError ? error.message : 'Failed to save role permissions.',
      });
    } finally {
      setSaving(false);
    }
  }

  async function handleDeleteRole() {
    setFeedback(null);
    setDeleting(true);
    try {
      await apiClient.roles.delete(roleId);
      setDeleteConfirmOpen(false);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['roles'] }),
        queryClient.invalidateQueries({ queryKey: ['auditLogs'] }),
      ]);
      navigation.goBack();
    } catch (error) {
      setDeleteConfirmOpen(false);
      setFeedback({
        type: 'error',
        text: error instanceof ApiClientError ? error.message : 'Failed to delete role.',
      });
    } finally {
      setDeleting(false);
    }
  }

  if (roleQuery.isLoading) {
    return (
      <View style={styles.root}>
        <ResponsiveScrollBody form>
          <StateNotice kind="loading" message="Loading role permissions..." />
        </ResponsiveScrollBody>
      </View>
    );
  }

  if (roleQuery.isError || !roleQuery.data) {
    return (
      <View style={styles.root}>
        <ResponsiveScrollBody form>
          <StateNotice
            kind="error"
            message="Failed to load role."
            onRetry={() => void roleQuery.refetch()}
          />
        </ResponsiveScrollBody>
      </View>
    );
  }

  const role = roleQuery.data;

  return (
    <KeyboardAvoidingView
      style={styles.root}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      keyboardVerticalOffset={Platform.OS === 'ios' ? 80 : 80}
    >
      <ResponsiveScrollBody keyboardShouldPersistTaps="handled">
        {role.isSystem ? (
          <NoticeBanner
            variant="warning"
            icon="shield"
            title="Protected System Role"
            message="Super Admin cannot be renamed, disabled, or stripped of protected governance permissions."
          />
        ) : null}

        <Card tone="primary" style={{ gap: spacing.md }}>
          <View style={styles.rowBetween}>
            <View style={styles.titleRow}>
              <IconBox
                icon={role.isSystem ? 'shield' : 'badge'}
                tone={role.isSystem ? 'warning' : 'primary'}
                size="md"
              />
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={styles.cardTitle}>{role.name}</Text>
                <Text style={styles.subText}>{selectedCodes.length} permissions enabled</Text>
              </View>
            </View>
            <Badge
              label={isActive ? 'Active' : 'Disabled'}
              variant={isActive ? 'success' : 'error'}
              dot={isActive}
            />
          </View>

          <TextField
            label="Role Name"
            icon="badge"
            editable={canEditRole && !role.isSystem}
            value={name}
            onChangeText={setName}
          />
          <TextField
            label="Description"
            icon="notes"
            editable={canEditRole}
            multiline
            value={description}
            onChangeText={setDescription}
          />
          {!role.isSystem && canEditRole ? (
            <View style={styles.switchRow}>
              <Text style={styles.switchLabel}>Role Enabled</Text>
              <Switch
                value={isActive}
                onValueChange={setIsActive}
                trackColor={{ false: colors.outlineVariant, true: colors.secondary }}
                thumbColor="#FFFFFF"
              />
            </View>
          ) : null}
        </Card>

        <SearchBar
          value={permSearch}
          onChangeText={setPermSearch}
          placeholder="Search permission code, description, or category..."
        />

        <SectionHeader title="Role Permissions" count={filteredPermissions.length} />

        {groupedCatalog.length === 0 ? (
          <StateNotice kind="empty" message="No permissions matched your search." />
        ) : (
        <ResponsiveGrid columns={twoColWhenTablet}>
          {groupedCatalog.map(([category, perms]) => {
            const grantedInCat = perms.filter((p) => selectedCodes.includes(p.code)).length;
            return (
              <Card key={category} style={[tabletCardFlex, { gap: spacing.sm }]}>
                <View style={styles.rowBetween}>
                  <Text style={styles.categoryTitle}>{category}</Text>
                  <Badge label={`${grantedInCat} / ${perms.length}`} variant="primary" />
                </View>
                {perms.map((perm) => {
                  const enabled = selectedCodes.includes(perm.code);
                  const lockedProtected = role.isSystem && Boolean(perm.protectedForSuperAdmin);
                  return (
                    <View key={perm.code} style={styles.permRow}>
                      <View style={{ flex: 1, minWidth: 0, gap: 3 }}>
                        <View style={styles.codePill}>
                          <Text style={styles.permCode}>{perm.code}</Text>
                        </View>
                        <Text style={styles.permDesc}>{perm.description}</Text>
                      </View>
                      <Switch
                        disabled={!canManagePerms || lockedProtected}
                        value={enabled}
                        onValueChange={() => togglePerm(perm.code)}
                        trackColor={{ false: colors.outlineVariant, true: colors.secondary }}
                        thumbColor="#FFFFFF"
                      />
                    </View>
                  );
                })}
              </Card>
            );
          })}
        </ResponsiveGrid>
        )}

        {feedback ? (
          <NoticeBanner
            variant={feedback.type === 'success' ? 'success' : 'error'}
            icon={feedback.type === 'success' ? 'check-circle' : 'error-outline'}
            message={feedback.text}
          />
        ) : null}

        {(canEditRole || canManagePerms) ? (
          <Button label="Save Role & Permissions" icon="save" loading={saving} onPress={handleSave} />
        ) : null}
        {!role.isSystem && canDeleteRole ? (
          <Button
            label="Permanently Delete Custom Role"
            icon="delete-forever"
            variant="destructive"
            loading={deleting}
            onPress={() => setDeleteConfirmOpen(true)}
          />
        ) : null}
      </ResponsiveScrollBody>

      <ModalDialog
        visible={deleteConfirmOpen}
        title={`Delete "${role.name}"?`}
        titleColor={colors.error}
        subtitle="Permanently removes this custom role. System roles are protected."
        onClose={() => {
          if (!deleting) setDeleteConfirmOpen(false);
        }}
        footer={
          <>
            <Button
              label="Cancel"
              variant="secondary"
              compact
              disabled={deleting}
              onPress={() => setDeleteConfirmOpen(false)}
            />
            <Button
              label="Delete Forever"
              icon="delete-forever"
              variant="destructive"
              compact
              loading={deleting}
              onPress={() => void handleDeleteRole()}
            />
          </>
        }
      >
        <NoticeBanner
          variant="warning"
          icon="warning-amber"
          message={`Make sure no users are assigned "${role.name}" before deleting it. Currently ${role.userCount} user(s) assigned.`}
        />
      </ModalDialog>
    </KeyboardAvoidingView>
  );
}

const useStyles = createThemedStyles((colors) => ({
  root: { flex: 1, backgroundColor: colors.background },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 12, flex: 1, minWidth: 0 },
  cardTitle: { fontSize: 17, fontWeight: '700', color: colors.onSurface },
  subText: { fontSize: 12, color: colors.onSurfaceVariant },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: spacing.xs,
    borderTopWidth: 1,
    borderTopColor: colors.surfaceContainer,
  },
  switchLabel: { fontSize: 14, fontWeight: '600', color: colors.onSurface },
  categoryTitle: { fontSize: 15, fontWeight: '700', color: colors.primary },
  permRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
    paddingTop: spacing.sm,
    borderTopWidth: 1,
    borderTopColor: colors.surfaceContainer,
  },
  codePill: {
    alignSelf: 'flex-start',
    backgroundColor: colors.surfaceLow,
    borderWidth: 1,
    borderColor: colors.outlineVariant,
    borderRadius: radii.sm,
    paddingHorizontal: 7,
    paddingVertical: 2,
  },
  permCode: { fontSize: 12, fontWeight: '700', color: colors.primary },
  permDesc: { fontSize: 12, color: colors.onSurfaceVariant },
}));
