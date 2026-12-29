import React, { useMemo, useState } from 'react';
import { Pressable, RefreshControl, Text, View } from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { DEFAULT_SUB_CITY, PERMISSION_KEYS, type VisitStatus } from '@repo/shared-types';
import { formatAddisAbabaDateTime, formatDuration } from '@repo/validation';
import {
  Button,
  Card,
  Chip,
  IconBox,
  ModalDialog,
  NoticeBanner,
  PagerBar,
  ResponsiveScrollBody,
  SafeTopHeader,
  SearchBar,
  SectionHeader,
  StateNotice,
  VisitStatusBadge,
} from '../components/ui';
import {
  apiClient,
  downloadAndShareVisitExport,
  downloadVisitExportToDevice,
} from '../lib/api';
import { hasPermission, useAuthStore } from '../store/authStore';
import { useDebouncedValue, useManualRefresh } from '../theme/responsive';
import { colors, createThemedStyles, radii, spacing } from '../theme/tokens';

type DatePreset = 'all' | 'today' | 'last7' | 'month';

function getAddisTodayYmd(): string {
  const eatMs = Date.now() + 3 * 60 * 60 * 1000;
  return new Date(eatMs).toISOString().slice(0, 10);
}

function shiftYmd(ymd: string, deltaDays: number): string {
  const d = new Date(`${ymd}T00:00:00.000Z`);
  d.setUTCDate(d.getUTCDate() + deltaDays);
  return d.toISOString().slice(0, 10);
}

function buildDateRange(preset: Exclude<DatePreset, 'all'>): {
  fromDate: string;
  toDate: string;
  label: string;
} {
  const today = getAddisTodayYmd();
  if (preset === 'today') {
    return {
      fromDate: new Date(`${today}T00:00:00.000+03:00`).toISOString(),
      toDate: new Date(`${today}T23:59:59.999+03:00`).toISOString(),
      label: `Today (${today})`,
    };
  }
  if (preset === 'last7') {
    const start = shiftYmd(today, -6);
    return {
      fromDate: new Date(`${start}T00:00:00.000+03:00`).toISOString(),
      toDate: new Date(`${today}T23:59:59.999+03:00`).toISOString(),
      label: `Last 7 Days (${start} – ${today})`,
    };
  }
  const monthStart = `${today.slice(0, 7)}-01`;
  return {
    fromDate: new Date(`${monthStart}T00:00:00.000+03:00`).toISOString(),
    toDate: new Date(`${today}T23:59:59.999+03:00`).toISOString(),
    label: `This Month (${monthStart} – ${today})`,
  };
}

function formatTotalMinutes(totalMinutes: number): string {
  if (totalMinutes <= 0) return '0m';
  const hrs = Math.floor(totalMinutes / 60);
  const mins = totalMinutes % 60;
  if (hrs === 0) return `${mins}m`;
  return `${hrs}h ${mins}m`;
}

