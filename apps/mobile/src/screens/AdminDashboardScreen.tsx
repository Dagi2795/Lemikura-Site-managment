import React, { useState } from 'react';
import { Pressable, RefreshControl, Text, View } from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import { useQuery } from '@tanstack/react-query';
import { DEFAULT_SUB_CITY, PERMISSION_KEYS } from '@repo/shared-types';
import {
  formatAddisAbabaDateTime,
  formatAddisAbabaTime,
  formatEthiopianDate,
  getEthiopianGreeting,
} from '@repo/validation';
import {
  Avatar,
  Badge,
  Button,
  Card,
  IconBox,
  ModalDialog,
  NoticeBanner,
  ResponsiveGrid,
  ResponsiveScrollBody,
  SafeTopHeader,
  SearchBar,
  SectionHeader,
  StateNotice,
  VisitStatusBadge,
  WelcomeBanner,
} from '../components/ui';
import {
  apiClient,
  downloadAndShareVisitExport,
  downloadVisitExportToDevice,
} from '../lib/api';
import { hasPermission, useAuthStore } from '../store/authStore';
import { useManualRefresh, useResponsiveLayout } from '../theme/responsive';
import { colors, spacing, createThemedStyles } from '../theme/tokens';

export function AdminDashboardScreen({
  navigation,
}: {
  navigation: { navigate: (route: string, params?: Record<string, unknown>) => void };
}) {
  const styles = useStyles();
  const user = useAuthStore((s) => s.user);
  const { isCompact, isTablet, twoColWhenTablet, scaleSize } = useResponsiveLayout();
  const tabletCardFlex = twoColWhenTablet > 1 ? { flex: 1 } : undefined;
  const [search, setSearch] = useState('');
  const [exportModalOpen, setExportModalOpen] = useState(false);
  const [exportStatus, setExportStatus] = useState<{ kind: 'success' | 'error'; text: string } | null>(null);
  const [busyExport, setBusyExport] = useState<string | null>(null);

  const canMonitor = hasPermission(user, PERMISSION_KEYS.VISITS_MONITOR);
  const canReadUsers = hasPermission(user, PERMISSION_KEYS.USERS_READ);
  const canCreateUser = hasPermission(user, PERMISSION_KEYS.USERS_CREATE);
  const canExport = hasPermission(user, PERMISSION_KEYS.EXPORTS_CREATE);
  const canAudit = hasPermission(user, PERMISSION_KEYS.AUDIT_READ);

  const metricsQuery = useQuery({
    queryKey: ['visits', 'metrics'],
    queryFn: () => apiClient.visits.dashboardMetrics(),
    enabled: canMonitor,
  });

  const whereaboutsQuery = useQuery({
    queryKey: ['visits', 'whereabouts', 'dashboard', search],
    queryFn: () =>
      apiClient.visits.whereabouts({
        search: search.trim() || undefined,
        page: 1,
        pageSize: 10,
      }),
    enabled: canMonitor,
  });

  const activeQuery = useQuery({
    queryKey: ['visits', 'active', 'preview', search],
    queryFn: () =>
      apiClient.visits.active({
        search: search.trim() || undefined,
        page: 1,
        pageSize: 6,
      }),
    enabled: canMonitor,
  });

  const auditQuery = useQuery({
    queryKey: ['auditLogs', 'recent'],
    queryFn: () => apiClient.auditLogs.list({ page: 1, pageSize: 3 }),
    enabled: canAudit,
  });

  async function runExport(mode: 'download' | 'share', format: 'pdf' | 'csv' | 'xlsx') {
    setExportStatus(null);
    setBusyExport(`${mode}-${format}`);
    try {
      if (mode === 'download') {
        const saved = await downloadVisitExportToDevice(format, { subCity: DEFAULT_SUB_CITY });
        setExportModalOpen(false);
        setExportStatus({ kind: 'success', text: `Saved ${saved.fileName} to your device.` });
      } else {
        setExportModalOpen(false);
        await downloadAndShareVisitExport(format, { subCity: DEFAULT_SUB_CITY });
      }
    } catch (error) {
      setExportModalOpen(false);
      setExportStatus({
        kind: 'error',
        text: error instanceof Error ? error.message : 'Export failed.',
      });
    } finally {
      setBusyExport(null);
    }
  }

  const primaryRole = user?.roles[0]?.name ?? 'Administrator';
  const metrics = metricsQuery.data;
  const trimmedSearch = search.trim();
  const whereaboutsItems = whereaboutsQuery.data?.items ?? [];
  const greeting = getEthiopianGreeting(new Date(), 'en').replace(/,$/, '');
  const todayEc = formatEthiopianDate(new Date(), 'am');

  const totalUsersCard = metrics ? (
    <Pressable
      style={styles.kpiTile}
      disabled={!canReadUsers}
      onPress={() => {
        if (canReadUsers) {
          navigation.navigate('UsersList');
        }
      }}
    >
      <Card style={styles.kpiCard}>
        <View style={styles.rowBetween}>
          <IconBox icon="group" tone="primary" size="sm" />
          {canReadUsers ? <MaterialIcons name="chevron-right" size={18} color={colors.outline} /> : null}
        </View>
        <Text style={[styles.kpiNum, { fontSize: scaleSize(26) }]}>{metrics.totalEmployeesCount}</Text>
        <View style={{ gap: 1 }}>
          <Text style={styles.kpiLabel}>Total Users</Text>
          <Text style={styles.kpiSub}>{metrics.activeEmployeesCount} active</Text>
        </View>
      </Card>
    </Pressable>
  ) : null;

  const completedTodayCard = metrics ? (
    <Pressable style={styles.kpiTile} onPress={() => navigation.navigate('ReportsTab')}>
      <Card style={styles.kpiCard}>
        <View style={styles.rowBetween}>
          <IconBox icon="check-circle" tone="success" size="sm" />
          <MaterialIcons name="chevron-right" size={18} color={colors.outline} />
        </View>
        <Text style={[styles.kpiNum, { color: colors.success, fontSize: scaleSize(26) }]}>
          {metrics.completedTodayCount}
        </Text>
        <View style={{ gap: 1 }}>
          <Text style={styles.kpiLabel}>Completed Today</Text>
          <Text style={[styles.kpiSub, { color: colors.error }]}>
            {metrics.cancelledTodayCount} cancelled
          </Text>
        </View>
      </Card>
    </Pressable>
  ) : null;

  const activeVisitsKpiCard = metrics ? (
    <Pressable style={styles.kpiTile} onPress={() => navigation.navigate('SiteVisitsTab')}>
      <Card style={[styles.kpiCard, { borderColor: colors.accentBorder }]}>
        <View style={styles.rowBetween}>
          <IconBox icon="engineering" tone="accent" size="sm" />
          <MaterialIcons name="chevron-right" size={18} color={colors.outline} />
        </View>
        <Text style={[styles.kpiNum, { color: colors.accent, fontSize: scaleSize(26) }]}>
          {metrics.activeVisitsCount}
        </Text>
        <View style={{ gap: 1 }}>
          <Text style={styles.kpiLabel}>Active Site Visits</Text>
          <Text style={styles.kpiSub}>{DEFAULT_SUB_CITY} · Live board</Text>
        </View>
      </Card>
    </Pressable>
  ) : null;

  const manualRefresh = useManualRefresh(() =>
    Promise.all([
      metricsQuery.refetch(),
      activeQuery.refetch(),
      whereaboutsQuery.refetch(),
      auditQuery.refetch(),
    ]),
  );

  return (
    <View style={styles.root}>
      <SafeTopHeader
        title="Operations Hub"
        subtitle={`${DEFAULT_SUB_CITY} Sub-city`}
        icon="dashboard"
        tone="primary"
        rightElement={<Badge label={primaryRole} variant="primary" />}
      />

      <ResponsiveScrollBody
        keyboardShouldPersistTaps="handled"
        refreshControl={
          <RefreshControl
            refreshing={manualRefresh.refreshing}
            onRefresh={manualRefresh.onRefresh}
          />
        }
      >
        <WelcomeBanner
          greeting={greeting}
          fullName={user?.fullName ?? 'Administrator'}
          subtitle="Addis Ababa Construction Permit Authority · Site Tracking"
          dateLabel={todayEc}
          highlightText={metrics ? `${metrics.activeVisitsCount} on-site now` : primaryRole}
        />

        <SearchBar
          value={search}
          onChangeText={setSearch}
          placeholder="Search employee, site, woreda, or permit..."
        />

        {canMonitor && trimmedSearch.length > 0 ? (
          <View style={{ gap: spacing.sm }}>
            <SectionHeader
              title="Employee Locations"
              count={whereaboutsQuery.data?.total ?? 0}
            />
            {whereaboutsQuery.isLoading ? (
              <StateNotice kind="loading" message="Searching employees and locations..." />
            ) : whereaboutsItems.length === 0 ? (
              <StateNotice
                kind="empty"
                message={`No employees or sites matched "${trimmedSearch}".`}
              />
            ) : (
              <ResponsiveGrid columns={twoColWhenTablet}>
                {whereaboutsItems.map((emp) => {
                  const visit = emp.activeVisit ?? emp.lastVisit;
                  return (
                    <Pressable
                      key={emp.employeeId}
                      disabled={!visit}
                      style={tabletCardFlex}
                      onPress={() =>
                        visit ? navigation.navigate('VisitDetail', { visitId: visit.id }) : undefined
                      }
                    >
                      <Card accentBorder={emp.status === 'on_site'} style={[tabletCardFlex, { gap: 6 }]}>
                        <View style={styles.rowBetween}>
                          <View style={styles.rowGap}>
                            <Avatar name={emp.fullName} size="sm" variant={emp.status === 'on_site' ? 'accent' : 'soft'} />
                            <Text style={styles.cardTitle} numberOfLines={1}>{emp.fullName}</Text>
                          </View>
                          <Badge
                            label={emp.status === 'on_site' ? 'On Site' : 'Off Site'}
                            variant={emp.status === 'on_site' ? 'accent' : 'neutral'}
                            dot={emp.status === 'on_site'}
                          />
                        </View>
                        {emp.activeVisit ? (
                          <>
                            <Text style={styles.siteName} numberOfLines={1}>{emp.activeVisit.siteName}</Text>
                            <Text style={styles.monoSub}>
                              {emp.activeVisit.subCity}, Woreda {emp.activeVisit.woreda} ·{' '}
                              {emp.activeVisit.permitNumber} · {formatAddisAbabaTime(emp.activeVisit.startedAt, 'am')}
                            </Text>
                          </>
                        ) : emp.lastVisit ? (
                          <>
                            <Text style={styles.siteName} numberOfLines={1}>
                              Last: {emp.lastVisit.siteName} ({emp.lastVisit.status})
                            </Text>
                            <Text style={styles.monoSub}>
                              Woreda {emp.lastVisit.woreda} ·{' '}
                              {formatAddisAbabaDateTime(
                                emp.lastVisit.finishedAt ?? emp.lastVisit.startedAt,
                                'am',
                              )}
                            </Text>
                          </>
                        ) : (
                          <Text style={styles.monoSub}>No site visits recorded yet</Text>
                        )}
                      </Card>
                    </Pressable>
                  );
                })}
              </ResponsiveGrid>
            )}
          </View>
        ) : null}

        {metrics && metrics.openOverFourHoursCount > 0 ? (
          <Pressable onPress={() => navigation.navigate('SiteVisitsTab')}>
            <NoticeBanner
              variant="warning"
              icon="notifications-active"
              title={`${metrics.openOverFourHoursCount} visit(s) open > 4 hours`}
              message="Tap to review in Site Visits and confirm or force-close."
            />
          </Pressable>
        ) : null}

        {metricsQuery.isLoading ? (
          <StateNotice kind="loading" message="Loading console metrics..." />
        ) : metrics ? (
          isTablet ? (
            <ResponsiveGrid columns={3}>
              {activeVisitsKpiCard}
              {totalUsersCard}
              {completedTodayCard}
            </ResponsiveGrid>
          ) : (
            <View style={{ gap: spacing.sm }}>
              <Pressable onPress={() => navigation.navigate('SiteVisitsTab')}>
                <Card style={styles.heroKpi}>
                  <View style={styles.heroLeft}>
                    <IconBox icon="engineering" tone="accent" size="md" />
                    <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                      <Text style={styles.heroLabel} numberOfLines={1}>Active Site Visits</Text>
                      <Text style={styles.heroSub} numberOfLines={1}>{DEFAULT_SUB_CITY} Sub-City · Live board</Text>
                    </View>
                  </View>
                  <View style={styles.heroRight}>
                    <Text style={[styles.heroNum, { fontSize: scaleSize(28) }]}>
                      {metrics.activeVisitsCount}
                    </Text>
                    <MaterialIcons name="chevron-right" size={20} color={colors.onSurfaceVariant} />
                  </View>
                </Card>
              </Pressable>

              <View style={styles.kpiRow}>
                {totalUsersCard}
                {completedTodayCard}
              </View>
            </View>
          )
        ) : null}

        {(canCreateUser || canExport) ? (
          <View style={{ gap: spacing.xs }}>
            <SectionHeader title="Quick Actions" />
            <View style={[styles.quickRow, isCompact ? styles.quickRowCompact : null]}>
              {canCreateUser ? (
                <Button
                  label="Create User"
                  icon="person-add"
                  style={isCompact ? undefined : { flex: 1 }}
                  onPress={() => navigation.navigate('UserForm', { mode: 'create' })}
                />
              ) : null}
              {canExport ? (
                <Button
                  label="Export Report"
                  variant="secondary"
                  icon="download"
                  style={isCompact ? undefined : { flex: 1 }}
                  onPress={() => setExportModalOpen(true)}
                />
              ) : null}
            </View>
            {exportStatus ? (
              <NoticeBanner
                variant={exportStatus.kind === 'success' ? 'success' : 'error'}
                icon={exportStatus.kind === 'success' ? 'check-circle' : 'error-outline'}
                message={exportStatus.text}
              />
            ) : null}
          </View>
        ) : null}

        {canMonitor ? (
          <View style={{ gap: spacing.sm }}>
            <SectionHeader
              title="Active Site Visits"
              count={(activeQuery.data?.items ?? []).length}
              actionLabel="View All"
              onAction={() => navigation.navigate('SiteVisitsTab')}
            />
            {(activeQuery.data?.items ?? []).length === 0 ? (
              <StateNotice kind="empty" message="No active site visits right now." />
            ) : (
              <ResponsiveGrid columns={twoColWhenTablet}>
                {(activeQuery.data?.items ?? []).map((visit) => (
                  <Pressable
                    key={visit.id}
                    style={tabletCardFlex}
                    onPress={() => navigation.navigate('VisitDetail', { visitId: visit.id })}
                  >
                    <Card style={[tabletCardFlex, { gap: 6 }]}>
                      <View style={styles.rowBetween}>
                        <View style={styles.rowGap}>
                          <Avatar name={visit.employeeName} size="sm" variant="soft" />
                          <Text style={styles.cardTitle} numberOfLines={1}>{visit.employeeName}</Text>
                        </View>
                        <VisitStatusBadge status="in_progress" />
                      </View>
                      <Text style={styles.siteName} numberOfLines={1}>{visit.siteName}</Text>
                      <View style={styles.rowBetween}>
                        <Text style={[styles.monoSub, { flex: 1 }]} numberOfLines={1}>
                          Woreda {visit.woreda} · {visit.permitNumber}
                        </Text>
                        <Text style={styles.monoSub}>{formatAddisAbabaTime(visit.startedAt, 'am')}</Text>
                      </View>
                    </Card>
                  </Pressable>
                ))}
              </ResponsiveGrid>
            )}
          </View>
        ) : null}

        {canAudit && (auditQuery.data?.items ?? []).length > 0 ? (
          <View style={{ gap: spacing.sm }}>
            <SectionHeader
              title="Recent Activity"
              actionLabel="All Logs"
              onAction={() => navigation.navigate('AuditLogs')}
            />
            <Pressable onPress={() => navigation.navigate('AuditLogs')}>
              <Card style={{ gap: spacing.sm }}>
                {(auditQuery.data?.items ?? []).map((log, idx) => (
                  <View
                    key={log.id}
                    style={[
                      styles.auditRow,
                      idx > 0
                        ? { borderTopWidth: 1, borderTopColor: colors.outlineVariant, paddingTop: 10 }
                        : null,
                    ]}
                  >
                    <Text style={styles.auditAction}>
                      {log.actorName ?? 'System'} · {log.action}
                    </Text>
                    <Text style={styles.monoSub}>
                      {formatAddisAbabaDateTime(log.occurredAt, 'am')} · {log.outcome}
                    </Text>
                  </View>
                ))}
              </Card>
            </Pressable>
          </View>
        ) : null}
      </ResponsiveScrollBody>

      <ModalDialog
        visible={exportModalOpen}
        title="Export Site Visits"
        subtitle={`${DEFAULT_SUB_CITY} Sub-City · Ethiopian Calendar & Time`}
        onClose={() => setExportModalOpen(false)}
      >
        <Button
          label="Download PDF (Table Report)"
          icon="picture-as-pdf"
          loading={busyExport === 'download-pdf'}
          onPress={() => void runExport('download', 'pdf')}
        />
        <Button
          label="Download Excel (.xlsx)"
          variant="accent"
          icon="grid-on"
          loading={busyExport === 'download-xlsx'}
          onPress={() => void runExport('download', 'xlsx')}
        />
        <Button
          label="Share PDF"
          variant="secondary"
          icon="share"
          loading={busyExport === 'share-pdf'}
          onPress={() => void runExport('share', 'pdf')}
        />
        <Button
          label="Share Excel (.xlsx)"
          variant="secondary"
          icon="share"
          loading={busyExport === 'share-xlsx'}
          onPress={() => void runExport('share', 'xlsx')}
        />
        <Button
          label="Download CSV"
          variant="secondary"
          icon="table-view"
          loading={busyExport === 'download-csv'}
          onPress={() => void runExport('download', 'csv')}
        />
      </ModalDialog>
    </View>
  );
}

