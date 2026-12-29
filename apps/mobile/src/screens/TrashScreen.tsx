import React, { useState } from 'react';
import { RefreshControl, Text, View } from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { PERMISSION_KEYS } from '@repo/shared-types';
import { formatAddisAbabaDateTime } from '@repo/validation';
import { ApiClientError } from '@repo/api-client';
import {
  Avatar,
  Badge,
  Button,
  Card,
  Chip,
  IconBox,
  ModalDialog,
  NoticeBanner,
  PagerBar,
  ResponsiveGrid,
  ResponsiveScrollBody,
  SearchBar,
  StateNotice,
} from '../components/ui';
import { apiClient } from '../lib/api';
import { hasAnyPermission, hasPermission, useAuthStore } from '../store/authStore';
import { useDebouncedValue, useManualRefresh, useResponsiveLayout } from '../theme/responsive';
import { colors, radii, spacing, createThemedStyles } from '../theme/tokens';

type TrashTab = 'users' | 'projects' | 'steps' | 'visits';

type PermanentTarget =
  | { kind: 'user'; id: string; label: string }
  | { kind: 'project'; id: string; label: string }
  | { kind: 'step'; projectId: string; id: string; label: string }
  | { kind: 'visit'; id: string; label: string };

export function TrashScreen() {
  const styles = useStyles();
  const user = useAuthStore((s) => s.user);
  const queryClient = useQueryClient();
  const { twoColWhenTablet } = useResponsiveLayout();
  const tabletCardFlex = twoColWhenTablet > 1 ? { flex: 1 } : undefined;

  const canRestoreUsers = hasPermission(user, PERMISSION_KEYS.USERS_RESTORE);
  const canPermanentUsers = hasPermission(user, PERMISSION_KEYS.USERS_PERMANENT_DELETE);
  const canSeeUsersTrash = canRestoreUsers || canPermanentUsers;

  const canRestoreProjects = hasPermission(user, PERMISSION_KEYS.PROJECTS_RESTORE);
  const canPermanentProjects = hasPermission(user, PERMISSION_KEYS.PROJECTS_PERMANENT_DELETE);
  const canSeeProjectsTrash = hasAnyPermission(user, [
    PERMISSION_KEYS.PROJECTS_RESTORE,
    PERMISSION_KEYS.PROJECTS_PERMANENT_DELETE,
  ]);

  const canRestoreVisits = hasPermission(user, PERMISSION_KEYS.VISITS_RESTORE);
  const canPermanentVisits = hasPermission(user, PERMISSION_KEYS.VISITS_PERMANENT_DELETE);
  const canSeeVisitsTrash = canRestoreVisits || canPermanentVisits;

  const defaultTab: TrashTab = canSeeUsersTrash
    ? 'users'
    : canSeeProjectsTrash
      ? 'projects'
      : 'visits';
  const [activeTab, setActiveTab] = useState<TrashTab>(defaultTab);
  const [search, setSearch] = useState('');
  const debouncedSearch = useDebouncedValue(search, 300);
  const [page, setPage] = useState(1);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [confirmPermanent, setConfirmPermanent] = useState<PermanentTarget | null>(null);
  const [feedback, setFeedback] = useState<{ kind: 'success' | 'error'; text: string } | null>(null);

  const usersTrashQuery = useQuery({
    queryKey: ['users', 'trash', { search: debouncedSearch, page }],
    queryFn: () =>
      apiClient.users.list({
        search: debouncedSearch.trim() || undefined,
        deletedOnly: true,
        page,
        pageSize: 15,
      }),
    enabled: canSeeUsersTrash && activeTab === 'users',
  });

  const projectsTrashQuery = useQuery({
    queryKey: ['projects', 'trash', { search: debouncedSearch, page }],
    queryFn: () =>
      apiClient.projects.list({
        search: debouncedSearch.trim() || undefined,
        deletedOnly: true,
        page,
        pageSize: 15,
      }),
    enabled: canSeeProjectsTrash && activeTab === 'projects',
  });

  const stepsTrashQuery = useQuery({
    queryKey: ['projects', 'trash', 'steps', { search: debouncedSearch, page }],
    queryFn: () =>
      apiClient.projects.listDeletedSteps({
        search: debouncedSearch.trim() || undefined,
        page,
        pageSize: 15,
      }),
    enabled: canSeeProjectsTrash && activeTab === 'steps',
  });

  const visitsTrashQuery = useQuery({
    queryKey: ['visits', 'trash', { search: debouncedSearch, page }],
    queryFn: () =>
      apiClient.visits.listAll({
        search: debouncedSearch.trim() || undefined,
        deletedOnly: true,
        page,
        pageSize: 15,
      }),
    enabled: canSeeVisitsTrash && activeTab === 'visits',
  });

  async function handleRestoreUser(id: string, fullName: string) {
    setBusyId(id);
    setFeedback(null);
    try {
      await apiClient.users.restore(id);
      setFeedback({ kind: 'success', text: `Restored user ${fullName} to active accounts.` });
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['users'] }),
        queryClient.invalidateQueries({ queryKey: ['auditLogs'] }),
      ]);
    } catch (error) {
      setFeedback({
        kind: 'error',
        text: error instanceof ApiClientError ? error.message : 'Failed to restore user.',
      });
    } finally {
      setBusyId(null);
    }
  }

  async function handleRestoreProject(id: string, code: string) {
    setBusyId(id);
    setFeedback(null);
    try {
      await apiClient.projects.restore(id);
      setFeedback({ kind: 'success', text: `Restored project ${code}.` });
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['projects'] }),
        queryClient.invalidateQueries({ queryKey: ['auditLogs'] }),
      ]);
    } catch (error) {
      setFeedback({
        kind: 'error',
        text: error instanceof ApiClientError ? error.message : 'Failed to restore project.',
      });
    } finally {
      setBusyId(null);
    }
  }

  async function handleRestoreStep(projectId: string, stepId: string, title: string) {
    setBusyId(stepId);
    setFeedback(null);
    try {
      await apiClient.projects.restoreStep(projectId, stepId);
      setFeedback({ kind: 'success', text: `Restored step "${title}".` });
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['projects'] }),
        queryClient.invalidateQueries({ queryKey: ['auditLogs'] }),
      ]);
    } catch (error) {
      setFeedback({
        kind: 'error',
        text: error instanceof ApiClientError ? error.message : 'Failed to restore step.',
      });
    } finally {
      setBusyId(null);
    }
  }

  async function handleRestoreVisit(id: string, ticket: string) {
    setBusyId(id);
    setFeedback(null);
    try {
      await apiClient.visits.restore(id);
      setFeedback({ kind: 'success', text: `Restored site visit ${ticket}.` });
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['visits'] }),
        queryClient.invalidateQueries({ queryKey: ['projects'] }),
        queryClient.invalidateQueries({ queryKey: ['auditLogs'] }),
      ]);
    } catch (error) {
      setFeedback({
        kind: 'error',
        text: error instanceof ApiClientError ? error.message : 'Failed to restore visit.',
      });
    } finally {
      setBusyId(null);
    }
  }

  async function handlePermanentDelete() {
    if (!confirmPermanent) return;
    const target = confirmPermanent;
    setBusyId(target.id);
    setFeedback(null);
    try {
      if (target.kind === 'user') {
        await apiClient.users.permanentDelete(target.id);
        setFeedback({ kind: 'success', text: `Permanently deleted user ${target.label}.` });
        await Promise.all([
          queryClient.invalidateQueries({ queryKey: ['users'] }),
          queryClient.invalidateQueries({ queryKey: ['auditLogs'] }),
        ]);
      } else if (target.kind === 'project') {
        await apiClient.projects.permanentDelete(target.id);
        setFeedback({ kind: 'success', text: `Permanently deleted project ${target.label}.` });
        await Promise.all([
          queryClient.invalidateQueries({ queryKey: ['projects'] }),
          queryClient.invalidateQueries({ queryKey: ['auditLogs'] }),
        ]);
      } else if (target.kind === 'step') {
        await apiClient.projects.permanentDeleteStep(target.projectId, target.id);
        setFeedback({ kind: 'success', text: `Permanently deleted step "${target.label}".` });
        await Promise.all([
          queryClient.invalidateQueries({ queryKey: ['projects'] }),
          queryClient.invalidateQueries({ queryKey: ['auditLogs'] }),
        ]);
      } else {
        await apiClient.visits.permanentDelete(target.id);
        setFeedback({ kind: 'success', text: `Permanently deleted visit ${target.label}.` });
        await Promise.all([
          queryClient.invalidateQueries({ queryKey: ['visits'] }),
          queryClient.invalidateQueries({ queryKey: ['projects'] }),
          queryClient.invalidateQueries({ queryKey: ['auditLogs'] }),
        ]);
      }
      setConfirmPermanent(null);
    } catch (error) {
      setConfirmPermanent(null);
      setFeedback({
        kind: 'error',
        text: error instanceof ApiClientError ? error.message : 'Permanent delete failed.',
      });
    } finally {
      setBusyId(null);
    }
  }

  const activeQuery =
    activeTab === 'users'
      ? usersTrashQuery
      : activeTab === 'projects'
        ? projectsTrashQuery
        : activeTab === 'steps'
          ? stepsTrashQuery
          : visitsTrashQuery;

  const totalPages = activeQuery.data?.totalPages ?? 1;

  const manualRefresh = useManualRefresh(() => activeQuery.refetch());

  return (
    <View style={styles.root}>
      <ResponsiveScrollBody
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
            onChangeText={(v) => {
              setSearch(v);
              setPage(1);
            }}
            placeholder="Search employee, ticket, project code, permit, or site..."
          />

          <View style={styles.chipWrap}>
            {canSeeUsersTrash ? (
              <Chip
                label="Employees"
                icon="group"
                selected={activeTab === 'users'}
                onPress={() => {
                  setActiveTab('users');
                  setPage(1);
                }}
              />
            ) : null}
            {canSeeProjectsTrash ? (
              <>
                <Chip
                  label="Projects"
                  icon="domain"
                  selected={activeTab === 'projects'}
                  onPress={() => {
                    setActiveTab('projects');
                    setPage(1);
                  }}
                />
                <Chip
                  label="Project Steps"
                  icon="format-list-numbered"
                  selected={activeTab === 'steps'}
                  onPress={() => {
                    setActiveTab('steps');
                    setPage(1);
                  }}
                />
              </>
            ) : null}
            {canSeeVisitsTrash ? (
              <Chip
                label="Site Visits"
                icon="engineering"
                selected={activeTab === 'visits'}
                onPress={() => {
                  setActiveTab('visits');
                  setPage(1);
                }}
              />
            ) : null}
          </View>

          {feedback ? (
            <NoticeBanner
              variant={feedback.kind === 'success' ? 'success' : 'error'}
              icon={feedback.kind === 'success' ? 'check-circle' : 'error-outline'}
              message={feedback.text}
            />
          ) : null}
        </View>
        {activeQuery.isLoading ? (
          <StateNotice kind="loading" message="Loading Trash..." />
        ) : activeQuery.isError ? (
          <StateNotice
            kind="error"
            message="Failed to load deleted items."
            onRetry={() => void activeQuery.refetch()}
          />
        ) : activeTab === 'users' ? (
          (usersTrashQuery.data?.items.length ?? 0) === 0 ? (
            <StateNotice kind="empty" message="No soft-deleted employees in Trash." />
          ) : (
            <ResponsiveGrid columns={twoColWhenTablet}>
              {(usersTrashQuery.data?.items ?? []).map((u) => (
                <Card key={u.id} style={[tabletCardFlex, { gap: spacing.sm }]}>
                  <View style={styles.rowBetween}>
                    <View style={styles.leftRow}>
                      <Avatar name={u.fullName} size="md" variant="accent" />
                      <View style={{ flex: 1, minWidth: 0 }}>
                        <Text style={styles.title} numberOfLines={1}>
                          {u.fullName}
                        </Text>
                        <Text style={styles.sub} numberOfLines={1}>
                          {[u.email, u.phoneE164].filter(Boolean).join(' · ') || 'No contact'}
                        </Text>
                      </View>
                    </View>
                    <Badge label="Deleted" variant="error" />
                  </View>

                  <View style={styles.metaBox}>
                    <Text style={styles.metaText}>
                      Deleted by {u.deletedByName ?? 'Admin'} ·{' '}
                      {u.deletedAt ? formatAddisAbabaDateTime(u.deletedAt, 'am') : ''}
                    </Text>
                    {u.deleteReason ? (
                      <Text style={styles.reasonText}>Reason: {u.deleteReason}</Text>
                    ) : null}
                    <Text style={styles.metaText}>
                      Visits &amp; projects created by this employee remain preserved.
                    </Text>
                  </View>

                  <View style={styles.actionRow}>
                    {canRestoreUsers ? (
                      <Button
                        label="Restore"
                        icon="restore-from-trash"
                        variant="accent"
                        compact
                        style={{ flex: 1 }}
                        loading={busyId === u.id}
                        onPress={() => void handleRestoreUser(u.id, u.fullName)}
                      />
                    ) : null}
                    {canPermanentUsers ? (
                      <Button
                        label="Delete Forever"
                        icon="delete-forever"
                        variant="destructive"
                        compact
                        style={{ flex: 1 }}
                        loading={busyId === u.id}
                        onPress={() =>
                          setConfirmPermanent({ kind: 'user', id: u.id, label: u.fullName })
                        }
                      />
                    ) : null}
                  </View>
                </Card>
              ))}
            </ResponsiveGrid>
          )
        ) : activeTab === 'projects' ? (
          (projectsTrashQuery.data?.items.length ?? 0) === 0 ? (
            <StateNotice kind="empty" message="No soft-deleted projects in Trash." />
          ) : (
            <ResponsiveGrid columns={twoColWhenTablet}>
              {(projectsTrashQuery.data?.items ?? []).map((proj) => (
                <Card key={proj.id} style={[tabletCardFlex, { gap: spacing.sm }]}>
                  <View style={styles.rowBetween}>
                    <View style={styles.leftRow}>
                      <IconBox icon="domain-disabled" tone="warning" size="sm" />
                      <View style={{ flex: 1, minWidth: 0 }}>
                        <Text style={styles.title} numberOfLines={1}>
                          {proj.name}
                        </Text>
                        <Text style={styles.sub} numberOfLines={1}>
                          {proj.projectCode} · {proj.permitNumber}
                        </Text>
                      </View>
                    </View>
                    <Badge label="Deleted" variant="error" />
                  </View>

                  <View style={styles.metaBox}>
                    <Text style={styles.metaText}>
                      Deleted by {proj.deletedByName ?? 'Admin'} ·{' '}
                      {proj.deletedAt ? formatAddisAbabaDateTime(proj.deletedAt, 'am') : ''}
                    </Text>
                    {proj.deleteReason ? (
                      <Text style={styles.reasonText}>Reason: {proj.deleteReason}</Text>
                    ) : null}
                  </View>

                  <View style={styles.actionRow}>
                    {canRestoreProjects ? (
                      <Button
                        label="Restore"
                        icon="restore-from-trash"
                        variant="accent"
                        compact
                        style={{ flex: 1 }}
                        loading={busyId === proj.id}
                        onPress={() => void handleRestoreProject(proj.id, proj.projectCode)}
                      />
                    ) : null}
                    {canPermanentProjects ? (
                      <Button
                        label="Delete Forever"
                        icon="delete-forever"
                        variant="destructive"
                        compact
                        style={{ flex: 1 }}
                        loading={busyId === proj.id}
                        onPress={() =>
                          setConfirmPermanent({
                            kind: 'project',
                            id: proj.id,
                            label: proj.projectCode,
                          })
                        }
                      />
                    ) : null}
                  </View>
                </Card>
              ))}
            </ResponsiveGrid>
          )
        ) : activeTab === 'steps' ? (
          (stepsTrashQuery.data?.items.length ?? 0) === 0 ? (
            <StateNotice kind="empty" message="No soft-deleted steps in Trash." />
          ) : (
            <ResponsiveGrid columns={twoColWhenTablet}>
              {(stepsTrashQuery.data?.items ?? []).map((step) => (
                <Card key={step.id} style={[tabletCardFlex, { gap: spacing.sm }]}>
                  <View style={styles.rowBetween}>
                    <View style={styles.leftRow}>
                      <IconBox icon="layers-clear" tone="warning" size="sm" />
                      <View style={{ flex: 1, minWidth: 0 }}>
                        <Text style={styles.title} numberOfLines={1}>
                          Step {step.stepNumber}: {step.title}
                        </Text>
                        <Text style={styles.sub} numberOfLines={1}>
                          {step.projectCode ? `${step.projectCode} · ` : ''}
                          {step.projectName ?? 'Project'}
                        </Text>
                      </View>
                    </View>
                    <Badge label="Deleted" variant="error" />
                  </View>

                  <View style={styles.metaBox}>
                    <Text style={styles.metaText}>
                      Deleted by {step.deletedByName ?? 'Admin'} ·{' '}
                      {step.deletedAt ? formatAddisAbabaDateTime(step.deletedAt, 'am') : ''}
                    </Text>
                    {step.deleteReason ? (
                      <Text style={styles.reasonText}>Reason: {step.deleteReason}</Text>
                    ) : null}
                  </View>

                  <View style={styles.actionRow}>
                    {canRestoreProjects ? (
                      <Button
                        label="Restore"
                        icon="restore"
                        variant="accent"
                        compact
                        style={{ flex: 1 }}
                        loading={busyId === step.id}
                        onPress={() => void handleRestoreStep(step.projectId, step.id, step.title)}
                      />
                    ) : null}
                    {canPermanentProjects ? (
                      <Button
                        label="Delete Forever"
                        icon="delete-forever"
                        variant="destructive"
                        compact
                        style={{ flex: 1 }}
                        loading={busyId === step.id}
                        onPress={() =>
                          setConfirmPermanent({
                            kind: 'step',
                            projectId: step.projectId,
                            id: step.id,
                            label: step.title,
                          })
                        }
                      />
                    ) : null}
                  </View>
                </Card>
              ))}
            </ResponsiveGrid>
          )
        ) : (visitsTrashQuery.data?.items.length ?? 0) === 0 ? (
          <StateNotice kind="empty" message="No soft-deleted site visits in Trash." />
        ) : (
          <ResponsiveGrid columns={twoColWhenTablet}>
            {(visitsTrashQuery.data?.items ?? []).map((visit) => (
              <Card key={visit.id} style={[tabletCardFlex, { gap: spacing.sm }]}>
                <View style={styles.rowBetween}>
                  <View style={styles.leftRow}>
                    <IconBox icon="delete-sweep" tone="warning" size="sm" />
                    <View style={{ flex: 1, minWidth: 0 }}>
                      <Text style={styles.title} numberOfLines={1}>
                        {visit.siteName}
                      </Text>
                      <Text style={styles.sub} numberOfLines={1}>
                        {visit.ticketNumber} · {visit.employeeName}
                      </Text>
                    </View>
                  </View>
                  <Badge label="Deleted" variant="error" />
                </View>

                <View style={styles.metaBox}>
                  <View style={styles.inlineRow}>
                    <MaterialIcons name="confirmation-number" size={13} color={colors.secondary} />
                    <Text style={styles.metaText}>
                      Permit {visit.permitNumber} · Woreda {visit.woreda}
                    </Text>
                  </View>
                  <Text style={styles.metaText}>
                    Deleted by {visit.deletedByName ?? 'Admin'} ·{' '}
                    {visit.deletedAt ? formatAddisAbabaDateTime(visit.deletedAt, 'am') : ''}
                  </Text>
                  {visit.deleteReason ? (
                    <Text style={styles.reasonText}>Reason: {visit.deleteReason}</Text>
                  ) : null}
                </View>

                <View style={styles.actionRow}>
                  {canRestoreVisits ? (
                    <Button
                      label="Restore"
                      icon="restore-from-trash"
                      variant="accent"
                      compact
                      style={{ flex: 1 }}
                      loading={busyId === visit.id}
                      onPress={() => void handleRestoreVisit(visit.id, visit.ticketNumber)}
                    />
                  ) : null}
                  {canPermanentVisits ? (
                    <Button
                      label="Delete Forever"
                      icon="delete-forever"
                      variant="destructive"
                      compact
                      style={{ flex: 1 }}
                      loading={busyId === visit.id}
                      onPress={() =>
                        setConfirmPermanent({
                          kind: 'visit',
                          id: visit.id,
                          label: visit.ticketNumber,
                        })
                      }
                    />
                  ) : null}
                </View>
              </Card>
            ))}
          </ResponsiveGrid>
        )}

        {totalPages > 1 ? (
          <PagerBar
            page={page}
            totalPages={totalPages}
            onPrev={() => setPage((p) => Math.max(1, p - 1))}
            onNext={() => setPage((p) => p + 1)}
          />
        ) : null}
      </ResponsiveScrollBody>

      <ModalDialog
        visible={confirmPermanent !== null}
        title={`Permanently Delete ${confirmPermanent?.label ?? ''}?`}
        titleColor={colors.error}
        subtitle="This action permanently deletes the record from the database and cannot be undone."
        onClose={() => {
          if (!busyId) setConfirmPermanent(null);
        }}
        footer={
          <>
            <Button
              label="Cancel"
              variant="secondary"
              compact
              disabled={Boolean(busyId)}
              onPress={() => setConfirmPermanent(null)}
            />
            <Button
              label="Delete Forever"
              icon="delete-forever"
              variant="destructive"
              compact
              loading={Boolean(busyId)}
              onPress={() => void handlePermanentDelete()}
            />
          </>
        }
      >
        <NoticeBanner
          variant="error"
          icon="warning-amber"
          message="Are you sure? Once deleted forever, this item cannot be restored from Trash."
        />
      </ModalDialog>
    </View>
  );
}

const useStyles = createThemedStyles((colors) => ({
  root: { flex: 1, backgroundColor: colors.background },
  chipWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  leftRow: { flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1, minWidth: 0 },
  title: { fontSize: 15, fontWeight: '700', color: colors.onSurface },
  sub: { fontSize: 12, fontWeight: '600', color: colors.secondary },
  metaBox: {
    backgroundColor: colors.surfaceLow,
    borderWidth: 1,
    borderColor: colors.outlineVariant,
    borderRadius: radii.default,
    padding: 10,
    gap: 4,
  },
  inlineRow: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  metaText: { fontSize: 12, color: colors.onSurfaceVariant },
  reasonText: { fontSize: 12, fontWeight: '600', color: colors.error },
  actionRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
}));
