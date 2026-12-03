import React, { useState } from 'react';
import {
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import { useQuery } from '@tanstack/react-query';
import type { VisitStatus } from '@repo/shared-types';
import { formatAddisAbabaDateTime, formatDuration } from '@repo/validation';
import {
  Badge,
  Card,
  Chip,
  IconBox,
  SafeTopHeader,
  SearchBar,
  StateNotice,
  VisitStatusBadge,
} from '../components/ui';
import { apiClient } from '../lib/api';
import { colors, radii, spacing } from '../theme/tokens';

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
      <SafeTopHeader
        title="My Visits"
        subtitle={`${query.data?.total ?? 0} total records · Ethiopian Time`}
        icon="history"
        tone="primary"
        rightElement={<Badge label={`${query.data?.total ?? 0}`} variant="primary" />}
      />

      <View style={styles.filterArea}>
        <SearchBar
          value={search}
          onChangeText={setSearch}
          placeholder="Search site name or permit number..."
        />
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
          <Chip label="All" icon="list-alt" selected={!status} onPress={() => setStatus(undefined)} />
          <Chip
            label="In Progress"
            icon="timelapse"
            selected={status === 'in_progress'}
            onPress={() => setStatus('in_progress')}
          />
          <Chip
            label="Completed"
            icon="check-circle-outline"
            selected={status === 'completed'}
            onPress={() => setStatus('completed')}
          />
          <Chip
            label="Cancelled"
            icon="cancel"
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
          items.map((visit) => {
            const isActive = visit.status === 'in_progress';
            const iconTone = isActive ? 'accent' : visit.status === 'completed' ? 'success' : 'error';
            return (
              <Pressable
                key={visit.id}
                onPress={() =>
                  navigation.navigate(
                    isActive ? 'ActiveVisit' : 'VisitDetail',
                    { visitId: visit.id },
                  )
                }
              >
                <Card accentBorder={isActive} style={{ gap: spacing.sm }}>
                  <View style={styles.rowBetween}>
                    <View style={styles.titleRow}>
                      <IconBox icon="business" tone={iconTone} size="sm" />
                      <View style={{ flex: 1 }}>
                        <Text style={styles.cardTitle} numberOfLines={1}>
                          {visit.siteName}
                        </Text>
                        <Text style={styles.permitText}>{visit.permitNumber}</Text>
                      </View>
                    </View>
                    <VisitStatusBadge status={visit.status} />
                  </View>

                  <View style={styles.metaStrip}>
                    <View style={styles.metaItem}>
                      <MaterialIcons name="place" size={14} color={colors.onSurfaceVariant} />
                      <Text style={styles.cardSub}>
                        {visit.subCity}, Woreda {visit.woreda}
                      </Text>
                    </View>
                    <View style={styles.metaItem}>
                      <MaterialIcons name="schedule" size={14} color={colors.secondary} />
                      <Text style={styles.durationText}>
                        {visit.finishedAt
                          ? formatDuration(visit.startedAt, visit.finishedAt)
                          : visit.status === 'cancelled'
                            ? 'Cancelled'
                            : 'Ongoing'}
                      </Text>
                    </View>
                  </View>

                  <View style={styles.rowBetween}>
                    <Text style={styles.timeSub} numberOfLines={1}>
                      {formatAddisAbabaDateTime(visit.startedAt)}
                      {visit.status === 'cancelled' && visit.cancelReason
                        ? ` · ${visit.cancelReason}`
                        : ''}
                    </Text>
                    <MaterialIcons name="chevron-right" size={18} color={colors.outline} />
                  </View>
                </Card>
              </Pressable>
            );
          })
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
  filterArea: { paddingHorizontal: spacing.md, paddingTop: spacing.md, gap: spacing.sm },
  chips: { gap: spacing.xs, paddingBottom: 4 },
  list: { padding: spacing.md, gap: spacing.sm, paddingBottom: spacing.xl },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1 },
  cardTitle: { fontSize: 15, fontWeight: '700', color: colors.onSurface },
  permitText: { fontSize: 12, fontWeight: '600', color: colors.secondary },
  metaStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: colors.surfaceLow,
    borderWidth: 1,
    borderColor: colors.outlineVariant,
    borderRadius: radii.default,
    paddingHorizontal: 10,
    paddingVertical: 7,
  },
  metaItem: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  cardSub: { fontSize: 12, color: colors.onSurfaceVariant },
  durationText: { fontSize: 12, fontWeight: '700', color: colors.onSurface, fontVariant: ['tabular-nums'] },
  timeSub: { fontSize: 12, color: colors.onSurfaceVariant, flex: 1 },
});
