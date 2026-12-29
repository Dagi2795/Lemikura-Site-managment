import React, { useState } from 'react';
import { Pressable, RefreshControl, Text, View } from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { DEFAULT_SUB_CITY, PERMISSION_KEYS } from '@repo/shared-types';
import {
  createProjectSchema,
  formatAddisAbabaDateTime,
  formatEthiopianDate,
} from '@repo/validation';
import { ApiClientError } from '@repo/api-client';
import {
  Badge,
  Button,
  Card,
  Chip,
  CreatorStrip,
  IconBox,
  ModalDialog,
  NoticeBanner,
  PagerBar,
  ProgressBar,
  ResponsiveGrid,
  ResponsiveScrollBody,
  SafeTopHeader,
  SearchBar,
  SectionHeader,
  StateNotice,
  TextField,
} from '../components/ui';
import { apiClient } from '../lib/api';
import { hasAnyPermission, hasPermission, useAuthStore } from '../store/authStore';
import { useDebouncedValue, useManualRefresh, useResponsiveLayout } from '../theme/responsive';
import { colors, radii, spacing, createThemedStyles } from '../theme/tokens';

export function ProjectsScreen({
  navigation,
}: {
  navigation: { navigate: (route: string, params?: Record<string, unknown>) => void };
}) {
  const styles = useStyles();
  const user = useAuthStore((s) => s.user);
  const queryClient = useQueryClient();
  const canReadAllProjects = hasPermission(user, PERMISSION_KEYS.PROJECTS_READ_ALL);
  const canCreate = hasPermission(user, PERMISSION_KEYS.PROJECTS_CREATE);
  const canRestore = hasPermission(user, PERMISSION_KEYS.PROJECTS_RESTORE);
  const canSeeTrash = hasAnyPermission(user, [
    PERMISSION_KEYS.PROJECTS_DELETE,
    PERMISSION_KEYS.PROJECTS_RESTORE,
  ]);
  const { twoColWhenTablet, isCompact } = useResponsiveLayout();
  const tabletCardFlex = twoColWhenTablet > 1 ? { flex: 1 } : undefined;

  const [search, setSearch] = useState('');
  const debouncedSearch = useDebouncedValue(search, 300);
  const [statusFilter, setStatusFilter] = useState<'all' | 'in_progress' | 'completed' | 'pending'>('all');
  const [mineOnly, setMineOnly] = useState(false);
  const [deletedOnly, setDeletedOnly] = useState(false);
  const [page, setPage] = useState(1);
  const [createVisible, setCreateVisible] = useState(false);
  const [restoringId, setRestoringId] = useState<string | null>(null);
  const [trashMsg, setTrashMsg] = useState<string | null>(null);

  const [name, setName] = useState('');
  const [permitNumber, setPermitNumber] = useState('');
  const [siteAddress, setSiteAddress] = useState('');
  const [woreda, setWoreda] = useState('');
  const [totalStepsInput, setTotalStepsInput] = useState('');
  const [fieldErrors, setFieldErrors] = useState<Record<string, string | undefined>>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);

  const query = useQuery({
    queryKey: [
      'projects',
      'list',
      { search: debouncedSearch, statusFilter, mineOnly, deletedOnly, page },
    ],
    queryFn: () =>
      apiClient.projects.list({
        search: debouncedSearch.trim() || undefined,
        status: !deletedOnly && statusFilter !== 'all' ? statusFilter : undefined,
        mineOnly: !deletedOnly && canReadAllProjects && mineOnly ? true : undefined,
        deletedOnly: deletedOnly ? true : undefined,
        page,
        pageSize: 15,
      }),
  });

  async function handleRestoreFromList(id: string, code: string) {
    setRestoringId(id);
    setTrashMsg(null);
    try {
      await apiClient.projects.restore(id);
      setTrashMsg(`Restored ${code} back to Active Projects.`);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['projects'] }),
        queryClient.invalidateQueries({ queryKey: ['auditLogs'] }),
      ]);
    } catch (error) {
      setTrashMsg(error instanceof ApiClientError ? error.message : 'Restore failed.');
    } finally {
      setRestoringId(null);
    }
  }

  function resetForm() {
    setName('');
    setPermitNumber('');
    setSiteAddress('');
    setWoreda('');
    setTotalStepsInput('');
    setFieldErrors({});
    setSubmitError(null);
  }

  async function handleCreateProject() {
    setFieldErrors({});
    setSubmitError(null);

    const parsed = createProjectSchema.safeParse({
      name,
      permitNumber,
      siteAddress,
      subCity: DEFAULT_SUB_CITY,
      woreda,
      totalSteps: totalStepsInput,
    });

    if (!parsed.success) {
      const flat = parsed.error.flatten().fieldErrors;
      setFieldErrors({
        name: flat.name?.[0],
        permitNumber: flat.permitNumber?.[0],
        siteAddress: flat.siteAddress?.[0],
        woreda: flat.woreda?.[0],
        totalSteps: flat.totalSteps?.[0],
      });
      return;
    }

    setCreating(true);
    try {
      const created = await apiClient.projects.create(parsed.data);
      setCreateVisible(false);
      resetForm();
      await queryClient.invalidateQueries({ queryKey: ['projects'] });
      navigation.navigate('ProjectDetail', { projectId: created.id });
    } catch (error) {
      setSubmitError(
        error instanceof ApiClientError ? error.message : 'Failed to create project.',
      );
    } finally {
      setCreating(false);
    }
  }

  const parsedStepPreview = Number.parseInt(totalStepsInput, 10);
  const showStepPreview =
    Number.isFinite(parsedStepPreview) && parsedStepPreview >= 1 && parsedStepPreview <= 50;

  const items = query.data?.items ?? [];
  const totalPages = query.data?.totalPages ?? 1;

  const manualRefresh = useManualRefresh(() => query.refetch());

  return (
    <View style={styles.root}>
      <SafeTopHeader
        title={canReadAllProjects ? 'Projects' : 'My Projects'}
        subtitle={`${query.data?.total ?? 0} ${canReadAllProjects ? 'tracked projects' : 'my projects'} · ${DEFAULT_SUB_CITY}`}
        icon="account-tree"
        tone="primary"
        rightElement={
          canCreate ? (
            <Button
              label={isCompact ? 'New' : 'New Project'}
              icon="add"
              compact
              onPress={() => {
                resetForm();
                setCreateVisible(true);
              }}
            />
          ) : undefined
        }
      />

      <ResponsiveScrollBody
        refreshControl={
          <RefreshControl refreshing={manualRefresh.refreshing} onRefresh={manualRefresh.onRefresh} />
        }
      >
        <View style={{ gap: spacing.sm }}>
          <SearchBar
            value={search}
            onChangeText={(v) => {
              setSearch(v);
              setPage(1);
            }}
            placeholder="Search code (LK-PRJ-...), name, permit, creator, or woreda..."
          />

          {canSeeTrash ? (
            <View style={styles.chipWrap}>
              <Chip
                label="Active Projects"
                icon="domain"
                selected={!deletedOnly}
                onPress={() => {
                  setDeletedOnly(false);
                  setTrashMsg(null);
                  setPage(1);
                }}
              />
              <Chip
                label="Trash (Deleted)"
                icon="delete-outline"
                selected={deletedOnly}
                onPress={() => {
                  setDeletedOnly(true);
                  setTrashMsg(null);
                  setPage(1);
                }}
              />
            </View>
          ) : null}

          {!deletedOnly ? (
            <View style={styles.chipWrap}>
              {canReadAllProjects ? (
                <Chip
                  label="My Projects"
                  icon="person-outline"
                  selected={mineOnly}
                  onPress={() => {
                    setMineOnly((prev) => !prev);
                    setPage(1);
                  }}
                />
              ) : null}
              <Chip
                label="All Status"
                selected={statusFilter === 'all'}
                onPress={() => {
                  setStatusFilter('all');
                  setPage(1);
                }}
              />
              <Chip
                label="In Progress"
                icon="timelapse"
                selected={statusFilter === 'in_progress'}
                onPress={() => {
                  setStatusFilter('in_progress');
                  setPage(1);
                }}
              />
              <Chip
                label="Completed"
                icon="check-circle-outline"
                selected={statusFilter === 'completed'}
                onPress={() => {
                  setStatusFilter('completed');
                  setPage(1);
                }}
              />
              <Chip
                label="Not Started"
                icon="hourglass-empty"
                selected={statusFilter === 'pending'}
                onPress={() => {
                  setStatusFilter('pending');
                  setPage(1);
                }}
              />
            </View>
          ) : null}

          {trashMsg ? <NoticeBanner variant="info" icon="info-outline" message={trashMsg} /> : null}
        </View>

        {!query.isLoading && !query.isError ? (
          <SectionHeader
            title={deletedOnly ? 'Deleted Projects (Trash)' : 'Inspection Projects'}
            count={query.data?.total ?? 0}
          />
        ) : null}

        {query.isLoading ? (
          <StateNotice kind="loading" message={deletedOnly ? 'Loading Trash...' : 'Loading projects...'} />
        ) : query.isError ? (
          <StateNotice
            kind="error"
            message="Failed to load projects."
            onRetry={() => void query.refetch()}
          />
        ) : items.length === 0 ? (
          <StateNotice
            kind="empty"
            message={
              deletedOnly
                ? 'Trash is empty. Soft-deleted projects appear here for restoration.'
                : canCreate
                  ? 'No projects matched. Tap "New Project" to create one with step tracking.'
                  : 'No projects matched your filters.'
            }
          />
        ) : (
          <>
            <ResponsiveGrid columns={twoColWhenTablet}>
              {items.map((proj) => {
                const isComplete = proj.progressPercent >= 100;
                const inProgressPct =
                  proj.totalSteps > 0
                    ? Math.round((proj.inProgressSteps / proj.totalSteps) * 100)
                    : 0;
                return (
                  <Pressable
                    key={proj.id}
                    style={tabletCardFlex}
                    onPress={() => navigation.navigate('ProjectDetail', { projectId: proj.id })}
                  >
                    <Card
                      tone={deletedOnly ? 'default' : isComplete ? 'accent' : 'primary'}
                      style={[tabletCardFlex, { gap: 10 }]}
                    >
                      <View style={styles.rowBetween}>
                        <View style={styles.codePill}>
                          <Text style={styles.codePillText}>{proj.projectCode}</Text>
                        </View>
                        {deletedOnly ? (
                          <Badge label="Deleted" variant="error" />
                        ) : (
                          <Badge
                            label={`${proj.progressPercent}%`}
                            variant={isComplete ? 'success' : 'primary'}
                          />
                        )}
                      </View>

                      <View style={styles.titleRow}>
                        <IconBox
                          icon={deletedOnly ? 'domain-disabled' : isComplete ? 'task-alt' : 'domain'}
                          tone={deletedOnly ? 'warning' : isComplete ? 'accent' : 'primary'}
                          size="md"
                        />
                        <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                          <Text style={styles.cardTitle} numberOfLines={2}>
                            {proj.name}
                          </Text>
                          <Text style={styles.permitText} numberOfLines={1}>
                            {proj.permitNumber} · Woreda {proj.woreda}
                          </Text>
                        </View>
                        <MaterialIcons name="chevron-right" size={20} color={colors.outline} />
                      </View>

                      {deletedOnly ? (
                        <View style={styles.progressBox}>
                          <Text style={styles.locText}>
                            Deleted by {proj.deletedByName ?? 'Admin'} ·{' '}
                            {proj.deletedAt ? formatAddisAbabaDateTime(proj.deletedAt, 'am') : ''}
                          </Text>
                          {proj.deleteReason ? (
                            <Text style={[styles.locText, { color: colors.error }]}>
                              Reason: {proj.deleteReason}
                            </Text>
                          ) : null}
                          {canRestore ? (
                            <Button
                              label="Restore Project"
                              icon="restore-from-trash"
                              variant="accent"
                              compact
                              loading={restoringId === proj.id}
                              onPress={() => void handleRestoreFromList(proj.id, proj.projectCode)}
                            />
                          ) : null}
                        </View>
                      ) : (
                        <View style={styles.progressBox}>
                          <View style={styles.rowBetween}>
                            <Text style={styles.progressLabel}>
                              {proj.completedSteps} / {proj.totalSteps} steps visited
                            </Text>
                            {proj.inProgressSteps > 0 ? (
                              <Badge label={`${proj.inProgressSteps} active`} variant="accent" dot />
                            ) : (
                              <Text style={styles.progressPercentSub}>
                                {isComplete ? 'Done' : `${100 - proj.progressPercent}% left`}
                              </Text>
                            )}
                          </View>
                          <ProgressBar
                            percent={proj.progressPercent}
                            inProgressPercent={inProgressPct}
                            height={9}
                          />
                        </View>
                      )}

                      <View style={styles.locRow}>
                        <MaterialIcons name="place" size={14} color={colors.onSurfaceVariant} />
                        <Text style={styles.locText} numberOfLines={2}>
                          {proj.siteAddress}
                        </Text>
                      </View>

                      <CreatorStrip
                        compact
                        label="Created by"
                        name={proj.createdByName}
                        dateText={formatEthiopianDate(proj.createdAt, 'am')}
                      />
                    </Card>
                  </Pressable>
                );
              })}
            </ResponsiveGrid>

            {totalPages > 1 ? (
              <PagerBar
                page={page}
                totalPages={totalPages}
                onPrev={() => setPage((p) => Math.max(1, p - 1))}
                onNext={() => setPage((p) => p + 1)}
              />
            ) : null}
          </>
        )}
      </ResponsiveScrollBody>

      <ModalDialog
        visible={createVisible}
        title="Create Inspection Project"
        subtitle={`Sets up numbered steps automatically (${DEFAULT_SUB_CITY} Sub-City).`}
        onClose={() => setCreateVisible(false)}
        footer={
          <>
            <Button label="Cancel" variant="secondary" onPress={() => setCreateVisible(false)} />
            <Button
              label="Create Project"
              icon="check"
              loading={creating}
              onPress={handleCreateProject}
            />
          </>
        }
      >
        <TextField
          label="Project / Site Name"
          icon="business"
          required
          placeholder="e.g. Ayat Tower Block B"
          value={name}
          onChangeText={setName}
          error={fieldErrors.name}
        />
        <TextField
          label="Building Permit Number"
          icon="confirmation-number"
          required
          placeholder="e.g. AA-LK-2026-04182"
          value={permitNumber}
          onChangeText={setPermitNumber}
          error={fieldErrors.permitNumber}
        />
        <TextField
          label="Site Address"
          icon="place"
          required
          placeholder="e.g. Ayat Roundabout"
          value={siteAddress}
          onChangeText={setSiteAddress}
          error={fieldErrors.siteAddress}
        />
        <View style={[styles.twoCol, isCompact ? styles.twoColStacked : null]}>
          <View style={{ flex: 1, minWidth: 0, gap: 6 }}>
            <Text style={styles.label}>Sub-city</Text>
            <View style={styles.lockedBox}>
              <MaterialIcons name="lock-outline" size={15} color={colors.secondary} />
              <Text style={styles.lockedText}>{DEFAULT_SUB_CITY}</Text>
            </View>
          </View>
          <View style={{ flex: 1, minWidth: 0 }}>
            <TextField
              label="Woreda"
              icon="pin-drop"
              required
              placeholder="e.g. 03"
              value={woreda}
              onChangeText={setWoreda}
              error={fieldErrors.woreda}
            />
          </View>
        </View>
        <TextField
          label="Total Inspection Steps (Visits Needed)"
          icon="format-list-numbered"
          required
          keyboardType="number-pad"
          placeholder="e.g. 10"
          value={totalStepsInput}
          onChangeText={setTotalStepsInput}
          error={fieldErrors.totalSteps}
        />
        {showStepPreview ? (
          <NoticeBanner
            variant="info"
            icon="auto-awesome"
            message={`Automatically creates Step 1 through Step ${parsedStepPreview} (${parsedStepPreview} visits to reach 100%).`}
          />
        ) : null}
        {submitError ? (
          <NoticeBanner variant="error" icon="error-outline" message={submitError} />
        ) : null}
      </ModalDialog>
    </View>
  );
}

