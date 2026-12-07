import React from 'react';
import { Pressable, RefreshControl, StyleSheet, Text, View } from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { MaterialIcons } from '@expo/vector-icons';
import { useQuery } from '@tanstack/react-query';
import { PERMISSION_KEYS } from '@repo/shared-types';
import { formatAddisAbabaDateTime, formatDuration } from '@repo/validation';
import {
  Badge,
  Button,
  Card,
  CreatorStrip,
  InfoRow,
  ProgressBar,
  ResponsiveGrid,
  ResponsiveScrollBody,
  SectionHeader,
  StateNotice,
  StepBlockMatrix,
  VisitStatusBadge,
} from '../components/ui';
import { apiClient } from '../lib/api';
import type { RootStackParamList } from '../navigation/types';
import { hasPermission, useAuthStore } from '../store/authStore';
import { useResponsiveLayout } from '../theme/responsive';
import { cardShadow, colors, radii, spacing } from '../theme/tokens';

export function ProjectDetailScreen({
  route,
  navigation,
}: NativeStackScreenProps<RootStackParamList, 'ProjectDetail'>) {
  const { projectId } = route.params;
  const user = useAuthStore((s) => s.user);
  const canStartVisit = hasPermission(user, PERMISSION_KEYS.VISITS_START);
  const { twoColWhenTablet, scaleSize } = useResponsiveLayout();

  const query = useQuery({
    queryKey: ['projects', 'detail', projectId],
    queryFn: () => apiClient.projects.get(projectId),
  });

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

  return (
    <View style={styles.root}>
      <ResponsiveScrollBody
        refreshControl={
          <RefreshControl refreshing={query.isRefetching} onRefresh={() => void query.refetch()} />
        }
      >
        <View style={[styles.heroCard, cardShadow]}>
          <View style={styles.heroTopRow}>
            <View style={{ flex: 1, minWidth: 0, gap: 4 }}>
              <Text style={styles.heroOverline}>PROJECT PROGRESS</Text>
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
          <Text style={styles.sectionTitle}>Site &amp; Permit Information</Text>
          <View style={{ gap: 2 }}>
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
                style={{ flex: 1, gap: spacing.sm }}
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
                      <Text style={styles.stepTitle}>{step.title}</Text>
                      <Text style={styles.stepSub} numberOfLines={1}>
                        {isCompleted && visit
                          ? `${visit.employeeName} · ${formatDuration(visit.startedAt, visit.finishedAt)}`
                          : isActive && visit
                            ? `Active: ${visit.employeeName}`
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
                ) : canStartVisit ? (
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
      </ResponsiveScrollBody>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
  heroCard: {
    backgroundColor: colors.primary,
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
  sectionTitle: { fontSize: 14, fontWeight: '700', color: colors.primary, marginBottom: 4 },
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
  stepTitle: { fontSize: 15, fontWeight: '700', color: colors.onSurface },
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
});
