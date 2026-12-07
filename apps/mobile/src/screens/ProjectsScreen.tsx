import React, { useState } from 'react';
import { Pressable, RefreshControl, StyleSheet, Text, View } from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { DEFAULT_SUB_CITY, PERMISSION_KEYS } from '@repo/shared-types';
import { createProjectSchema, formatEthiopianDate } from '@repo/validation';
import { ApiClientError } from '@repo/api-client';
import {
  Badge,
  Button,
  Card,
  CreatorStrip,
  IconBox,
  ModalDialog,
  NoticeBanner,
  PagerBar,
  ProgressBar,
  ResponsiveContainer,
  ResponsiveGrid,
  ResponsiveScrollBody,
  SafeTopHeader,
  SearchBar,
  SectionHeader,
  StateNotice,
  TextField,
} from '../components/ui';
import { apiClient } from '../lib/api';
import { hasPermission, useAuthStore } from '../store/authStore';
import { useResponsiveLayout } from '../theme/responsive';
import { colors, radii, spacing } from '../theme/tokens';

export function ProjectsScreen({
  navigation,
}: {
  navigation: { navigate: (route: string, params?: Record<string, unknown>) => void };
}) {
  const user = useAuthStore((s) => s.user);
  const queryClient = useQueryClient();
  const canCreate = hasPermission(user, PERMISSION_KEYS.PROJECTS_CREATE);
  const { twoColWhenTablet, sectionGap, isCompact } = useResponsiveLayout();

  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [createVisible, setCreateVisible] = useState(false);

  const [name, setName] = useState('');
  const [permitNumber, setPermitNumber] = useState('');
  const [siteAddress, setSiteAddress] = useState('');
  const [woreda, setWoreda] = useState('');
  const [totalStepsInput, setTotalStepsInput] = useState('');
  const [fieldErrors, setFieldErrors] = useState<Record<string, string | undefined>>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);

  const query = useQuery({
    queryKey: ['projects', 'list', { search, page }],
    queryFn: () =>
      apiClient.projects.list({
        search: search.trim() || undefined,
        page,
        pageSize: 15,
      }),
  });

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

  return (
    <View style={styles.root}>
      <SafeTopHeader
        title="Projects"
        subtitle={`${query.data?.total ?? 0} tracked sites · ${DEFAULT_SUB_CITY}`}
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

      <ResponsiveContainer style={{ paddingTop: sectionGap, gap: spacing.sm }}>
        <SearchBar
          value={search}
          onChangeText={(v) => {
            setSearch(v);
            setPage(1);
          }}
          placeholder="Search project name, permit number, or woreda..."
        />
      </ResponsiveContainer>

      <ResponsiveScrollBody
        refreshControl={
          <RefreshControl refreshing={query.isRefetching} onRefresh={() => void query.refetch()} />
        }
      >
        {!query.isLoading && !query.isError ? (
          <SectionHeader title="Inspection Projects" count={query.data?.total ?? 0} />
        ) : null}

        {query.isLoading ? (
          <StateNotice kind="loading" message="Loading projects..." />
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
              canCreate
                ? 'No projects yet. Tap "New Project" to create one with step tracking.'
                : 'No projects matched your search.'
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
                    style={{ flex: 1 }}
                    onPress={() => navigation.navigate('ProjectDetail', { projectId: proj.id })}
                  >
                    <Card
                      tone={isComplete ? 'accent' : 'primary'}
                      style={{ flex: 1, gap: spacing.sm }}
                    >
                      <View style={styles.rowBetween}>
                        <View style={styles.titleRow}>
                          <IconBox
                            icon={isComplete ? 'task-alt' : 'domain'}
                            tone={isComplete ? 'accent' : 'primary'}
                            size="md"
                          />
                          <View style={{ flex: 1, minWidth: 0 }}>
                            <Text style={styles.cardTitle} numberOfLines={1}>
                              {proj.name}
                            </Text>
                            <Text style={styles.permitText} numberOfLines={1}>
                              {proj.permitNumber} · Woreda {proj.woreda}
                            </Text>
                          </View>
                        </View>
                        <Badge
                          label={`${proj.progressPercent}%`}
                          variant={isComplete ? 'success' : 'primary'}
                        />
                      </View>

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

                      <View style={styles.rowBetween}>
                        <View style={styles.locRow}>
                          <MaterialIcons name="place" size={14} color={colors.onSurfaceVariant} />
                          <Text style={styles.locText} numberOfLines={1}>
                            {proj.siteAddress}
                          </Text>
                        </View>
                        <MaterialIcons name="chevron-right" size={18} color={colors.outline} />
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

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1, minWidth: 0 },
  cardTitle: { fontSize: 15, fontWeight: '700', color: colors.onSurface },
  permitText: { fontSize: 12, fontWeight: '600', color: colors.secondary },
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
    borderColor: '#C7D2FE',
    backgroundColor: colors.primaryContainer,
    paddingHorizontal: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  lockedText: { fontSize: 14, fontWeight: '700', color: colors.primary },
});
