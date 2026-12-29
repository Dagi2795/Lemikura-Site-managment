import React, { useState } from 'react';
import { Text, View } from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { PERMISSION_KEYS } from '@repo/shared-types';
import { formatAddisAbabaDateTime, formatDuration } from '@repo/validation';
import { ApiClientError } from '@repo/api-client';
import {
  Avatar,
  Badge,
  Button,
  Card,
  InfoRow,
  ModalDialog,
  NoticeBanner,
  ResponsiveScrollBody,
  StateNotice,
  TextField,
  VisitStatusBadge,
} from '../components/ui';
import { apiClient } from '../lib/api';
import type { RootStackParamList } from '../navigation/types';
import { hasPermission, useAuthStore } from '../store/authStore';
import { colors, radii, spacing, createThemedStyles } from '../theme/tokens';

export function VisitDetailScreen({
  route,
  navigation,
}: NativeStackScreenProps<RootStackParamList, 'VisitDetail'>) {
  const styles = useStyles();
  const { visitId } = route.params;
  const user = useAuthStore((s) => s.user);
  const queryClient = useQueryClient();
  const canDeleteVisit = hasPermission(user, PERMISSION_KEYS.VISITS_DELETE);
  const canRestoreVisit = hasPermission(user, PERMISSION_KEYS.VISITS_RESTORE);

  const [deleteVisible, setDeleteVisible] = useState(false);
  const [deleteReason, setDeleteReason] = useState('');
  const [actionError, setActionError] = useState<string | null>(null);
  const [busyAction, setBusyAction] = useState(false);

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

  async function handleSoftDelete() {
    setActionError(null);
    setBusyAction(true);
    try {
      await apiClient.visits.softDelete(visitId, deleteReason.trim() || undefined);
      setDeleteVisible(false);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['visits'] }),
        queryClient.invalidateQueries({ queryKey: ['projects'] }),
        queryClient.invalidateQueries({ queryKey: ['auditLogs'] }),
      ]);
      navigation.goBack();
    } catch (error) {
      setActionError(error instanceof ApiClientError ? error.message : 'Soft delete failed.');
    } finally {
      setBusyAction(false);
    }
  }

  async function handleRestore() {
    setActionError(null);
    setBusyAction(true);
    try {
      const restored = await apiClient.visits.restore(visitId);
      queryClient.setQueryData(['visits', 'detail', visitId], restored);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['visits'] }),
        queryClient.invalidateQueries({ queryKey: ['projects'] }),
        queryClient.invalidateQueries({ queryKey: ['auditLogs'] }),
      ]);
    } catch (error) {
      setActionError(error instanceof ApiClientError ? error.message : 'Restore failed.');
    } finally {
      setBusyAction(false);
    }
  }

  return (
    <View style={styles.root}>
      <ResponsiveScrollBody form>
        {visit.deletedAt ? (
          <NoticeBanner
            variant="error"
            icon="delete-outline"
            title={`In Trash (Deleted by ${visit.deletedByName ?? 'Admin'})`}
            message={
              visit.deleteReason
                ? `Reason: ${visit.deleteReason}. Restore below to bring it back to reports.`
                : 'This report is soft-deleted and excluded from active totals and exports.'
            }
          />
        ) : null}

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
            <Badge label={visit.ticketNumber} variant="primary" />
            <Badge label={visit.permitNumber} variant="neutral" />
            <Badge
              label={formatDuration(visit.startedAt, visit.finishedAt)}
              variant={visit.status === 'completed' ? 'success' : 'neutral'}
            />
          </View>
        </Card>

        <Card style={{ gap: 2 }}>
          <Text style={styles.sectionTitle}>Location &amp; Inspection Timeline</Text>
          <InfoRow label="Ticket Number" value={visit.ticketNumber} icon="qr-code-2" mono />
          {visit.projectName && visit.projectStepNumber ? (
            <InfoRow
              label="Project Step"
              value={`${visit.projectCode ? `${visit.projectCode} · ` : ''}${visit.projectName} · Step ${visit.projectStepNumber}`}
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
          {visit.moneyRequested !== null && visit.moneyRequested !== undefined ? (
            <InfoRow
              label="Money Requested"
              value={`${visit.moneyRequested.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ETB`}
              icon="payments"
              mono
              valueColor={colors.primary}
            />
          ) : null}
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
              <View style={[styles.noteBox, { borderColor: colors.accentBorder, backgroundColor: colors.accentContainer }]}>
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

        {actionError && !deleteVisible ? (
          <NoticeBanner variant="error" icon="error-outline" message={actionError} />
        ) : null}

        {visit.deletedAt && canRestoreVisit ? (
          <Button
            label="Restore Report from Trash"
            icon="restore-from-trash"
            variant="accent"
            loading={busyAction}
            onPress={() => void handleRestore()}
          />
        ) : !visit.deletedAt && visit.status !== 'in_progress' && canDeleteVisit ? (
          <Button
            label="Move Report to Trash"
            icon="delete-outline"
            variant="destructive"
            onPress={() => {
              setDeleteReason('');
              setActionError(null);
              setDeleteVisible(true);
            }}
          />
        ) : null}
      </ResponsiveScrollBody>

      <ModalDialog
        visible={deleteVisible}
        title={`Move ${visit.ticketNumber} to Trash`}
        titleColor={colors.error}
        subtitle="Soft-deleted visit reports can be restored anytime from Trash."
        onClose={() => {
          if (!busyAction) setDeleteVisible(false);
        }}
        footer={
          <>
            <Button
              label="Cancel"
              variant="secondary"
              compact
              disabled={busyAction}
              onPress={() => setDeleteVisible(false)}
            />
            <Button
              label="Move to Trash"
              variant="destructive"
              icon="delete-outline"
              compact
              loading={busyAction}
              onPress={() => void handleSoftDelete()}
            />
          </>
        }
      >
        <TextField
          label="Reason (Optional)"
          icon="notes"
          placeholder="e.g. Duplicate submission or test entry"
          value={deleteReason}
          onChangeText={setDeleteReason}
          multiline
          numberOfLines={2}
        />
        {actionError ? (
          <NoticeBanner variant="error" icon="error-outline" message={actionError} />
        ) : null}
      </ModalDialog>
    </View>
  );
}

const useStyles = createThemedStyles((colors) => ({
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
}));
