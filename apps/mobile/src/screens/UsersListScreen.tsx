import React, { useState } from 'react';
import { Pressable, RefreshControl, Text, View } from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import { useQuery } from '@tanstack/react-query';
import { PERMISSION_KEYS } from '@repo/shared-types';
import {
  Avatar,
  Badge,
  Button,
  Card,
  Chip,
  ResponsiveGrid,
  ResponsiveScrollBody,
  SearchBar,
  SectionHeader,
  StateNotice,
} from '../components/ui';
import { apiClient } from '../lib/api';
import { hasAnyPermission, hasPermission, useAuthStore } from '../store/authStore';
import { useManualRefresh, useResponsiveLayout } from '../theme/responsive';
import { colors, spacing, createThemedStyles } from '../theme/tokens';

type ActiveFilter = 'all' | 'active' | 'disabled' | 'trash';

export function UsersListScreen({
  navigation,
}: {
  navigation: { navigate: (route: string, params?: Record<string, unknown>) => void };
}) {
  const styles = useStyles();
  const actor = useAuthStore((s) => s.user);
  const canCreate = hasPermission(actor, PERMISSION_KEYS.USERS_CREATE);
  const canSeeTrash = hasAnyPermission(actor, [
    PERMISSION_KEYS.USERS_DELETE,
    PERMISSION_KEYS.USERS_RESTORE,
    PERMISSION_KEYS.USERS_PERMANENT_DELETE,
  ]);
  const { twoColWhenTablet } = useResponsiveLayout();
  const tabletCardFlex = twoColWhenTablet > 1 ? { flex: 1 } : undefined;
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<ActiveFilter>('all');

  const query = useQuery({
    queryKey: ['users', 'list', { search, trash: filter === 'trash' }],
    queryFn: () =>
      apiClient.users.list({
        search: search.trim() || undefined,
        deletedOnly: filter === 'trash' ? true : undefined,
        page: 1,
        pageSize: 50,
      }),
  });

  const allUsers = query.data?.items ?? [];
  const users = allUsers.filter((u) => {
    if (filter === 'trash') return Boolean(u.deletedAt);
    if (filter === 'active') return u.active;
    if (filter === 'disabled') return !u.active;
    return true;
  });

  const manualRefresh = useManualRefresh(() => query.refetch());

  return (
    <View style={styles.root}>
      <ResponsiveScrollBody
        refreshControl={
          <RefreshControl refreshing={manualRefresh.refreshing} onRefresh={manualRefresh.onRefresh} />
        }
      >
        <View style={{ gap: spacing.sm }}>
          <SearchBar
            value={search}
            onChangeText={setSearch}
            placeholder="Search name, email, or +251 phone..."
          />
          <View style={styles.filterRow}>
            <View style={styles.chips}>
              <Chip label="All" selected={filter === 'all'} onPress={() => setFilter('all')} />
              <Chip label="Active" selected={filter === 'active'} onPress={() => setFilter('active')} />
              <Chip
                label="Disabled"
                selected={filter === 'disabled'}
                onPress={() => setFilter('disabled')}
              />
              {canSeeTrash ? (
                <Chip
                  label="Trash"
                  icon="delete-outline"
                  selected={filter === 'trash'}
                  onPress={() => setFilter('trash')}
                />
              ) : null}
            </View>
            {canCreate ? (
              <Button
                label="New User"
                icon="person-add"
                compact
                onPress={() => navigation.navigate('UserForm', { mode: 'create' })}
              />
            ) : null}
          </View>
        </View>
        {!query.isLoading && !query.isError ? (
          <SectionHeader title="User Accounts" count={users.length} />
        ) : null}

        {query.isLoading ? (
          <StateNotice kind="loading" message="Loading users..." />
        ) : query.isError ? (
          <StateNotice kind="error" message="Could not load users." onRetry={() => void query.refetch()} />
        ) : users.length === 0 ? (
          <StateNotice kind="empty" message="No user accounts matched your search." />
        ) : (
          <ResponsiveGrid columns={twoColWhenTablet}>
            {users.map((u) => (
              <Pressable
                key={u.id}
                style={tabletCardFlex}
                onPress={() => navigation.navigate('UserForm', { mode: 'edit', userId: u.id })}
              >
                <Card style={[tabletCardFlex, { gap: spacing.sm }]}>
                  <View style={styles.rowBetween}>
                    <View style={styles.userLeft}>
                      <Avatar name={u.fullName} size="md" variant={u.active ? 'soft' : 'accent'} />
                      <View style={{ flex: 1, minWidth: 0 }}>
                        <Text style={styles.name} numberOfLines={1}>{u.fullName}</Text>
                        <Text style={styles.identity} numberOfLines={1}>
                          {[u.email, u.phoneE164].filter(Boolean).join(' · ') || 'No contact'}
                        </Text>
                      </View>
                    </View>
                    <Badge
                      label={u.deletedAt ? 'In Trash' : u.active ? 'Active' : 'Disabled'}
                      variant={u.deletedAt ? 'error' : u.active ? 'success' : 'error'}
                      dot={!u.deletedAt && u.active}
                    />
                  </View>

                  <View style={styles.rowBetween}>
                    <View style={styles.roleBadges}>
                      {u.roles.map((r) => (
                        <Badge key={r.id} label={r.name} variant="primary" />
                      ))}
                      {u.mustChangePassword ? (
                        <Badge label="Reset Required" variant="warning" />
                      ) : null}
                    </View>
                    <MaterialIcons name="chevron-right" size={18} color={colors.outline} />
                  </View>
                </Card>
              </Pressable>
            ))}
          </ResponsiveGrid>
        )}
      </ResponsiveScrollBody>
    </View>
  );
}

const useStyles = createThemedStyles((colors) => ({
  root: { flex: 1, backgroundColor: colors.background },
  filterRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.xs,
    flexWrap: 'wrap',
  },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  userLeft: { flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1, minWidth: 0 },
  name: { fontSize: 15, fontWeight: '700', color: colors.onSurface },
  identity: { fontSize: 12, color: colors.onSurfaceVariant },
  roleBadges: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, flex: 1, minWidth: 0 },
}));
