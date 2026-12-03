import React, { useState } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { PERMISSION_KEYS } from '@repo/shared-types';
import { Badge, Button, Card, StateNotice, TextField } from '../components/ui';
import { apiClient } from '../lib/api';
import { hasPermission, useAuthStore } from '../store/authStore';
import { colors, spacing } from '../theme/tokens';

export function UsersListScreen({
  navigation,
}: {
  navigation: { navigate: (route: string, params?: Record<string, unknown>) => void };
}) {
  const actor = useAuthStore((s) => s.user);
  const canCreate = hasPermission(actor, PERMISSION_KEYS.USERS_CREATE);
  const [search, setSearch] = useState('');

  const query = useQuery({
    queryKey: ['users', 'list', search],
    queryFn: () =>
      apiClient.users.list({
        search: search.trim() || undefined,
        page: 1,
        pageSize: 50,
      }),
  });

  const users = query.data?.items ?? [];

  return (
    <View style={styles.root}>
      <View style={styles.topBar}>
        <View style={{ flex: 1 }}>
          <TextField
            label="Search users"
            icon="search"
            placeholder="Name, email, or +251 phone..."
            value={search}
            onChangeText={setSearch}
          />
        </View>
        {canCreate ? (
          <Button
            label="Create User"
            icon="person-add"
            onPress={() => navigation.navigate('UserForm', { mode: 'create' })}
          />
        ) : null}
      </View>

      <ScrollView
        contentContainerStyle={styles.list}
        refreshControl={
          <RefreshControl refreshing={query.isRefetching} onRefresh={() => void query.refetch()} />
        }
      >
        {query.isLoading ? (
          <StateNotice kind="loading" message="Loading users..." />
        ) : query.isError ? (
          <StateNotice kind="error" message="Could not load users." onRetry={() => void query.refetch()} />
        ) : users.length === 0 ? (
          <StateNotice kind="empty" message="No user accounts matched your search." />
        ) : (
          users.map((u) => (
            <Pressable
              key={u.id}
              onPress={() => navigation.navigate('UserForm', { mode: 'edit', userId: u.id })}
            >
              <Card style={{ gap: 6 }}>
                <View style={styles.rowBetween}>
                  <Text style={styles.name}>{u.fullName}</Text>
                  <Badge
                    label={u.active ? 'Active' : 'Deactivated'}
                    variant={u.active ? 'success' : 'error'}
                  />
                </View>
                <Text style={styles.identity}>
                  {[u.email, u.phoneE164].filter(Boolean).join(' · ')}
                </Text>
                <View style={styles.roleBadges}>
                  {u.roles.map((r) => (
                    <Badge key={r.id} label={r.name} variant="primary" />
                  ))}
                  {u.mustChangePassword ? (
                    <Badge label="Reset Required" variant="warning" />
                  ) : null}
                </View>
              </Card>
            </Pressable>
          ))
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
  topBar: { padding: spacing.md, gap: spacing.sm },
  list: { paddingHorizontal: spacing.md, paddingBottom: spacing.lg, gap: spacing.sm },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  name: { fontSize: 16, fontWeight: '700', color: colors.onSurface, flex: 1 },
  identity: { fontSize: 12, color: colors.onSurfaceVariant },
  roleBadges: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 2 },
});
