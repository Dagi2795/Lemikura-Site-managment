import React, { useState } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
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
  Badge,
  Button,
  Card,
  NoticeBanner,
  SafeTopHeader,
  StateNotice,
  TextField,
  VisitStatusBadge,
  getInitials,
} from '../components/ui';
import {
  apiClient,
  downloadAndShareVisitExport,
  downloadVisitExportToDevice,
} from '../lib/api';
import { hasPermission, useAuthStore } from '../store/authStore';
import { colors, radii, spacing } from '../theme/tokens';

export function AdminDashboardScreen({
  navigation,
}: {
  navigation: { navigate: (route: string, params?: Record<string, unknown>) => void };
}) {
  const user = useAuthStore((s) => s.user);
  const [search, setSearch] = useState('');
  const [exportStatus, setExportStatus] = useState<{ kind: 'success' | 'error'; text: string } | null>(null);
  const [exporting, setExporting] = useState<'download' | 'share' | null>(null);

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
        pageSize: 5,
      }),
    enabled: canMonitor,
  });

  const auditQuery = useQuery({
    queryKey: ['auditLogs', 'recent'],
    queryFn: () => apiClient.auditLogs.list({ page: 1, pageSize: 3 }),
    enabled: canAudit,
  });

  async function handleQuickDownloadPdf() {
    setExportStatus(null);
    setExporting('download');
    try {
      const saved = await downloadVisitExportToDevice('pdf', { subCity: DEFAULT_SUB_CITY });
      setExportStatus({ kind: 'success', text: `Saved ${saved.fileName} to your device.` });
    } catch (error) {
      setExportStatus({
        kind: 'error',
        text: error instanceof Error ? error.message : 'PDF download failed.',
      });
    } finally {
      setExporting(null);
    }
  }

  async function handleQuickSharePdf() {
    setExportStatus(null);
    setExporting('share');
    try {
      await downloadAndShareVisitExport('pdf', { subCity: DEFAULT_SUB_CITY });
    } catch (error) {
      setExportStatus({
        kind: 'error',
        text: error instanceof Error ? error.message : 'Share failed.',
      });
    } finally {
      setExporting(null);
    }
  }

  const primaryRole = user?.roles[0]?.name ?? 'Administrator';
  const metrics = metricsQuery.data;
  const trimmedSearch = search.trim();
  const whereaboutsItems = whereaboutsQuery.data?.items ?? [];
  const greeting = getEthiopianGreeting();
  const todayEc = formatEthiopianDate(new Date());

  return (
    <View style={styles.root}>
      <SafeTopHeader>
        <View style={styles.headerLeft}>
          <View style={styles.avatar}>
            <Text style={styles.avatarText}>{getInitials(user?.fullName ?? 'AD')}</Text>
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.greeting}>{greeting}</Text>
            <Text style={styles.userName} numberOfLines={1}>
              {user?.fullName}
            </Text>
            <Text style={styles.dateCaption}>{todayEc}</Text>
          </View>
        </View>
        <Badge label={primaryRole} variant="primary" />
      </SafeTopHeader>

      <ScrollView
        contentContainerStyle={styles.body}
        keyboardShouldPersistTaps="handled"
        refreshControl={
          <RefreshControl
            refreshing={
              metricsQuery.isRefetching ||
              activeQuery.isRefetching ||
              whereaboutsQuery.isRefetching
            }
            onRefresh={() => {
              void metricsQuery.refetch();
              void activeQuery.refetch();
              void whereaboutsQuery.refetch();
              void auditQuery.refetch();
            }}
          />
        }
      >
        <TextField
          icon="search"
          placeholder="Search employee, site, woreda, or permit..."
          value={search}
          onChangeText={setSearch}
        />

        {canMonitor && trimmedSearch.length > 0 ? (
          <View style={{ gap: spacing.xs }}>
            <Text style={styles.sectionTitle}>
              Employee Location Results ({whereaboutsQuery.data?.total ?? 0})
            </Text>
            {whereaboutsQuery.isLoading ? (
              <StateNotice kind="loading" message="Searching employees and locations..." />
            ) : whereaboutsItems.length === 0 ? (
              <StateNotice
                kind="empty"
                message={`No employees or sites matched "${trimmedSearch}".`}
              />
            ) : (
              whereaboutsItems.map((emp) => {
                const visit = emp.activeVisit ?? emp.lastVisit;
                return (
                  <Pressable
                    key={emp.employeeId}
                    disabled={!visit}
                    onPress={() =>
                      visit ? navigation.navigate('VisitDetail', { visitId: visit.id }) : undefined
                    }
                  >
                    <Card accentBorder={emp.status === 'on_site'} style={{ gap: 4 }}>
                      <View style={styles.rowBetween}>
                        <Text style={styles.cardTitle}>{emp.fullName}</Text>
                        <Badge
                          label={emp.status === 'on_site' ? 'On Site' : 'Off Site'}
                          variant={emp.status === 'on_site' ? 'accent' : 'neutral'}
                          dot={emp.status === 'on_site'}
                        />
                      </View>
                      {emp.activeVisit ? (
                        <>
                          <Text style={styles.siteName}>
                            Currently at: {emp.activeVisit.siteName}
                          </Text>
                          <Text style={styles.monoSub}>
                            {emp.activeVisit.subCity}, Woreda {emp.activeVisit.woreda} ·{' '}
                            {emp.activeVisit.permitNumber} · Started{' '}
                            {formatAddisAbabaTime(emp.activeVisit.startedAt)}
                          </Text>
                        </>
                      ) : emp.lastVisit ? (
                        <>
                          <Text style={styles.siteName}>
                            Last site: {emp.lastVisit.siteName} ({emp.lastVisit.status})
                          </Text>
                          <Text style={styles.monoSub}>
                            {emp.lastVisit.subCity}, Woreda {emp.lastVisit.woreda} ·{' '}
                            {formatAddisAbabaDateTime(
                              emp.lastVisit.finishedAt ?? emp.lastVisit.startedAt,
                            )}
                          </Text>
                        </>
                      ) : (
                        <Text style={styles.monoSub}>No site visits recorded yet</Text>
                      )}
                    </Card>
                  </Pressable>
                );
              })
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
          <View style={{ gap: spacing.sm }}>
            <Pressable onPress={() => navigation.navigate('SiteVisitsTab')}>
              <Card accentBorder style={styles.heroKpi}>
                <View style={{ flex: 1, gap: 2 }}>
                  <Text style={styles.heroLabel}>Currently Active Site Visits</Text>
                  <Text style={styles.heroSub}>{DEFAULT_SUB_CITY} Sub-City · Tap to monitor</Text>
                </View>
                <View style={styles.heroRight}>
                  <Text style={styles.heroNum}>{metrics.activeVisitsCount}</Text>
                  <MaterialIcons name="chevron-right" size={20} color={colors.accent} />
                </View>
              </Card>
            </Pressable>

            <View style={styles.kpiRow}>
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
                    <Text style={styles.kpiLabel}>Total Users</Text>
                    {canReadUsers ? (
                      <MaterialIcons name="chevron-right" size={16} color={colors.secondary} />
                    ) : null}
                  </View>
                  <Text style={styles.kpiNum}>{metrics.totalEmployeesCount}</Text>
                  <Text style={styles.kpiSub}>
                    {metrics.activeEmployeesCount} active{canReadUsers ? ' · View all' : ''}
                  </Text>
                </Card>
              </Pressable>

              <Pressable
                style={styles.kpiTile}
                onPress={() => navigation.navigate('ReportsTab')}
              >
                <Card style={styles.kpiCard}>
                  <View style={styles.rowBetween}>
                    <Text style={styles.kpiLabel}>Completed Today</Text>
                    <MaterialIcons name="chevron-right" size={16} color={colors.secondary} />
                  </View>
                  <Text style={[styles.kpiNum, { color: colors.success }]}>
                    {metrics.completedTodayCount}
                  </Text>
                  <Text style={[styles.kpiSub, { color: colors.error }]}>
                    {metrics.cancelledTodayCount} cancelled · Reports
                  </Text>
                </Card>
              </Pressable>
            </View>
          </View>
        ) : null}

        {(canCreateUser || canExport) ? (
          <View style={{ gap: spacing.xs }}>
            <Text style={styles.sectionTitle}>Quick Actions</Text>
            <View style={styles.kpiRow}>
              {canCreateUser ? (
                <Button
                  label="Create User"
                  icon="person-add"
                  style={{ flex: 1 }}
                  onPress={() => navigation.navigate('UserForm', { mode: 'create' })}
                />
              ) : null}
              {canExport ? (
                <Button
                  label="Download PDF"
                  variant="secondary"
                  icon="download"
                  loading={exporting === 'download'}
                  style={{ flex: 1 }}
                  onPress={() => void handleQuickDownloadPdf()}
                />
              ) : null}
            </View>
            {canExport ? (
              <Button
                label="Share PDF Report"
                variant="secondary"
                icon="share"
                loading={exporting === 'share'}
                onPress={() => void handleQuickSharePdf()}
              />
            ) : null}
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
            <View style={styles.rowBetween}>
              <Text style={styles.sectionTitle}>Active Site Visits</Text>
              <Pressable onPress={() => navigation.navigate('SiteVisitsTab')}>
                <Text style={styles.linkText}>Whereabouts &amp; Monitor</Text>
              </Pressable>
            </View>
            {(activeQuery.data?.items ?? []).length === 0 ? (
              <StateNotice kind="empty" message="No active site visits right now." />
            ) : (
              (activeQuery.data?.items ?? []).map((visit) => (
                <Pressable
                  key={visit.id}
                  onPress={() => navigation.navigate('VisitDetail', { visitId: visit.id })}
                >
                  <Card style={{ gap: 4 }}>
                    <View style={styles.rowBetween}>
                      <Text style={styles.cardTitle}>{visit.employeeName}</Text>
                      <VisitStatusBadge status="in_progress" />
                    </View>
                    <Text style={styles.siteName}>{visit.siteName}</Text>
                    <View style={styles.rowBetween}>
                      <Text style={styles.monoSub}>
                        {visit.subCity}, Woreda {visit.woreda} · {visit.permitNumber}
                      </Text>
                      <Text style={styles.monoSub}>{formatAddisAbabaTime(visit.startedAt)}</Text>
                    </View>
                  </Card>
                </Pressable>
              ))
            )}
          </View>
        ) : null}

        {canAudit && (auditQuery.data?.items ?? []).length > 0 ? (
          <View style={{ gap: spacing.sm }}>
            <View style={styles.rowBetween}>
              <Text style={styles.sectionTitle}>Recent Activity</Text>
              <Pressable onPress={() => navigation.navigate('AuditLogs')}>
                <Text style={styles.linkText}>View Logs</Text>
              </Pressable>
            </View>
            <Pressable onPress={() => navigation.navigate('AuditLogs')}>
              <Card style={{ gap: spacing.sm }}>
                {(auditQuery.data?.items ?? []).map((log, idx) => (
                  <View
                    key={log.id}
                    style={[
                      styles.auditRow,
                      idx > 0
                        ? { borderTopWidth: 1, borderTopColor: colors.outlineVariant, paddingTop: 8 }
                        : null,
                    ]}
                  >
                    <Text style={styles.auditAction}>
                      {log.actorName ?? 'System'} · {log.action}
                    </Text>
                    <Text style={styles.monoSub}>
                      {formatAddisAbabaDateTime(log.occurredAt)} · {log.outcome}
                    </Text>
                  </View>
                ))}
              </Card>
            </Pressable>
          </View>
        ) : null}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
  headerLeft: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, flex: 1 },
  avatar: {
    width: 40,
    height: 40,
    borderRadius: radii.full,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: { color: colors.onPrimary, fontWeight: '700', fontSize: 14 },
  greeting: { fontSize: 12, color: colors.onSurfaceVariant },
  userName: { fontSize: 16, fontWeight: '700', color: colors.onSurface },
  dateCaption: { fontSize: 11, color: colors.secondary, fontWeight: '600' },
  body: { padding: spacing.md, gap: spacing.md, paddingBottom: spacing.xl },
  heroKpi: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  heroLabel: { fontSize: 13, fontWeight: '700', color: colors.accent },
  heroSub: { fontSize: 12, color: colors.onSurfaceVariant },
  heroRight: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  heroNum: { fontSize: 28, fontWeight: '700', color: colors.accent, fontVariant: ['tabular-nums'] },
  kpiRow: { flexDirection: 'row', gap: spacing.sm, alignItems: 'stretch' },
  kpiTile: { flex: 1 },
  kpiCard: { flex: 1, gap: 4, justifyContent: 'space-between' },
  kpiLabel: { fontSize: 11, fontWeight: '600', color: colors.onSurfaceVariant },
  kpiNum: { fontSize: 24, fontWeight: '700', color: colors.onSurface, fontVariant: ['tabular-nums'] },
  kpiSub: { fontSize: 12, color: colors.onSurfaceVariant },
  sectionTitle: { fontSize: 16, fontWeight: '700', color: colors.onSurface },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  linkText: { fontSize: 12, fontWeight: '600', color: colors.secondary },
  cardTitle: { fontSize: 15, fontWeight: '700', color: colors.onSurface },
  siteName: { fontSize: 14, color: colors.onSurface },
  monoSub: { fontSize: 11, color: colors.onSurfaceVariant, fontVariant: ['tabular-nums'] },
  auditRow: { gap: 2 },
  auditAction: { fontSize: 13, fontWeight: '600', color: colors.onSurface },
});
