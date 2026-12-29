import React, { useMemo, useState } from 'react';
import { Pressable, RefreshControl, Text, View } from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { PERMISSION_KEYS, type AuditLogDto } from '@repo/shared-types';
import { formatAddisAbabaDateTime } from '@repo/validation';
import {
  Badge,
  Button,
  Card,
  Chip,
  IconBox,
  ModalDialog,
  NoticeBanner,
  PagerBar,
  ResponsiveScrollBody,
  SearchBar,
  SectionHeader,
  StateNotice,
} from '../components/ui';
import {
  apiClient,
  downloadAndShareAuditLogExport,
  downloadAuditLogExportToDevice,
} from '../lib/api';
import { hasPermission, useAuthStore } from '../store/authStore';
import { useManualRefresh } from '../theme/responsive';
import { colors, radii, spacing, createThemedStyles } from '../theme/tokens';

type AuditDatePreset = 'all' | 'today' | 'last7' | 'month';

function getAddisTodayYmd(): string {
  const eatMs = Date.now() + 3 * 60 * 60 * 1000;
  return new Date(eatMs).toISOString().slice(0, 10);
}

function shiftYmd(ymd: string, deltaDays: number): string {
  const d = new Date(`${ymd}T00:00:00.000Z`);
  d.setUTCDate(d.getUTCDate() + deltaDays);
  return d.toISOString().slice(0, 10);
}

function buildAuditDateRange(preset: Exclude<AuditDatePreset, 'all'>): {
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

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}/;

function humanizeAction(action: string): string {
  return action
    .toLowerCase()
    .split('_')
    .filter(Boolean)
    .map((word) => word[0]!.toUpperCase() + word.slice(1))
    .join(' ');
}

