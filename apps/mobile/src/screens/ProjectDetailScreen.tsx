import React, { useState } from 'react';
import { Pressable, RefreshControl, Text, View } from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { MaterialIcons } from '@expo/vector-icons';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { DEFAULT_SUB_CITY, PERMISSION_KEYS, type ProjectStepDto } from '@repo/shared-types';
import {
  formatAddisAbabaDateTime,
  formatDuration,
  renameProjectStepSchema,
  updateProjectSchema,
} from '@repo/validation';
import { ApiClientError } from '@repo/api-client';
import {
  Badge,
  Button,
  Card,
  CreatorStrip,
  InfoRow,
  ModalDialog,
  NoticeBanner,
  ProgressBar,
  ResponsiveGrid,
  ResponsiveScrollBody,
  SectionHeader,
  StateNotice,
  StepBlockMatrix,
  TextField,
  VisitStatusBadge,
} from '../components/ui';
import { apiClient } from '../lib/api';
import type { RootStackParamList } from '../navigation/types';
import { hasPermission, useAuthStore } from '../store/authStore';
import { useManualRefresh, useResponsiveLayout } from '../theme/responsive';
import { cardShadow, colors, radii, spacing, createThemedStyles } from '../theme/tokens';

export function ProjectDetailScreen({
  route,
  navigation,
}: NativeStackScreenProps<RootStackParamList, 'ProjectDetail'>) {
  const styles = useStyles();
  const { projectId } = route.params;
  const user = useAuthStore((s) => s.user);
  const queryClient = useQueryClient();
  const canStartVisit = hasPermission(user, PERMISSION_KEYS.VISITS_START);
  const canEditProject = hasPermission(user, PERMISSION_KEYS.PROJECTS_UPDATE);
  const canRenameStep = hasPermission(user, PERMISSION_KEYS.PROJECTS_UPDATE_STEP);
  const canDeleteProject = hasPermission(user, PERMISSION_KEYS.PROJECTS_DELETE);
  const canRestoreProject = hasPermission(user, PERMISSION_KEYS.PROJECTS_RESTORE);
  const { twoColWhenTablet, scaleSize, isCompact } = useResponsiveLayout();
  const tabletCardFlex = twoColWhenTablet > 1 ? { flex: 1 } : undefined;

  const [editingStep, setEditingStep] = useState<ProjectStepDto | null>(null);
  const [stepTitleInput, setStepTitleInput] = useState('');
  const [renameError, setRenameError] = useState<string | null>(null);
  const [savingRename, setSavingRename] = useState(false);

  const [deleteTarget, setDeleteTarget] = useState<
    | { kind: 'project' }
    | { kind: 'step'; step: ProjectStepDto }
    | null
  >(null);
  const [deleteReason, setDeleteReason] = useState('');
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [busyDeleteRestore, setBusyDeleteRestore] = useState(false);

  const [editProjectVisible, setEditProjectVisible] = useState(false);
  const [editName, setEditName] = useState('');
  const [editPermit, setEditPermit] = useState('');
  const [editAddress, setEditAddress] = useState('');
  const [editWoreda, setEditWoreda] = useState('');
  const [editTotalSteps, setEditTotalSteps] = useState('');
  const [editFieldErrors, setEditFieldErrors] = useState<Record<string, string>>({});
  const [editSubmitError, setEditSubmitError] = useState<string | null>(null);
  const [savingProject, setSavingProject] = useState(false);

  const query = useQuery({
    queryKey: ['projects', 'detail', projectId],
    queryFn: () => apiClient.projects.get(projectId),
  });

  function openRenameModal(step: ProjectStepDto) {
    setEditingStep(step);
    setStepTitleInput(step.title);
    setRenameError(null);
  }

  function openEditProjectModal() {
    if (!query.data) return;
    setEditName(query.data.name);
    setEditPermit(query.data.permitNumber);
    setEditAddress(query.data.siteAddress);
    setEditWoreda(query.data.woreda);
    setEditTotalSteps(String(query.data.totalSteps));
    setEditFieldErrors({});
    setEditSubmitError(null);
    setEditProjectVisible(true);
  }

  function stepDelta(delta: number) {
    const current = Number.parseInt(editTotalSteps, 10);
    const base = Number.isFinite(current) ? current : query.data?.totalSteps ?? 1;
    const next = Math.max(1, Math.min(50, base + delta));
    setEditTotalSteps(String(next));
  }

  async function handleSaveProject() {
    if (!query.data) return;
    setEditFieldErrors({});
    setEditSubmitError(null);

    const parsed = updateProjectSchema.safeParse({
      name: editName,
      permitNumber: editPermit,
      siteAddress: editAddress,
      subCity: DEFAULT_SUB_CITY,
      woreda: editWoreda,
      totalSteps: editTotalSteps,
    });

    if (!parsed.success) {
      const next: Record<string, string> = {};
      for (const issue of parsed.error.issues) {
        const key = String(issue.path[0] ?? '');
        if (key && !next[key]) next[key] = issue.message;
      }
      setEditFieldErrors(next);
      if (Object.keys(next).length === 0) {
        setEditSubmitError(parsed.error.errors[0]?.message ?? 'Check the project fields.');
      }
      return;
    }

    setSavingProject(true);
    try {
      const updated = await apiClient.projects.update(projectId, parsed.data);
      queryClient.setQueryData(['projects', 'detail', projectId], updated);
      await queryClient.invalidateQueries({ queryKey: ['projects', 'list'] });
      setEditProjectVisible(false);
    } catch (error) {
      setEditSubmitError(
        error instanceof ApiClientError ? error.message : 'Failed to update project structure.',
      );
    } finally {
      setSavingProject(false);
    }
  }

  async function handleConfirmSoftDelete() {
    if (!deleteTarget) return;
    setDeleteError(null);
    setBusyDeleteRestore(true);
    try {
      const reason = deleteReason.trim() || undefined;
      if (deleteTarget.kind === 'project') {
        await apiClient.projects.softDelete(projectId, reason);
        setDeleteTarget(null);
        await Promise.all([
          queryClient.invalidateQueries({ queryKey: ['projects'] }),
          queryClient.invalidateQueries({ queryKey: ['auditLogs'] }),
        ]);
        navigation.goBack();
      } else {
        const updated = await apiClient.projects.softDeleteStep(
          projectId,
          deleteTarget.step.id,
          reason,
        );
        queryClient.setQueryData(['projects', 'detail', projectId], updated);
        await Promise.all([
          queryClient.invalidateQueries({ queryKey: ['projects', 'list'] }),
          queryClient.invalidateQueries({ queryKey: ['projects', 'trash'] }),
          queryClient.invalidateQueries({ queryKey: ['auditLogs'] }),
        ]);
        setDeleteTarget(null);
      }
    } catch (error) {
      setDeleteError(error instanceof ApiClientError ? error.message : 'Soft delete failed.');
    } finally {
      setBusyDeleteRestore(false);
    }
  }

  async function handleRestoreProject() {
    setBusyDeleteRestore(true);
    try {
      const restored = await apiClient.projects.restore(projectId);
      queryClient.setQueryData(['projects', 'detail', projectId], restored);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['projects'] }),
        queryClient.invalidateQueries({ queryKey: ['auditLogs'] }),
      ]);
    } finally {
      setBusyDeleteRestore(false);
    }
  }

  async function handleRestoreStep(stepId: string) {
    setBusyDeleteRestore(true);
    try {
      const updated = await apiClient.projects.restoreStep(projectId, stepId);
      queryClient.setQueryData(['projects', 'detail', projectId], updated);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['projects', 'list'] }),
        queryClient.invalidateQueries({ queryKey: ['projects', 'trash'] }),
        queryClient.invalidateQueries({ queryKey: ['auditLogs'] }),
      ]);
    } finally {
      setBusyDeleteRestore(false);
    }
  }

  async function handleSaveStepName() {
    if (!editingStep) return;
    setRenameError(null);

    const parsed = renameProjectStepSchema.safeParse({ title: stepTitleInput });
    if (!parsed.success) {
      setRenameError(parsed.error.errors[0]?.message ?? 'Enter a valid step name.');
      return;
    }

    setSavingRename(true);
    try {
      const updated = await apiClient.projects.renameStep(
        projectId,
        editingStep.id,
        parsed.data.title,
      );
      queryClient.setQueryData(['projects', 'detail', projectId], updated);
      await queryClient.invalidateQueries({ queryKey: ['projects', 'list'] });
      setEditingStep(null);
    } catch (error) {
      setRenameError(
        error instanceof ApiClientError ? error.message : 'Failed to rename inspection step.',
      );
    } finally {
      setSavingRename(false);
    }
  }

  if (query.isLoading) {
    return (
      <View style={styles.root}>
        <ResponsiveScrollBody form>
          <StateNotice kind="loading" message="Loading project progress..." />
        </ResponsiveScrollBody>
      </View>
    );
  }

  if (query.isError || !query.data) {
    return (
      <View style={styles.root}>
        <ResponsiveScrollBody form>
          <StateNotice
            kind="error"
            message="Unable to load project."
            onRetry={() => void query.refetch()}
          />
        </ResponsiveScrollBody>
      </View>
    );
  }

  const project = query.data;
  const pendingCount = Math.max(
    0,
    project.totalSteps - project.completedSteps - project.inProgressSteps,
  );
  const inProgressPct =
    project.totalSteps > 0 ? Math.round((project.inProgressSteps / project.totalSteps) * 100) : 0;

  const manualRefresh = useManualRefresh(() => query.refetch());

  return (
    <View style={styles.root}>
      <ResponsiveScrollBody
        refreshControl={
          <RefreshControl refreshing={manualRefresh.refreshing} onRefresh={manualRefresh.onRefresh} />
        }
      >
        {project.deletedAt ? (
          <NoticeBanner
            variant="error"
            icon="delete-outline"
            title={`In Trash (Deleted by ${project.deletedByName ?? 'Admin'})`}
            message={
              project.deleteReason
                ? `Reason: ${project.deleteReason}. Restore below to reactivate.`
                : 'This project is soft-deleted and hidden from active tracking.'
            }
          />
        ) : null}

        <View style={[styles.heroCard, cardShadow]}>
          <View style={styles.heroTopRow}>
            <View style={{ flex: 1, minWidth: 0, gap: 4 }}>
              <Text style={styles.heroOverline}>
                PROJECT PROGRESS · {project.projectCode}
              </Text>
              <Text style={[styles.heroTitle, { fontSize: scaleSize(19) }]}>{project.name}</Text>
              <Text style={styles.heroSub}>Permit {project.permitNumber}</Text>
            </View>
            <View style={[styles.percentBadge, project.progressPercent >= 100 ? styles.percentBadgeDone : null]}>
              <Text style={[styles.percentNum, { fontSize: scaleSize(22) }]}>
                {project.progressPercent}%
              </Text>
              <Text style={styles.percentCaption}>Done</Text>
            </View>
          </View>

          <View style={{ gap: 6 }}>
            <View style={styles.heroStatsRow}>
              <Text style={styles.heroStatsText}>
                {project.completedSteps} of {project.totalSteps} steps completed
              </Text>
              <Text style={styles.heroStatsText}>100%</Text>
            </View>
            <ProgressBar
              percent={project.progressPercent}
              inProgressPercent={inProgressPct}
              height={12}
              onDark
            />
          </View>

          <StepBlockMatrix steps={project.steps} />

          <View style={styles.legendRow}>
            <View style={styles.legendItem}>
              <View style={[styles.legendDot, { backgroundColor: '#10B981' }]} />
              <Text style={styles.legendText}>{project.completedSteps} Completed</Text>
            </View>
            <View style={styles.legendItem}>
              <View style={[styles.legendDot, { backgroundColor: '#6366F1' }]} />
              <Text style={styles.legendText}>{project.inProgressSteps} In Progress</Text>
            </View>
            <View style={styles.legendItem}>
              <View style={[styles.legendDot, { backgroundColor: 'rgba(255,255,255,0.28)' }]} />
              <Text style={styles.legendText}>{pendingCount} Remaining</Text>
            </View>
          </View>
        </View>

        <Card style={{ gap: spacing.sm }}>
          <View style={styles.sectionHeaderRow}>
            <Text style={styles.sectionTitle}>Site &amp; Permit Information</Text>
            {canEditProject ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Edit project details and steps"
                style={styles.editProjectPill}
                onPress={openEditProjectModal}
              >
                <MaterialIcons name="tune" size={14} color={colors.primary} />
                <Text style={styles.editProjectPillText}>Edit Project</Text>
              </Pressable>
            ) : null}
          </View>
          <View style={{ gap: 2 }}>
            <InfoRow label="Project Code" value={project.projectCode} icon="qr-code-2" mono />
            <InfoRow label="Permit Number" value={project.permitNumber} icon="confirmation-number" mono />
            <InfoRow label="Address" value={project.siteAddress} icon="place" />
            <InfoRow
              label="Sub-city / Woreda"
              value={`${project.subCity}, Woreda ${project.woreda}`}
              icon="location-city"
              hideDivider
            />
          </View>
          <CreatorStrip
            label="Created by"
            name={project.createdByName}
            dateText={formatAddisAbabaDateTime(project.createdAt, 'am')}
          />
        </Card>

        <SectionHeader
          title="Inspection Steps"
          count={project.totalSteps}
          actionLabel={canEditProject ? 'Edit Steps' : undefined}
          onAction={canEditProject ? openEditProjectModal : undefined}
        />

        <ResponsiveGrid columns={twoColWhenTablet}>
          {project.steps.map((step) => {
            const visit = step.completedVisit ?? step.activeVisit ?? step.lastVisit;
            const isCompleted = step.status === 'completed';
            const isActive = step.status === 'in_progress';
            const isOwnActive = Boolean(step.activeVisit && step.activeVisit.employeeId === user?.id);

            return (
              <Card
                key={step.id}
                accentBorder={isActive}
                tone={isCompleted ? 'default' : isActive ? 'accent' : 'default'}
                style={[tabletCardFlex, { gap: spacing.sm }]}
              >
                <View style={styles.stepHeader}>
                  <View style={styles.stepTitleGroup}>
                    <View
                      style={[
                        styles.stepCircle,
                        isCompleted
                          ? styles.stepCircleDone
                          : isActive
                            ? styles.stepCircleActive
                            : styles.stepCirclePending,
                      ]}
                    >
                      {isCompleted ? (
                        <MaterialIcons name="check" size={16} color="#FFFFFF" />
                      ) : (
                        <Text
                          style={[
                            styles.stepCircleNum,
                            { color: isActive ? '#FFFFFF' : colors.primary },
                          ]}
                        >
                          {step.stepNumber}
                        </Text>
                      )}
                    </View>
                    <View style={{ flex: 1, minWidth: 0 }}>
                      <View style={styles.stepNameRow}>
                        <Text style={styles.stepTitle} numberOfLines={2}>
                          {step.title}
                        </Text>
                        {canRenameStep && !project.deletedAt ? (
                          <Pressable
                            accessibilityRole="button"
                            accessibilityLabel={`Edit ${step.title}`}
                            hitSlop={8}
                            style={styles.editStepBtn}
                            onPress={() => openRenameModal(step)}
                          >
                            <MaterialIcons name="edit" size={14} color={colors.secondary} />
                          </Pressable>
                        ) : null}
                        {canDeleteProject && !project.deletedAt && !isActive && project.totalSteps > 1 ? (
                          <Pressable
                            accessibilityRole="button"
                            accessibilityLabel={`Move ${step.title} to Trash`}
                            hitSlop={8}
                            style={styles.deleteStepBtn}
                            onPress={() => {
                              setDeleteReason('');
                              setDeleteError(null);
                              setDeleteTarget({ kind: 'step', step });
                            }}
                          >
                            <MaterialIcons name="delete-outline" size={14} color={colors.error} />
                          </Pressable>
                        ) : null}
                      </View>
                      <Text style={styles.stepSub} numberOfLines={2}>
                        {isCompleted && visit
                          ? `${visit.ticketNumber} · ${visit.employeeName} · ${formatDuration(visit.startedAt, visit.finishedAt)}`
                          : isActive && visit
                            ? `${visit.ticketNumber} · Active: ${visit.employeeName}`
                            : step.lastVisit?.status === 'cancelled'
                              ? 'Previous visit cancelled · Ready to retry'
                              : 'Tap below to start visit'}
                      </Text>
                    </View>
                  </View>

                  {visit ? (
                    <VisitStatusBadge status={visit.status} />
                  ) : (
                    <Badge label="Pending" variant="neutral" />
                  )}
                </View>

                {isCompleted && visit ? (
                  <Pressable
                    style={styles.visitFooter}
                    onPress={() => navigation.navigate('VisitDetail', { visitId: visit.id })}
                  >
                    <Text style={styles.visitTime}>
                      {formatAddisAbabaDateTime(visit.finishedAt ?? visit.startedAt, 'am')}
                    </Text>
                    <Text style={styles.linkText}>View Report</Text>
                  </Pressable>
                ) : isActive && step.activeVisit ? (
                  <Button
                    label={isOwnActive ? 'Manage / Finish Visit' : 'View Active Visit'}
                    variant="accent"
                    icon={isOwnActive ? 'task-alt' : 'visibility'}
                    compact
                    onPress={() =>
                      navigation.navigate(isOwnActive ? 'ActiveVisit' : 'VisitDetail', {
                        visitId: step.activeVisit!.id,
                      })
                    }
                  />
                ) : canStartVisit && !project.deletedAt ? (
                  <Button
                    label={`Start Visit (${step.title})`}
                    icon="play-arrow"
                    compact
                    onPress={() =>
                      navigation.navigate('StartSiteVisit', {
                        projectStepId: step.id,
                        projectName: project.name,
                        permitNumber: project.permitNumber,
                        siteAddress: project.siteAddress,
                        woreda: project.woreda,
                        purpose: `${project.name} - ${step.title}`,
                      })
                    }
                  />
                ) : null}
              </Card>
            );
          })}
        </ResponsiveGrid>

        {canRestoreProject && (project.deletedSteps?.length ?? 0) > 0 ? (
          <View style={{ gap: spacing.sm }}>
            <SectionHeader
              title="Deleted Steps (Trash)"
              count={project.deletedSteps?.length ?? 0}
            />
            {(project.deletedSteps ?? []).map((delStep) => (
              <Card key={delStep.id} style={{ gap: spacing.xs }}>
                <View style={styles.stepHeader}>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text style={styles.stepTitle}>
                      Step {delStep.stepNumber}: {delStep.title}
                    </Text>
                    <Text style={styles.stepSub}>
                      Deleted by {delStep.deletedByName ?? 'Admin'} ·{' '}
                      {delStep.deletedAt ? formatAddisAbabaDateTime(delStep.deletedAt, 'am') : ''}
                    </Text>
                    {delStep.deleteReason ? (
                      <Text style={[styles.stepSub, { color: colors.error }]}>
                        Reason: {delStep.deleteReason}
                      </Text>
                    ) : null}
                  </View>
                  <Button
                    label="Restore"
                    icon="restore"
                    variant="accent"
                    compact
                    loading={busyDeleteRestore}
                    onPress={() => void handleRestoreStep(delStep.id)}
                  />
                </View>
              </Card>
            ))}
          </View>
        ) : null}

        {project.deletedAt && canRestoreProject ? (
          <Button
            label="Restore Project from Trash"
            icon="restore-from-trash"
            variant="accent"
            loading={busyDeleteRestore}
            onPress={() => void handleRestoreProject()}
          />
        ) : !project.deletedAt && canDeleteProject ? (
          <Button
            label="Move Project to Trash"
            icon="delete-outline"
            variant="destructive"
            onPress={() => {
              setDeleteReason('');
              setDeleteError(null);
              setDeleteTarget({ kind: 'project' });
            }}
          />
        ) : null}
      </ResponsiveScrollBody>

      <ModalDialog
        visible={editingStep !== null}
        title={`Rename Step ${editingStep?.stepNumber ?? ''}`}
        subtitle={project.name}
        onClose={() => {
          if (!savingRename) {
            setEditingStep(null);
          }
        }}
        footer={
          <>
            <Button
              label="Cancel"
              variant="secondary"
              compact
              disabled={savingRename}
              onPress={() => setEditingStep(null)}
            />
            <Button
              label="Save Name"
              icon="check"
              compact
              loading={savingRename}
              onPress={() => void handleSaveStepName()}
            />
          </>
        }
      >
        <TextField
          label="Step Name"
          icon="edit"
          required
          placeholder="e.g. Foundation & Footing Check"
          value={stepTitleInput}
          onChangeText={setStepTitleInput}
          maxLength={80}
        />
        {renameError ? (
          <NoticeBanner variant="error" icon="error-outline" message={renameError} />
        ) : null}
      </ModalDialog>

      <ModalDialog
        visible={editProjectVisible}
        title="Edit Project & Steps"
        subtitle="Update details or adjust total inspection steps (1–50)"
        onClose={() => {
          if (!savingProject) {
            setEditProjectVisible(false);
          }
        }}
        footer={
          <>
            <Button
              label="Cancel"
              variant="secondary"
              compact
              disabled={savingProject}
              onPress={() => setEditProjectVisible(false)}
            />
            <Button
              label="Save Changes"
              icon="check"
              compact
              loading={savingProject}
              onPress={() => void handleSaveProject()}
            />
          </>
        }
      >
        <TextField
          label="Project Name"
          icon="domain"
          required
          value={editName}
          onChangeText={setEditName}
          error={editFieldErrors.name}
        />
        <TextField
          label="Building Permit Number"
          icon="confirmation-number"
          required
          value={editPermit}
          onChangeText={setEditPermit}
          error={editFieldErrors.permitNumber}
        />
        <TextField
          label="Site Address"
          icon="place"
          required
          value={editAddress}
          onChangeText={setEditAddress}
          error={editFieldErrors.siteAddress}
        />
        <View style={[styles.twoCol, isCompact ? styles.twoColStacked : null]}>
          <View style={{ flex: 1, minWidth: 0, gap: 6 }}>
            <Text style={styles.fieldLabel}>Sub-city</Text>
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
              value={editWoreda}
              onChangeText={setEditWoreda}
              error={editFieldErrors.woreda}
            />
          </View>
        </View>
        <View style={styles.stepperSection}>
          <View style={{ flex: 1, minWidth: 0 }}>
            <TextField
              label="Total Inspection Steps"
              icon="format-list-numbered"
              required
              keyboardType="number-pad"
              value={editTotalSteps}
              onChangeText={setEditTotalSteps}
              error={editFieldErrors.totalSteps}
            />
          </View>
          <View style={styles.stepperControls}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Decrease steps"
              style={styles.stepperBtn}
              onPress={() => stepDelta(-1)}
            >
              <MaterialIcons name="remove" size={18} color={colors.primary} />
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Increase steps"
              style={styles.stepperBtn}
              onPress={() => stepDelta(1)}
            >
              <MaterialIcons name="add" size={18} color={colors.primary} />
            </Pressable>
          </View>
        </View>
        {(() => {
          const nextSteps = Number.parseInt(editTotalSteps, 10);
          if (!Number.isFinite(nextSteps) || nextSteps < 1 || nextSteps > 50) return null;
          if (nextSteps > project.totalSteps) {
            return (
              <NoticeBanner
                variant="info"
                icon="add-circle-outline"
                message={`Adds Step ${project.totalSteps + 1} through Step ${nextSteps}. Progress updates to ${project.completedSteps} / ${nextSteps}.`}
              />
            );
          }
          if (nextSteps < project.totalSteps) {
            const blocked = project.steps.find(
              (s) => s.stepNumber > nextSteps && (s.completedVisit || s.activeVisit || s.lastVisit),
            );
            if (blocked) {
              return (
                <NoticeBanner
                  variant="error"
                  icon="warning-amber"
                  message={`Step ${blocked.stepNumber} ("${blocked.title}") already has a recorded visit and cannot be removed.`}
                />
              );
            }
            return (
              <NoticeBanner
                variant="warning"
                icon="remove-circle-outline"
                message={`Removes ${project.totalSteps - nextSteps} empty trailing step(s) (Step ${nextSteps + 1}–${project.totalSteps}).`}
              />
            );
          }
          return null;
        })()}
        {editSubmitError ? (
          <NoticeBanner variant="error" icon="error-outline" message={editSubmitError} />
        ) : null}
      </ModalDialog>

      <ModalDialog
        visible={deleteTarget !== null}
        title={
          deleteTarget?.kind === 'project'
            ? `Move "${project.name}" to Trash`
            : `Move "${deleteTarget?.step.title ?? 'Step'}" to Trash`
        }
        titleColor={colors.error}
        subtitle="Soft-deleted items are preserved and can be restored anytime from Trash."
        onClose={() => {
          if (!busyDeleteRestore) setDeleteTarget(null);
        }}
        footer={
          <>
            <Button
              label="Cancel"
              variant="secondary"
              compact
              disabled={busyDeleteRestore}
              onPress={() => setDeleteTarget(null)}
            />
            <Button
              label="Move to Trash"
              variant="destructive"
              icon="delete-outline"
              compact
              loading={busyDeleteRestore}
              onPress={() => void handleConfirmSoftDelete()}
            />
          </>
        }
      >
        <TextField
          label="Reason (Optional)"
          icon="notes"
          placeholder="e.g. Duplicate entry or project postponed"
          value={deleteReason}
          onChangeText={setDeleteReason}
          multiline
          numberOfLines={2}
        />
        {deleteError ? (
          <NoticeBanner variant="error" icon="error-outline" message={deleteError} />
        ) : null}
      </ModalDialog>
    </View>
  );
}

