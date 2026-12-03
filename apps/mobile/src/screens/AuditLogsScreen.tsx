import React, { useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import { useQuery } from '@tanstack/react-query';
import { formatAddisAbabaDateTime } from '@repo/validation';
import {
  Badge,
  Card,
  Chip,
  IconBox,
  PagerBar,
  SearchBar,
  SectionHeader,
  StateNotice,
} from '../components/ui';
import { apiClient } from '../lib/api';
import { colors, radii, spacing } from '../theme/tokens';

export function AuditLogsScreen() {
  const [search, setSearch] = useState('');
  const [outcome, setOutcome] = useState<'SUCCESS' | 'FAILURE' | undefined>(undefined);
  const [page, setPage] = useState(1);

  const query = useQuery({
    queryKey: ['auditLogs', 'list', { search, outcome, page }],
    queryFn: () =>
      apiClient.auditLogs.list({
        search: search.trim() || undefined,
        outcome,
        page,
        pageSize: 25,
      }),
  });

  const items = query.data?.items ?? [];
  const totalPages = query.data?.totalPages ?? 1;

  return (
    <View style={styles.root}>
      <View style={styles.filterBar}>
        <SearchBar
          value={search}
          onChangeText={(v) => {
            setSearch(v);
            setPage(1);
          }}
          placeholder="Search action, actor, target, or reason..."
        />
        <View style={styles.chips}>
          <Chip
            label="All Outcomes"
            icon="list-alt"
            selected={!outcome}
            onPress={() => {
              setOutcome(undefined);
              setPage(1);
            }}
          />
          <Chip
            label="Success"
            icon="check-circle-outline"
            selected={outcome === 'SUCCESS'}
            onPress={() => {
              setOutcome('SUCCESS');
              setPage(1);
            }}
          />
          <Chip
            label="Failure"
            icon="error-outline"
            selected={outcome === 'FAILURE'}
            onPress={() => {
              setOutcome('FAILURE');
              setPage(1);
            }}
          />
        </View>
      </View>

      <ScrollView
        contentContainerStyle={styles.list}
        refreshControl={
          <RefreshControl refreshing={query.isRefetching} onRefresh={() => void query.refetch()} />
        }
      >
        {!query.isLoading && !query.isError ? (
          <SectionHeader title="Security & Admin Events" count={query.data?.total ?? 0} />
        ) : null}

        {query.isLoading ? (
          <StateNotice kind="loading" message="Loading audit trail..." />
        ) : query.isError ? (
          <StateNotice kind="error" message="Could not load audit logs." onRetry={() => void query.refetch()} />
        ) : items.length === 0 ? (
          <StateNotice kind="empty" message="No audit events matched your filters." />
        ) : (
          <>
            {items.map((log) => {
              const isSuccess = log.outcome === 'SUCCESS';
              return (
                <Card key={log.id} style={{ gap: spacing.xs }}>
                  <View style={styles.rowBetween}>
                    <View style={styles.titleRow}>
                      <IconBox
                        icon={isSuccess ? 'verified' : 'gpp-bad'}
                        tone={isSuccess ? 'success' : 'error'}
                        size="sm"
                      />
                      <View style={{ flex: 1 }}>
                        <Text style={styles.actionText} numberOfLines={1}>
                          {log.action}
                        </Text>
                        <Text style={styles.actorText} numberOfLines={1}>
                          {log.actorName ?? 'Anonymous / System'} · {log.targetType}
                        </Text>
                      </View>
                    </View>
                    <Badge label={log.outcome} variant={isSuccess ? 'success' : 'error'} />
                  </View>

                  {log.reason ? (
                    <View style={styles.reasonBox}>
                      <Text style={styles.reasonText}>Reason: {log.reason}</Text>
                    </View>
                  ) : null}

                  <View style={styles.timeRow}>
                    <MaterialIcons name="schedule" size={13} color={colors.onSurfaceVariant} />
                    <Text style={styles.timeText}>{formatAddisAbabaDateTime(log.occurredAt)}</Text>
                  </View>
                </Card>
              );
            })}

            <PagerBar
              page={page}
              totalPages={totalPages}
              onPrev={() => setPage((p) => Math.max(1, p - 1))}
              onNext={() => setPage((p) => p + 1)}
            />
          </>
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
  filterBar: { paddingHorizontal: spacing.md, paddingTop: spacing.md, gap: spacing.sm },
  chips: { flexDirection: 'row', gap: spacing.xs, flexWrap: 'wrap' },
  list: { padding: spacing.md, gap: spacing.sm, paddingBottom: spacing.xl },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1 },
  actionText: { fontSize: 14, fontWeight: '700', color: colors.onSurface },
  actorText: { fontSize: 12, color: colors.secondary, fontWeight: '600' },
  reasonBox: {
    backgroundColor: colors.surfaceLow,
    borderWidth: 1,
    borderColor: colors.outlineVariant,
    borderRadius: radii.sm,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  reasonText: { fontSize: 12, color: colors.onSurface },
  timeRow: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingTop: 2 },
  timeText: { fontSize: 11, color: colors.onSurfaceVariant, fontVariant: ['tabular-nums'] },
});