const useStyles = createThemedStyles((colors) => ({
  root: { flex: 1, backgroundColor: colors.background },
  heroKpi: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderColor: colors.accentBorder,
    borderWidth: 1,
    backgroundColor: colors.surfaceLowest,
    gap: 8,
  },
  heroLeft: { flexDirection: 'row', alignItems: 'center', gap: 12, flex: 1, minWidth: 0 },
  heroLabel: { fontSize: 14, fontWeight: '700', color: colors.onSurface },
  heroSub: { fontSize: 12, color: colors.onSurfaceVariant },
  heroRight: { flexDirection: 'row', alignItems: 'center', gap: 4, flexShrink: 0 },
  heroNum: { fontWeight: '700', color: colors.accent, fontVariant: ['tabular-nums'] },
  kpiRow: { flexDirection: 'row', gap: spacing.sm, alignItems: 'stretch' },
  quickRow: { flexDirection: 'row', gap: spacing.sm, alignItems: 'stretch' },
  quickRowCompact: { flexDirection: 'column' },
  kpiTile: { flex: 1, minWidth: 0 },
  kpiCard: { flex: 1, gap: 10, justifyContent: 'space-between' },
  kpiLabel: { fontSize: 12, fontWeight: '600', color: colors.onSurface },
  kpiNum: { fontWeight: '700', color: colors.onSurface, fontVariant: ['tabular-nums'] },
  kpiSub: { fontSize: 12, color: colors.onSurfaceVariant },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  rowGap: { flexDirection: 'row', alignItems: 'center', gap: 8, flex: 1, minWidth: 0 },
  cardTitle: { fontSize: 15, fontWeight: '700', color: colors.onSurface, flexShrink: 1 },
  siteName: { fontSize: 14, color: colors.onSurface },
  monoSub: { fontSize: 12, color: colors.onSurfaceVariant, fontVariant: ['tabular-nums'] },
  auditRow: { gap: 2 },
  auditAction: { fontSize: 13, fontWeight: '600', color: colors.onSurface },
}));
