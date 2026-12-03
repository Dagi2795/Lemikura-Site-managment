import React, { useEffect, useMemo, useState } from 'react';
import { ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  PERMISSION_CATALOG,
  PERMISSION_KEYS,
  type PermissionKey,
} from '@repo/shared-types';
import { ApiClientError } from '@repo/api-client';
import { Badge, Button, Card, NoticeBanner, StateNotice, TextField } from '../components/ui';
import { apiClient } from '../lib/api';
import type { RootStackParamList } from '../navigation/types';
import { hasPermission, useAuthStore } from '../store/authStore';
import { colors, spacing } from '../theme/tokens';

export function RoleDetailScreen({
  route,
}: NativeStackScreenProps<RootStackParamList, 'RoleDetail'>) {
  const { roleId } = route.params;
  const actor = useAuthStore((s) => s.user);
  const queryClient = useQueryClient();

  const canEditRole = hasPermission(actor, PERMISSION_KEYS.ROLES_UPDATE);
  const canManagePerms = hasPermission(actor, PERMISSION_KEYS.ROLES_MANAGE_PERMISSIONS);

  const roleQuery = useQuery({
    queryKey: ['roles', 'detail', roleId],
    queryFn: () => apiClient.roles.get(roleId),
  });

  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [isActive, setIsActive] = useState(true);
  const [selectedCodes, setSelectedCodes] = useState<PermissionKey[]>([]);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'error' | 'success'; text: string } | null>(null);

  useEffect(() => {
    if (roleQuery.data) {
      setName(roleQuery.data.name);
      setDescription(roleQuery.data.description);
      setIsActive(roleQuery.data.isActive);
      setSelectedCodes(roleQuery.data.permissionCodes);
    }
  }, [roleQuery.data]);

  const groupedCatalog = useMemo(() => {
    const map = new Map<string, typeof PERMISSION_CATALOG[number][]>();
    for (const item of PERMISSION_CATALOG) {
      const list = map.get(item.category) ?? [];
      list.push(item);
      map.set(item.category, list);
    }
    return Array.from(map.entries());
  }, []);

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

  if (roleQuery.isLoading) {
    return (
      <View style={styles.root}>
        <View style={{ padding: spacing.md }}>
          <StateNotice kind="loading" message="Loading role permissions..." />
        </View>
      </View>
    );
  }

  if (roleQuery.isError || !roleQuery.data) {
    return (
      <View style={styles.root}>
        <View style={{ padding: spacing.md }}>
          <StateNotice
            kind="error"
            message="Failed to load role."
            onRetry={() => void roleQuery.refetch()}
          />
        </View>
      </View>
    );
  }

  const role = roleQuery.data;

  return (
    <ScrollView style={styles.root} contentContainerStyle={styles.body}>
      {role.isSystem ? (
        <NoticeBanner
          variant="warning"
          icon="shield"
          title="Protected System Role"
          message="Super Admin cannot be renamed, disabled, or stripped of protected governance permissions."
        />
      ) : null}

      <Card style={{ gap: spacing.md }}>
        <View style={styles.rowBetween}>
          <Text style={styles.cardTitle}>{role.name}</Text>
          <Badge label={role.isActive ? 'Active' : 'Disabled'} variant={role.isActive ? 'success' : 'error'} />
        </View>
        <TextField
          label="Role Name"
          editable={canEditRole && !role.isSystem}
          value={name}
          onChangeText={setName}
        />
        <TextField
          label="Description"
          editable={canEditRole}
          multiline
          value={description}
          onChangeText={setDescription}
        />
        {!role.isSystem && canEditRole ? (
          <View style={styles.switchRow}>
            <Text style={styles.switchLabel}>Role Enabled</Text>
            <Switch value={isActive} onValueChange={setIsActive} />
          </View>
        ) : null}
      </Card>

      {groupedCatalog.map(([category, perms]) => (
        <Card key={category} style={{ gap: spacing.sm }}>
          <Text style={styles.categoryTitle}>{category}</Text>
          {perms.map((perm) => {
            const enabled = selectedCodes.includes(perm.code);
            const lockedProtected = role.isSystem && Boolean(perm.protectedForSuperAdmin);
            return (
              <View key={perm.code} style={styles.permRow}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.permCode}>{perm.code}</Text>
                  <Text style={styles.permDesc}>{perm.description}</Text>
                </View>
                <Switch
                  disabled={!canManagePerms || lockedProtected}
                  value={enabled}
                  onValueChange={() => togglePerm(perm.code)}
                />
              </View>
            );
          })}
        </Card>
      ))}

      {feedback ? (
        <NoticeBanner
          variant={feedback.type === 'success' ? 'success' : 'error'}
          icon={feedback.type === 'success' ? 'check-circle' : 'error-outline'}
          message={feedback.text}
        />
      ) : null}

      {(canEditRole || canManagePerms) ? (
        <Button label="Save Role & Permissions" loading={saving} onPress={handleSave} />
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
  body: { padding: spacing.md, gap: spacing.md, paddingBottom: spacing.xl },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  cardTitle: { fontSize: 18, fontWeight: '700', color: colors.onSurface },
  switchRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  switchLabel: { fontSize: 14, fontWeight: '600', color: colors.onSurface },
  categoryTitle: { fontSize: 15, fontWeight: '700', color: colors.primary },
  permRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
    paddingTop: spacing.xs,
    borderTopWidth: 1,
    borderTopColor: colors.outlineVariant,
  },
  permCode: { fontSize: 13, fontWeight: '700', color: colors.onSurface },
  permDesc: { fontSize: 12, color: colors.onSurfaceVariant },
});