function humanizeKey(key: string): string {
  return key
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

function formatMetaValue(value: unknown): string {
  if (value === null || value === undefined) return '—';
  if (typeof value === 'boolean') return value ? 'Yes' : 'No';
  if (typeof value === 'string') {
    if (ISO_DATE_RE.test(value) && !Number.isNaN(Date.parse(value))) {
      return formatAddisAbabaDateTime(value, 'am');
    }
    return value;
  }
  if (Array.isArray(value)) {
    return value.length === 0 ? 'None' : value.map((v) => String(v)).join(', ');
  }
  if (typeof value === 'object') {
    return JSON.stringify(value, null, 2);
  }
  return String(value);
}

const NOISY_META_KEYS = new Set(['page', 'pageSize', 'sortBy', 'sortOrder', 'hasSearch']);

function formatMetaEntries(metadata: Record<string, unknown> | null): Array<[string, string]> {
  if (!metadata) return [];
  const entries: Array<[string, string]> = [];

  for (const [key, value] of Object.entries(metadata)) {
    if (NOISY_META_KEYS.has(key) || value === undefined || value === null || value === '') {
      continue;
    }
    if (key === 'summary') {
      entries.unshift(['Summary', String(value)]);
      continue;
    }
    if (key === 'rowCount' || key === 'recordsExported') {
      entries.push(['Records Exported', String(value)]);
      continue;
    }
    if (key === 'recordsShown') {
      entries.push(['Records Shown', String(value)]);
      continue;
    }
    if (key === 'scopedToAll') {
      entries.push(['Scope', value ? 'All employees' : 'Own visits only']);
      continue;
    }
    if (key === 'filters' && typeof value === 'object' && !Array.isArray(value)) {
      const f = value as Record<string, unknown>;
      const filterParts: string[] = [];
      if (typeof f.status === 'string' && f.status) {
        filterParts.push(`Status: ${humanizeAction(f.status)}`);
      }
      if (typeof f.outcome === 'string' && f.outcome) {
        filterParts.push(`Outcome: ${f.outcome === 'SUCCESS' ? 'Success only' : 'Failure only'}`);
      }
      if (typeof f.search === 'string' && f.search.trim()) {
        filterParts.push(`Search: "${f.search.trim()}"`);
      }
      if (typeof f.fromDate === 'string' || typeof f.toDate === 'string') {
        const from =
          typeof f.fromDate === 'string' ? formatAddisAbabaDateTime(f.fromDate, 'am') : 'Start';
        const to =
          typeof f.toDate === 'string' ? formatAddisAbabaDateTime(f.toDate, 'am') : 'Now';
        filterParts.push(`Period: ${from} – ${to}`);
      }
      entries.push([
        'Applied Filters',
        filterParts.length > 0 ? filterParts.join(' · ') : 'All records (no extra filters)',
      ]);
      continue;
    }
    entries.push([humanizeKey(key), formatMetaValue(value)]);
  }

  return entries;
}

export function AuditLogsScreen() {
  const styles = useStyles();
  const user = useAuthStore((s) => s.user);
  const queryClient = useQueryClient();
  const canExport = hasPermission(user, PERMISSION_KEYS.EXPORTS_CREATE);

  const [search, setSearch] = useState('');
  const [outcome, setOutcome] = useState<'SUCCESS' | 'FAILURE' | undefined>(undefined);
  const [datePreset, setDatePreset] = useState<AuditDatePreset>('all');
  const [page, setPage] = useState(1);
  const [selectedLog, setSelectedLog] = useState<AuditLogDto | null>(null);
  const [filterModalOpen, setFilterModalOpen] = useState(false);
  const [exportModalOpen, setExportModalOpen] = useState(false);
  const [busyAction, setBusyAction] = useState<'download-pdf' | 'share-pdf' | 'download-xlsx' | 'share-xlsx' | null>(null);
  const [exportFeedback, setExportFeedback] = useState<{
    kind: 'success' | 'error';
    text: string;
  } | null>(null);

  const activeRange = useMemo(
    () => (datePreset === 'all' ? null : buildAuditDateRange(datePreset)),
    [datePreset],
  );

  const filterParams = {
    search: search.trim() || undefined,
    outcome,
    fromDate: activeRange?.fromDate,
    toDate: activeRange?.toDate,
  };

  const query = useQuery({
    queryKey: ['auditLogs', 'list', { ...filterParams, page }],
    queryFn: () =>
      apiClient.auditLogs.list({
        ...filterParams,
        page,
        pageSize: 25,
      }),
    refetchInterval: 10_000,
  });

  async function runExport(mode: 'download' | 'share', format: 'pdf' | 'xlsx') {
    setExportFeedback(null);
    setBusyAction(`${mode}-${format}`);
    try {
      if (mode === 'download') {
        const saved = await downloadAuditLogExportToDevice(filterParams, format);
        setExportModalOpen(false);
        setExportFeedback({
          kind: 'success',
          text: `Downloaded ${saved.fileName} to your device.`,
        });
      } else {
        setExportModalOpen(false);
        await downloadAndShareAuditLogExport(filterParams, format);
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

  const items = query.data?.items ?? [];
  const totalPages = query.data?.totalPages ?? 1;
  const activeFilterCount = (datePreset !== 'all' ? 1 : 0) + (outcome ? 1 : 0);

  const manualRefresh = useManualRefresh(() => query.refetch());

  return (
    <View style={styles.root}>
      <ResponsiveScrollBody
        refreshControl={
          <RefreshControl refreshing={manualRefresh.refreshing} onRefresh={manualRefresh.onRefresh} />
        }
      >
        <View style={{ gap: spacing.xs }}>
          <SearchBar
            value={search}
            onChangeText={(v) => {
              setSearch(v);
              setPage(1);
            }}
            placeholder="Search action, actor, target, or reason..."
          />

          <View style={styles.toolbarRow}>
            <Pressable
              style={[
                styles.toolbarBtn,
                activeFilterCount > 0 ? styles.toolbarBtnActive : null,
              ]}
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

            <View style={{ flex: 1 }} />

            {canExport ? (
              <Button
                label="Export"
                icon="download"
                compact
                onPress={() => setExportModalOpen(true)}
              />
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
              {outcome ? (
                <Pressable
                  style={styles.activePill}
                  onPress={() => {
                    setOutcome(undefined);
                    setPage(1);
                  }}
                >
                  <Text style={styles.activePillText}>
                    {outcome === 'SUCCESS' ? 'Success only' : 'Failure only'}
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
          <SectionHeader title="Security & Admin Events" count={query.data?.total ?? 0} />
        ) : null}

        {query.isLoading ? (
          <StateNotice kind="loading" message="Loading audit trail..." />
        ) : query.isError ? (
          <StateNotice
            kind="error"
            message="Could not load audit logs."
            onRetry={() => void query.refetch()}
          />
        ) : items.length === 0 ? (
          <StateNotice kind="empty" message="No audit events matched your filters." />
        ) : (
          <>
            <View style={{ gap: spacing.sm }}>
              {items.map((log) => {
                const isSuccess = log.outcome === 'SUCCESS';
                const metaEntries = formatMetaEntries(log.metadata);
                return (
                  <Pressable key={log.id} onPress={() => setSelectedLog(log)}>
                    <Card
                      style={[
                        styles.logCard,
                        isSuccess ? styles.logCardSuccess : styles.logCardFailure,
                      ]}
                    >
                      <View style={styles.headerRow}>
                        <IconBox
                          icon={isSuccess ? 'verified' : 'gpp-bad'}
                          tone={isSuccess ? 'success' : 'error'}
                          size="sm"
                        />
                        <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                          <Text style={styles.actionTitle}>{humanizeAction(log.action)}</Text>
                          <Text style={styles.actionCode} selectable>
                            {log.action}
                          </Text>
                        </View>
                        <Badge label={log.outcome} variant={isSuccess ? 'success' : 'error'} />
                      </View>

                      <View style={styles.infoGrid}>
                        <View style={styles.infoPair}>
                          <Text style={styles.infoKey}>Actor</Text>
                          <Text style={styles.infoVal}>
                            {log.actorName ?? 'Anonymous / System'}
                          </Text>
                        </View>
                        <View style={styles.infoPair}>
                          <Text style={styles.infoKey}>Target</Text>
                          <Text style={styles.infoVal}>{log.targetType}</Text>
                        </View>
                        {log.targetId ? (
                          <View style={styles.infoPairFull}>
                            <Text style={styles.infoKey}>Target ID</Text>
                            <Text style={styles.monoVal} selectable>
                              {log.targetId}
                            </Text>
                          </View>
                        ) : null}
                        <View style={styles.infoPairFull}>
                          <Text style={styles.infoKey}>Timestamp</Text>
                          <View style={styles.timeRow}>
                            <MaterialIcons name="schedule" size={13} color={colors.secondary} />
                            <Text style={styles.timeText}>
                              {formatAddisAbabaDateTime(log.occurredAt, 'am')}
                            </Text>
                          </View>
                        </View>
                      </View>

                      {log.reason ? (
                        <View style={styles.reasonBox}>
                          <Text style={styles.reasonLabel}>Reason</Text>
                          <Text style={styles.reasonText}>{log.reason}</Text>
                        </View>
                      ) : null}

                      {metaEntries.length > 0 ? (
                        <View style={styles.metaBox}>
                          <View style={styles.metaHeader}>
                            <MaterialIcons name="data-object" size={14} color={colors.secondary} />
                            <Text style={styles.metaHeaderText}>
                              Metadata ({metaEntries.length})
                            </Text>
                          </View>
                          <View style={styles.metaList}>
                            {metaEntries.map(([key, value]) => (
                              <View key={key} style={styles.metaRow}>
                                <Text style={styles.metaKey}>{key}</Text>
                                <Text style={styles.metaVal} selectable>
                                  {value}
                                </Text>
                              </View>
                            ))}
                          </View>
                        </View>
                      ) : null}

                      <View style={styles.footerRow}>
                        <Text style={styles.eventId} selectable>
                          Event: {log.id}
                        </Text>
                        <Text style={styles.inspectHint}>Tap for full details</Text>
                      </View>
                    </Card>
                  </Pressable>
                );
              })}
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
        visible={Boolean(selectedLog)}
        title={selectedLog ? humanizeAction(selectedLog.action) : 'Audit Event'}
        subtitle={selectedLog ? formatAddisAbabaDateTime(selectedLog.occurredAt, 'am') : undefined}
        onClose={() => setSelectedLog(null)}
        footer={<Button label="Close" variant="secondary" compact onPress={() => setSelectedLog(null)} />}
      >
        {selectedLog ? (
          <View style={{ gap: spacing.sm }}>
            <View style={styles.metaBox}>
              <View style={styles.metaRow}>
                <Text style={styles.metaKey}>Event ID</Text>
                <Text style={styles.monoVal} selectable>
                  {selectedLog.id}
                </Text>
              </View>
              <View style={styles.metaRow}>
                <Text style={styles.metaKey}>Action Code</Text>
                <Text style={styles.monoVal} selectable>
                  {selectedLog.action}
                </Text>
              </View>
              <View style={styles.metaRow}>
                <Text style={styles.metaKey}>Outcome</Text>
                <Text style={styles.metaVal}>{selectedLog.outcome}</Text>
              </View>
              <View style={styles.metaRow}>
                <Text style={styles.metaKey}>Actor</Text>
                <Text style={styles.metaVal}>
                  {selectedLog.actorName ?? 'Anonymous / System'}
                  {selectedLog.actorId ? `\n${selectedLog.actorId}` : ''}
                </Text>
              </View>
              <View style={styles.metaRow}>
                <Text style={styles.metaKey}>Target</Text>
                <Text style={styles.metaVal}>
                  {selectedLog.targetType}
                  {selectedLog.targetId ? `\n${selectedLog.targetId}` : ''}
                </Text>
              </View>
              {selectedLog.reason ? (
                <View style={styles.metaRow}>
                  <Text style={styles.metaKey}>Reason</Text>
                  <Text style={styles.metaVal}>{selectedLog.reason}</Text>
                </View>
              ) : null}
            </View>

            {selectedLog.metadata ? (
              <View style={styles.rawJsonBox}>
                <Text style={styles.rawJsonTitle}>Raw Metadata (JSON)</Text>
                <Text style={styles.rawJsonText} selectable>
                  {JSON.stringify(selectedLog.metadata, null, 2)}
                </Text>
              </View>
            ) : (
              <Text style={styles.emptyMetaText}>No metadata attached to this event.</Text>
            )}
          </View>
        ) : null}
      </ModalDialog>
      <ModalDialog
        visible={filterModalOpen}
        title="Filter Audit Logs"
        subtitle="Filter events by date range or outcome."
        onClose={() => setFilterModalOpen(false)}
        footer={
          <>
            <Button
              label="Reset All"
              variant="secondary"
              compact
              onPress={() => {
                setDatePreset('all');
                setOutcome(undefined);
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
          <View style={styles.chips}>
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
          <Text style={styles.filterGroupTitle}>Outcome</Text>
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
      </ModalDialog>

      <ModalDialog
        visible={exportModalOpen}
        title="Export Audit Logs"
        subtitle={`${query.data?.total ?? 0} events · ${activeRange?.label ?? 'All Dates'}${outcome ? ` · ${outcome}` : ''}`}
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
      </ModalDialog>
    </View>
  );
}

const useStyles = createThemedStyles((colors) => ({
  root: { flex: 1, backgroundColor: colors.background },
  chips: { flexDirection: 'row', gap: spacing.xs, flexWrap: 'wrap' },
  toolbarRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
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
  sectionBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  logCard: {
    gap: 10,
    borderLeftWidth: 4,
  },
  logCardSuccess: {
    borderLeftColor: '#16A34A',
  },
  logCardFailure: {
    borderLeftColor: colors.error,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
  },
  actionTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: colors.onSurface,
  },
  actionCode: {
    fontSize: 11,
    fontWeight: '600',
    color: colors.secondary,
    fontVariant: ['tabular-nums'],
  },
  infoGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    backgroundColor: colors.surfaceLow,
    borderRadius: radii.default,
    borderWidth: 1,
    borderColor: colors.outlineVariant,
    padding: 10,
  },
  infoPair: {
    flexGrow: 1,
    flexBasis: '45%',
    minWidth: 130,
    gap: 2,
  },
  infoPairFull: {
    width: '100%',
    gap: 2,
  },
  infoKey: {
    fontSize: 10.5,
    fontWeight: '700',
    color: colors.onSurfaceVariant,
    textTransform: 'uppercase',
    letterSpacing: 0.4,
  },
  infoVal: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.onSurface,
  },
  monoVal: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.primary,
    fontVariant: ['tabular-nums'],
  },
  timeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  timeText: {
    fontSize: 12.5,
    fontWeight: '600',
    color: colors.onSurface,
    fontVariant: ['tabular-nums'],
  },
  reasonBox: {
    backgroundColor: colors.warningContainer,
    borderWidth: 1,
    borderColor: colors.warningBorder,
    borderRadius: radii.default,
    paddingHorizontal: 12,
    paddingVertical: 8,
    gap: 2,
  },
  reasonLabel: {
    fontSize: 10.5,
    fontWeight: '700',
    color: colors.onWarningContainer,
    textTransform: 'uppercase',
    letterSpacing: 0.4,
  },
  reasonText: {
    fontSize: 13,
    color: colors.onWarningContainer,
    fontWeight: '500',
  },
  metaBox: {
    backgroundColor: colors.surfaceContainer,
    borderWidth: 1,
    borderColor: colors.outlineVariant,
    borderRadius: radii.default,
    padding: 10,
    gap: 8,
  },
  metaHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingBottom: 4,
    borderBottomWidth: 1,
    borderBottomColor: colors.outlineVariant,
  },
  metaHeaderText: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.secondary,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  metaList: {
    gap: 6,
  },
  metaRow: {
    gap: 1,
  },
  metaKey: {
    fontSize: 10.5,
    fontWeight: '700',
    color: colors.onSurfaceVariant,
  },
  metaVal: {
    fontSize: 12.5,
    color: colors.onSurface,
    fontWeight: '500',
  },
  footerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    paddingTop: 2,
  },
  eventId: {
    fontSize: 10.5,
    color: colors.onSurfaceVariant,
    fontVariant: ['tabular-nums'],
    flex: 1,
  },
  inspectHint: {
    fontSize: 11,
    fontWeight: '600',
    color: colors.secondary,
  },
  rawJsonBox: {
    backgroundColor: '#0F172A',
    borderRadius: radii.default,
    padding: 12,
    gap: 6,
  },
  rawJsonTitle: {
    fontSize: 11,
    fontWeight: '700',
    color: '#93C5FD',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  rawJsonText: {
    fontSize: 12,
    color: '#E2E8F0',
    lineHeight: 18,
    fontVariant: ['tabular-nums'],
  },
  emptyMetaText: {
    fontSize: 13,
    color: colors.onSurfaceVariant,
    textAlign: 'center',
    paddingVertical: spacing.sm,
  },
}));
