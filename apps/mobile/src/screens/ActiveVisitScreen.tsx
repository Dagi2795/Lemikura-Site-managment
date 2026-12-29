import React, { useEffect, useState } from 'react';
import { Text, View } from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  formatAddisAbabaDateTime,
  formatAddisAbabaTime,
  formatDuration,
  formatElapsedTimer,
  mandatoryReasonSchema,
} from '@repo/validation';
import { ApiClientError } from '@repo/api-client';
import {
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
import { useResponsiveLayout } from '../theme/responsive';
import { cardShadow, colors, radii, spacing, createThemedStyles } from '../theme/tokens';

export function ActiveVisitScreen({
  route,
  navigation,
}: NativeStackScreenProps<RootStackParamList, 'ActiveVisit'>) {
  const styles = useStyles();
  const { visitId } = route.params;
  const queryClient = useQueryClient();
  const { scaleSize } = useResponsiveLayout();
  const [nowMs, setNowMs] = useState(Date.now());
  const [finishVisible, setFinishVisible] = useState(false);
  const [cancelVisible, setCancelVisible] = useState(false);
  const [completionNotes, setCompletionNotes] = useState('');
  const [cancelReason, setCancelReason] = useState('');
  const [cancelErr, setCancelErr] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const visitQuery = useQuery({
    queryKey: ['visits', 'detail', visitId],
    queryFn: () => apiClient.visits.get(visitId),
  });

  useEffect(() => {
    const timer = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  async function handleConfirmFinish() {
    setSubmitting(true);
    setActionError(null);
    try {
      await apiClient.visits.finish(visitId, { completionNotes });
      setFinishVisible(false);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['visits'] }),
        queryClient.invalidateQueries({ queryKey: ['projects'] }),
        queryClient.invalidateQueries({ queryKey: ['auditLogs'] }),
      ]);
      navigation.goBack();
    } catch (error) {
      setActionError(error instanceof ApiClientError ? error.message : 'Could not finish visit.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleConfirmCancel() {
    setCancelErr(null);
    const parsed = mandatoryReasonSchema.safeParse({ reason: cancelReason });
    if (!parsed.success) {
      setCancelErr(parsed.error.errors[0]?.message ?? 'Reason is required.');
      return;
    }

    setSubmitting(true);
    setActionError(null);
    try {
      await apiClient.visits.cancel(visitId, parsed.data.reason);
      setCancelVisible(false);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['visits'] }),
        queryClient.invalidateQueries({ queryKey: ['projects'] }),
        queryClient.invalidateQueries({ queryKey: ['auditLogs'] }),
      ]);
      navigation.goBack();
    } catch (error) {
      setCancelErr(error instanceof ApiClientError ? error.message : 'Could not cancel visit.');
    } finally {
      setSubmitting(false);
    }
  }

  if (visitQuery.isLoading) {
    return (
      <View style={styles.root}>
        <ResponsiveScrollBody form>
          <StateNotice kind="loading" message="Loading active site visit..." />
        </ResponsiveScrollBody>
      </View>
    );
  }

  if (visitQuery.isError || !visitQuery.data) {
    return (
      <View style={styles.root}>
        <ResponsiveScrollBody form>
          <StateNotice
            kind="error"
            message="Failed to load active site visit."
            onRetry={() => void visitQuery.refetch()}
          />
        </ResponsiveScrollBody>
      </View>
    );
  }

  const visit = visitQuery.data;

  return (
    <View style={styles.root}>
      <ResponsiveScrollBody form>
        <View style={[styles.timerBanner, cardShadow]}>
          <View style={styles.bannerTop}>
            <View style={styles.livePill}>
              <View style={styles.liveDot} />
              <Text style={styles.livePillText}>LIVE SESSION</Text>
            </View>
            <VisitStatusBadge status={visit.status} />
          </View>

          <Text style={styles.timerLabel}>Elapsed Visit Duration</Text>
          <Text style={[styles.timerClock, { fontSize: scaleSize(34) }]}>
            {formatElapsedTimer(visit.startedAt, nowMs)}
          </Text>

          <View style={styles.startedPill}>
            <Text style={styles.timerSub}>Started {formatAddisAbabaDateTime(visit.startedAt, 'am')}</Text>
          </View>
        </View>

        <Card style={{ gap: spacing.xs }}>
          <View style={styles.cardHeader}>
            <Text style={styles.caption}>Site / Project Name</Text>
            <Text style={styles.siteTitle}>{visit.siteName}</Text>
          </View>

          <InfoRow label="Ticket Number" value={visit.ticketNumber} icon="qr-code-2" mono />
          <InfoRow label="Building Permit" value={visit.permitNumber} icon="confirmation-number" mono />
          {visit.projectName && visit.projectStepNumber ? (
            <InfoRow
              label="Project Step"
              value={`${visit.projectCode ? `${visit.projectCode} · ` : ''}${visit.projectName} · Step ${visit.projectStepNumber}`}
              icon="account-tree"
              valueColor={colors.secondary}
            />
          ) : null}
          <InfoRow label="Site Address" value={visit.siteAddress} icon="place" />
          <InfoRow
            label="Sub-city & Woreda"
            value={`${visit.subCity}, Woreda ${visit.woreda}`}
            icon="location-city"
          />
          <InfoRow
            label="Start Time (Eth.)"
            value={formatAddisAbabaTime(visit.startedAt, 'am')}
            icon="schedule"
            mono
          />
          <InfoRow
            label="Purpose"
            value={visit.purpose}
            icon="assignment"
            hideDivider={!visit.notes && !(visit.moneyRequested !== null && visit.moneyRequested !== undefined)}
          />
          {visit.moneyRequested !== null && visit.moneyRequested !== undefined ? (
            <InfoRow
              label="Money Requested"
              value={`${visit.moneyRequested.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ETB`}
              icon="payments"
              mono
              valueColor={colors.primary}
              hideDivider={!visit.notes}
            />
          ) : null}

          {visit.notes ? (
            <View style={styles.notesBlock}>
              <Text style={styles.caption}>Visit Notes</Text>
              <Text style={styles.notesText}>{visit.notes}</Text>
            </View>
          ) : null}
        </Card>

        {actionError ? (
          <NoticeBanner variant="error" icon="error-outline" message={actionError} />
        ) : null}

        {visit.status === 'in_progress' ? (
          <View style={{ gap: spacing.sm }}>
            <Button
              label="Finish Visit"
              variant="accent"
              icon="task-alt"
              onPress={() => setFinishVisible(true)}
            />
            <Button
              label="Cancel Visit"
              variant="destructive"
              icon="cancel"
              onPress={() => setCancelVisible(true)}
            />
          </View>
        ) : null}
      </ResponsiveScrollBody>

      <ModalDialog
        visible={finishVisible}
        title="Finish Site Visit"
        subtitle="Timestamps are system-locked and recorded by the server."
        onClose={() => setFinishVisible(false)}
        footer={
          <>
            <Button label="Back" variant="secondary" onPress={() => setFinishVisible(false)} />
            <Button
              label="Confirm Finish"
              variant="accent"
              icon="check"
              loading={submitting}
              onPress={handleConfirmFinish}
            />
          </>
        }
      >
        <View style={styles.summaryBox}>
          <InfoRow label="Start Time (Eth.)" value={formatAddisAbabaTime(visit.startedAt, 'am')} mono />
          <InfoRow
            label="Elapsed Duration"
            value={formatDuration(visit.startedAt, null, nowMs)}
            valueColor={colors.accent}
            mono
            hideDivider
          />
        </View>
        <TextField
          label="Completion notes (optional)"
          icon="notes"
          multiline
          placeholder="Summary of findings or follow-up..."
          value={completionNotes}
          onChangeText={setCompletionNotes}
        />
      </ModalDialog>

      <ModalDialog
        visible={cancelVisible}
        title="Cancel Active Visit"
        titleColor={colors.error}
        subtitle="Cancelled visit records remain in the system for audit purposes."
        onClose={() => setCancelVisible(false)}
        footer={
          <>
            <Button label="Keep Active" variant="secondary" onPress={() => setCancelVisible(false)} />
            <Button
              label="Confirm Cancel"
              variant="destructive"
              icon="close"
              loading={submitting}
              onPress={handleConfirmCancel}
            />
          </>
        }
      >
        <TextField
          label="Reason for cancellation"
          required
          multiline
          placeholder="e.g. Site closed / access denied by contractor"
          value={cancelReason}
          onChangeText={setCancelReason}
          error={cancelErr}
        />
      </ModalDialog>
    </View>
  );
}

