import React, { useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { PERMISSION_KEYS } from '@repo/shared-types';
import { formatAddisAbabaDateTime } from '@repo/validation';
import { ApiClientError } from '@repo/api-client';
import {
  Badge,
  Button,
  Card,
  Chip,
  IconBox,
  NoticeBanner,
  PagerBar,
  ResponsiveContainer,
  ResponsiveGrid,
  ResponsiveScrollBody,
  SearchBar,
  StateNotice,
} from '../components/ui';
import { apiClient } from '../lib/api';
import { hasPermission, useAuthStore } from '../store/authStore';
import { useDebouncedValue, useResponsiveLayout } from '../theme/responsive';
import { colors, radii, spacing } from '../theme/tokens';

type TrashTab = 'projects' | 'steps' | 'visits';

export function TrashScreen() {
  const user = useAuthStore((s) => s.user);
  const queryClient = useQueryClient();
  const { twoColWhenTablet, sectionGap } = useResponsiveLayout();

  const canRestoreProjects = hasPermission(user, PERMISSION_KEYS.PROJECTS_RESTORE);
  const canRestoreVisits = hasPermission(user, PERMISSION_KEYS.VISITS_RESTORE);

  const defaultTab: TrashTab = canRestoreProjects ? 'projects' : 'visits';
  const [activeTab, setActiveTab] = useState<TrashTab>(defaultTab);
  const [search, setSearch] = useState('');
  const debouncedSearch = useDebouncedValue(search, 300);
  const [page, setPage] = useState(1);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ kind: 'success' | 'error'; text: string } | null>(null);

  const projectsTrashQuery = useQuery({
    queryKey: ['projects', 'trash', { search: debouncedSearch, page }],
    queryFn: () =>
      apiClient.projects.list({
        search: debouncedSearch.trim() || undefined,
        deletedOnly: true,
        page,
        pageSize: 15,
      }),
    enabled: canRestoreProjects && activeTab === 'projects',
  });

  const stepsTrashQuery = useQuery({
    queryKey: ['projects', 'trash', 'steps', { search: debouncedSearch, page }],
    queryFn: () =>
      apiClient.projects.listDeletedSteps({
        search: debouncedSearch.trim() || undefined,
        page,
        pageSize: 15,
      }),
    enabled: canRestoreProjects && activeTab === 'steps',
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
    enabled: canRestoreVisits && activeTab === 'visits',
  });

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

  const activeQuery =
    activeTab === 'projects'
      ? projectsTrashQuery
      : activeTab === 'steps'
        ? stepsTrashQuery
        : visitsTrashQuery;

  const totalPages = activeQuery.data?.totalPages ?? 1;

  return (
    <View style={styles.root}>
      <ResponsiveContainer style={{ paddingTop: sectionGap, gap: spacing.sm }}>
        <SearchBar
          value={search}
          onChangeText={(v) => {
            setSearch(v);
            setPage(1);
          }}
          placeholder="Search ticket, project code, permit, or site..."
        />

        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
          {canRestoreProjects ? (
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
          {canRestoreVisits ? (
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
        </ScrollView>

        {feedback ? (
          <NoticeBanner
            variant={feedback.kind === 'success' ? 'success' : 'error'}
            icon={feedback.kind === 'success' ? 'check-circle' : 'error-outline'}
            message={feedback.text}
          />
        ) : null}
      </ResponsiveContainer>

      <ResponsiveScrollBody
        refreshControl={
          <RefreshControl
            refreshing={activeQuery.isRefetching}
            onRefresh={() => void activeQuery.refetch()}
          />
        }
      >
        {activeQuery.isLoading ? (
          <StateNotice kind="loading" message="Loading Trash..." />
        ) : activeQuery.isError ? (
          <StateNotice
            kind="error"
            message="Failed to load deleted items."
            onRetry={() => void activeQuery.refetch()}
          />
        ) : activeTab === 'projects' ? (
          (projectsTrashQuery.data?.items.length ?? 0) === 0 ? (
            <StateNotice kind="empty" message="No soft-deleted projects in Trash." />
          ) : (
            <ResponsiveGrid columns={twoColWhenTablet}>
              {(projectsTrashQuery.data?.items ?? []).map((proj) => (
                <Card key={proj.id} style={{ flex: 1, gap: spacing.sm }}>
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

                  <Button
                    label="Restore Project"
                    icon="restore-from-trash"
                    variant="accent"
                    compact
                    loading={busyId === proj.id}
                    onPress={() => void handleRestoreProject(proj.id, proj.projectCode)}
                  />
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
                <Card key={step.id} style={{ flex: 1, gap: spacing.sm }}>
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

                  <Button
                    label="Restore Step"
                    icon="restore"
                    variant="accent"
                    compact
                    loading={busyId === step.id}
                    onPress={() => void handleRestoreStep(step.projectId, step.id, step.title)}
                  />
                </Card>
              ))}
            </ResponsiveGrid>
          )
        ) : (visitsTrashQuery.data?.items.length ?? 0) === 0 ? (
          <StateNotice kind="empty" message="No soft-deleted site visits in Trash." />
        ) : (
          <ResponsiveGrid columns={twoColWhenTablet}>
            {(visitsTrashQuery.data?.items ?? []).map((visit) => (
              <Card key={visit.id} style={{ flex: 1, gap: spacing.sm }}>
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

                <Button
                  label="Restore Visit Report"
                  icon="restore-from-trash"
                  variant="accent"
                  compact
                  loading={busyId === visit.id}
                  onPress={() => void handleRestoreVisit(visit.id, visit.ticketNumber)}
                />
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
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
  chips: { gap: spacing.xs, paddingVertical: 2 },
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
});
