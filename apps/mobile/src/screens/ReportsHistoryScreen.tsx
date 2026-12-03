import React, { useState } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { DEFAULT_SUB_CITY, PERMISSION_KEYS, type VisitStatus } from '@repo/shared-types';
import { formatAddisAbabaDateTime, formatDuration } from '@repo/validation';
import {
  Button,
  Card,
  Chip,
  NoticeBanner,
  SafeTopHeader,
  StateNotice,
  TextField,
  VisitStatusBadge,
} from '../components/ui';
import {
  apiClient,
  downloadAndShareVisitExport,
  downloadVisitExportToDevice,
} from '../lib/api';
import { hasPermission, useAuthStore } from '../store/authStore';
import { colors, spacing } from '../theme/tokens';

export function ReportsHistoryScreen({
  navigation,
}: {
  navigation: { navigate: (route: string, params?: Record<string, unknown>) => void };
}) {
  const user = useAuthStore((s) => s.user);
  const canReadAll = hasPermission(user, PERMISSION_KEYS.VISITS_READ_ALL);
  const canExport = hasPermission(user, PERMISSION_KEYS.EXPORTS_CREATE);

  const [search, setSearch] = useState('');
  const [status, setStatus] = useState<VisitStatus | undefined>(undefined);
  const [page, setPage] = useState(1);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [exportFeedback, setExportFeedback] = useState<{
    kind: 'success' | 'error';
    text: string;
  } | null>(null);

  const filters = {
    search: search.trim() || undefined,
    status,
    subCity: DEFAULT_SUB_CITY,
    page,
    pageSize: 15,
  };

  const query = useQuery({
    queryKey: ['visits', 'history', canReadAll, filters],
    queryFn: () => (canReadAll ? apiClient.visits.listAll(filters) : apiClient.visits.my(filters)),
  });

  async function handleDownload(format: 'csv' | 'pdf') {
    setExportFeedback(null);
    setBusyAction(`download-${format}`);
    try {
      const saved = await downloadVisitExportToDevice(format, {
        search: filters.search,
        status: filters.status,
        subCity: DEFAULT_SUB_CITY,
      });
      setExportFeedback({
        kind: 'success',
        text: `Downloaded ${saved.fileName} to your selected device folder.`,
      });
    } catch (error) {
      setExportFeedback({
        kind: 'error',
        text: error instanceof Error ? error.message : 'Download failed.',
      });
    } finally {
      setBusyAction(null);
    }
  }

  async function handleShare(format: 'csv' | 'pdf') {
    setExportFeedback(null);
    setBusyAction(`share-${format}`);
    try {
      await downloadAndShareVisitExport(format, {
        search: filters.search,
        status: filters.status,
        subCity: DEFAULT_SUB_CITY,
      });
    } catch (error) {
      setExportFeedback({
        kind: 'error',
        text: error instanceof Error ? error.message : 'Share failed.',
      });
    } finally {
      setBusyAction(null);
    }
  }

  const items = query.data?.items ?? [];
  const totalPages = query.data?.totalPages ?? 1;

  return (
    <View style={styles.root}>
      <SafeTopHeader>
        <View style={{ flex: 1 }}>
          <Text style={styles.title}>Report History &amp; Exports</Text>
          <Text style={styles.subtitle}>
            {query.data?.total ?? 0} reports · {DEFAULT_SUB_CITY} · Ethiopian Calendar &amp; Time
          </Text>
        </View>
      </SafeTopHeader>

      <View style={styles.filterSection}>
        <TextField
          icon="search"
          placeholder="Search employee, permit, woreda, or site..."
          value={search}
          onChangeText={(v) => {
            setSearch(v);
            setPage(1);
          }}
        />

        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
          <Chip
            label="All Status"
            selected={!status}
            onPress={() => {
              setStatus(undefined);
              setPage(1);
            }}
          />
          <Chip
            label="Completed"
            selected={status === 'completed'}
            onPress={() => {
              setStatus('completed');
              setPage(1);
            }}
          />
          <Chip
            label="In Progress"
            selected={status === 'in_progress'}
            onPress={() => {
              setStatus('in_progress');
              setPage(1);
            }}
          />
          <Chip
            label="Cancelled"
            selected={status === 'cancelled'}
            onPress={() => {
              setStatus('cancelled');
              setPage(1);
            }}
          />
        </ScrollView>

        {canExport ? (
          <View style={{ gap: spacing.xs, paddingTop: 4 }}>
            <View style={styles.exportRow}>
              <Button
                label="Download PDF"
                icon="download"
                loading={busyAction === 'download-pdf'}
                style={{ flex: 1 }}
                onPress={() => void handleDownload('pdf')}
              />
              <Button
                label="Download CSV"
                variant="secondary"
                icon="download"
                loading={busyAction === 'download-csv'}
                style={{ flex: 1 }}
                onPress={() => void handleDownload('csv')}
              />
            </View>
            <View style={styles.exportRow}>
              <Button
                label="Share PDF"
                variant="secondary"
                icon="share"
                loading={busyAction === 'share-pdf'}
                style={{ flex: 1 }}
                onPress={() => void handleShare('pdf')}
              />
              <Button
                label="Share CSV"
                variant="secondary"
                icon="share"
                loading={busyAction === 'share-csv'}
                style={{ flex: 1 }}
                onPress={() => void handleShare('csv')}
              />
            </View>
          </View>
        ) : null}

        {exportFeedback ? (
          <NoticeBanner
            variant={exportFeedback.kind === 'success' ? 'success' : 'error'}
            icon={exportFeedback.kind === 'success' ? 'check-circle' : 'error-outline'}
            message={exportFeedback.text}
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
          <StateNotice kind="loading" message="Loading site visit reports..." />
        ) : query.isError ? (
          <StateNotice kind="error" message="Failed to load reports." onRetry={() => void query.refetch()} />
        ) : items.length === 0 ? (
          <StateNotice kind="empty" message="No reports matched the selected filters." />
        ) : (
          <>
            {items.map((visit) => (
              <Pressable
                key={visit.id}
                onPress={() => navigation.navigate('VisitDetail', { visitId: visit.id })}
              >
                <Card style={{ gap: 4 }}>
                  <View style={styles.rowBetween}>
                    <Text style={[styles.cardTitle, { flex: 1 }]} numberOfLines={1}>
                      {visit.siteName}
                    </Text>
                    <VisitStatusBadge status={visit.status} />
                  </View>
                  <Text style={styles.empText}>
                    {visit.employeeName} · {visit.permitNumber}
                  </Text>
                  <Text style={styles.metaText}>
                    {visit.subCity}, Woreda {visit.woreda} · {formatAddisAbabaDateTime(visit.startedAt)} ·{' '}
                    {formatDuration(visit.startedAt, visit.finishedAt)}
                  </Text>
                </Card>
              </Pressable>
            ))}

            <View style={styles.pagerRow}>
              <Button
                label="Previous"
                variant="secondary"
                disabled={page <= 1}
                onPress={() => setPage((p) => Math.max(1, p - 1))}
              />
              <Text style={styles.pageIndicator}>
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
  header: {
    backgroundColor: colors.surfaceLowest,
    borderBottomWidth: 1,
    borderBottomColor: colors.outlineVariant,
    padding: spacing.md,
  },
  title: { fontSize: 18, fontWeight: '700', color: colors.onSurface },
  subtitle: { fontSize: 12, color: colors.onSurfaceVariant },
  filterSection: { paddingHorizontal: spacing.md, paddingTop: spacing.md, gap: spacing.xs },
  chips: { gap: spacing.xs, paddingVertical: 2 },
  exportRow: { flexDirection: 'row', gap: spacing.sm },
  list: { padding: spacing.md, gap: spacing.sm },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  cardTitle: { fontSize: 15, fontWeight: '700', color: colors.onSurface },
  empText: { fontSize: 12, fontWeight: '600', color: colors.secondary },
  metaText: { fontSize: 12, color: colors.onSurfaceVariant },
  pagerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: spacing.sm,
  },
  pageIndicator: { fontSize: 13, fontWeight: '600', color: colors.onSurfaceVariant },
});