const useStyles = createThemedStyles((colors) => ({
  root: { flex: 1, backgroundColor: colors.background },
  heroCard: {
    backgroundColor: colors.heroSurface,
    borderWidth: 1,
    borderColor: colors.heroBorder,
    borderRadius: radii.lg,
    padding: spacing.md,
    gap: spacing.md,
  },
  heroTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  heroOverline: { fontSize: 11, fontWeight: '700', color: '#A5B4FC', letterSpacing: 0.7 },
  heroTitle: { fontWeight: '700', color: '#FFFFFF' },
  heroSub: { fontSize: 12, color: '#C7D2FE' },
  percentBadge: {
    minWidth: 74,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: radii.md,
    backgroundColor: 'rgba(255,255,255,0.16)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.28)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  percentBadgeDone: {
    backgroundColor: colors.accent,
    borderColor: '#34D399',
  },
  percentNum: { fontWeight: '700', color: '#FFFFFF', fontVariant: ['tabular-nums'] },
  percentCaption: { fontSize: 10, fontWeight: '700', color: '#E0E7FF', textTransform: 'uppercase' },
  heroStatsRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  heroStatsText: { fontSize: 12, fontWeight: '600', color: '#E0E7FF', fontVariant: ['tabular-nums'] },
  legendRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  legendDot: { width: 8, height: 8, borderRadius: 4 },
  legendText: { fontSize: 11, fontWeight: '600', color: '#E0E7FF' },
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    marginBottom: 4,
  },
  sectionTitle: { fontSize: 14, fontWeight: '700', color: colors.primary },
  editProjectPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: radii.full,
    backgroundColor: colors.primaryContainer,
    borderWidth: 1,
    borderColor: colors.primaryBorder,
  },
  editProjectPillText: { fontSize: 11.5, fontWeight: '700', color: colors.primary },
  twoCol: { flexDirection: 'row', gap: spacing.sm },
  twoColStacked: { flexDirection: 'column' },
  fieldLabel: { fontSize: 13, fontWeight: '600', color: colors.onSurface },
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
  stepperSection: { flexDirection: 'row', alignItems: 'flex-end', gap: spacing.sm },
  stepperControls: { flexDirection: 'row', gap: 6, paddingBottom: 2 },
  stepperBtn: {
    width: 42,
    height: 46,
    borderRadius: radii.default,
    backgroundColor: colors.primaryContainer,
    borderWidth: 1,
    borderColor: colors.primaryBorder,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  stepTitleGroup: { flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1, minWidth: 0 },
  stepCircle: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  stepCircleDone: { backgroundColor: colors.accent },
  stepCircleActive: { backgroundColor: colors.secondary },
  stepCirclePending: { backgroundColor: colors.primaryContainer },
  stepCircleNum: { fontSize: 13, fontWeight: '700', fontVariant: ['tabular-nums'] },
  stepNameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  stepTitle: { fontSize: 15, fontWeight: '700', color: colors.onSurface, flexShrink: 1 },
  editStepBtn: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: colors.primaryContainer,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  deleteStepBtn: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: colors.errorContainer,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  stepSub: { fontSize: 12, color: colors.onSurfaceVariant },
  visitFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: spacing.xs,
    borderTopWidth: 1,
    borderTopColor: colors.surfaceContainer,
  },
  visitTime: { fontSize: 12, color: colors.onSurfaceVariant },
  linkText: { fontSize: 12, fontWeight: '700', color: colors.secondary },
}));
