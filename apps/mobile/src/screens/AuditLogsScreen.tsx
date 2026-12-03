import React, { useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { formatAddisAbabaDateTime } from '@repo/validation';
import { Badge, Button, Card, Chip, StateNotice, TextField } from '../components/ui';
import { apiClient } from '../lib/api';
import { colors, spacing } from '../theme/tokens';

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
        <TextField
          label="Search audit events"
          icon="search"
          placeholder="Action, actor, target, or reason..."
          value={search}
          onChangeText={(v) => {
            setSearch(v);
            setPage(1);
          }}
        />
        <View style={styles.chips}>
          <Chip
            label="All Outcomes"
            selected={!outcome}
            onPress={() => {
              setOutcome(undefined);
              setPage(1);
            }}
          />
          <Chip
            label="Success"
            selected={outcome === 'SUCCESS'}
            onPress={() => {
              setOutcome('SUCCESS');
              setPage(1);
            }}
          />
          <Chip
            label="Failure"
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
        {query.isLoading ? (
          <StateNotice kind="loading" message="Loading audit trail..." />
        ) : query.isError ? (
          <StateNotice kind="error" message="Could not load audit logs." onRetry={() => void query.refetch()} />
        ) : items.length === 0 ? (
          <StateNotice kind="empty" message="No audit events matched your filters." />
        ) : (
          <>
            {items.map((log) => (
              <Card key={log.id} style={{ gap: 4 }}>
                <View style={styles.rowBetween}>
                  <Text style={styles.actionText}>{log.action}</Text>
                  <Badge
                    label={log.outcome}
                    variant={log.outcome === 'SUCCESS' ? 'success' : 'error'}
                  />
                </View>
                <Text style={styles.actorText}>
                  Actor: {log.actorName ?? 'Anonymous / System'} · Target: {log.targetType}
                </Text>
                {log.reason ? <Text style={styles.reasonText}>Reason: {log.reason}</Text> : null}
                <Text style={styles.timeText}>{formatAddisAbabaDateTime(log.occurredAt)}</Text>
              </Card>
            ))}

            <View style={styles.pager}>
              <Button
                label="Previous"
                variant="secondary"
                disabled={page <= 1}
                onPress={() => setPage((p) => Math.max(1, p - 1))}
              />
              <Text style={styles.pageText}>
                Page {page} of {totalPages}
              </Text>
              <Button
                label="Next"
                variant="secondary"
                disabled={page >= totalPages}
                onPress={() => setPage((p) => p + 1)}
              />
            </View>
          </>
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
  filterBar: { padding: spacing.md, gap: spacing.xs },
  chips: { flexDirection: 'row', gap: spacing.xs },
  list: { paddingHorizontal: spacing.md, paddingBottom: spacing.lg, gap: spacing.sm },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  actionText: { fontSize: 14, fontWeight: '700', color: colors.onSurface, flex: 1 },
  actorText: { fontSize: 12, color: colors.secondary, fontWeight: '600' },
  reasonText: { fontSize: 12, color: colors.onSurface },
  timeText: { fontSize: 11, color: colors.onSurfaceVariant, fontVariant: ['tabular-nums'] },
  pager: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingTop: 8 },
  pageText: { fontSize: 13, fontWeight: '600', color: colors.onSurfaceVariant },
});
