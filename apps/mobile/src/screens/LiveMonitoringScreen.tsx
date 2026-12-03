import React, { useState } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  DEFAULT_SUB_CITY,
  PERMISSION_KEYS,
  type SiteVisitReportDto,
  type VisitStatus,
} from '@repo/shared-types';
import {
  correctTimestampsSchema,
  formatAddisAbabaDateTime,
  formatAddisAbabaTime,
  formatDuration,
  mandatoryReasonSchema,
} from '@repo/validation';
import { ApiClientError } from '@repo/api-client';
import {
  Badge,
  Button,
  Card,
  Chip,
  ModalDialog,
  NoticeBanner,
  SafeTopHeader,
  StateNotice,
  TextField,
  VisitStatusBadge,
} from '../components/ui';
import { apiClient } from '../lib/api';
import { hasPermission, useAuthStore } from '../store/authStore';
import { colors, radii, spacing } from '../theme/tokens';

type InterventionKind = 'force-close' | 'cancel' | 'correct-time';
type MonitorTab = 'whereabouts' | 'in_progress' | 'all' | 'completed' | 'cancelled';

export function LiveMonitoringScreen({
  navigation,
}: {
  navigation: { navigate: (route: string, params?: Record<string, unknown>) => void };
}) {
  const user = useAuthStore((s) => s.user);
  const queryClient = useQueryClient();

  const [search, setSearch] = useState('');
  const [activeTab, setActiveTab] = useState<MonitorTab>('whereabouts');
  const [selectedVisit, setSelectedVisit] = useState<SiteVisitReportDto | null>(null);
  const [actionKind, setActionKind] = useState<InterventionKind>('force-close');
  const [reason, setReason] = useState('');
  const [startedAtInput, setStartedAtInput] = useState('');
  const [finishedAtInput, setFinishedAtInput] = useState('');
  const [modalError, setModalError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const canForceClose = hasPermission(user, PERMISSION_KEYS.VISITS_FORCE_CLOSE);
  const canCancelAny = hasPermission(user, PERMISSION_KEYS.VISITS_CANCEL_ANY);
  const canCorrectTime = hasPermission(user, PERMISSION_KEYS.VISITS_CORRECT_TIME);
  const canReadAll = hasPermission(user, PERMISSION_KEYS.VISITS_READ_ALL);

  const whereaboutsQuery = useQuery({
    queryKey: ['visits', 'whereabouts', 'monitor', search],
    queryFn: () =>
      apiClient.visits.whereabouts({
        search: search.trim() || undefined,
        page: 1,
        pageSize: 50,
      }),
    enabled: activeTab === 'whereabouts',
  });

  const visitsQuery = useQuery({
    queryKey: ['visits', 'monitoring', { search, activeTab, canReadAll }],
    queryFn: () => {
      const statusFilter: VisitStatus | undefined =
        activeTab === 'in_progress'
          ? 'in_progress'
          : activeTab === 'completed'
            ? 'completed'
            : activeTab === 'cancelled'
              ? 'cancelled'
              : undefined;

      if (activeTab === 'in_progress' || !canReadAll) {
        return apiClient.visits.active({
          search: search.trim() || undefined,
          page: 1,
          pageSize: 50,
        });
      }
      return apiClient.visits.listAll({
        search: search.trim() || undefined,
        status: statusFilter,
        page: 1,
        pageSize: 50,
      });
    },
    enabled: activeTab !== 'whereabouts',
  });

  function openAction(visit: SiteVisitReportDto, kind: InterventionKind) {
    setSelectedVisit(visit);
    setActionKind(kind);
    setReason('');
    setStartedAtInput(visit.startedAt);
    setFinishedAtInput(visit.finishedAt ?? '');
    setModalError(null);
  }

  async function handleConfirmIntervention() {
    if (!selectedVisit) return;
    setModalError(null);

    setSubmitting(true);
    try {
      if (actionKind === 'force-close') {
        const parsed = mandatoryReasonSchema.parse({ reason });
        await apiClient.visits.forceClose(selectedVisit.id, parsed.reason);
      } else if (actionKind === 'cancel') {
        const parsed = mandatoryReasonSchema.parse({ reason });
        await apiClient.visits.cancel(selectedVisit.id, parsed.reason);
      } else {
        const parsed = correctTimestampsSchema.parse({
          startedAt: startedAtInput.trim() || undefined,
          finishedAt: finishedAtInput.trim() ? finishedAtInput.trim() : null,
          reason,
        });
        await apiClient.visits.correctTimestamps(selectedVisit.id, parsed);
      }
      setSelectedVisit(null);
      await queryClient.invalidateQueries({ queryKey: ['visits'] });
      await queryClient.invalidateQueries({ queryKey: ['auditLogs'] });
    } catch (error) {
      if (error instanceof ApiClientError) {
        setModalError(error.message);
      } else if (error instanceof Error) {
        setModalError(error.message);
      } else {
        setModalError('Action failed.');
      }
    } finally {
      setSubmitting(false);
    }
  }

  const visitItems = visitsQuery.data?.items ?? [];
  const whereaboutsItems = whereaboutsQuery.data?.items ?? [];
  const totalLabel =
    activeTab === 'whereabouts'
      ? `${whereaboutsQuery.data?.total ?? 0} employees`
      : `${visitsQuery.data?.total ?? 0} matching`;

  return (
    <View style={styles.root}>
      <SafeTopHeader>
        <View style={{ flex: 1 }}>
          <Text style={styles.title}>Employee &amp; Site Monitoring</Text>
          <Text style={styles.subtitle}>
            {totalLabel} · {DEFAULT_SUB_CITY} · Eth. Time
          </Text>
        </View>
        <Badge label="Live" variant="accent" />
      </SafeTopHeader>

      <View style={styles.filters}>
        <TextField
          icon="search"
          placeholder="Search employee name, phone, site, woreda, or permit..."
          value={search}
          onChangeText={setSearch}
        />
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
          <Chip
            label="Employee Whereabouts"
            selected={activeTab === 'whereabouts'}
            onPress={() => setActiveTab('whereabouts')}
          />
          <Chip
            label="In Progress"
            selected={activeTab === 'in_progress'}
            onPress={() => setActiveTab('in_progress')}
          />
          {canReadAll ? (
            <>
              <Chip
                label="All Visits"
                selected={activeTab === 'all'}
                onPress={() => setActiveTab('all')}
              />
              <Chip
                label="Completed"
                selected={activeTab === 'completed'}
                onPress={() => setActiveTab('completed')}
              />
              <Chip
                label="Cancelled"
                selected={activeTab === 'cancelled'}
                onPress={() => setActiveTab('cancelled')}
              />
            </>
          ) : null}
        </ScrollView>
      </View>

      <ScrollView
        contentContainerStyle={styles.list}
        keyboardShouldPersistTaps="handled"
        refreshControl={
          <RefreshControl
            refreshing={
              activeTab === 'whereabouts'
                ? whereaboutsQuery.isRefetching
                : visitsQuery.isRefetching
            }
            onRefresh={() =>
              void (activeTab === 'whereabouts' ? whereaboutsQuery.refetch() : visitsQuery.refetch())
            }
          />
        }
      >
        {activeTab === 'whereabouts' ? (
          whereaboutsQuery.isLoading ? (
            <StateNotice kind="loading" message="Loading employee locations..." />
          ) : whereaboutsQuery.isError ? (
            <StateNotice
              kind="error"
              message="Failed to load employee whereabouts."
              onRetry={() => void whereaboutsQuery.refetch()}
            />
          ) : whereaboutsItems.length === 0 ? (
            <StateNotice kind="empty" message="No employees matched your search." />
          ) : (
            whereaboutsItems.map((emp) => {
              const visit = emp.activeVisit ?? emp.lastVisit;
              return (
                <Card key={emp.employeeId} accentBorder={emp.status === 'on_site'} style={{ gap: spacing.sm }}>
                  <Pressable
                    disabled={!visit}
                    onPress={() =>
                      visit ? navigation.navigate('VisitDetail', { visitId: visit.id }) : undefined
                    }
                  >
                    <View style={styles.rowBetween}>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.empHeading}>{emp.fullName}</Text>
                        <Text style={styles.contactSub}>
                          {[emp.phoneE164, emp.email].filter(Boolean).join(' · ')}
                        </Text>
                      </View>
                      <Badge
                        label={emp.status === 'on_site' ? 'On Site' : 'Off Site'}
                        variant={emp.status === 'on_site' ? 'accent' : 'neutral'}
                        dot={emp.status === 'on_site'}
                      />
                    </View>

                    {emp.activeVisit ? (
                      <View style={styles.metaGrid}>
                        <View style={styles.metaCol}>
                          <Text style={styles.metaKey}>Current Site</Text>
                          <Text style={styles.metaMono}>{emp.activeVisit.siteName}</Text>
                        </View>
                        <View style={styles.metaCol}>
                          <Text style={styles.metaKey}>Location</Text>
                          <Text style={styles.metaVal}>
                            {emp.activeVisit.subCity}, Woreda {emp.activeVisit.woreda}
                          </Text>
                        </View>
                        <View style={styles.metaCol}>
                          <Text style={styles.metaKey}>Permit</Text>
                          <Text style={styles.metaMono}>{emp.activeVisit.permitNumber}</Text>
                        </View>
                        <View style={styles.metaCol}>
                          <Text style={styles.metaKey}>Started / Elapsed</Text>
                          <Text style={[styles.metaMono, { color: colors.accent }]}>
                            {formatAddisAbabaTime(emp.activeVisit.startedAt)} (
                            {formatDuration(emp.activeVisit.startedAt)})
                          </Text>
                        </View>
                      </View>
                    ) : emp.lastVisit ? (
                      <View style={styles.metaGrid}>
                        <View style={styles.metaCol}>
                          <Text style={styles.metaKey}>Last Known Site</Text>
                          <Text style={styles.metaVal}>{emp.lastVisit.siteName}</Text>
                        </View>
                        <View style={styles.metaCol}>
                          <Text style={styles.metaKey}>Location</Text>
                          <Text style={styles.metaVal}>
                            {emp.lastVisit.subCity}, Woreda {emp.lastVisit.woreda}
                          </Text>
                        </View>
                        <View style={{ width: '100%' }}>
                          <Text style={styles.metaKey}>
                            Last status: {emp.lastVisit.status} ·{' '}
                            {formatAddisAbabaDateTime(
                              emp.lastVisit.finishedAt ?? emp.lastVisit.startedAt,
                            )}
                          </Text>
                        </View>
                      </View>
                    ) : (
                      <Text style={styles.noVisitText}>No site visits recorded yet.</Text>
                    )}
                  </Pressable>

                  {emp.activeVisit && (canForceClose || canCancelAny || canCorrectTime) ? (
                    <View style={styles.actionRow}>
                      {canForceClose ? (
                        <Button
                          label="Force-Close"
                          variant="warning"
                          style={styles.actionBtn}
                          onPress={() => openAction(emp.activeVisit!, 'force-close')}
                        />
                      ) : null}
                      {canCancelAny ? (
                        <Button
                          label="Cancel"
                          variant="destructive"
                          style={styles.actionBtn}
                          onPress={() => openAction(emp.activeVisit!, 'cancel')}
                        />
                      ) : null}
                      {canCorrectTime ? (
                        <Button
                          label="Edit Time"
                          variant="secondary"
                          style={styles.actionBtn}
                          onPress={() => openAction(emp.activeVisit!, 'correct-time')}
                        />
                      ) : null}
                    </View>
                  ) : null}
                </Card>
              );
            })
          )
        ) : visitsQuery.isLoading ? (
          <StateNotice kind="loading" message="Loading site visit monitoring board..." />
        ) : visitsQuery.isError ? (
          <StateNotice kind="error" message="Failed to load visits." onRetry={() => void visitsQuery.refetch()} />
        ) : visitItems.length === 0 ? (
          <StateNotice kind="empty" message="No site visits match the selected filter." />
        ) : (
          visitItems.map((visit) => (
            <Card key={visit.id} style={{ gap: spacing.sm }}>
              <Pressable onPress={() => navigation.navigate('VisitDetail', { visitId: visit.id })}>
                <View style={styles.rowBetween}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.empName}>{visit.employeeName}</Text>
                    <Text style={styles.siteTitle}>{visit.siteName}</Text>
                  </View>
                  <VisitStatusBadge status={visit.status} />
                </View>

                <View style={styles.metaGrid}>
                  <View style={styles.metaCol}>
                    <Text style={styles.metaKey}>Permit</Text>
                    <Text style={styles.metaMono}>{visit.permitNumber}</Text>
                  </View>
                  <View style={styles.metaCol}>
                    <Text style={styles.metaKey}>Location</Text>
                    <Text style={styles.metaVal}>
                      {visit.subCity}, Woreda {visit.woreda}
                    </Text>
                  </View>
                  <View style={styles.metaCol}>
                    <Text style={styles.metaKey}>Start (Eth. Time)</Text>
                    <Text style={styles.metaMono}>{formatAddisAbabaTime(visit.startedAt)}</Text>
                  </View>
                  <View style={styles.metaCol}>
                    <Text style={styles.metaKey}>Elapsed</Text>
                    <Text style={[styles.metaMono, { color: colors.accent }]}>
                      {formatDuration(visit.startedAt, visit.finishedAt)}
                    </Text>
                  </View>
                </View>
              </Pressable>

              {(visit.status === 'in_progress' && (canForceClose || canCancelAny)) || canCorrectTime ? (
                <View style={styles.actionRow}>
                  {visit.status === 'in_progress' && canForceClose ? (
                    <Button
                      label="Force-Close"
                      variant="warning"
                      style={styles.actionBtn}
                      onPress={() => openAction(visit, 'force-close')}
                    />
                  ) : null}
                  {visit.status === 'in_progress' && canCancelAny ? (
                    <Button
                      label="Cancel"
                      variant="destructive"
                      style={styles.actionBtn}
                      onPress={() => openAction(visit, 'cancel')}
                    />
                  ) : null}
                  {canCorrectTime ? (
                    <Button
                      label="Edit Time"
                      variant="secondary"
                      style={styles.actionBtn}
                      onPress={() => openAction(visit, 'correct-time')}
                    />
                  ) : null}
                </View>
              ) : null}
            </Card>
          ))
        )}
      </ScrollView>

      <ModalDialog
        visible={Boolean(selectedVisit)}
        title={
          actionKind === 'force-close'
            ? 'Force-Close Active Visit'
            : actionKind === 'cancel'
              ? 'Cancel Site Visit'
              : 'Correct Visit Timestamps'
        }
        subtitle={selectedVisit ? `${selectedVisit.employeeName} · ${selectedVisit.siteName}` : ''}
        onClose={() => setSelectedVisit(null)}
        footer={
          <>
            <Button label="Cancel" variant="secondary" onPress={() => setSelectedVisit(null)} />
            <Button label="Confirm & Log" loading={submitting} onPress={handleConfirmIntervention} />
          </>
        }
      >
        <NoticeBanner
          variant="warning"
          icon="policy"
          message="Recorded permanently in the system Audit Log. Original timestamps are preserved."
        />
        {actionKind === 'correct-time' ? (
          <>
            <TextField
              label="Started At (ISO-8601 UTC / Offset)"
              value={startedAtInput}
              onChangeText={setStartedAtInput}
              placeholder="2026-12-02T05:42:00.000Z"
            />
            <TextField
              label="Finished At (ISO-8601 UTC / Offset, blank if active)"
              value={finishedAtInput}
              onChangeText={setFinishedAtInput}
              placeholder="2026-12-02T07:10:00.000Z"
            />
          </>
        ) : null}
        <TextField
          label="Mandatory Reason"
          required
          multiline
          placeholder="Enter reason for intervention..."
          value={reason}
          onChangeText={setReason}
          error={modalError}
        />
      </ModalDialog>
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
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  title: { fontSize: 18, fontWeight: '700', color: colors.onSurface },
  subtitle: { fontSize: 12, color: colors.onSurfaceVariant },
  filters: { paddingHorizontal: spacing.md, paddingTop: spacing.md, gap: spacing.sm },
  chips: { gap: spacing.xs, paddingBottom: 4 },
  list: { padding: spacing.md, gap: spacing.sm },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 },
  empHeading: { fontSize: 15, fontWeight: '700', color: colors.onSurface },
  contactSub: { fontSize: 11, color: colors.onSurfaceVariant },
  noVisitText: { fontSize: 12, color: colors.onSurfaceVariant, marginTop: 4 },
  empName: { fontSize: 12, fontWeight: '700', color: colors.secondary },
  siteTitle: { fontSize: 15, fontWeight: '700', color: colors.onSurface },
  metaGrid: {
    marginTop: spacing.sm,
    flexDirection: 'row',
    flexWrap: 'wrap',
    backgroundColor: colors.surfaceLow,
    borderWidth: 1,
    borderColor: colors.outlineVariant,
    borderRadius: radii.default,
    padding: spacing.sm,
    gap: spacing.sm,
  },
  metaCol: { width: '46%' },
  metaKey: { fontSize: 11, color: colors.onSurfaceVariant },
  metaVal: { fontSize: 12, color: colors.onSurface },
  metaMono: { fontSize: 12, fontWeight: '600', color: colors.onSurface },
  actionRow: {
    flexDirection: 'row',
    gap: spacing.xs,
    paddingTop: spacing.xs,
    borderTopWidth: 1,
    borderTopColor: colors.outlineVariant,
  },
  actionBtn: { flex: 1, paddingHorizontal: 8 },
});
