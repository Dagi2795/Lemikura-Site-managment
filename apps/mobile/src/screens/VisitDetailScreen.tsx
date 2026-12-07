import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useQuery } from '@tanstack/react-query';
import { formatAddisAbabaDateTime, formatDuration } from '@repo/validation';
import {
  Avatar,
  Badge,
  Card,
  InfoRow,
  NoticeBanner,
  ResponsiveScrollBody,
  StateNotice,
  VisitStatusBadge,
} from '../components/ui';
import { apiClient } from '../lib/api';
import type { RootStackParamList } from '../navigation/types';
import { colors, radii, spacing } from '../theme/tokens';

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
        <ResponsiveScrollBody form>
          <StateNotice kind="loading" message="Loading report details..." />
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
            message="Unable to load site visit report."
            onRetry={() => void query.refetch()}
          />
        </ResponsiveScrollBody>
      </View>
    );
  }

  const visit = query.data;

  return (
    <View style={styles.root}>
      <ResponsiveScrollBody form>
        <Card tone={visit.status === 'in_progress' ? 'accent' : 'primary'} style={{ gap: spacing.sm }}>
          <View style={styles.rowBetween}>
            <View style={styles.personRow}>
              <Avatar
                name={visit.employeeName}
                size="md"
                variant={visit.status === 'in_progress' ? 'accent' : 'primary'}
              />
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={styles.empLabel} numberOfLines={1}>{visit.employeeName}</Text>
                <Text style={styles.title}>{visit.siteName}</Text>
              </View>
            </View>
            <VisitStatusBadge status={visit.status} />
          </View>

          <View style={styles.pillRow}>
            <Badge label={visit.permitNumber} variant="primary" />
            <Badge
              label={formatDuration(visit.startedAt, visit.finishedAt)}
              variant={visit.status === 'completed' ? 'success' : 'neutral'}
            />
          </View>
        </Card>

        <Card style={{ gap: 2 }}>
          <Text style={styles.sectionTitle}>Location &amp; Inspection Timeline</Text>
          {visit.projectName && visit.projectStepNumber ? (
            <InfoRow
              label="Project Step"
              value={`${visit.projectName} · Step ${visit.projectStepNumber}`}
              icon="account-tree"
              valueColor={colors.secondary}
            />
          ) : null}
          <InfoRow label="Permit Number" value={visit.permitNumber} icon="confirmation-number" mono />
          <InfoRow label="Address" value={visit.siteAddress} icon="place" />
          <InfoRow
            label="Sub-city / Woreda"
            value={`${visit.subCity}, Woreda ${visit.woreda}`}
            icon="location-city"
          />
          <InfoRow label="Purpose" value={visit.purpose} icon="assignment" />
          <InfoRow
            label="Started (Eth. Time)"
            value={formatAddisAbabaDateTime(visit.startedAt, 'am')}
            icon="login"
            mono
          />
          <InfoRow
            label="Finished (Eth. Time)"
            value={visit.finishedAt ? formatAddisAbabaDateTime(visit.finishedAt, 'am') : 'Not finished'}
            icon="logout"
            mono
          />
          <InfoRow
            label="Total Duration"
            value={formatDuration(visit.startedAt, visit.finishedAt)}
            icon="timer"
            mono
            valueColor={colors.primary}
            hideDivider
          />
        </Card>

        {visit.notes || visit.completionNotes ? (
          <Card style={{ gap: spacing.sm }}>
            <Text style={styles.sectionTitle}>Field Notes</Text>
            {visit.notes ? (
              <View style={styles.noteBox}>
                <Text style={styles.noteLabel}>Inspection Scope Notes</Text>
                <Text style={styles.blockText}>{visit.notes}</Text>
              </View>
            ) : null}
            {visit.completionNotes ? (
              <View style={[styles.noteBox, { borderColor: '#A7F3D0', backgroundColor: '#F0FDF9' }]}>
                <Text style={[styles.noteLabel, { color: colors.accent }]}>Completion Summary</Text>
                <Text style={styles.blockText}>{visit.completionNotes}</Text>
              </View>
            ) : null}
          </Card>
        ) : null}

        {visit.forceCloseReason ? (
          <NoticeBanner
            variant="warning"
            icon="gavel"
            title={`Force-Closed by ${visit.forceClosedByName ?? 'Admin'}`}
            message={`${visit.forceCloseReason} (${visit.forceClosedAt ? formatAddisAbabaDateTime(visit.forceClosedAt, 'am') : ''})`}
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
              visit.originalStartedAt ? formatAddisAbabaDateTime(visit.originalStartedAt, 'am') : 'N/A'
            }`}
          />
        ) : null}
      </ResponsiveScrollBody>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
  rowBetween: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: 8 },
  personRow: { flexDirection: 'row', alignItems: 'center', gap: 12, flex: 1, minWidth: 0 },
  empLabel: { fontSize: 12, fontWeight: '700', color: colors.secondary },
  title: { fontSize: 18, fontWeight: '700', color: colors.onSurface },
  pillRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs, paddingTop: 2 },
  sectionTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: colors.primary,
    marginBottom: 4,
  },
  noteBox: {
    backgroundColor: colors.surfaceLow,
    borderWidth: 1,
    borderColor: colors.outlineVariant,
    borderRadius: radii.default,
    padding: spacing.sm,
    gap: 4,
  },
  noteLabel: { fontSize: 11, fontWeight: '700', color: colors.onSurfaceVariant, textTransform: 'uppercase' },
  blockText: { fontSize: 13, color: colors.onSurface, lineHeight: 19 },
});
