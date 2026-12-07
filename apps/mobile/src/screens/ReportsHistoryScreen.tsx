import React, { useState } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import { useQuery } from '@tanstack/react-query';
import { DEFAULT_SUB_CITY, PERMISSION_KEYS, type VisitStatus } from '@repo/shared-types';
import { formatAddisAbabaDateTime, formatDuration } from '@repo/validation';
import {
  Avatar,
  Button,
  Card,
  Chip,
  ModalDialog,
  NoticeBanner,
  PagerBar,
  ResponsiveContainer,
  ResponsiveGrid,
  ResponsiveScrollBody,
  SafeTopHeader,
  SearchBar,
  StateNotice,
  VisitStatusBadge,
} from '../components/ui';
import {
  apiClient,
  downloadAndShareVisitExport,
  downloadVisitExportToDevice,
} from '../lib/api';
import { hasPermission, useAuthStore } from '../store/authStore';
import { useResponsiveLayout } from '../theme/responsive';
import { colors, radii, spacing } from '../theme/tokens';

export function ReportsHistoryScreen({
  navigation,
}: {
  navigation: { navigate: (route: string, params?: Record<string, unknown>) => void };
}) {
  const user = useAuthStore((s) => s.user);
  const canReadAll = hasPermission(user, PERMISSION_KEYS.VISITS_READ_ALL);
  const canExport = hasPermission(user, PERMISSION_KEYS.EXPORTS_CREATE);
  const { twoColWhenTablet, sectionGap } = useResponsiveLayout();

  const [search, setSearch] = useState('');
  const [status, setStatus] = useState<VisitStatus | undefined>(undefined);
  const [page, setPage] = useState(1);
  const [exportModalOpen, setExportModalOpen] = useState(false);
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

  async function runExport(mode: 'download' | 'share', format: 'csv' | 'pdf') {
    setExportFeedback(null);
    setBusyAction(`${mode}-${format}`);
    try {
      if (mode === 'download') {
        const saved = await downloadVisitExportToDevice(format, {
          search: filters.search,
          status: filters.status,
          subCity: DEFAULT_SUB_CITY,
        });
        setExportModalOpen(false);
        setExportFeedback({
          kind: 'success',
          text: `Downloaded ${saved.fileName} to your device.`,
        });
      } else {
        setExportModalOpen(false);
        await downloadAndShareVisitExport(format, {
          search: filters.search,
          status: filters.status,
          subCity: DEFAULT_SUB_CITY,
        });
      }
    } catch (error) {
      setExportModalOpen(false);
      setExportFeedback({
        kind: 'error',
        text: error instanceof Error ? error.message : 'Export failed.',
      });
    } finally {
      setBusyAction(null);
    }
  }

  const items = query.data?.items ?? [];
  const totalPages = query.data?.totalPages ?? 1;

  return (
    <View style={styles.root}>
      <SafeTopHeader
        title="Report History"
        subtitle={`${query.data?.total ?? 0} reports · ${DEFAULT_SUB_CITY} Sub-City`}
        icon="summarize"
        tone="secondary"
        rightElement={
          canExport ? (
            <Button
              label="Export"
              icon="download"
              compact
              onPress={() => setExportModalOpen(true)}
            />
          ) : undefined
        }
      />

      <ResponsiveContainer style={{ paddingTop: sectionGap, gap: spacing.sm }}>
        <SearchBar
          value={search}
          onChangeText={(v) => {
            setSearch(v);
            setPage(1);
          }}
          placeholder="Search employee, permit, woreda, or site..."
        />

        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
          <Chip
            label="All Status"
            icon="list-alt"
            selected={!status}
            onPress={() => {
              setStatus(undefined);
              setPage(1);
            }}
          />
          <Chip
            label="Completed"
            icon="check-circle-outline"
            selected={status === 'completed'}
            onPress={() => {
              setStatus('completed');
              setPage(1);
            }}
          />
          <Chip
            label="In Progress"
            icon="timelapse"
            selected={status === 'in_progress'}
            onPress={() => {
              setStatus('in_progress');
              setPage(1);
            }}
          />
          <Chip
            label="Cancelled"
            icon="cancel"
            selected={status === 'cancelled'}
            onPress={() => {
              setStatus('cancelled');
              setPage(1);
            }}
          />
        </ScrollView>

        {exportFeedback ? (
          <NoticeBanner
            variant={exportFeedback.kind === 'success' ? 'success' : 'error'}
            icon={exportFeedback.kind === 'success' ? 'check-circle' : 'error-outline'}
            message={exportFeedback.text}
          />
        ) : null}
      </ResponsiveContainer>

      <ResponsiveScrollBody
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
            <ResponsiveGrid columns={twoColWhenTablet}>
              {items.map((visit) => (
                <Pressable
                  key={visit.id}
                  style={{ flex: 1 }}
                  onPress={() => navigation.navigate('VisitDetail', { visitId: visit.id })}
                >
                  <Card
                    accentBorder={visit.status === 'in_progress'}
                    style={{ flex: 1, gap: spacing.sm }}
                  >
                    <View style={styles.rowBetween}>
                      <View style={styles.personRow}>
                        <Avatar
                          name={visit.employeeName}
                          size="sm"
                          variant={visit.status === 'in_progress' ? 'accent' : 'soft'}
                        />
                        <View style={{ flex: 1, minWidth: 0 }}>
                          <Text style={styles.cardTitle} numberOfLines={1}>
                            {visit.siteName}
                          </Text>
                          <Text style={styles.empText} numberOfLines={1}>
                            {visit.employeeName}
                          </Text>
                        </View>
                      </View>
                      <VisitStatusBadge status={visit.status} />
                    </View>

                    <View style={styles.metaStrip}>
                      <View style={styles.metaItem}>
                        <MaterialIcons name="confirmation-number" size={14} color={colors.secondary} />
                        <Text style={styles.metaMono} numberOfLines={1}>{visit.permitNumber}</Text>
                      </View>
                      <View style={styles.metaItem}>
                        <MaterialIcons name="place" size={14} color={colors.onSurfaceVariant} />
                        <Text style={styles.metaText}>Woreda {visit.woreda}</Text>
                      </View>
                    </View>

                    <View style={styles.rowBetween}>
                      <View style={[styles.metaItem, { flex: 1, minWidth: 0 }]}>
                        <MaterialIcons name="calendar-today" size={13} color={colors.onSurfaceVariant} />
                        <Text style={[styles.metaText, { flexShrink: 1 }]} numberOfLines={1}>
                          {formatAddisAbabaDateTime(visit.startedAt, 'am')} ·{' '}
                          {formatDuration(visit.startedAt, visit.finishedAt)}
                        </Text>
                      </View>
                      <MaterialIcons name="chevron-right" size={18} color={colors.outline} />
                    </View>
                  </Card>
                </Pressable>
              ))}
            </ResponsiveGrid>

            <PagerBar
              page={page}
              totalPages={totalPages}
              onPrev={() => setPage((p) => Math.max(1, p - 1))}
              onNext={() => setPage((p) => p + 1)}
            />
          </>
        )}
      </ResponsiveScrollBody>

      <ModalDialog
        visible={exportModalOpen}
        title="Export Filtered Reports"
        subtitle={`${query.data?.total ?? 0} matching records · Ethiopian Calendar & Time`}
        onClose={() => setExportModalOpen(false)}
      >
        <Button
          label="Download PDF (Table Report)"
          icon="download"
          loading={busyAction === 'download-pdf'}
          onPress={() => void runExport('download', 'pdf')}
        />
        <Button
          label="Download CSV (Spreadsheet)"
          variant="secondary"
          icon="table-view"
          loading={busyAction === 'download-csv'}
          onPress={() => void runExport('download', 'csv')}
        />
        <Button
          label="Share PDF"
          variant="secondary"
          icon="share"
          loading={busyAction === 'share-pdf'}
          onPress={() => void runExport('share', 'pdf')}
        />
        <Button
          label="Share CSV"
          variant="secondary"
          icon="share"
          loading={busyAction === 'share-csv'}
          onPress={() => void runExport('share', 'csv')}
        />
      </ModalDialog>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
  chips: { gap: spacing.xs, paddingVertical: 2 },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  personRow: { flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1, minWidth: 0 },
  cardTitle: { fontSize: 15, fontWeight: '700', color: colors.onSurface },
  empText: { fontSize: 12, fontWeight: '600', color: colors.secondary },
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
    gap: 8,
  },
  metaItem: { flexDirection: 'row', alignItems: 'center', gap: 5, minWidth: 0 },
  metaMono: { fontSize: 12, fontWeight: '600', color: colors.onSurface, fontVariant: ['tabular-nums'] },
  metaText: { fontSize: 12, color: colors.onSurfaceVariant, fontVariant: ['tabular-nums'] },
});
