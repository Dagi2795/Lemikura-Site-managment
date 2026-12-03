import React, { useState } from 'react';
import {
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useQuery } from '@tanstack/react-query';
import type { VisitStatus } from '@repo/shared-types';
import { formatAddisAbabaDateTime, formatDuration } from '@repo/validation';
import { Card, Chip, SafeTopHeader, StateNotice, TextField, VisitStatusBadge } from '../components/ui';
import { apiClient } from '../lib/api';
import { colors, spacing } from '../theme/tokens';

export function MyVisitsScreen({
  navigation,
}: {
  navigation: { navigate: (route: string, params?: Record<string, unknown>) => void };
}) {
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState<VisitStatus | undefined>(undefined);

  const query = useQuery({
    queryKey: ['visits', 'my', { search, status }],
    queryFn: () =>
      apiClient.visits.my({
        search: search.trim() || undefined,
        status,
        page: 1,
        pageSize: 50,
      }),
  });

  const items = query.data?.items ?? [];

  return (
    <View style={styles.root}>
      <SafeTopHeader>
        <View style={{ flex: 1 }}>
          <Text style={styles.title}>My Visits</Text>
          <Text style={styles.subtitle}>
            {query.data?.total ?? 0} total records · Ethiopian Calendar &amp; Time
          </Text>
        </View>
      </SafeTopHeader>

      <View style={styles.filterArea}>
        <TextField
          icon="search"
          placeholder="Search site name or permit number..."
          value={search}
          onChangeText={setSearch}
        />
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
          <Chip label="All" selected={!status} onPress={() => setStatus(undefined)} />
          <Chip
            label="In Progress"
            selected={status === 'in_progress'}
            onPress={() => setStatus('in_progress')}
          />
          <Chip
            label="Completed"
            selected={status === 'completed'}
            onPress={() => setStatus('completed')}
          />
          <Chip
            label="Cancelled"
            selected={status === 'cancelled'}
            onPress={() => setStatus('cancelled')}
          />
        </ScrollView>
      </View>

      <ScrollView
        contentContainerStyle={styles.list}
        refreshControl={
          <RefreshControl refreshing={query.isRefetching} onRefresh={() => void query.refetch()} />
        }
      >
        {query.isLoading ? (
          <StateNotice kind="loading" message="Loading visit history..." />
        ) : query.isError ? (
          <StateNotice kind="error" message="Failed to load visits." onRetry={() => void query.refetch()} />
        ) : items.length === 0 ? (
          <StateNotice kind="empty" message="No site visits match your search or filter." />
        ) : (
          items.map((visit) => (
            <Pressable
              key={visit.id}
              onPress={() =>
                navigation.navigate(
                  visit.status === 'in_progress' ? 'ActiveVisit' : 'VisitDetail',
                  { visitId: visit.id },
                )
              }
            >
              <Card accentBorder={visit.status === 'in_progress'} style={{ gap: 4 }}>
                <View style={styles.rowBetween}>
                  <Text style={[styles.cardTitle, { flex: 1 }]} numberOfLines={1}>
                    {visit.siteName}
                  </Text>
                  <VisitStatusBadge status={visit.status} />
                </View>
                <Text style={styles.cardMono}>
                  {visit.permitNumber} · {visit.subCity}, Woreda {visit.woreda}
                </Text>
                <Text style={styles.cardSub}>
                  {formatAddisAbabaDateTime(visit.startedAt)} ·{' '}
                  {visit.finishedAt
                    ? formatDuration(visit.startedAt, visit.finishedAt)
                    : visit.status === 'cancelled'
                      ? `Reason: ${visit.cancelReason ?? 'Cancelled'}`
                      : 'Ongoing'}
                </Text>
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
  header: {
    backgroundColor: colors.surfaceLowest,
    borderBottomWidth: 1,
    borderBottomColor: colors.outlineVariant,
    padding: spacing.md,
  },
  title: { fontSize: 18, fontWeight: '700', color: colors.onSurface },
  subtitle: { fontSize: 12, color: colors.onSurfaceVariant },
  filterArea: { paddingHorizontal: spacing.md, paddingTop: spacing.md, gap: spacing.sm },
  chips: { gap: spacing.xs, paddingBottom: 4 },
  list: { padding: spacing.md, gap: spacing.sm },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  cardTitle: { fontSize: 15, fontWeight: '700', color: colors.onSurface },
  cardMono: { fontSize: 12, color: colors.onSurfaceVariant },
  cardSub: { fontSize: 12, color: colors.onSurfaceVariant },
});
