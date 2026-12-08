import React, { useState } from 'react';
import { Pressable, RefreshControl, StyleSheet, Text, View } from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { DEFAULT_SUB_CITY, PERMISSION_KEYS, type VisitStatus } from '@repo/shared-types';
import { formatAddisAbabaDateTime, formatDuration } from '@repo/validation';
import { ApiClientError } from '@repo/api-client';
import {
  Avatar,
  Badge,
  Button,
  Card,
  Chip,
  ModalDialog,
  NoticeBanner,
  PagerBar,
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
import { hasAnyPermission, hasPermission, useAuthStore } from '../store/authStore';
import { useDebouncedValue, useResponsiveLayout } from '../theme/responsive';
import { colors, radii, spacing } from '../theme/tokens';

export function ReportsHistoryScreen({
  navigation,
}: {
  navigation: { navigate: (route: string, params?: Record<string, unknown>) => void };
}) {
  const user = useAuthStore((s) => s.user);
  const queryClient = useQueryClient();
  const canReadAll = hasPermission(user, PERMISSION_KEYS.VISITS_READ_ALL);
  const canExport = hasPermission(user, PERMISSION_KEYS.EXPORTS_CREATE);
  const canRestoreVisit = hasPermission(user, PERMISSION_KEYS.VISITS_RESTORE);
  const canSeeTrash =
    canReadAll &&
    hasAnyPermission(user, [PERMISSION_KEYS.VISITS_DELETE, PERMISSION_KEYS.VISITS_RESTORE]);
  const { twoColWhenTablet } = useResponsiveLayout();

  const [search, setSearch] = useState('');
  const debouncedSearch = useDebouncedValue(search, 300);
  const [status, setStatus] = useState<VisitStatus | undefined>(undefined);
  const [deletedOnly, setDeletedOnly] = useState(false);
  const [page, setPage] = useState(1);
  const [exportModalOpen, setExportModalOpen] = useState(false);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [restoringId, setRestoringId] = useState<string | null>(null);
  const [exportFeedback, setExportFeedback] = useState<{
    kind: 'success' | 'error';
    text: string;
  } | null>(null);

  const filters = {
    search: debouncedSearch.trim() || undefined,
    status: deletedOnly ? undefined : status,
    deletedOnly: deletedOnly ? true : undefined,
    subCity: DEFAULT_SUB_CITY,
    page,
    pageSize: 15,
  };

  const query = useQuery({
    queryKey: ['visits', 'history', canReadAll, filters],
    queryFn: () => (canReadAll ? apiClient.visits.listAll(filters) : apiClient.visits.my(filters)),
  });

  async function handleRestoreVisit(id: string, ticketNumber: string) {
    setRestoringId(id);
    setExportFeedback(null);
    try {
      await apiClient.visits.restore(id);
      setExportFeedback({ kind: 'success', text: `Restored ${ticketNumber}.` });
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['visits'] }),
        queryClient.invalidateQueries({ queryKey: ['projects'] }),
        queryClient.invalidateQueries({ queryKey: ['auditLogs'] }),
      ]);
    } catch (error) {
      setExportFeedback({
        kind: 'error',
        text: error instanceof ApiClientError ? error.message : 'Restore failed.',
      });
    } finally {
      setRestoringId(null);
    }
  }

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
  const tabletCardFlex = twoColWhenTablet > 1 ? { flex: 1 } : undefined;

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

      <ResponsiveScrollBody
        refreshControl={
          <RefreshControl refreshing={query.isRefetching} onRefresh={() => void query.refetch()} />
        }
      >
        <View style={{ gap: spacing.sm }}>
          <SearchBar
            value={search}
            onChangeText={(v) => {
              setSearch(v);
              setPage(1);
            }}
            placeholder="Search ticket (LK-TKT-...), employee, permit, woreda, or site..."
          />

          {canSeeTrash ? (
            <View style={styles.chipWrap}>
              <Chip
                label="Active Reports"
                icon="summarize"
                selected={!deletedOnly}
                onPress={() => {
                  setDeletedOnly(false);
                  setPage(1);
                }}
              />
              <Chip
                label="Trash (Deleted)"
                icon="delete-outline"
                selected={deletedOnly}
                onPress={() => {
                  setDeletedOnly(true);
                  setPage(1);
                }}
              />
            </View>
          ) : null}

          {!deletedOnly ? (
            <View style={styles.chipWrap}>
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
                  style={tabletCardFlex}
                  onPress={() => navigation.navigate('VisitDetail', { visitId: visit.id })}
                >
                  <Card
                    accentBorder={visit.status === 'in_progress'}
                    style={[tabletCardFlex, { gap: 10 }]}
                  >
                    <View style={styles.rowBetween}>
                      <View style={styles.ticketPill}>
                        <MaterialIcons name="confirmation-number" size={13} color={colors.secondary} />
                        <Text style={styles.ticketText}>{visit.ticketNumber}</Text>
                      </View>
                      <VisitStatusBadge status={visit.status} />
                    </View>

                    <View style={styles.personRow}>
                      <Avatar
                        name={visit.employeeName}
                        size="sm"
                        variant={visit.status === 'in_progress' ? 'accent' : 'soft'}
                      />
                      <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                        <Text style={styles.cardTitle} numberOfLines={2}>
                          {visit.siteName}
                        </Text>
                        <Text style={styles.empText} numberOfLines={1}>
                          {visit.employeeName}
                        </Text>
                      </View>
                      <MaterialIcons name="chevron-right" size={20} color={colors.outline} />
                    </View>

                    <View style={styles.metaBox}>
                      <View style={styles.metaWrapRow}>
                        <View style={styles.metaItem}>
                          <MaterialIcons name="badge" size={14} color={colors.secondary} />
                          <Text style={styles.metaMono}>{visit.permitNumber}</Text>
                        </View>
                        <View style={styles.metaItem}>
                          <MaterialIcons name="place" size={14} color={colors.onSurfaceVariant} />
                          <Text style={styles.metaText}>
                            {visit.subCity}, Woreda {visit.woreda}
                          </Text>
                        </View>
                      </View>

                      <View style={styles.metaFooterRow}>
                        <View style={[styles.metaItem, { flex: 1, minWidth: 0 }]}>
                          <MaterialIcons name="calendar-today" size={13} color={colors.onSurfaceVariant} />
                          <Text style={[styles.metaText, { flexShrink: 1 }]} numberOfLines={1}>
                            {formatAddisAbabaDateTime(visit.startedAt, 'am')}
                          </Text>
                        </View>
                        <View style={styles.durationPill}>
                          <Text style={styles.durationText}>
                            {formatDuration(visit.startedAt, visit.finishedAt)}
                          </Text>
                        </View>
                      </View>
                    </View>

                    {deletedOnly ? (
                      <View style={{ gap: spacing.xs }}>
                        <Badge
                          label={`Deleted by ${visit.deletedByName ?? 'Admin'}`}
                          variant="error"
                        />
                        {canRestoreVisit ? (
                          <Button
                            label="Restore Report"
                            icon="restore-from-trash"
                            variant="accent"
                            compact
                            loading={restoringId === visit.id}
                            onPress={() => void handleRestoreVisit(visit.id, visit.ticketNumber)}
                          />
                        ) : null}
                      </View>
                    ) : null}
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
  chipWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  ticketPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: colors.primaryContainer,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: radii.full,
  },
  ticketText: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.primary,
    fontVariant: ['tabular-nums'],
  },
  personRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  cardTitle: { fontSize: 15.5, fontWeight: '700', lineHeight: 20, color: colors.onSurface },
  empText: { fontSize: 12.5, fontWeight: '600', color: colors.secondary },
  metaBox: {
    backgroundColor: colors.surfaceLow,
    borderWidth: 1,
    borderColor: colors.outlineVariant,
    borderRadius: radii.default,
    padding: 12,
    gap: 8,
  },
  metaWrapRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 12,
  },
  metaFooterRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    paddingTop: 6,
    borderTopWidth: 1,
    borderTopColor: colors.outlineVariant,
  },
  metaItem: { flexDirection: 'row', alignItems: 'center', gap: 5, minWidth: 0 },
  metaMono: { fontSize: 12.5, fontWeight: '600', color: colors.onSurface, fontVariant: ['tabular-nums'] },
  metaText: { fontSize: 12.5, color: colors.onSurfaceVariant, fontVariant: ['tabular-nums'] },
  durationPill: {
    backgroundColor: colors.secondaryContainer,
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: radii.full,
    flexShrink: 0,
  },
  durationText: {
    fontSize: 11.5,
    fontWeight: '700',
    color: colors.onSecondaryContainer,
    fontVariant: ['tabular-nums'],
  },
});
