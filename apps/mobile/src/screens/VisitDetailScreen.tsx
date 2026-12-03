import React from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useQuery } from '@tanstack/react-query';
import { formatAddisAbabaDateTime, formatDuration } from '@repo/validation';
import { Card, NoticeBanner, StateNotice, VisitStatusBadge } from '../components/ui';
import { apiClient } from '../lib/api';
import type { RootStackParamList } from '../navigation/types';
import { colors, spacing } from '../theme/tokens';

export function VisitDetailScreen({
  route,
}: NativeStackScreenProps<RootStackParamList, 'VisitDetail'>) {
  const { visitId } = route.params;

  const query = useQuery({
    queryKey: ['visits', 'detail', visitId],
    queryFn: () => apiClient.visits.get(visitId),
  });

  if (query.isLoading) {
    return (
      <View style={styles.root}>
        <View style={{ padding: spacing.md }}>
          <StateNotice kind="loading" message="Loading report details..." />
        </View>
      </View>
    );
  }

  if (query.isError || !query.data) {
    return (
      <View style={styles.root}>
        <View style={{ padding: spacing.md }}>
          <StateNotice
            kind="error"
            message="Unable to load site visit report."
            onRetry={() => void query.refetch()}
          />
        </View>
      </View>
    );
  }

  const visit = query.data;

  return (
    <ScrollView style={styles.root} contentContainerStyle={styles.body}>
      <Card style={{ gap: spacing.sm }}>
        <View style={styles.rowBetween}>
          <Text style={[styles.title, { flex: 1 }]}>{visit.siteName}</Text>
          <VisitStatusBadge status={visit.status} />
        </View>
        <Text style={styles.subtitle}>Employee: {visit.employeeName}</Text>
        <View style={styles.kvRow}>
          <Text style={styles.k}>Permit Number</Text>
          <Text style={styles.v}>{visit.permitNumber}</Text>
        </View>
        <View style={styles.kvRow}>
          <Text style={styles.k}>Address</Text>
          <Text style={styles.v}>{visit.siteAddress}</Text>
        </View>
        <View style={styles.kvRow}>
          <Text style={styles.k}>Sub-city / Woreda</Text>
          <Text style={styles.v}>
            {visit.subCity}, Woreda {visit.woreda}
          </Text>
        </View>
        <View style={styles.kvRow}>
          <Text style={styles.k}>Purpose</Text>
          <Text style={styles.v}>{visit.purpose}</Text>
        </View>
        <View style={styles.kvRow}>
          <Text style={styles.k}>Started (Eth. Time)</Text>
          <Text style={styles.v}>{formatAddisAbabaDateTime(visit.startedAt)}</Text>
        </View>
        <View style={styles.kvRow}>
          <Text style={styles.k}>Finished (Eth. Time)</Text>
          <Text style={styles.v}>
            {visit.finishedAt ? formatAddisAbabaDateTime(visit.finishedAt) : 'Not finished'}
          </Text>
        </View>
        <View style={styles.kvRow}>
          <Text style={styles.k}>Duration</Text>
          <Text style={styles.v}>{formatDuration(visit.startedAt, visit.finishedAt)}</Text>
        </View>
        {visit.notes ? (
          <View style={styles.block}>
            <Text style={styles.k}>Notes</Text>
            <Text style={styles.blockText}>{visit.notes}</Text>
          </View>
        ) : null}
        {visit.completionNotes ? (
          <View style={styles.block}>
            <Text style={styles.k}>Completion Notes</Text>
            <Text style={styles.blockText}>{visit.completionNotes}</Text>
          </View>
        ) : null}
      </Card>

      {visit.forceCloseReason ? (
        <NoticeBanner
          variant="warning"
          icon="gavel"
          title={`Force-Closed by ${visit.forceClosedByName ?? 'Admin'}`}
          message={`${visit.forceCloseReason} (${visit.forceClosedAt ? formatAddisAbabaDateTime(visit.forceClosedAt) : ''})`}
        />
      ) : null}

      {visit.cancelReason ? (
        <NoticeBanner
          variant="error"
          icon="cancel"
          title={`Cancelled by ${visit.cancelledByName ?? 'User'}`}
          message={visit.cancelReason}
        />
      ) : null}

      {visit.correctionReason ? (
        <NoticeBanner
          variant="info"
          icon="edit-calendar"
          title={`Timestamps Corrected by ${visit.correctedByName ?? 'Admin'}`}
          message={`Reason: ${visit.correctionReason}. Original start: ${
            visit.originalStartedAt ? formatAddisAbabaDateTime(visit.originalStartedAt) : 'N/A'
          }`}
        />
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
  body: { padding: spacing.md, gap: spacing.md },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  title: { fontSize: 18, fontWeight: '700', color: colors.onSurface },
  subtitle: { fontSize: 13, color: colors.secondary, fontWeight: '600' },
  kvRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: spacing.sm,
    paddingVertical: 4,
    borderBottomWidth: 1,
    borderBottomColor: colors.surfaceContainer,
  },
  k: { fontSize: 12, color: colors.onSurfaceVariant },
  v: { fontSize: 13, color: colors.onSurface, flex: 1, textAlign: 'right', fontWeight: '500' },
  block: { paddingTop: spacing.xs, gap: 4 },
  blockText: { fontSize: 13, color: colors.onSurface, lineHeight: 19 },
});
