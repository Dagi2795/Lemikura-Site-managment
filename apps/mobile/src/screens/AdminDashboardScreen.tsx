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
  ModalDialog,
  NoticeBanner,
  SafeTopHeader,
  SearchBar,
  StateNotice,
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
        pageSize: 5,
      }),
    enabled: canMonitor,
  });

  const auditQuery = useQuery({
    queryKey: ['auditLogs', 'recent'],
    queryFn: () => apiClient.auditLogs.list({ page: 1, pageSize: 3 }),
    enabled: canAudit,
  });

  async function runExport(mode: 'download' | 'share', format: 'pdf' | 'csv') {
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
  const greeting = getEthiopianGreeting().replace(/,$/, '');
  const todayEc = formatEthiopianDate(new Date());

  return (
    <View style={styles.root}>
      <SafeTopHeader>
        <View style={styles.headerLeft}>
          <View style={styles.avatar}>
            <Text style={styles.avatarText}>{getInitials(user?.fullName ?? 'AD')}</Text>
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.greeting} numberOfLines={1}>
              {greeting} · {todayEc}
            </Text>
            <Text style={styles.userName} numberOfLines={1}>
              {user?.fullName}
            </Text>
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
        <SearchBar
          value={search}
          onChangeText={setSearch}
          placeholder="Search employee, site, woreda, or permit..."
        />

        {canMonitor && trimmedSearch.length > 0 ? (
          <View style={{ gap: spacing.xs }}>
            <Text style={styles.sectionTitle}>
              Employee Locations ({whereaboutsQuery.data?.total ?? 0})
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
                    <Card accentBorder={emp.status === 'on_site'} style={{ gap: 6 }}>
                      <View style={styles.rowBetween}>
                        <View style={styles.rowGap}>
                          <View style={styles.smallAvatar}>
                            <Text style={styles.smallAvatarText}>{getInitials(emp.fullName)}</Text>
                          </View>
                          <Text style={styles.cardTitle}>{emp.fullName}</Text>
                        </View>
                        <Badge
                          label={emp.status === 'on_site' ? 'On Site' : 'Off Site'}
                          variant={emp.status === 'on_site' ? 'accent' : 'neutral'}
                          dot={emp.status === 'on_site'}
                        />
                      </View>
                      {emp.activeVisit ? (
                        <>
                          <Text style={styles.siteName}>{emp.activeVisit.siteName}</Text>
                          <Text style={styles.monoSub}>
                            {emp.activeVisit.subCity}, Woreda {emp.activeVisit.woreda} ·{' '}
                            {emp.activeVisit.permitNumber} · {formatAddisAbabaTime(emp.activeVisit.startedAt)}
                          </Text>
                        </>
                      ) : emp.lastVisit ? (
                        <>
                          <Text style={styles.siteName}>
                            Last: {emp.lastVisit.siteName} ({emp.lastVisit.status})
                          </Text>
                          <Text style={styles.monoSub}>
                            Woreda {emp.lastVisit.woreda} ·{' '}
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
              <Card style={styles.heroKpi}>
                <View style={styles.heroLeft}>
                  <View style={styles.heroIconBox}>
                    <MaterialIcons name="engineering" size={22} color={colors.accent} />
                  </View>
                  <View style={{ flex: 1, gap: 2 }}>
                    <Text style={styles.heroLabel}>Active Site Visits</Text>
                    <Text style={styles.heroSub}>{DEFAULT_SUB_CITY} Sub-City · Live board</Text>
                  </View>
                </View>
                <View style={styles.heroRight}>
                  <Text style={styles.heroNum}>{metrics.activeVisitsCount}</Text>
                  <MaterialIcons name="chevron-right" size={20} color={colors.onSurfaceVariant} />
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
                    <View style={[styles.kpiIconBox, { backgroundColor: colors.primaryContainer }]}>
                      <MaterialIcons name="group" size={18} color={colors.primary} />
                    </View>
                    {canReadUsers ? (
                      <MaterialIcons name="chevron-right" size={18} color={colors.outline} />
                    ) : null}
                  </View>
                  <Text style={styles.kpiNum}>{metrics.totalEmployeesCount}</Text>
                  <View style={{ gap: 1 }}>
                    <Text style={styles.kpiLabel}>Total Users</Text>
                    <Text style={styles.kpiSub}>{metrics.activeEmployeesCount} active</Text>
                  </View>
                </Card>
              </Pressable>

              <Pressable
                style={styles.kpiTile}
                onPress={() => navigation.navigate('ReportsTab')}
              >
                <Card style={styles.kpiCard}>
                  <View style={styles.rowBetween}>
                    <View style={[styles.kpiIconBox, { backgroundColor: colors.successContainer }]}>
                      <MaterialIcons name="check-circle" size={18} color={colors.success} />
                    </View>
                    <MaterialIcons name="chevron-right" size={18} color={colors.outline} />
                  </View>
                  <Text style={[styles.kpiNum, { color: colors.success }]}>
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
                  label="Export Report"
                  variant="secondary"
                  icon="download"
                  style={{ flex: 1 }}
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
            <View style={styles.rowBetween}>
              <Text style={styles.sectionTitle}>Active Site Visits</Text>
              <Pressable onPress={() => navigation.navigate('SiteVisitsTab')}>
                <Text style={styles.linkText}>View All</Text>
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
                  <Card style={{ gap: 6 }}>
                    <View style={styles.rowBetween}>
                      <View style={styles.rowGap}>
                        <View style={styles.smallAvatar}>
                          <Text style={styles.smallAvatarText}>{getInitials(visit.employeeName)}</Text>
                        </View>
                        <Text style={styles.cardTitle}>{visit.employeeName}</Text>
                      </View>
                      <VisitStatusBadge status="in_progress" />
                    </View>
                    <Text style={styles.siteName}>{visit.siteName}</Text>
                    <View style={styles.rowBetween}>
                      <Text style={styles.monoSub}>
                        Woreda {visit.woreda} · {visit.permitNumber}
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
                <Text style={styles.linkText}>All Logs</Text>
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
                        ? { borderTopWidth: 1, borderTopColor: colors.outlineVariant, paddingTop: 10 }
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

      <ModalDialog
        visible={exportModalOpen}
        title="Export Site Visits"
        subtitle={`${DEFAULT_SUB_CITY} Sub-City · Ethiopian Calendar & Time`}
        onClose={() => setExportModalOpen(false)}
      >
        <Button
          label="Download PDF (Table Report)"
          icon="download"
          loading={busyExport === 'download-pdf'}
          onPress={() => void runExport('download', 'pdf')}
        />
        <Button
          label="Download CSV (Spreadsheet)"
          variant="secondary"
          icon="table-view"
          loading={busyExport === 'download-csv'}
          onPress={() => void runExport('download', 'csv')}
        />
        <Button
          label="Share PDF"
          variant="secondary"
          icon="share"
          loading={busyExport === 'share-pdf'}
          onPress={() => void runExport('share', 'pdf')}
        />
        <Button
          label="Share CSV"
          variant="secondary"
          icon="share"
          loading={busyExport === 'share-csv'}
          onPress={() => void runExport('share', 'csv')}
        />
      </ModalDialog>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
  headerLeft: { flexDirection: 'row', alignItems: 'center', gap: 12, flex: 1 },
  avatar: {
    width: 42,
    height: 42,
    borderRadius: radii.full,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: { color: colors.onPrimary, fontWeight: '700', fontSize: 15 },
  greeting: { fontSize: 12, color: colors.onSurfaceVariant },
  userName: { fontSize: 17, fontWeight: '700', color: colors.onSurface },
  body: { padding: spacing.md, gap: spacing.md, paddingBottom: spacing.xl },
  heroKpi: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderColor: '#A7F3D0',
    borderWidth: 1,
    backgroundColor: '#FFFFFF',
  },
  heroLeft: { flexDirection: 'row', alignItems: 'center', gap: 12, flex: 1 },
  heroIconBox: {
    width: 44,
    height: 44,
    borderRadius: radii.default,
    backgroundColor: colors.accentContainer,
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroLabel: { fontSize: 14, fontWeight: '700', color: colors.onSurface },
  heroSub: { fontSize: 12, color: colors.onSurfaceVariant },
  heroRight: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  heroNum: { fontSize: 28, fontWeight: '700', color: colors.accent, fontVariant: ['tabular-nums'] },
  kpiRow: { flexDirection: 'row', gap: spacing.sm, alignItems: 'stretch' },
  kpiTile: { flex: 1 },
  kpiCard: { flex: 1, gap: 10, justifyContent: 'space-between' },
  kpiIconBox: {
    width: 34,
    height: 34,
    borderRadius: radii.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  kpiLabel: { fontSize: 12, fontWeight: '600', color: colors.onSurface },
  kpiNum: { fontSize: 26, fontWeight: '700', color: colors.onSurface, fontVariant: ['tabular-nums'] },
  kpiSub: { fontSize: 12, color: colors.onSurfaceVariant },
  sectionTitle: { fontSize: 15, fontWeight: '700', color: colors.onSurface },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  rowGap: { flexDirection: 'row', alignItems: 'center', gap: 8, flex: 1 },
  smallAvatar: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: colors.primaryContainer,
    alignItems: 'center',
    justifyContent: 'center',
  },
  smallAvatarText: { fontSize: 11, fontWeight: '700', color: colors.primary },
  linkText: { fontSize: 13, fontWeight: '600', color: colors.secondary },
  cardTitle: { fontSize: 15, fontWeight: '700', color: colors.onSurface },
  siteName: { fontSize: 14, color: colors.onSurface },
  monoSub: { fontSize: 12, color: colors.onSurfaceVariant, fontVariant: ['tabular-nums'] },
  auditRow: { gap: 2 },
  auditAction: { fontSize: 13, fontWeight: '600', color: colors.onSurface },
});
