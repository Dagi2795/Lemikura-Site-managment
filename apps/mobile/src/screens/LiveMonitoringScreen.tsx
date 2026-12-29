import React, { useState } from 'react';
import { Pressable, RefreshControl, Text, View } from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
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
  Avatar,
  Badge,
  Button,
  Card,
  Chip,
  ModalDialog,
  NoticeBanner,
  ResponsiveGrid,
  ResponsiveScrollBody,
  SafeTopHeader,
  SearchBar,
  StateNotice,
  TextField,
  VisitStatusBadge,
} from '../components/ui';
import { apiClient } from '../lib/api';
import { hasPermission, useAuthStore } from '../store/authStore';
import { useDebouncedValue, useManualRefresh, useResponsiveLayout } from '../theme/responsive';
import { colors, radii, spacing, createThemedStyles } from '../theme/tokens';

type InterventionKind = 'force-close' | 'cancel' | 'correct-time';
type MonitorTab = 'whereabouts' | 'in_progress' | 'stale' | 'all' | 'completed' | 'cancelled';

export function LiveMonitoringScreen({
  navigation,
}: {
  navigation: { navigate: (route: string, params?: Record<string, unknown>) => void };
}) {
  const styles = useStyles();
  const user = useAuthStore((s) => s.user);
  const queryClient = useQueryClient();
  const { isCompact, twoColWhenTablet } = useResponsiveLayout();
  const tabletCardFlex = twoColWhenTablet > 1 ? { flex: 1 } : undefined;

  const [search, setSearch] = useState('');
  const debouncedSearch = useDebouncedValue(search, 300);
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
    queryKey: ['visits', 'whereabouts', 'monitor', debouncedSearch],
    queryFn: () =>
      apiClient.visits.whereabouts({
        search: debouncedSearch.trim() || undefined,
        page: 1,
        pageSize: 50,
      }),
    enabled: activeTab === 'whereabouts',
  });

  const visitsQuery = useQuery({
    queryKey: ['visits', 'monitoring', { search: debouncedSearch, activeTab, canReadAll }],
    queryFn: () => {
      const statusFilter: VisitStatus | undefined =
        activeTab === 'in_progress' || activeTab === 'stale'
          ? 'in_progress'
          : activeTab === 'completed'
            ? 'completed'
            : activeTab === 'cancelled'
              ? 'cancelled'
              : undefined;

      if (activeTab === 'in_progress' || activeTab === 'stale' || !canReadAll) {
        return apiClient.visits.active({
          search: debouncedSearch.trim() || undefined,
          overHoursOnly: activeTab === 'stale' ? true : undefined,
          page: 1,
          pageSize: 50,
        });
      }
      return apiClient.visits.listAll({
        search: debouncedSearch.trim() || undefined,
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
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['visits'] }),
        queryClient.invalidateQueries({ queryKey: ['projects'] }),
        queryClient.invalidateQueries({ queryKey: ['auditLogs'] }),
      ]);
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
  const onSiteCount = whereaboutsItems.filter((e) => e.status === 'on_site').length;
  const offSiteCount = whereaboutsItems.filter((e) => e.status !== 'on_site').length;
  const totalLabel =
    activeTab === 'whereabouts'
      ? `${whereaboutsQuery.data?.total ?? 0} employees · ${DEFAULT_SUB_CITY}`
      : `${visitsQuery.data?.total ?? 0} matching · Eth. Time`;

  const manualRefresh = useManualRefresh(() =>
    activeTab === 'whereabouts' ? whereaboutsQuery.refetch() : visitsQuery.refetch(),
  );

  return (
    <View style={styles.root}>
      <SafeTopHeader
        title="Site Monitoring"
        subtitle={totalLabel}
        icon="engineering"
        tone="accent"
        rightElement={<Badge label="Live" variant="accent" dot />}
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
        <View style={{ gap: spacing.sm }}>
          <SearchBar
            value={search}
            onChangeText={setSearch}
            placeholder="Search ticket (LK-TKT-...), employee, phone, site, woreda, or permit..."
          />
          <View style={styles.chipWrap}>
            <Chip
              label="Whereabouts"
              icon="people-outline"
              selected={activeTab === 'whereabouts'}
              onPress={() => setActiveTab('whereabouts')}
            />
            <Chip
              label="In Progress"
              icon="timelapse"
              selected={activeTab === 'in_progress'}
              onPress={() => setActiveTab('in_progress')}
            />
            <Chip
              label="Stale > 4h"
              icon="warning-amber"
              selected={activeTab === 'stale'}
              onPress={() => setActiveTab('stale')}
            />
            {canReadAll ? (
              <>
                <Chip
                  label="All Visits"
                  icon="list-alt"
                  selected={activeTab === 'all'}
                  onPress={() => setActiveTab('all')}
                />
                <Chip
                  label="Completed"
                  icon="check-circle-outline"
                  selected={activeTab === 'completed'}
                  onPress={() => setActiveTab('completed')}
                />
                <Chip
                  label="Cancelled"
                  icon="cancel"
                  selected={activeTab === 'cancelled'}
                  onPress={() => setActiveTab('cancelled')}
                />
              </>
            ) : null}
          </View>
        </View>
        {activeTab === 'whereabouts' && !whereaboutsQuery.isLoading && whereaboutsItems.length > 0 ? (
          <View style={styles.summaryStrip}>
            <Card style={[styles.summaryTile, { borderColor: colors.accentBorder }]}>
              <Text style={[styles.summaryNum, { color: colors.accent }]}>{onSiteCount}</Text>
              <Text style={styles.summaryLabel}>On Site Now</Text>
            </Card>
            <Card style={styles.summaryTile}>
              <Text style={styles.summaryNum}>{offSiteCount}</Text>
              <Text style={styles.summaryLabel}>Off Site</Text>
            </Card>
          </View>
        ) : null}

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
            <ResponsiveGrid columns={twoColWhenTablet}>
              {whereaboutsItems.map((emp) => {
                const visit = emp.activeVisit ?? emp.lastVisit;
                const isOnSite = emp.status === 'on_site';
                return (
                  <Card key={emp.employeeId} accentBorder={isOnSite} style={[tabletCardFlex, { gap: spacing.sm }]}>
                    <Pressable
                      disabled={!visit}
                      onPress={() =>
                        visit ? navigation.navigate('VisitDetail', { visitId: visit.id }) : undefined
                      }
                      style={[tabletCardFlex, { gap: spacing.sm }]}
                    >
                      <View style={styles.rowBetween}>
                        <View style={styles.personRow}>
                          <Avatar name={emp.fullName} size="md" variant={isOnSite ? 'accent' : 'soft'} />
                          <View style={{ flex: 1, minWidth: 0 }}>
                            <Text style={styles.empHeading} numberOfLines={1}>
                              {emp.fullName}
                            </Text>
                            <Text style={styles.contactSub} numberOfLines={1}>
                              {[emp.phoneE164, emp.email].filter(Boolean).join(' · ') || 'No contact listed'}
                            </Text>
                          </View>
                        </View>
                        <Badge
                          label={isOnSite ? 'On Site' : 'Off Site'}
                          variant={isOnSite ? 'accent' : 'neutral'}
                          dot={isOnSite}
                        />
                      </View>

                      {emp.activeVisit ? (
                        <View style={[styles.siteStrip, styles.siteStripActive]}>
                          <View style={styles.rowBetween}>
                            <Text style={[styles.siteTitle, { flex: 1 }]} numberOfLines={1}>
                              {emp.activeVisit.siteName}
                            </Text>
                            <Text style={styles.elapsedPill}>
                              {formatDuration(emp.activeVisit.startedAt)}
                            </Text>
                          </View>
                          <View style={styles.metaInlineRow}>
                            <MaterialIcons name="location-on" size={14} color={colors.accent} />
                            <Text style={styles.metaInlineText} numberOfLines={1}>
                              {emp.activeVisit.ticketNumber} · {emp.activeVisit.subCity}, Woreda {emp.activeVisit.woreda} ·{' '}
                              {emp.activeVisit.permitNumber}
                            </Text>
                          </View>
                          <View style={styles.metaInlineRow}>
                            <MaterialIcons name="schedule" size={14} color={colors.onSurfaceVariant} />
                            <Text style={styles.metaInlineText}>
                              Started {formatAddisAbabaTime(emp.activeVisit.startedAt, 'am')}
                            </Text>
                          </View>
                        </View>
                      ) : emp.lastVisit ? (
                        <View style={styles.siteStrip}>
                          <View style={styles.rowBetween}>
                            <Text style={[styles.siteTitle, { flex: 1 }]} numberOfLines={1}>
                              Last: {emp.lastVisit.siteName}
                            </Text>
                            <VisitStatusBadge status={emp.lastVisit.status} />
                          </View>
                          <View style={styles.metaInlineRow}>
                            <MaterialIcons name="place" size={14} color={colors.onSurfaceVariant} />
                            <Text style={styles.metaInlineText} numberOfLines={1}>
                              Woreda {emp.lastVisit.woreda} ·{' '}
                              {formatAddisAbabaDateTime(
                                emp.lastVisit.finishedAt ?? emp.lastVisit.startedAt,
                                'am',
                              )}
                            </Text>
                          </View>
                        </View>
                      ) : (
                        <View style={styles.siteStrip}>
                          <Text style={styles.noVisitText}>No site visits recorded yet</Text>
                        </View>
                      )}
                    </Pressable>

                    {emp.activeVisit && (canForceClose || canCancelAny || canCorrectTime) ? (
                      <View style={styles.actionRow}>
                        {canForceClose ? (
                          <Button
                            label="Force-Close"
                            variant="warning"
                            icon="gavel"
                            compact
                            style={[styles.actionBtn, isCompact ? styles.actionBtnWrap : null]}
                            onPress={() => openAction(emp.activeVisit!, 'force-close')}
                          />
                        ) : null}
                        {canCancelAny ? (
                          <Button
                            label="Cancel"
                            variant="destructive"
                            icon="close"
                            compact
                            style={[styles.actionBtn, isCompact ? styles.actionBtnWrap : null]}
                            onPress={() => openAction(emp.activeVisit!, 'cancel')}
                          />
                        ) : null}
                        {canCorrectTime ? (
                          <Button
                            label="Edit Time"
                            variant="secondary"
                            icon="schedule"
                            compact
                            style={[styles.actionBtn, isCompact ? styles.actionBtnWrap : null]}
                            onPress={() => openAction(emp.activeVisit!, 'correct-time')}
                          />
                        ) : null}
                      </View>
                    ) : null}
                  </Card>
                );
              })}
            </ResponsiveGrid>
          )
        ) : visitsQuery.isLoading ? (
          <StateNotice kind="loading" message="Loading site visit monitoring board..." />
        ) : visitsQuery.isError ? (
          <StateNotice kind="error" message="Failed to load visits." onRetry={() => void visitsQuery.refetch()} />
        ) : visitItems.length === 0 ? (
          <StateNotice kind="empty" message="No site visits match the selected filter." />
        ) : (
          <ResponsiveGrid columns={twoColWhenTablet}>
            {visitItems.map((visit) => (
              <Card
                key={visit.id}
                accentBorder={visit.status === 'in_progress'}
                style={[tabletCardFlex, { gap: spacing.sm }]}
              >
                <Pressable
                  onPress={() => navigation.navigate('VisitDetail', { visitId: visit.id })}
                  style={[tabletCardFlex, { gap: spacing.sm }]}
                >
                  <View style={styles.rowBetween}>
                    <View style={styles.personRow}>
                      <Avatar
                        name={visit.employeeName}
                        size="sm"
                        variant={visit.status === 'in_progress' ? 'accent' : 'soft'}
                      />
                      <View style={{ flex: 1, minWidth: 0 }}>
                        <Text style={styles.empName} numberOfLines={1}>
                          {visit.employeeName}
                        </Text>
                        <Text style={styles.siteTitle} numberOfLines={2}>
                          {visit.siteName}
                        </Text>
                      </View>
                    </View>
                    <VisitStatusBadge status={visit.status} />
                  </View>

                  <View style={styles.siteStrip}>
                    <View style={styles.rowBetween}>
                      <View style={[styles.metaInlineRow, { flex: 1, minWidth: 0 }]}>
                        <MaterialIcons name="confirmation-number" size={14} color={colors.secondary} />
                        <Text style={styles.metaMono} numberOfLines={1}>
                          {visit.ticketNumber} · {visit.permitNumber}
                        </Text>
                      </View>
                      <Text style={[styles.metaMono, { color: colors.accent, flexShrink: 0 }]}>
                        {formatDuration(visit.startedAt, visit.finishedAt)}
                      </Text>
                    </View>
                    <View style={styles.rowBetween}>
                      <View style={[styles.metaInlineRow, { flex: 1, minWidth: 0 }]}>
                        <MaterialIcons name="place" size={14} color={colors.onSurfaceVariant} />
                        <Text style={styles.metaInlineText} numberOfLines={1}>
                          {visit.subCity}, Woreda {visit.woreda}
                        </Text>
                      </View>
                      <Text style={[styles.metaInlineText, { flexShrink: 0 }]}>
                        {formatAddisAbabaTime(visit.startedAt, 'am')}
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
                        icon="gavel"
                        compact
                        style={[styles.actionBtn, isCompact ? styles.actionBtnWrap : null]}
                        onPress={() => openAction(visit, 'force-close')}
                      />
                    ) : null}
                    {visit.status === 'in_progress' && canCancelAny ? (
                      <Button
                        label="Cancel"
                        variant="destructive"
                        icon="close"
                        compact
                        style={[styles.actionBtn, isCompact ? styles.actionBtnWrap : null]}
                        onPress={() => openAction(visit, 'cancel')}
                      />
                    ) : null}
                    {canCorrectTime ? (
                      <Button
                        label="Edit Time"
                        variant="secondary"
                        icon="schedule"
                        compact
                        style={[styles.actionBtn, isCompact ? styles.actionBtnWrap : null]}
                        onPress={() => openAction(visit, 'correct-time')}
                      />
                    ) : null}
                  </View>
                ) : null}
              </Card>
            ))}
          </ResponsiveGrid>
        )}
      </ResponsiveScrollBody>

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
              icon="schedule"
              value={startedAtInput}
              onChangeText={setStartedAtInput}
              placeholder="2026-12-02T05:42:00.000Z"
            />
            <TextField
              label="Finished At (ISO-8601 UTC / Offset, blank if active)"
              icon="schedule"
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

