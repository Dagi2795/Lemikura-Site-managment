import React, { useState } from 'react';
import { Pressable, RefreshControl, Text, View } from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { PERMISSION_KEYS } from '@repo/shared-types';
import { createRoleSchema } from '@repo/validation';
import { ApiClientError } from '@repo/api-client';
import {
  Badge,
  Button,
  Card,
  IconBox,
  ModalDialog,
  NoticeBanner,
  ResponsiveContainer,
  ResponsiveGrid,
  ResponsiveScrollBody,
  SectionHeader,
  StateNotice,
  TextField,
} from '../components/ui';
import { apiClient } from '../lib/api';
import { hasPermission, useAuthStore } from '../store/authStore';
import { useManualRefresh, useResponsiveLayout } from '../theme/responsive';
import { colors, radii, spacing, createThemedStyles } from '../theme/tokens';

export function RolesListScreen({
  navigation,
}: {
  navigation: { navigate: (route: string, params?: Record<string, unknown>) => void };
}) {
  const styles = useStyles();
  const actor = useAuthStore((s) => s.user);
  const queryClient = useQueryClient();
  const canCreate = hasPermission(actor, PERMISSION_KEYS.ROLES_CREATE);
  const { twoColWhenTablet, sectionGap } = useResponsiveLayout();
  const tabletCardFlex = twoColWhenTablet > 1 ? { flex: 1 } : undefined;

  const [createVisible, setCreateVisible] = useState(false);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);

  const query = useQuery({
    queryKey: ['roles', 'list'],
    queryFn: () => apiClient.roles.list(),
  });

  async function handleCreate() {
    setErr(null);
    const parsed = createRoleSchema.safeParse({ name, description, permissionCodes: [] });
    if (!parsed.success) {
      setErr(parsed.error.errors[0]?.message ?? 'Invalid role input.');
      return;
    }
    setCreating(true);
    try {
      const created = await apiClient.roles.create(parsed.data);
      setCreateVisible(false);
      setName('');
      setDescription('');
      await queryClient.invalidateQueries({ queryKey: ['roles'] });
      navigation.navigate('RoleDetail', { roleId: created.id });
    } catch (error) {
      setErr(error instanceof ApiClientError ? error.message : 'Failed to create role.');
    } finally {
      setCreating(false);
    }
  }

  const roles = query.data ?? [];

  const manualRefresh = useManualRefresh(() => query.refetch());

  return (
    <View style={styles.root}>
      {canCreate ? (
        <ResponsiveContainer style={{ paddingTop: sectionGap }}>
          <Button
            label="Create Custom Role"
            icon="add-moderator"
            onPress={() => {
              setErr(null);
              setCreateVisible(true);
            }}
          />
        </ResponsiveContainer>
      ) : null}

      <ResponsiveScrollBody
        refreshControl={
          <RefreshControl refreshing={manualRefresh.refreshing} onRefresh={manualRefresh.onRefresh} />
        }
      >
        <NoticeBanner
          variant="warning"
          icon="shield"
          title="Protected System Role"
          message="Super Admin cannot be disabled or stripped of governance permissions."
        />

        {!query.isLoading && !query.isError ? (
          <SectionHeader title="Database Roles" count={roles.length} />
        ) : null}

        {query.isLoading ? (
          <StateNotice kind="loading" message="Loading roles..." />
        ) : query.isError ? (
          <StateNotice kind="error" message="Failed to load roles." onRetry={() => void query.refetch()} />
        ) : roles.length === 0 ? (
          <StateNotice kind="empty" message="No roles found." />
        ) : (
          <ResponsiveGrid columns={twoColWhenTablet}>
            {roles.map((role) => (
              <Pressable
                key={role.id}
                style={tabletCardFlex}
                onPress={() => navigation.navigate('RoleDetail', { roleId: role.id })}
              >
                <Card tone={role.isSystem ? 'primary' : 'default'} style={[tabletCardFlex, { gap: spacing.sm }]}>
                  <View style={styles.rowBetween}>
                    <View style={styles.titleGroup}>
                      <IconBox
                        icon={role.isSystem ? 'shield' : 'badge'}
                        tone={role.isSystem ? 'warning' : 'primary'}
                        size="md"
                      />
                      <View style={{ flex: 1, minWidth: 0 }}>
                        <Text style={styles.name}>{role.name}</Text>
                        <Text style={styles.desc} numberOfLines={2}>
                          {role.description}
                        </Text>
                      </View>
                    </View>
                    <Badge
                      label={role.isActive ? 'Active' : 'Disabled'}
                      variant={role.isActive ? 'success' : 'error'}
                      dot={role.isActive}
                    />
                  </View>

                  <View style={styles.footerRow}>
                    <View style={styles.statPills}>
                      {role.isSystem ? <Badge label="Protected" variant="warning" /> : null}
                      <View style={styles.statChip}>
                        <MaterialIcons name="verified-user" size={13} color={colors.secondary} />
                        <Text style={styles.statText}>{role.permissionCodes.length} permissions</Text>
                      </View>
                      <View style={styles.statChip}>
                        <MaterialIcons name="group" size={13} color={colors.onSurfaceVariant} />
                        <Text style={styles.statText}>{role.userCount} user(s)</Text>
                      </View>
                    </View>
                    <MaterialIcons name="chevron-right" size={18} color={colors.outline} />
                  </View>
                </Card>
              </Pressable>
            ))}
          </ResponsiveGrid>
        )}
      </ResponsiveScrollBody>

      <ModalDialog
        visible={createVisible}
        title="Create Custom Role"
        subtitle="Configure access scope and assign permissions in the next step."
        onClose={() => setCreateVisible(false)}
        footer={
          <>
            <Button label="Cancel" variant="secondary" onPress={() => setCreateVisible(false)} />
            <Button label="Create" icon="check" loading={creating} onPress={handleCreate} />
          </>
        }
      >
        <TextField
          label="Role Name"
          icon="badge"
          required
          placeholder="e.g. Regional Supervisor"
          value={name}
          onChangeText={setName}
        />
        <TextField
          label="Description"
          icon="notes"
          required
          multiline
          placeholder="Scope of access for this role..."
          value={description}
          onChangeText={setDescription}
          error={err}
        />
      </ModalDialog>
    </View>
  );
}

const useStyles = createThemedStyles((colors) => ({
  root: { flex: 1, backgroundColor: colors.background },
  rowBetween: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: 8 },
  titleGroup: { flexDirection: 'row', alignItems: 'center', gap: 12, flex: 1, minWidth: 0 },
  name: { fontSize: 15, fontWeight: '700', color: colors.onSurface },
  desc: { fontSize: 12, color: colors.onSurfaceVariant, marginTop: 2 },
  footerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: spacing.xs,
    borderTopWidth: 1,
    borderTopColor: colors.surfaceContainer,
    marginTop: 'auto',
  },
  statPills: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8, flex: 1 },
  statChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: colors.surfaceLow,
    borderWidth: 1,
    borderColor: colors.outlineVariant,
    borderRadius: radii.full,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  statText: { fontSize: 11, fontWeight: '600', color: colors.onSurfaceVariant },
}));
