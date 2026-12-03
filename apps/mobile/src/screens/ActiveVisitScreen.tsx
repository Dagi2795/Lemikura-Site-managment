import React, { useEffect, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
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
  ModalDialog,
  StateNotice,
  TextField,
  VisitStatusBadge,
} from '../components/ui';
import { apiClient } from '../lib/api';
import type { RootStackParamList } from '../navigation/types';
import { colors, radii, spacing } from '../theme/tokens';

export function ActiveVisitScreen({
  route,
  navigation,
}: NativeStackScreenProps<RootStackParamList, 'ActiveVisit'>) {
  const { visitId } = route.params;
  const queryClient = useQueryClient();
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
      await queryClient.invalidateQueries({ queryKey: ['visits'] });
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
      await queryClient.invalidateQueries({ queryKey: ['visits'] });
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
        <View style={{ padding: spacing.md }}>
          <StateNotice kind="loading" message="Loading active site visit..." />
        </View>
      </View>
    );
  }

  if (visitQuery.isError || !visitQuery.data) {
    return (
      <View style={styles.root}>
        <View style={{ padding: spacing.md }}>
          <StateNotice
            kind="error"
            message="Failed to load active site visit."
            onRetry={() => void visitQuery.refetch()}
          />
        </View>
      </View>
    );
  }

  const visit = visitQuery.data;

  return (
    <View style={styles.root}>
      <ScrollView contentContainerStyle={styles.body}>
        <View style={styles.headerRow}>
          <Text style={styles.screenHeading}>Active Site Visit</Text>
          <VisitStatusBadge status={visit.status} />
        </View>

        <View style={styles.timerBanner}>
          <Text style={styles.timerLabel}>Elapsed Visit Duration</Text>
          <Text style={styles.timerClock}>
            {formatElapsedTimer(visit.startedAt, nowMs)}
          </Text>
          <Text style={styles.timerSub}>Started {formatAddisAbabaDateTime(visit.startedAt)}</Text>
        </View>

        <Card style={{ gap: spacing.md }}>
          <View style={styles.cardHeader}>
            <Text style={styles.caption}>Site / Project Name</Text>
            <Text style={styles.siteTitle}>{visit.siteName}</Text>
          </View>

          <View style={styles.detailRow}>
            <Text style={styles.detailKey}>Building Permit No.</Text>
            <Text style={styles.detailMono}>{visit.permitNumber}</Text>
          </View>
          <View style={styles.detailRow}>
            <Text style={styles.detailKey}>Site Address</Text>
            <Text style={styles.detailVal}>{visit.siteAddress}</Text>
          </View>
          <View style={styles.detailRow}>
            <Text style={styles.detailKey}>Sub-city &amp; Woreda</Text>
            <Text style={styles.detailVal}>
              {visit.subCity}, Woreda {visit.woreda}
            </Text>
          </View>
          <View style={styles.detailRow}>
            <Text style={styles.detailKey}>Start Time (Eth.)</Text>
            <Text style={styles.detailMono}>{formatAddisAbabaTime(visit.startedAt)}</Text>
          </View>
          <View style={styles.detailRow}>
            <Text style={styles.detailKey}>Purpose</Text>
            <Text style={styles.detailVal}>{visit.purpose}</Text>
          </View>

          {visit.notes ? (
            <View style={styles.notesBlock}>
              <Text style={styles.caption}>Visit Notes</Text>
              <Text style={styles.notesText}>{visit.notes}</Text>
            </View>
          ) : null}
        </Card>

        {actionError ? <Text style={styles.errText}>{actionError}</Text> : null}

        {visit.status === 'in_progress' ? (
          <View style={{ gap: spacing.sm }}>
            <Button
              label="Finish Visit"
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
      </ScrollView>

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
              loading={submitting}
              onPress={handleConfirmFinish}
            />
          </>
        }
      >
        <View style={styles.summaryBox}>
          <View style={styles.detailRow}>
            <Text style={styles.detailKey}>Start Time (Eth.)</Text>
            <Text style={styles.detailMono}>{formatAddisAbabaTime(visit.startedAt)}</Text>
          </View>
          <View style={styles.detailRow}>
            <Text style={styles.detailKey}>Elapsed Duration</Text>
            <Text style={[styles.detailMono, { color: colors.accent }]}>
              {formatDuration(visit.startedAt, null, nowMs)}
            </Text>
          </View>
        </View>
        <TextField
          label="Completion notes (optional)"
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

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
  body: { padding: spacing.md, gap: spacing.md },
  headerRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  screenHeading: { fontSize: 18, fontWeight: '700', color: colors.onSurface },
  timerBanner: {
    backgroundColor: colors.accent,
    borderRadius: radii.md,
    padding: spacing.lg,
    alignItems: 'center',
    gap: 4,
  },
  timerLabel: { fontSize: 12, fontWeight: '600', color: colors.onAccent, opacity: 0.9 },
  timerClock: {
    fontSize: 30,
    fontWeight: '700',
    color: colors.onAccent,
    fontVariant: ['tabular-nums'],
  },
  timerSub: { fontSize: 12, color: colors.onAccent, opacity: 0.9 },
  cardHeader: {
    paddingBottom: spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: colors.outlineVariant,
    gap: 2,
  },
  caption: { fontSize: 11, fontWeight: '600', color: colors.onSurfaceVariant },
  siteTitle: { fontSize: 18, fontWeight: '700', color: colors.onSurface },
  detailRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: spacing.sm,
  },
  detailKey: { fontSize: 12, color: colors.onSurfaceVariant },
  detailVal: { fontSize: 13, color: colors.onSurface, flex: 1, textAlign: 'right' },
  detailMono: { fontSize: 13, fontWeight: '600', color: colors.onSurface },
  notesBlock: {
    paddingTop: spacing.sm,
    borderTopWidth: 1,
    borderTopColor: colors.outlineVariant,
    gap: 4,
  },
  notesText: { fontSize: 13, color: colors.onSurface, lineHeight: 19 },
  summaryBox: {
    backgroundColor: colors.surfaceLow,
    borderRadius: radii.default,
    borderWidth: 1,
    borderColor: colors.outlineVariant,
    padding: spacing.sm,
    gap: 6,
  },
  errText: { fontSize: 13, color: colors.error },
});