const useStyles = createThemedStyles((colors) => ({
  root: { flex: 1, backgroundColor: colors.background },
  chipWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
  summaryStrip: { flexDirection: 'row', gap: spacing.sm },
  summaryTile: { flex: 1, minWidth: 0, alignItems: 'center', paddingVertical: 12, gap: 2 },
  summaryNum: {
    fontSize: 22,
    fontWeight: '700',
    color: colors.onSurface,
    fontVariant: ['tabular-nums'],
  },
  summaryLabel: { fontSize: 12, fontWeight: '600', color: colors.onSurfaceVariant },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  personRow: { flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1, minWidth: 0 },
  empHeading: { fontSize: 15, fontWeight: '700', color: colors.onSurface },
  contactSub: { fontSize: 12, color: colors.onSurfaceVariant },
  empName: { fontSize: 12, fontWeight: '700', color: colors.secondary },
  siteTitle: { fontSize: 14, fontWeight: '700', color: colors.onSurface },
  siteStrip: {
    backgroundColor: colors.surfaceLow,
    borderWidth: 1,
    borderColor: colors.outlineVariant,
    borderRadius: radii.default,
    padding: 10,
    gap: 5,
  },
  siteStripActive: {
    backgroundColor: colors.accentContainer,
    borderColor: colors.accentBorder,
  },
  elapsedPill: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.accent,
    fontVariant: ['tabular-nums'],
  },
  metaInlineRow: { flexDirection: 'row', alignItems: 'center', gap: 5, flexShrink: 1, minWidth: 0 },
  metaInlineText: { fontSize: 12, color: colors.onSurfaceVariant, flexShrink: 1 },
  metaMono: { fontSize: 12, fontWeight: '600', color: colors.onSurface, fontVariant: ['tabular-nums'] },
  noVisitText: { fontSize: 12, color: colors.onSurfaceVariant },
  actionRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.xs,
    paddingTop: spacing.xs,
    borderTopWidth: 1,
    borderTopColor: colors.outlineVariant,
  },
  actionBtn: { flex: 1, minWidth: 94, paddingHorizontal: 8 },
  actionBtnWrap: { minWidth: '46%' },
}));