export function MyReportScreen({
  navigation,
}: {
  navigation: { navigate: (route: string, params?: Record<string, unknown>) => void };
}) {
  const styles = useStyles();
  const user = useAuthStore((s) => s.user);
  const queryClient = useQueryClient();
  const canExport = hasPermission(user, PERMISSION_KEYS.EXPORTS_CREATE);

  const [search, setSearch] = useState('');
  const debouncedSearch = useDebouncedValue(search, 300);
  const [datePreset, setDatePreset] = useState<DatePreset>('all');
  const [status, setStatus] = useState<VisitStatus | undefined>(undefined);
  const [page, setPage] = useState(1);

  const [filterModalOpen, setFilterModalOpen] = useState(false);
  const [exportModalOpen, setExportModalOpen] = useState(false);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [exportFeedback, setExportFeedback] = useState<{
    kind: 'success' | 'error';
    text: string;
  } | null>(null);

  const activeRange = useMemo(
    () => (datePreset === 'all' ? null : buildDateRange(datePreset)),
    [datePreset],
  );

  const filters = {
    search: debouncedSearch.trim() || undefined,
    status,
    fromDate: activeRange?.fromDate,
    toDate: activeRange?.toDate,
    page,
    pageSize: 20,
  };

  const query = useQuery({
    queryKey: ['visits', 'my-report', filters],
    queryFn: () => apiClient.visits.myReport(filters),
  });

  const manualRefresh = useManualRefresh(() => query.refetch());

  const items = query.data?.items ?? [];
  const totalPages = query.data?.totalPages ?? 1;

  const summary = useMemo(() => {
    let completed = 0;
    let inProgress = 0;
    let cancelled = 0;
    let totalMinutes = 0;
    let totalMoney = 0;
    for (const v of items) {
      if (v.status === 'completed') completed += 1;
      else if (v.status === 'in_progress') inProgress += 1;
      else if (v.status === 'cancelled') cancelled += 1;

      if (v.moneyRequested !== null && v.moneyRequested !== undefined) {
        totalMoney += v.moneyRequested;
      }

      const startMs = Date.parse(v.startedAt);
      const endMs = v.finishedAt ? Date.parse(v.finishedAt) : null;
      if (!Number.isNaN(startMs) && endMs && !Number.isNaN(endMs) && endMs > startMs) {
        totalMinutes += Math.floor((endMs - startMs) / 60000);
      }
    }
    return { completed, inProgress, cancelled, totalMinutes, totalMoney };
  }, [items]);

  const activeFilterCount = (datePreset !== 'all' ? 1 : 0) + (status ? 1 : 0);

  async function runExport(mode: 'download' | 'share', format: 'csv' | 'pdf' | 'xlsx') {
    setExportFeedback(null);
    setBusyAction(`${mode}-${format}`);
    const exportFilters = {
      search: filters.search,
      status: filters.status,
      fromDate: filters.fromDate,
      toDate: filters.toDate,
      subCity: DEFAULT_SUB_CITY,
    };
    try {
      if (mode === 'download') {
        const saved = await downloadVisitExportToDevice(format, exportFilters);
        setExportModalOpen(false);
        setExportFeedback({
          kind: 'success',
          text: `Downloaded ${saved.fileName} to your device.`,
        });
      } else {
        setExportModalOpen(false);
        await downloadAndShareVisitExport(format, exportFilters);
      }
      await queryClient.invalidateQueries({ queryKey: ['auditLogs'] });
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

  return (
    <View style={styles.root}>
      <SafeTopHeader
        title="My Report"
        subtitle={`${user?.fullName ?? 'Personal'} · Own activity only`}
        icon="assignment"
        tone="accent"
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
          <RefreshControl
            refreshing={manualRefresh.refreshing}
            onRefresh={manualRefresh.onRefresh}
          />
        }
      >
        {/* Summary strip of the employee's own work */}
        <Card tone="primary" style={{ gap: spacing.sm }}>
          <View style={styles.summaryHeader}>
            <IconBox icon="fact-check" tone="primary" size="sm" />
            <View style={{ flex: 1 }}>
              <Text style={styles.summaryTitle}>My Activity Summary</Text>
              <Text style={styles.summarySub}>
                {activeRange ? activeRange.label : 'All dates'} · {query.data?.total ?? 0} total visit
                {(query.data?.total ?? 0) === 1 ? '' : 's'}
              </Text>
            </View>
          </View>
          <View style={styles.statsRow}>
            <View style={styles.statBox}>
              <Text style={[styles.statValue, { color: colors.accent }]}>{summary.completed}</Text>
              <Text style={styles.statLabel}>Done</Text>
            </View>
            <View style={styles.statBox}>
              <Text style={[styles.statValue, { color: colors.secondary }]}>
                {summary.inProgress}
              </Text>
              <Text style={styles.statLabel}>Active</Text>
            </View>
            <View style={styles.statBox}>
              <Text style={[styles.statValue, { color: colors.error }]}>{summary.cancelled}</Text>
              <Text style={styles.statLabel}>Cancelled</Text>
            </View>
            <View style={styles.statBox}>
              <Text style={[styles.statValue, { color: colors.primary }]}>
                {formatTotalMinutes(summary.totalMinutes)}
              </Text>
              <Text style={styles.statLabel}>Total Time</Text>
            </View>
          </View>
          {summary.totalMoney > 0 ? (
            <View style={styles.moneySummaryStrip}>
              <MaterialIcons name="payments" size={16} color={colors.primary} />
              <Text style={styles.moneySummaryText}>
                Total Money Requested:{' '}
                <Text style={styles.moneySummaryAmount}>
                  {summary.totalMoney.toLocaleString('en-US', {
                    minimumFractionDigits: 2,
                    maximumFractionDigits: 2,
                  })}{' '}
                  ETB
                </Text>
              </Text>
            </View>
          ) : null}
        </Card>

        <View style={{ gap: spacing.xs }}>
          <SearchBar
            value={search}
            onChangeText={(v) => {
              setSearch(v);
              setPage(1);
            }}
            placeholder="Search permit, site, woreda, or ticket..."
          />

          <View style={styles.toolbarRow}>
            <Pressable
              style={[styles.toolbarBtn, activeFilterCount > 0 ? styles.toolbarBtnActive : null]}
              onPress={() => setFilterModalOpen(true)}
            >
              <MaterialIcons
                name="tune"
                size={16}
                color={activeFilterCount > 0 ? '#FFFFFF' : colors.primary}
              />
              <Text
                style={[
                  styles.toolbarBtnText,
                  activeFilterCount > 0 ? styles.toolbarBtnTextActive : null,
                ]}
              >
                {activeFilterCount > 0 ? `Filters (${activeFilterCount})` : 'Filters'}
              </Text>
            </Pressable>

            {activeFilterCount > 0 ? (
              <Pressable
                hitSlop={8}
                onPress={() => {
                  setDatePreset('all');
                  setStatus(undefined);
                  setPage(1);
                }}
              >
                <Text style={styles.resetText}>Reset</Text>
              </Pressable>
            ) : null}
          </View>

          {activeFilterCount > 0 ? (
            <View style={styles.activePillsRow}>
              {activeRange ? (
                <Pressable
                  style={styles.activePill}
                  onPress={() => {
                    setDatePreset('all');
                    setPage(1);
                  }}
                >
                  <Text style={styles.activePillText}>{activeRange.label}</Text>
                  <MaterialIcons name="close" size={13} color={colors.primary} />
                </Pressable>
              ) : null}
              {status ? (
                <Pressable
                  style={styles.activePill}
                  onPress={() => {
                    setStatus(undefined);
                    setPage(1);
                  }}
                >
                  <Text style={styles.activePillText}>
                    {status === 'in_progress'
                      ? 'In Progress'
                      : status === 'completed'
                        ? 'Completed'
                        : 'Cancelled'}
                  </Text>
                  <MaterialIcons name="close" size={13} color={colors.primary} />
                </Pressable>
              ) : null}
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

        {!query.isLoading && !query.isError ? (
          <SectionHeader title="My Completed & Active Activities" count={query.data?.total ?? 0} />
        ) : null}

        {query.isLoading ? (
          <StateNotice kind="loading" message="Loading your personal report..." />
        ) : query.isError ? (
          <StateNotice
            kind="error"
            message="Could not load your personal report."
            onRetry={() => void query.refetch()}
          />
        ) : items.length === 0 ? (
          <StateNotice kind="empty" message="No visits found for the selected period." />
        ) : (
          <>
            <View style={{ gap: spacing.sm }}>
              {items.map((visit) => (
                <Pressable
                  key={visit.id}
                  onPress={() =>
                    navigation.navigate(
                      visit.status === 'in_progress' ? 'ActiveVisit' : 'VisitDetail',
                      { visitId: visit.id },
                    )
                  }
                >
                  <Card
                    accentBorder={visit.status === 'in_progress'}
                    style={styles.activityCard}
                  >
                    <View style={styles.rowBetween}>
                      <View style={styles.ticketPill}>
                        <MaterialIcons
                          name="confirmation-number"
                          size={13}
                          color={colors.secondary}
                        />
                        <Text style={styles.ticketText}>{visit.ticketNumber}</Text>
                      </View>
                      <VisitStatusBadge status={visit.status} />
                    </View>

                    <Text style={styles.siteTitle}>{visit.siteName}</Text>

                    <View style={styles.detailsGrid}>
                      <View style={styles.detailRow}>
                        <MaterialIcons name="badge" size={14} color={colors.secondary} />
                        <Text style={styles.detailLabel}>Permit:</Text>
                        <Text style={styles.detailMono} numberOfLines={1}>
                          {visit.permitNumber}
                        </Text>
                      </View>

                      <View style={styles.detailRow}>
                        <MaterialIcons name="place" size={14} color={colors.onSurfaceVariant} />
                        <Text style={styles.detailLabel}>Location:</Text>
                        <Text style={styles.detailValue} numberOfLines={2}>
                          {visit.siteAddress} ({visit.subCity}, Woreda {visit.woreda})
                        </Text>
                      </View>

                      <View style={styles.detailRow}>
                        <MaterialIcons name="assignment" size={14} color={colors.primary} />
                        <Text style={styles.detailLabel}>What I did:</Text>
                        <Text style={styles.detailValue}>{visit.purpose}</Text>
                      </View>

                      {visit.moneyRequested !== null && visit.moneyRequested !== undefined ? (
                        <View style={styles.detailRow}>
                          <MaterialIcons name="payments" size={14} color={colors.accent} />
                          <Text style={styles.detailLabel}>Money requested:</Text>
                          <Text style={styles.detailMono}>
                            {visit.moneyRequested.toLocaleString('en-US', {
                              minimumFractionDigits: 2,
                              maximumFractionDigits: 2,
                            })}{' '}
                            ETB
                          </Text>
                        </View>
                      ) : null}

                      <View style={styles.timeBox}>
                        <View style={styles.timeLine}>
                          <MaterialIcons name="login" size={14} color={colors.accent} />
                          <Text style={styles.timeLabel}>Start:</Text>
                          <Text style={styles.timeValue}>
                            {formatAddisAbabaDateTime(visit.startedAt, 'am')}
                          </Text>
                        </View>
                        <View style={styles.timeLine}>
                          <MaterialIcons name="logout" size={14} color={colors.secondary} />
                          <Text style={styles.timeLabel}>Finish:</Text>
                          <Text style={styles.timeValue}>
                            {visit.finishedAt
                              ? formatAddisAbabaDateTime(visit.finishedAt, 'am')
                              : visit.status === 'cancelled'
                                ? 'Cancelled'
                                : 'Still in progress'}
                          </Text>
                        </View>
                      </View>
                    </View>

                    {visit.completionNotes || visit.notes ? (
                      <View style={styles.noteStrip}>
                        <Text style={styles.noteText} numberOfLines={2}>
                          {visit.completionNotes ?? visit.notes}
                        </Text>
                      </View>
                    ) : null}

                    <View style={styles.footerRow}>
                      <View style={styles.durationPill}>
                        <MaterialIcons name="timer" size={13} color={colors.onSecondaryContainer} />
                        <Text style={styles.durationText}>
                          {formatDuration(visit.startedAt, visit.finishedAt)}
                        </Text>
                      </View>
                      <Text style={styles.viewHint}>Tap for full details</Text>
                    </View>
                  </Card>
                </Pressable>
              ))}
            </View>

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
        visible={filterModalOpen}
        title="Filter My Report"
        subtitle="Filter your own visits by date range or status."
        onClose={() => setFilterModalOpen(false)}
        footer={
          <>
            <Button
              label="Reset All"
              variant="secondary"
              compact
              onPress={() => {
                setDatePreset('all');
                setStatus(undefined);
                setPage(1);
                setFilterModalOpen(false);
              }}
            />
            <Button
              label="Done"
              icon="check"
              compact
              onPress={() => setFilterModalOpen(false)}
            />
          </>
        }
      >
        <View style={styles.filterGroup}>
          <Text style={styles.filterGroupTitle}>Date Range (Ethiopian Time / UTC+3)</Text>
          <View style={styles.chipWrap}>
            <Chip
              label="All Dates"
              icon="date-range"
              selected={datePreset === 'all'}
              onPress={() => {
                setDatePreset('all');
                setPage(1);
              }}
            />
            <Chip
              label="Today"
              icon="today"
              selected={datePreset === 'today'}
              onPress={() => {
                setDatePreset('today');
                setPage(1);
              }}
            />
            <Chip
              label="Last 7 Days"
              icon="calendar-view-week"
              selected={datePreset === 'last7'}
              onPress={() => {
                setDatePreset('last7');
                setPage(1);
              }}
            />
            <Chip
              label="This Month"
              icon="calendar-month"
              selected={datePreset === 'month'}
              onPress={() => {
                setDatePreset('month');
                setPage(1);
              }}
            />
          </View>
        </View>
        <View style={styles.filterGroup}>
          <Text style={styles.filterGroupTitle}>Status</Text>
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
        </View>
      </ModalDialog>

      <ModalDialog
        visible={exportModalOpen}
        title="Export My Report"
        subtitle={`${query.data?.total ?? 0} personal records · ${activeRange?.label ?? 'All Dates'}`}
        onClose={() => setExportModalOpen(false)}
      >
        <Button
          label="Download PDF (Table Report)"
          icon="picture-as-pdf"
          loading={busyAction === 'download-pdf'}
          onPress={() => void runExport('download', 'pdf')}
        />
        <Button
          label="Download Excel (.xlsx)"
          variant="accent"
          icon="grid-on"
          loading={busyAction === 'download-xlsx'}
          onPress={() => void runExport('download', 'xlsx')}
        />
        <Button
          label="Share PDF"
          variant="secondary"
          icon="share"
          loading={busyAction === 'share-pdf'}
          onPress={() => void runExport('share', 'pdf')}
        />
        <Button
          label="Share Excel (.xlsx)"
          variant="secondary"
          icon="share"
          loading={busyAction === 'share-xlsx'}
          onPress={() => void runExport('share', 'xlsx')}
        />
        <Button
          label="Download CSV"
          variant="secondary"
          icon="table-view"
          loading={busyAction === 'download-csv'}
          onPress={() => void runExport('download', 'csv')}
        />
      </ModalDialog>
    </View>
  );
}

const useStyles = createThemedStyles((colors) => ({
  root: { flex: 1, backgroundColor: colors.background },
  summaryHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  summaryTitle: { fontSize: 15, fontWeight: '700', color: colors.onSurface },
  summarySub: { fontSize: 12, color: colors.onSurfaceVariant },
  statsRow: {
    flexDirection: 'row',
    gap: spacing.xs,
  },
  statBox: {
    flex: 1,
    alignItems: 'center',
    backgroundColor: colors.surfaceLow,
    borderWidth: 1,
    borderColor: colors.outlineVariant,
    borderRadius: radii.default,
    paddingVertical: 10,
    paddingHorizontal: 4,
    gap: 2,
  },
  statValue: {
    fontSize: 15,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  statLabel: {
    fontSize: 11,
    fontWeight: '600',
    color: colors.onSurfaceVariant,
  },
  moneySummaryStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: colors.primaryContainer,
    borderWidth: 1,
    borderColor: colors.primaryBorder,
    borderRadius: radii.default,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  moneySummaryText: {
    fontSize: 12.5,
    fontWeight: '600',
    color: colors.onPrimaryContainer,
  },
  moneySummaryAmount: {
    fontWeight: '700',
    color: colors.primary,
    fontVariant: ['tabular-nums'],
  },
  toolbarRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  toolbarBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: 40,
    paddingHorizontal: 12,
    borderRadius: radii.default,
    borderWidth: 1,
    borderColor: colors.outlineVariant,
    backgroundColor: colors.surfaceLowest,
  },
  toolbarBtnActive: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  toolbarBtnText: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.primary,
  },
  toolbarBtnTextActive: {
    color: '#FFFFFF',
  },
  resetText: {
    fontSize: 12.5,
    fontWeight: '700',
    color: colors.error,
  },
  activePillsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  activePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: colors.primaryContainer,
    borderWidth: 1,
    borderColor: colors.primaryBorder,
    borderRadius: radii.full,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  activePillText: {
    fontSize: 11.5,
    fontWeight: '600',
    color: colors.primary,
  },
  activityCard: {
    gap: 10,
  },
  rowBetween: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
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
  siteTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: colors.onSurface,
  },
  detailsGrid: {
    backgroundColor: colors.surfaceLow,
    borderWidth: 1,
    borderColor: colors.outlineVariant,
    borderRadius: radii.default,
    padding: 12,
    gap: 8,
  },
  detailRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 6,
  },
  detailLabel: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.onSurfaceVariant,
  },
  detailMono: {
    flex: 1,
    fontSize: 12.5,
    fontWeight: '700',
    color: colors.primary,
    fontVariant: ['tabular-nums'],
  },
  detailValue: {
    flex: 1,
    fontSize: 12.5,
    color: colors.onSurface,
    fontWeight: '500',
  },
  timeBox: {
    borderTopWidth: 1,
    borderTopColor: colors.outlineVariant,
    paddingTop: 8,
    gap: 5,
  },
  timeLine: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  timeLabel: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.onSurfaceVariant,
    width: 42,
  },
  timeValue: {
    flex: 1,
    fontSize: 12.5,
    fontWeight: '600',
    color: colors.onSurface,
    fontVariant: ['tabular-nums'],
  },
  noteStrip: {
    backgroundColor: colors.surfaceContainer,
    borderRadius: radii.sm,
    paddingHorizontal: 10,
    paddingVertical: 7,
  },
  noteText: {
    fontSize: 12,
    color: colors.onSurfaceVariant,
    lineHeight: 17,
  },
  footerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  durationPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: colors.secondaryContainer,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: radii.full,
  },
  durationText: {
    fontSize: 11.5,
    fontWeight: '700',
    color: colors.onSecondaryContainer,
    fontVariant: ['tabular-nums'],
  },
  viewHint: {
    fontSize: 11.5,
    fontWeight: '600',
    color: colors.secondary,
  },
  filterGroup: {
    gap: 8,
    paddingBottom: spacing.xs,
  },
  filterGroupTitle: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.onSurfaceVariant,
    textTransform: 'uppercase',
    letterSpacing: 0.4,
  },
  chipWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.xs,
  },
}));
