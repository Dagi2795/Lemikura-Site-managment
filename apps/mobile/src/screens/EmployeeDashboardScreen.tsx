import React from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { PERMISSION_KEYS } from '@repo/shared-types';
import {
  formatAddisAbabaTime,
  formatDuration,
  formatEthiopianDate,
  getEthiopianGreeting,
} from '@repo/validation';
import {
  Badge,
  Button,
  Card,
  SafeTopHeader,
  StateNotice,
  VisitStatusBadge,
  getInitials,
} from '../components/ui';
import { apiClient } from '../lib/api';
import { hasPermission, useAuthStore } from '../store/authStore';
import { colors, radii, spacing } from '../theme/tokens';

export function EmployeeDashboardScreen({
  navigation,
}: {
  navigation: { navigate: (route: string, params?: Record<string, unknown>) => void };
}) {
  const user = useAuthStore((s) => s.user);
  const canStart = hasPermission(user, PERMISSION_KEYS.VISITS_START);

  const myVisitsQuery = useQuery({
    queryKey: ['visits', 'my', 'dashboard'],
    queryFn: () => apiClient.visits.my({ page: 1, pageSize: 15 }),
  });

  const visits = myVisitsQuery.data?.items ?? [];
  const activeVisit = visits.find((v) => v.status === 'in_progress') ?? null;
  const completedCount = visits.filter((v) => v.status === 'completed').length;
  const recentVisits = visits.filter((v) => v.id !== activeVisit?.id).slice(0, 5);
  const primaryRole = user?.roles[0]?.name ?? 'Employee';
  const greeting = getEthiopianGreeting();
  const todayEc = formatEthiopianDate(new Date());

  return (
    <View style={styles.root}>
      {/* Top App Header */}
      <SafeTopHeader>
        <View style={styles.headerLeft}>
          <View style={styles.avatar}>
            <Text style={styles.avatarText}>{getInitials(user?.fullName ?? 'ET')}</Text>
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.greeting}>{greeting}</Text>
            <Text style={styles.userName} numberOfLines={1}>
              {user?.fullName}
            </Text>
            <Text style={styles.dateCaption}>{todayEc}</Text>
          </View>
        </View>
        <Badge label={primaryRole} variant="primary" />
      </SafeTopHeader>

      <ScrollView
        contentContainerStyle={styles.scrollBody}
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
              <Card accentBorder style={{ gap: spacing.md }}>
                <View style={styles.rowBetween}>
                  <Text style={styles.activeLabel}>ACTIVE SITE VISIT</Text>
                  <VisitStatusBadge status="in_progress" />
                </View>
                <Text style={styles.activeTitle}>{activeVisit.siteName}</Text>
                <View style={styles.metaGrid}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.metaCaption}>Permit No.</Text>
                    <Text style={styles.metaMono}>{activeVisit.permitNumber}</Text>
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.metaCaption}>Started (Eth. Time)</Text>
                    <Text style={styles.metaMono}>{formatAddisAbabaTime(activeVisit.startedAt)}</Text>
                  </View>
                </View>
                <View style={styles.buttonRow}>
                  <Button
                    label="Manage / Finish"
                    variant="accent"
                    icon="check-circle-outline"
                    style={{ flex: 1 }}
                    onPress={() => navigation.navigate('ActiveVisit', { visitId: activeVisit.id })}
                  />
                  <Button
                    label="Details"
                    variant="secondary"
                    onPress={() => navigation.navigate('VisitDetail', { visitId: activeVisit.id })}
                  />
                </View>
              </Card>
            ) : null}

            {canStart ? (
              <Card style={{ gap: spacing.sm }}>
                <Text style={styles.sectionTitle}>New Site Visit</Text>
                <Text style={styles.helperText}>
                  {activeVisit
                    ? 'Finish or cancel your active visit before starting a new one.'
                    : 'Enter manual building permit and Lemi Kura woreda details.'}
                </Text>
                <Button
                  label="Start Site Visit"
                  icon="add-location-alt"
                  disabled={Boolean(activeVisit)}
                  onPress={() => navigation.navigate('StartSiteVisit')}
                />
              </Card>
            ) : null}

            {/* Touchable Summary Metrics */}
            <View style={styles.kpiRow}>
              <Pressable style={{ flex: 1 }} onPress={() => navigation.navigate('MyVisits')}>
                <Card style={styles.kpiCard}>
                  <Text style={styles.kpiLabel}>Completed Visits</Text>
                  <Text style={styles.kpiNumber}>{completedCount}</Text>
                  <Text style={[styles.kpiSub, { color: colors.success }]}>Tap to view history</Text>
                </Card>
              </Pressable>
              <Pressable
                style={{ flex: 1 }}
                onPress={() => {
                  if (activeVisit) {
                    navigation.navigate('ActiveVisit', { visitId: activeVisit.id });
                  } else if (canStart) {
                    navigation.navigate('StartSiteVisit');
                  }
                }}
              >
                <Card style={styles.kpiCard}>
                  <Text style={styles.kpiLabel}>Current Status</Text>
                  <Text
                    style={[
                      styles.kpiStatus,
                      { color: activeVisit ? colors.accent : colors.onSurface },
                    ]}
                  >
                    {activeVisit ? 'On Site' : 'Available'}
                  </Text>
                  <Text style={styles.kpiSub} numberOfLines={1}>
                    {activeVisit
                      ? `${activeVisit.subCity}, Woreda ${activeVisit.woreda}`
                      : 'Tap to start visit'}
                  </Text>
                </Card>
              </Pressable>
            </View>

            {/* Recent History */}
            <View style={{ gap: spacing.sm }}>
              <View style={styles.rowBetween}>
                <Text style={styles.sectionTitle}>Recent Visit History</Text>
                <Pressable onPress={() => navigation.navigate('MyVisits')}>
                  <Text style={styles.linkText}>View All</Text>
                </Pressable>
              </View>

              {recentVisits.length === 0 ? (
                <StateNotice kind="empty" message="No previous site visits recorded yet." />
              ) : (
                recentVisits.map((visit) => (
                  <Pressable
                    key={visit.id}
                    onPress={() => navigation.navigate('VisitDetail', { visitId: visit.id })}
                  >
                    <Card style={{ gap: 4 }}>
                      <View style={styles.rowBetween}>
                        <Text style={[styles.cardTitle, { flex: 1 }]} numberOfLines={1}>
                          {visit.siteName}
                        </Text>
                        <VisitStatusBadge status={visit.status} />
                      </View>
                      <Text style={styles.cardSub}>
                        {visit.subCity}, Woreda {visit.woreda} ·{' '}
                        {formatDuration(visit.startedAt, visit.finishedAt)}
                      </Text>
                    </Card>
                  </Pressable>
                ))
              )}
            </View>
          </>
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: colors.background,
  },
  header: {
    backgroundColor: colors.surfaceLowest,
    borderBottomWidth: 1,
    borderBottomColor: colors.outlineVariant,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    flex: 1,
  },
  avatar: {
    width: 40,
    height: 40,
    borderRadius: radii.full,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: {
    color: colors.onPrimary,
    fontWeight: '700',
    fontSize: 14,
  },
  greeting: {
    fontSize: 12,
    color: colors.onSurfaceVariant,
  },
  userName: {
    fontSize: 16,
    fontWeight: '700',
    color: colors.onSurface,
  },
  dateCaption: {
    fontSize: 11,
    color: colors.secondary,
    fontWeight: '600',
  },
  scrollBody: {
    padding: spacing.md,
    gap: spacing.md,
  },
  rowBetween: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  activeLabel: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.accent,
    letterSpacing: 0.6,
  },
  activeTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: colors.onSurface,
  },
  metaGrid: {
    flexDirection: 'row',
    gap: spacing.sm,
    backgroundColor: colors.surfaceLow,
    borderWidth: 1,
    borderColor: colors.outlineVariant,
    borderRadius: radii.default,
    padding: spacing.sm,
  },
  metaCaption: {
    fontSize: 11,
    color: colors.onSurfaceVariant,
  },
  metaMono: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.onSurface,
  },
  buttonRow: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: colors.onSurface,
  },
  helperText: {
    fontSize: 12,
    color: colors.onSurfaceVariant,
  },
  kpiRow: {
    flexDirection: 'row',
    gap: spacing.sm,
    alignItems: 'stretch',
  },
  kpiCard: {
    flex: 1,
    gap: 4,
    justifyContent: 'space-between',
  },
  kpiLabel: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.onSurfaceVariant,
  },
  kpiNumber: {
    fontSize: 28,
    fontWeight: '700',
    color: colors.onSurface,
  },
  kpiStatus: {
    fontSize: 18,
    fontWeight: '700',
  },
  kpiSub: {
    fontSize: 12,
    color: colors.onSurfaceVariant,
  },
  linkText: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.secondary,
  },
  cardTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: colors.onSurface,
  },
  cardSub: {
    fontSize: 12,
    color: colors.onSurfaceVariant,
  },
});