const useStyles = createThemedStyles((colors) => ({
  root: { flex: 1, backgroundColor: colors.background },
  timerBanner: {
    backgroundColor: colors.heroSurface,
    borderWidth: 1,
    borderColor: colors.heroBorder,
    borderRadius: radii.lg,
    padding: spacing.lg,
    alignItems: 'center',
    gap: 8,
  },
  bannerTop: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 4,
  },
  livePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(255,255,255,0.16)',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: radii.full,
  },
  liveDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: '#34D399' },
  livePillText: { fontSize: 11, fontWeight: '700', color: '#FFFFFF', letterSpacing: 0.6 },
  timerLabel: { fontSize: 12, fontWeight: '600', color: '#C7D2FE' },
  timerClock: {
    fontWeight: '700',
    color: '#FFFFFF',
    fontVariant: ['tabular-nums'],
    letterSpacing: 1,
  },
  startedPill: {
    backgroundColor: 'rgba(255,255,255,0.12)',
    borderRadius: radii.full,
    paddingHorizontal: 12,
    paddingVertical: 5,
  },
  timerSub: { fontSize: 12, fontWeight: '600', color: '#E0E7FF', textAlign: 'center' },
  cardHeader: {
    paddingBottom: spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: colors.outlineVariant,
    gap: 2,
    marginBottom: 4,
  },
  caption: { fontSize: 11, fontWeight: '700', color: colors.onSurfaceVariant, textTransform: 'uppercase' },
  siteTitle: { fontSize: 18, fontWeight: '700', color: colors.onSurface },
  notesBlock: {
    marginTop: spacing.xs,
    backgroundColor: colors.surfaceLow,
    borderRadius: radii.default,
    borderWidth: 1,
    borderColor: colors.outlineVariant,
    padding: spacing.sm,
    gap: 4,
  },
  notesText: { fontSize: 13, color: colors.onSurface, lineHeight: 19 },
  summaryBox: {
    backgroundColor: colors.surfaceLow,
    borderRadius: radii.default,
    borderWidth: 1,
    borderColor: colors.outlineVariant,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
  },
}));