const useStyles = createThemedStyles((colors) => ({
  root: { flex: 1, backgroundColor: colors.background },
  chipWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  codePill: {
    backgroundColor: colors.primaryContainer,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: radii.full,
  },
  codePillText: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.primary,
    fontVariant: ['tabular-nums'],
  },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  cardTitle: { fontSize: 15.5, fontWeight: '700', lineHeight: 20, color: colors.onSurface },
  permitText: { fontSize: 12.5, fontWeight: '600', color: colors.secondary },
  progressBox: {
    backgroundColor: colors.surfaceLow,
    borderWidth: 1,
    borderColor: colors.outlineVariant,
    borderRadius: radii.default,
    padding: 10,
    gap: 8,
  },
  progressLabel: { fontSize: 12, fontWeight: '600', color: colors.onSurface },
  progressPercentSub: { fontSize: 11, fontWeight: '600', color: colors.onSurfaceVariant },
  locRow: { flexDirection: 'row', alignItems: 'center', gap: 4, flex: 1, minWidth: 0 },
  locText: { fontSize: 12, color: colors.onSurfaceVariant, flexShrink: 1 },
  twoCol: { flexDirection: 'row', gap: spacing.sm },
  twoColStacked: { flexDirection: 'column' },
  label: { fontSize: 13, fontWeight: '600', color: colors.onSurface },
  lockedBox: {
    minHeight: 46,
    borderRadius: radii.default,
    borderWidth: 1,
    borderColor: colors.primaryBorder,
    backgroundColor: colors.primaryContainer,
    paddingHorizontal: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  lockedText: { fontSize: 14, fontWeight: '700', color: colors.primary },
}));
