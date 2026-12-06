import React from 'react';
import { Pressable, RefreshControl, StyleSheet, Text, View } from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import { useQuery } from '@tanstack/react-query';
import { DEFAULT_SUB_CITY, PERMISSION_KEYS } from '@repo/shared-types';
import {
  formatAddisAbabaDateTime,
  formatAddisAbabaTime,
  formatDuration,
  formatEthiopianDate,
  getEthiopianGreeting,
} from '@repo/validation';
import {
  Avatar,
  Badge,
  Button,
  Card,
  IconBox,
  ResponsiveGrid,
  ResponsiveScrollBody,
  SafeTopHeader,
  SectionHeader,
  StateNotice,
  VisitStatusBadge,
} from '../components/ui';
import { apiClient } from '../lib/api';
import { hasPermission, useAuthStore } from '../store/authStore';
import { useResponsiveLayout } from '../theme/responsive';
import { cardShadow, colors, radii, spacing } from '../theme/tokens';

export function EmployeeDashboardScreen({
  navigation,
}: {
  navigation: { navigate: (route: string, params?: Record<string, unknown>) => void };
}) {
  const user = useAuthStore((s) => s.user);
  const canStart = hasPermission(user, PERMISSION_KEYS.VISITS_START);
  const { isCompact, twoColWhenTablet, scaleSize } = useResponsiveLayout();

  const myVisitsQuery = useQuery({
    queryKey: ['visits', 'my', 'dashboard'],
    queryFn: () => apiClient.visits.my({ page: 1, pageSize: 15 }),
  });

  const visits = myVisitsQuery.data?.items ?? [];
  const activeVisit = visits.find((v) => v.status === 'in_progress') ?? null;
  const completedCount = visits.filter((v) => v.status === 'completed').length;
  const recentVisits = visits.filter((v) => v.id !== activeVisit?.id).slice(0, 6);
  const primaryRole = user?.roles[0]?.name ?? 'Employee';
  const greeting = getEthiopianGreeting().replace(/,$/, '');
  const todayEc = formatEthiopianDate(new Date());

  return (
    <View style={styles.root}>
      <SafeTopHeader>
        <View style={styles.headerLeft}>
          <Avatar name={user?.fullName ?? 'LK'} size="md" variant="primary" />
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={styles.greeting} numberOfLines={1}>
              {greeting} · {todayEc}
            </Text>
            <Text style={[styles.userName, { fontSize: scaleSize(17) }]} numberOfLines={1}>
              {user?.fullName}
            </Text>
          </View>
        </View>
        <Badge label={primaryRole} variant="primary" />
      </SafeTopHeader>

      <ResponsiveScrollBody
        refreshControl={
          <RefreshControl
            refreshing={myVisitsQuery.isRefetching}
            onRefresh={() => void myVisitsQuery.refetch()}
          />
        }
      >
        {myVisitsQuery.isLoading ? (
          <StateNotice kind="loading" message="Loading your site visit status..." />
        ) : myVisitsQuery.isError ? (
          <StateNotice
            kind="error"
            message="Could not load site visits."
            onRetry={() => void myVisitsQuery.refetch()}
          />
        ) : (
          <>
            {activeVisit ? (
              <View style={[styles.activeHero, cardShadow]}>
                <View style={styles.rowBetween}>
                  <Text style={styles.activeTag}>ACTIVE SITE VISIT</Text>
                  <View style={styles.livePill}>
                    <View style={styles.liveDot} />
                    <Text style={styles.livePillText}>In Progress</Text>
                  </View>
                </View>

                <Text style={[styles.activeTitle, { fontSize: scaleSize(20) }]}>
                  {activeVisit.siteName}
                </Text>

                <View style={styles.activeMetaRow}>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text style={styles.activeMetaLabel}>Permit No.</Text>
                    <Text style={styles.activeMetaValue} numberOfLines={1}>
                      {activeVisit.permitNumber}
                    </Text>
                  </View>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text style={styles.activeMetaLabel}>Started (Eth.)</Text>
                    <Text style={styles.activeMetaValue}>
                      {formatAddisAbabaTime(activeVisit.startedAt)}
                    </Text>
                  </View>
                </View>

                <View style={[styles.buttonRow, isCompact ? { flexDirection: 'column' } : null]}>
                  <Pressable
                    style={[styles.heroPrimaryBtn, isCompact ? undefined : { flex: 1 }]}
                    onPress={() => navigation.navigate('ActiveVisit', { visitId: activeVisit.id })}
                  >
                    <MaterialIcons name="check-circle-outline" size={18} color={colors.accent} />
                    <Text style={styles.heroPrimaryBtnText}>Manage / Finish</Text>
                  </Pressable>
                  <Pressable
                    style={styles.heroGhostBtn}
                    onPress={() => navigation.navigate('VisitDetail', { visitId: activeVisit.id })}
                  >
                    <Text style={styles.heroGhostBtnText}>Details</Text>
                  </Pressable>
                </View>
              </View>
            ) : canStart ? (
              <Card tone="primary" style={{ gap: spacing.sm }}>
                <View style={styles.rowGap}>
                  <IconBox icon="add-location-alt" tone="primary" size="md" />
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text style={styles.sectionTitle}>Start New Site Visit</Text>
                    <Text style={styles.helperText}>
                      {DEFAULT_SUB_CITY} Sub-City · Manual permit entry
                    </Text>
                  </View>
                </View>
                <Button
                  label="Start Site Visit"
                  icon="play-arrow"
                  onPress={() => navigation.navigate('StartSiteVisit')}
                />
              </Card>
            ) : null}

            <View style={styles.kpiRow}>
              <Pressable style={{ flex: 1, minWidth: 0 }} onPress={() => navigation.navigate('MyVisits')}>
                <Card style={styles.kpiCard}>
                  <View style={styles.rowBetween}>
                    <IconBox icon="task-alt" tone="success" size="sm" />
                    <MaterialIcons name="chevron-right" size={18} color={colors.outline} />
                  </View>
                  <Text style={[styles.kpiNumber, { fontSize: scaleSize(26) }]}>{completedCount}</Text>
                  <View>
                    <Text style={styles.kpiLabel}>Completed Visits</Text>
                    <Text style={styles.kpiSub}>View history</Text>
                  </View>
                </Card>
              </Pressable>

              <Pressable
                style={{ flex: 1, minWidth: 0 }}
                onPress={() => {
                  if (activeVisit) {
                    navigation.navigate('ActiveVisit', { visitId: activeVisit.id });
                  } else if (canStart) {
                    navigation.navigate('StartSiteVisit');
                  }
                }}
              >
                <Card style={styles.kpiCard}>
                  <View style={styles.rowBetween}>
                    <IconBox icon="location-city" tone="accent" size="sm" />
                    <MaterialIcons name="chevron-right" size={18} color={colors.outline} />
                  </View>
                  <Text
                    style={[
                      styles.kpiStatus,
                      {
                        color: activeVisit ? colors.accent : colors.primary,
                        fontSize: scaleSize(20),
                      },
                    ]}
                  >
                    {activeVisit ? 'On Site' : 'Available'}
                  </Text>
                  <View>
                    <Text style={styles.kpiLabel}>Current Status</Text>
                    <Text style={styles.kpiSub} numberOfLines={1}>
                      {activeVisit ? `Woreda ${activeVisit.woreda}` : 'Ready for visit'}
                    </Text>
                  </View>
                </Card>
              </Pressable>
            </View>

            <View style={{ gap: spacing.sm }}>
              <SectionHeader
                title="Recent Visit History"
                count={recentVisits.length}
                actionLabel="View All"
                onAction={() => navigation.navigate('MyVisits')}
              />

              {recentVisits.length === 0 ? (
                <StateNotice kind="empty" message="No previous site visits recorded yet." />
              ) : (
                <ResponsiveGrid columns={twoColWhenTablet}>
                  {recentVisits.map((visit) => (
                    <Pressable
                      key={visit.id}
                      style={{ flex: 1 }}
                      onPress={() => navigation.navigate('VisitDetail', { visitId: visit.id })}
                    >
                      <Card style={{ flex: 1, gap: spacing.xs }}>
                        <View style={styles.rowBetween}>
                          <View style={styles.rowGapCompact}>
                            <IconBox
                              icon="business"
                              tone={visit.status === 'completed' ? 'success' : 'error'}
                              size="sm"
                            />
                            <View style={{ flex: 1, minWidth: 0 }}>
                              <Text style={styles.cardTitle} numberOfLines={1}>
                                {visit.siteName}
                              </Text>
                              <Text style={styles.cardPermit} numberOfLines={1}>
                                {visit.permitNumber}
                              </Text>
                            </View>
                          </View>
                          <VisitStatusBadge status={visit.status} />
                        </View>
                        <View style={styles.rowBetween}>
                          <Text style={styles.cardSub} numberOfLines={1}>
                            {visit.subCity}, Woreda {visit.woreda} ·{' '}
                            {formatAddisAbabaDateTime(visit.startedAt)}
                          </Text>
                          <Text style={styles.durationText}>
                            {formatDuration(visit.startedAt, visit.finishedAt)}
                          </Text>
                        </View>
                      </Card>
                    </Pressable>
                  ))}
                </ResponsiveGrid>
              )}
            </View>
          </>
        )}
      </ResponsiveScrollBody>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
  headerLeft: { flexDirection: 'row', alignItems: 'center', gap: 12, flex: 1, minWidth: 0 },
  greeting: { fontSize: 12, color: colors.onSurfaceVariant },
  userName: { fontWeight: '700', color: colors.onSurface },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  rowGap: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  rowGapCompact: { flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1, minWidth: 0 },
  activeHero: {
    backgroundColor: colors.accent,
    borderRadius: radii.md,
    padding: spacing.md,
    gap: 12,
  },
  activeTag: { fontSize: 11, fontWeight: '700', color: colors.accentContainer, letterSpacing: 0.7 },
  livePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: 'rgba(255,255,255,0.18)',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: radii.full,
  },
  liveDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: '#FFFFFF' },
  livePillText: { fontSize: 11, fontWeight: '700', color: '#FFFFFF' },
  activeTitle: { fontWeight: '700', color: '#FFFFFF' },
  activeMetaRow: {
    flexDirection: 'row',
    gap: spacing.sm,
    backgroundColor: 'rgba(255,255,255,0.14)',
    borderRadius: radii.default,
    padding: 10,
  },
  activeMetaLabel: { fontSize: 11, color: colors.accentContainer },
  activeMetaValue: { fontSize: 13, fontWeight: '700', color: '#FFFFFF' },
  buttonRow: { flexDirection: 'row', gap: spacing.sm },
  heroPrimaryBtn: {
    minHeight: 44,
    borderRadius: radii.default,
    backgroundColor: '#FFFFFF',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  heroPrimaryBtnText: { fontSize: 14, fontWeight: '700', color: colors.accent },
  heroGhostBtn: {
    minHeight: 44,
    paddingHorizontal: 16,
    borderRadius: radii.default,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.45)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroGhostBtnText: { fontSize: 14, fontWeight: '600', color: '#FFFFFF' },
  sectionTitle: { fontSize: 15, fontWeight: '700', color: colors.onSurface },
  helperText: { fontSize: 12, color: colors.onSurfaceVariant },
  kpiRow: { flexDirection: 'row', gap: spacing.sm, alignItems: 'stretch' },
  kpiCard: { flex: 1, gap: 10, justifyContent: 'space-between' },
  kpiLabel: { fontSize: 12, fontWeight: '600', color: colors.onSurface },
  kpiNumber: { fontWeight: '700', color: colors.onSurface, fontVariant: ['tabular-nums'] },
  kpiStatus: { fontWeight: '700' },
  kpiSub: { fontSize: 12, color: colors.onSurfaceVariant },
  cardTitle: { fontSize: 15, fontWeight: '700', color: colors.onSurface },
  cardPermit: { fontSize: 12, fontWeight: '600', color: colors.secondary },
  cardSub: { fontSize: 12, color: colors.onSurfaceVariant, flex: 1 },
  durationText: { fontSize: 12, fontWeight: '600', color: colors.onSurface, fontVariant: ['tabular-nums'] },
});
