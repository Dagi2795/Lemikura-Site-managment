import React, { useMemo, useState } from 'react';
import { Pressable, RefreshControl, Text, View } from 'react-native';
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
  TextField,
  VisitStatusBadge,
} from '../components/ui';
import {
  apiClient,
  downloadAndShareVisitExport,
  downloadVisitExportToDevice,
} from '../lib/api';
import { hasAnyPermission, hasPermission, useAuthStore } from '../store/authStore';
import { useDebouncedValue, useManualRefresh, useResponsiveLayout } from '../theme/responsive';
import { colors, radii, spacing, createThemedStyles } from '../theme/tokens';

type DatePreset = 'all' | 'today' | 'last7' | 'month' | 'custom';

interface EmployeeOption {
  id: string;
  fullName: string;
  subtitle?: string;
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

function getAddisTodayYmd(): string {
  const eatMs = Date.now() + 3 * 60 * 60 * 1000;
  return new Date(eatMs).toISOString().slice(0, 10);
}

function shiftYmd(ymd: string, deltaDays: number): string {
  const d = new Date(`${ymd}T00:00:00.000Z`);
  d.setUTCDate(d.getUTCDate() + deltaDays);
  return d.toISOString().slice(0, 10);
}

function eatDateTimeToIso(dateStr: string, timeStr: string): string {
  return new Date(`${dateStr}T${timeStr}:00+03:00`).toISOString();
}

function buildPresetRange(preset: Exclude<DatePreset, 'all' | 'custom'>): {
  fromDate: string;
  toDate: string;
  label: string;
} {
  const today = getAddisTodayYmd();
  if (preset === 'today') {
    return {
      fromDate: eatDateTimeToIso(today, '00:00'),
      toDate: new Date(`${today}T23:59:59.999+03:00`).toISOString(),
      label: `Today (${today})`,
    };
  }
  if (preset === 'last7') {
    const start = shiftYmd(today, -6);
    return {
      fromDate: eatDateTimeToIso(start, '00:00'),
      toDate: new Date(`${today}T23:59:59.999+03:00`).toISOString(),
      label: `Last 7 Days (${start} – ${today})`,
    };
  }
  const monthStart = `${today.slice(0, 7)}-01`;
  return {
    fromDate: eatDateTimeToIso(monthStart, '00:00'),
    toDate: new Date(`${today}T23:59:59.999+03:00`).toISOString(),
    label: `This Month (${monthStart} – ${today})`,
  };
}

export function ReportsHistoryScreen({
  navigation,
}: {
  navigation: { navigate: (route: string, params?: Record<string, unknown>) => void };
}) {
  const styles = useStyles();
  const user = useAuthStore((s) => s.user);
  const queryClient = useQueryClient();
  const canReadAll = hasPermission(user, PERMISSION_KEYS.VISITS_READ_ALL);
  const canReadUsers = hasPermission(user, PERMISSION_KEYS.USERS_READ);
  const canMonitor = hasPermission(user, PERMISSION_KEYS.VISITS_MONITOR);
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

  // Employee filter state
  const [selectedEmployee, setSelectedEmployee] = useState<EmployeeOption | null>(null);
  const [empModalOpen, setEmpModalOpen] = useState(false);
  const [empSearch, setEmpSearch] = useState('');

  // Date & time filter state
  const [datePreset, setDatePreset] = useState<DatePreset>('all');
  const [customRange, setCustomRange] = useState<{
    fromDate?: string;
    toDate?: string;
    label: string;
  } | null>(null);
  const [dateModalOpen, setDateModalOpen] = useState(false);
  const [fromDateInput, setFromDateInput] = useState('');
  const [fromTimeInput, setFromTimeInput] = useState('00:00');
  const [toDateInput, setToDateInput] = useState('');
  const [toTimeInput, setToTimeInput] = useState('23:59');
  const [dateError, setDateError] = useState<string | null>(null);
  const [filterModalOpen, setFilterModalOpen] = useState(false);

  const [exportModalOpen, setExportModalOpen] = useState(false);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [restoringId, setRestoringId] = useState<string | null>(null);
  const [exportFeedback, setExportFeedback] = useState<{
    kind: 'success' | 'error';
    text: string;
  } | null>(null);

  // Fetch employee list for filter picker (uses Users list if permitted, otherwise Whereabouts)
  const usersPickerQuery = useQuery({
    queryKey: ['reports', 'employee-picker', canReadUsers ? 'users' : 'whereabouts'],
    enabled: canReadAll && (canReadUsers || canMonitor) && empModalOpen,
    queryFn: async (): Promise<EmployeeOption[]> => {
      if (canReadUsers) {
        const res = await apiClient.users.list({ page: 1, pageSize: 100 });
        return res.items.map((u) => ({
          id: u.id,
          fullName: u.fullName,
          subtitle: [u.email, u.phoneE164].filter(Boolean).join(' · ') || undefined,
        }));
      }
      const res = await apiClient.visits.whereabouts({ page: 1, pageSize: 100 });
      return res.items.map((emp) => ({
        id: emp.employeeId,
        fullName: emp.fullName,
        subtitle: [emp.email, emp.phoneE164].filter(Boolean).join(' · ') || undefined,
      }));
    },
    refetchInterval: false,
  });

  const filteredEmployees = useMemo(() => {
    const list = usersPickerQuery.data ?? [];
    const q = empSearch.trim().toLowerCase();
    if (!q) return list;
    return list.filter(
      (e) =>
        e.fullName.toLowerCase().includes(q) ||
        (e.subtitle?.toLowerCase().includes(q) ?? false),
    );
  }, [empSearch, usersPickerQuery.data]);

  const activeRange = useMemo(() => {
    if (datePreset === 'all') return null;
    if (datePreset === 'custom') return customRange;
    return buildPresetRange(datePreset);
  }, [customRange, datePreset]);

  const filters = {
    search: debouncedSearch.trim() || undefined,
    employeeId: canReadAll ? selectedEmployee?.id : undefined,
    status: deletedOnly ? undefined : status,
    fromDate: activeRange?.fromDate,
    toDate: activeRange?.toDate,
    deletedOnly: deletedOnly ? true : undefined,
    subCity: DEFAULT_SUB_CITY,
    page,
    pageSize: 15,
  };

  const query = useQuery({
    queryKey: ['visits', 'history', canReadAll, filters],
    queryFn: () => (canReadAll ? apiClient.visits.listAll(filters) : apiClient.visits.my(filters)),
  });

  function openCustomDateModal() {
    const today = getAddisTodayYmd();
    setDateError(null);
    if (!fromDateInput) setFromDateInput(today);
    if (!toDateInput) setToDateInput(today);
    if (!fromTimeInput) setFromTimeInput('00:00');
    if (!toTimeInput) setToTimeInput('23:59');
    setDateModalOpen(true);
  }

  function applyCustomDateRange() {
    setDateError(null);
    const fDate = fromDateInput.trim();
    const tDate = toDateInput.trim();
    const fTime = fromTimeInput.trim() || '00:00';
    const tTime = toTimeInput.trim() || '23:59';

    if (!fDate && !tDate) {
      setDatePreset('all');
      setCustomRange(null);
      setDateModalOpen(false);
      setPage(1);
      return;
    }

    if (fDate && !DATE_RE.test(fDate)) {
      setDateError('From Date must be YYYY-MM-DD (e.g. 2026-12-29).');
      return;
    }
    if (tDate && !DATE_RE.test(tDate)) {
      setDateError('To Date must be YYYY-MM-DD (e.g. 2026-12-29).');
      return;
    }
    if (fDate && !TIME_RE.test(fTime)) {
      setDateError('From Time must be 24-hour HH:mm (e.g. 08:30).');
      return;
    }
    if (tDate && !TIME_RE.test(tTime)) {
      setDateError('To Time must be 24-hour HH:mm (e.g. 17:00).');
      return;
    }

    const fromIso = fDate ? eatDateTimeToIso(fDate, fTime) : undefined;
    const toIso = tDate
      ? new Date(`${tDate}T${tTime}:59.999+03:00`).toISOString()
      : undefined;

    if (fromIso && toIso && new Date(fromIso).getTime() > new Date(toIso).getTime()) {
      setDateError('From date/time cannot be after To date/time.');
      return;
    }

    const label =
      fDate && tDate
        ? `${fDate} ${fTime} – ${tDate} ${tTime} EAT`
        : fDate
          ? `From ${fDate} ${fTime} EAT`
          : `Until ${tDate} ${tTime} EAT`;

    setCustomRange({ fromDate: fromIso, toDate: toIso, label });
    setDatePreset('custom');
    setDateModalOpen(false);
    setPage(1);
  }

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

  async function runExport(mode: 'download' | 'share', format: 'csv' | 'pdf' | 'xlsx') {
    setExportFeedback(null);
    setBusyAction(`${mode}-${format}`);
    const exportFilters = {
      search: filters.search,
      employeeId: filters.employeeId,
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

  const items = query.data?.items ?? [];
  const totalPages = query.data?.totalPages ?? 1;
  const tabletCardFlex = twoColWhenTablet > 1 ? { flex: 1 } : undefined;
  const exportScopeSummary = [
    selectedEmployee ? selectedEmployee.fullName : canReadAll ? 'All Employees' : 'My Visits',
    activeRange ? activeRange.label : 'All Dates',
    status ? status.replace('_', ' ') : 'All Status',
  ].join(' · ');

  const activeFilterCount =
    (selectedEmployee ? 1 : 0) +
    (activeRange ? 1 : 0) +
    (!deletedOnly && status ? 1 : 0) +
    (deletedOnly ? 1 : 0);

  function resetAllFilters() {
    setSelectedEmployee(null);
    setDatePreset('all');
    setCustomRange(null);
    setStatus(undefined);
    setDeletedOnly(false);
    setPage(1);
  }

  const manualRefresh = useManualRefresh(() => query.refetch());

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
            placeholder="Search ticket, employee, permit, woreda..."
          />

          {/* Compact single-row filter toolbar */}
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

            {canReadAll && (canReadUsers || canMonitor) ? (
              <Pressable
                style={[
                  styles.toolbarBtn,
                  { flex: 1 },
                  selectedEmployee ? styles.toolbarBtnSoftActive : null,
                ]}
                onPress={() => {
                  setEmpSearch('');
                  setEmpModalOpen(true);
                }}
              >
                <MaterialIcons name="person-search" size={16} color={colors.primary} />
                <Text style={styles.toolbarBtnText} numberOfLines={1}>
                  {selectedEmployee ? selectedEmployee.fullName : 'All Employees'}
                </Text>
                <MaterialIcons name="arrow-drop-down" size={18} color={colors.onSurfaceVariant} />
              </Pressable>
            ) : null}

            {activeFilterCount > 0 ? (
              <Pressable hitSlop={8} onPress={resetAllFilters} style={styles.resetBtn}>
                <Text style={styles.resetBtnText}>Reset</Text>
              </Pressable>
            ) : null}
          </View>

          {/* Show dismissible pills only for active filters */}
          {activeFilterCount > 0 ? (
            <View style={styles.activePillsRow}>
              {deletedOnly ? (
                <Pressable
                  style={styles.activePill}
                  onPress={() => {
                    setDeletedOnly(false);
                    setPage(1);
                  }}
                >
                  <Text style={styles.activePillText}>Trash (Deleted)</Text>
                  <MaterialIcons name="close" size={13} color={colors.primary} />
                </Pressable>
              ) : null}
              {!deletedOnly && status ? (
                <Pressable
                  style={styles.activePill}
                  onPress={() => {
                    setStatus(undefined);
                    setPage(1);
                  }}
                >
                  <Text style={styles.activePillText}>
                    Status: {status === 'in_progress' ? 'In Progress' : status === 'completed' ? 'Completed' : 'Cancelled'}
                  </Text>
                  <MaterialIcons name="close" size={13} color={colors.primary} />
                </Pressable>
              ) : null}
              {activeRange ? (
                <Pressable
                  style={styles.activePill}
                  onPress={() => {
                    setDatePreset('all');
                    setCustomRange(null);
                    setPage(1);
                  }}
                >
                  <Text style={styles.activePillText} numberOfLines={1}>
                    {activeRange.label}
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

        {query.isLoading ? (
          <StateNotice kind="loading" message="Loading site visit reports..." />
        ) : query.isError ? (
          <StateNotice
            kind="error"
            message="Failed to load reports."
            onRetry={() => void query.refetch()}
          />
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
                        <MaterialIcons
                          name="confirmation-number"
                          size={13}
                          color={colors.secondary}
                        />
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
                        {visit.moneyRequested !== null && visit.moneyRequested !== undefined ? (
                          <View style={styles.metaItem}>
                            <MaterialIcons name="payments" size={14} color={colors.accent} />
                            <Text style={styles.metaMono}>
                              {visit.moneyRequested.toLocaleString('en-US', {
                                minimumFractionDigits: 2,
                                maximumFractionDigits: 2,
                              })}{' '}
                              ETB
                            </Text>
                          </View>
                        ) : null}
                      </View>

                      <View style={styles.metaFooterRow}>
                        <View style={[styles.metaItem, { flex: 1, minWidth: 0 }]}>
                          <MaterialIcons
                            name="calendar-today"
                            size={13}
                            color={colors.onSurfaceVariant}
                          />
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

      {/* Grouped Filter Sheet Modal */}
      <ModalDialog
        visible={filterModalOpen}
        title="Filter Reports"
        subtitle="Narrow down site visit reports by view, date, or status."
        onClose={() => setFilterModalOpen(false)}
        footer={
          <>
            <Button
              label="Reset All"
              variant="secondary"
              compact
              onPress={() => {
                resetAllFilters();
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
        {canSeeTrash ? (
          <View style={styles.filterGroup}>
            <Text style={styles.filterGroupTitle}>View</Text>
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
          </View>
        ) : null}

        {canReadAll && (canReadUsers || canMonitor) ? (
          <View style={styles.filterGroup}>
            <Text style={styles.filterGroupTitle}>Employee</Text>
            <Pressable
              style={styles.empOption}
              onPress={() => {
                setFilterModalOpen(false);
                setEmpSearch('');
                setEmpModalOpen(true);
              }}
            >
              <MaterialIcons name="person-search" size={18} color={colors.primary} />
              <Text style={[styles.empOptionName, { flex: 1 }]} numberOfLines={1}>
                {selectedEmployee ? selectedEmployee.fullName : 'All Employees'}
              </Text>
              <Text style={styles.changeLinkText}>Change</Text>
            </Pressable>
          </View>
        ) : null}

        <View style={styles.filterGroup}>
          <Text style={styles.filterGroupTitle}>Date Range (Ethiopian Time / UTC+3)</Text>
          <View style={styles.chipWrap}>
            <Chip
              label="All Dates"
              icon="date-range"
              selected={datePreset === 'all'}
              onPress={() => {
                setDatePreset('all');
                setCustomRange(null);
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
            <Chip
              label="Custom Date / Time"
              icon="schedule"
              selected={datePreset === 'custom'}
              onPress={() => {
                setFilterModalOpen(false);
                openCustomDateModal();
              }}
            />
          </View>
        </View>

        {!deletedOnly ? (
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
        ) : null}
      </ModalDialog>

      {/* Select Employee Modal */}
      <ModalDialog
        visible={empModalOpen}
        title="Filter by Employee"
        subtitle="Select one employee or choose All Employees."
        onClose={() => setEmpModalOpen(false)}
      >
        <SearchBar
          value={empSearch}
          onChangeText={setEmpSearch}
          placeholder="Search employee name, email, or phone..."
        />
        <Pressable
          style={[
            styles.empOption,
            !selectedEmployee ? styles.empOptionSelected : null,
          ]}
          onPress={() => {
            setSelectedEmployee(null);
            setEmpModalOpen(false);
            setPage(1);
          }}
        >
          <MaterialIcons
            name={!selectedEmployee ? 'radio-button-checked' : 'radio-button-unchecked'}
            size={20}
            color={!selectedEmployee ? colors.primary : colors.outline}
          />
          <Text style={styles.empOptionName}>All Employees</Text>
        </Pressable>

        {usersPickerQuery.isLoading ? (
          <StateNotice kind="loading" message="Loading employees..." />
        ) : usersPickerQuery.isError ? (
          <StateNotice
            kind="error"
            message="Could not load employees."
            onRetry={() => void usersPickerQuery.refetch()}
          />
        ) : filteredEmployees.length === 0 ? (
          <StateNotice kind="empty" message="No matching employees found." />
        ) : (
          filteredEmployees.map((emp) => {
            const active = selectedEmployee?.id === emp.id;
            return (
              <Pressable
                key={emp.id}
                style={[styles.empOption, active ? styles.empOptionSelected : null]}
                onPress={() => {
                  setSelectedEmployee(emp);
                  setEmpModalOpen(false);
                  setPage(1);
                }}
              >
                <Avatar name={emp.fullName} size="sm" variant={active ? 'primary' : 'soft'} />
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={styles.empOptionName} numberOfLines={1}>
                    {emp.fullName}
                  </Text>
                  {emp.subtitle ? (
                    <Text style={styles.empOptionSub} numberOfLines={1}>
                      {emp.subtitle}
                    </Text>
                  ) : null}
                </View>
                {active ? <MaterialIcons name="check" size={18} color={colors.primary} /> : null}
              </Pressable>
            );
          })
        )}
      </ModalDialog>

      {/* Custom Date & Time Range Modal */}
      <ModalDialog
        visible={dateModalOpen}
        title="Custom Date & Time (EAT)"
        subtitle="Filter by a specific day, time window, or leave both blank for all dates."
        onClose={() => setDateModalOpen(false)}
        footer={
          <>
            <Button
              label="All Dates"
              variant="secondary"
              compact
              onPress={() => {
                setFromDateInput('');
                setToDateInput('');
                setFromTimeInput('00:00');
                setToTimeInput('23:59');
                setDatePreset('all');
                setCustomRange(null);
                setDateModalOpen(false);
                setPage(1);
              }}
            />
            <Button label="Apply Filter" icon="check" compact onPress={applyCustomDateRange} />
          </>
        }
      >
        <View style={styles.dateRow}>
          <View style={{ flex: 1.4 }}>
            <TextField
              label="From Date"
              icon="event"
              placeholder="YYYY-MM-DD"
              autoCapitalize="none"
              value={fromDateInput}
              onChangeText={(t) => {
                setFromDateInput(t);
                setDateError(null);
              }}
            />
          </View>
          <View style={{ flex: 1 }}>
            <TextField
              label="From Time"
              icon="schedule"
              placeholder="00:00"
              autoCapitalize="none"
              value={fromTimeInput}
              onChangeText={(t) => {
                setFromTimeInput(t);
                setDateError(null);
              }}
            />
          </View>
        </View>
        <View style={styles.dateRow}>
          <View style={{ flex: 1.4 }}>
            <TextField
              label="To Date"
              icon="event"
              placeholder="YYYY-MM-DD"
              autoCapitalize="none"
              value={toDateInput}
              onChangeText={(t) => {
                setToDateInput(t);
                setDateError(null);
              }}
            />
          </View>
          <View style={{ flex: 1 }}>
            <TextField
              label="To Time"
              icon="schedule"
              placeholder="23:59"
              autoCapitalize="none"
              value={toTimeInput}
              onChangeText={(t) => {
                setToTimeInput(t);
                setDateError(null);
              }}
            />
          </View>
        </View>
        <NoticeBanner
          variant="info"
          icon="info-outline"
          message="Times use 24-hour Addis Ababa time (EAT / UTC+3). Example: 08:00 to 17:00."
        />
        {dateError ? <NoticeBanner variant="error" icon="error-outline" message={dateError} /> : null}
      </ModalDialog>

      <ModalDialog
        visible={exportModalOpen}
        title="Export Filtered Reports"
        subtitle={`${query.data?.total ?? 0} records · ${exportScopeSummary}`}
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

const useStyles = createThemedStyles((colors) => ({
  root: { flex: 1, backgroundColor: colors.background },
  chipWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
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
  toolbarBtnSoftActive: {
    backgroundColor: colors.primaryContainer,
    borderColor: colors.primaryBorder,
  },
  toolbarBtnText: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.primary,
    flexShrink: 1,
  },
  toolbarBtnTextActive: {
    color: '#FFFFFF',
  },
  resetBtn: {
    paddingHorizontal: 8,
    paddingVertical: 6,
  },
  resetBtnText: {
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
    maxWidth: '100%',
  },
  activePillText: {
    fontSize: 11.5,
    fontWeight: '600',
    color: colors.primary,
    flexShrink: 1,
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
  changeLinkText: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.secondary,
  },
  activeFilterBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: colors.primaryContainer,
    borderWidth: 1,
    borderColor: colors.primaryBorder,
    borderRadius: radii.default,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  activeFilterText: {
    flex: 1,
    fontSize: 12,
    fontWeight: '600',
    color: colors.primary,
  },
  clearFilterText: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.error,
  },
  empOption: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderWidth: 1,
    borderColor: colors.outlineVariant,
    borderRadius: radii.default,
    backgroundColor: colors.surfaceLow,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  empOptionSelected: {
    borderColor: colors.primary,
    backgroundColor: colors.primaryContainer,
  },
  empOptionName: {
    fontSize: 14,
    fontWeight: '700',
    color: colors.onSurface,
  },
  empOptionSub: {
    fontSize: 12,
    color: colors.onSurfaceVariant,
  },
  dateRow: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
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
}));
