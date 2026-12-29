import React, { useState } from 'react';
import {
  Pressable,
  RefreshControl,
  ScrollView,
  Text,
  View,
} from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { PERMISSION_KEYS, type VisitStatus } from '@repo/shared-types';
import { formatAddisAbabaDateTime, formatDuration } from '@repo/validation';
import {
  Badge,
  Button,
  Card,
  Chip,
  IconBox,
  ModalDialog,
  NoticeBanner,
  ResponsiveGrid,
  ResponsiveScrollBody,
  SafeTopHeader,
  SearchBar,
  StateNotice,
  VisitStatusBadge,
} from '../components/ui';
import {
  apiClient,
  downloadAndShareVisitExport,
  downloadVisitExportToDevice,
} from '../lib/api';
import { hasPermission, useAuthStore } from '../store/authStore';
import { useManualRefresh, useResponsiveLayout } from '../theme/responsive';
import { colors, radii, spacing, createThemedStyles } from '../theme/tokens';

export function MyVisitsScreen({
  navigation,
}: {
  navigation: { navigate: (route: string, params?: Record<string, unknown>) => void };
}) {
  const styles = useStyles();
  const user = useAuthStore((s) => s.user);
  const queryClient = useQueryClient();
  const canExport = hasPermission(user, PERMISSION_KEYS.EXPORTS_CREATE);
  const { twoColWhenTablet } = useResponsiveLayout();
  const tabletCardFlex = twoColWhenTablet > 1 ? { flex: 1 } : undefined;
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState<VisitStatus | undefined>(undefined);
  const [exportModalOpen, setExportModalOpen] = useState(false);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [exportFeedback, setExportFeedback] = useState<{
    kind: 'success' | 'error';
    text: string;
  } | null>(null);

  const query = useQuery({
    queryKey: ['visits', 'my', { search, status }],
    queryFn: () =>
      apiClient.visits.my({
        search: search.trim() || undefined,
        status,
        page: 1,
        pageSize: 50,
      }),
  });

  async function runExport(mode: 'download' | 'share', format: 'csv' | 'pdf' | 'xlsx') {
    setExportFeedback(null);
    setBusyAction(`${mode}-${format}`);
    const exportFilters = {
      search: search.trim() || undefined,
      status,
    };
    try {
      if (mode === 'download') {
        const saved = await downloadVisitExportToDevice(format, exportFilters);
        setExportModalOpen(false);
        setExportFeedback({
          kind: 'success',
          text: `Downloaded ${saved.fileName} to your device.`,
        });
      } else {
        setExportModalOpen(false);
        await downloadAndShareVisitExport(format, exportFilters);
      }
      await queryClient.invalidateQueries({ queryKey: ['auditLogs'] });
    } catch (error) {
      setExportModalOpen(false);
      setExportFeedback({
        kind: 'error',
        text: error instanceof Error ? error.message : 'Export failed.',
      });
    } finally {
      setBusyAction(null);
    }
  }

  const items = query.data?.items ?? [];

  const manualRefresh = useManualRefresh(() => query.refetch());

  return (
    <View style={styles.root}>
      <SafeTopHeader
        title="My Visits"
        subtitle={`${query.data?.total ?? 0} total records · Ethiopian Time`}
        icon="history"
        tone="primary"
        rightElement={
          canExport ? (
            <Button
              label="Export"
              icon="download"
              compact
              onPress={() => setExportModalOpen(true)}
            />
          ) : (
            <Badge label={`${query.data?.total ?? 0}`} variant="primary" />
          )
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
            onChangeText={setSearch}
            placeholder="Search site name or permit number..."
          />
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.chipRow}
          >
            <Chip label="All" icon="list-alt" selected={!status} onPress={() => setStatus(undefined)} />
            <Chip
              label="In Progress"
              icon="timelapse"
              selected={status === 'in_progress'}
              onPress={() => setStatus('in_progress')}
            />
            <Chip
              label="Completed"
              icon="check-circle-outline"
              selected={status === 'completed'}
              onPress={() => setStatus('completed')}
            />
            <Chip
              label="Cancelled"
              icon="cancel"
              selected={status === 'cancelled'}
              onPress={() => setStatus('cancelled')}
            />
          </ScrollView>
          {exportFeedback ? (
            <NoticeBanner
              variant={exportFeedback.kind === 'success' ? 'success' : 'error'}
              icon={exportFeedback.kind === 'success' ? 'check-circle' : 'error-outline'}
              message={exportFeedback.text}
            />
          ) : null}
        </View>
        {query.isLoading ? (
          <StateNotice kind="loading" message="Loading visit history..." />
        ) : query.isError ? (
          <StateNotice kind="error" message="Failed to load visits." onRetry={() => void query.refetch()} />
        ) : items.length === 0 ? (
          <StateNotice kind="empty" message="No site visits match your search or filter." />
        ) : (
          <ResponsiveGrid columns={twoColWhenTablet}>
            {items.map((visit) => {
              const isActive = visit.status === 'in_progress';
              const iconTone = isActive ? 'accent' : visit.status === 'completed' ? 'success' : 'error';
              return (
                <Pressable
                  key={visit.id}
                  style={tabletCardFlex}
                  onPress={() =>
                    navigation.navigate(
                      isActive ? 'ActiveVisit' : 'VisitDetail',
                      { visitId: visit.id },
                    )
                  }
                >
                  <Card accentBorder={isActive} style={[tabletCardFlex, { gap: 10 }]}>
                    <View style={styles.rowBetween}>
                      <View style={styles.titleRow}>
                        <IconBox icon="business" tone={iconTone} size="sm" />
                        <View style={{ flex: 1, minWidth: 0 }}>
                          <Text style={styles.cardTitle} numberOfLines={2}>
                            {visit.siteName}
                          </Text>
                          <Text style={styles.permitText} numberOfLines={1}>
                            {visit.ticketNumber} · {visit.permitNumber}
                          </Text>
                        </View>
                      </View>
                      <VisitStatusBadge status={visit.status} />
                    </View>

                    <View style={styles.metaStrip}>
                      <View style={[styles.metaItem, { flex: 1, minWidth: 0 }]}>
                        <MaterialIcons name="place" size={14} color={colors.onSurfaceVariant} />
                        <Text style={styles.cardSub} numberOfLines={1}>
                          {visit.subCity}, Woreda {visit.woreda}
                        </Text>
                      </View>
                      <View style={styles.metaItem}>
                        <MaterialIcons name="schedule" size={14} color={colors.secondary} />
                        <Text style={styles.durationText}>
                          {visit.finishedAt
                            ? formatDuration(visit.startedAt, visit.finishedAt)
                            : visit.status === 'cancelled'
                              ? 'Cancelled'
                              : 'Ongoing'}
                        </Text>
                      </View>
                    </View>

                    <View style={styles.rowBetween}>
                      <Text style={styles.timeSub} numberOfLines={1}>
                        {formatAddisAbabaDateTime(visit.startedAt, 'am')}
                        {visit.status === 'cancelled' && visit.cancelReason
                          ? ` · ${visit.cancelReason}`
                          : ''}
                      </Text>
                      <MaterialIcons name="chevron-right" size={18} color={colors.outline} />
                    </View>
                  </Card>
                </Pressable>
              );
            })}
          </ResponsiveGrid>
        )}
      </ResponsiveScrollBody>

      <ModalDialog
        visible={exportModalOpen}
        title="Export My Reports"
        subtitle={`${query.data?.total ?? 0} records${status ? ` · ${status.replace('_', ' ')}` : ''}`}
        onClose={() => setExportModalOpen(false)}
      >
        <Button
          label="Download PDF (Table Report)"
          icon="picture-as-pdf"
          loading={busyAction === 'download-pdf'}
          onPress={() => void runExport('download', 'pdf')}
        />
        <Button
          label="Download Excel (.xlsx)"
          variant="accent"
          icon="grid-on"
          loading={busyAction === 'download-xlsx'}
          onPress={() => void runExport('download', 'xlsx')}
        />
        <Button
          label="Share PDF"
          variant="secondary"
          icon="share"
          loading={busyAction === 'share-pdf'}
          onPress={() => void runExport('share', 'pdf')}
        />
        <Button
          label="Share Excel (.xlsx)"
          variant="secondary"
          icon="share"
          loading={busyAction === 'share-xlsx'}
          onPress={() => void runExport('share', 'xlsx')}
        />
        <Button
          label="Download CSV"
          variant="secondary"
          icon="table-view"
          loading={busyAction === 'download-csv'}
          onPress={() => void runExport('download', 'csv')}
        />
      </ModalDialog>
    </View>
  );
}

const useStyles = createThemedStyles((colors) => ({
  root: { flex: 1, backgroundColor: colors.background },
  chipRow: { flexDirection: 'row', gap: spacing.xs, paddingRight: spacing.sm },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1, minWidth: 0 },
  cardTitle: { fontSize: 15, fontWeight: '700', color: colors.onSurface },
  permitText: { fontSize: 12, fontWeight: '600', color: colors.secondary },
  metaStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: colors.surfaceLow,
    borderWidth: 1,
    borderColor: colors.outlineVariant,
    borderRadius: radii.default,
    paddingHorizontal: 10,
    paddingVertical: 7,
    gap: 8,
  },
  metaItem: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  cardSub: { fontSize: 12, color: colors.onSurfaceVariant, flexShrink: 1 },
  durationText: { fontSize: 12, fontWeight: '700', color: colors.onSurface, fontVariant: ['tabular-nums'] },
  timeSub: { fontSize: 12, color: colors.onSurfaceVariant, flex: 1 },
}));
