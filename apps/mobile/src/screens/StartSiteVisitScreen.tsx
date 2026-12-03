import React, { useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { useQueryClient } from '@tanstack/react-query';
import { DEFAULT_SUB_CITY } from '@repo/shared-types';
import { startSiteVisitSchema } from '@repo/validation';
import { ApiClientError } from '@repo/api-client';
import { Button, Card, ModalDialog, NoticeBanner, TextField } from '../components/ui';
import { apiClient } from '../lib/api';
import { colors, radii, spacing } from '../theme/tokens';

export function StartSiteVisitScreen({
  navigation,
}: {
  navigation: { replace: (route: string, params?: Record<string, unknown>) => void; goBack: () => void };
}) {
  const queryClient = useQueryClient();

  const [permitNumber, setPermitNumber] = useState('');
  const [siteName, setSiteName] = useState('');
  const [siteAddress, setSiteAddress] = useState('');
  const subCity = DEFAULT_SUB_CITY;
  const [woreda, setWoreda] = useState('');
  const [purpose, setPurpose] = useState('');
  const [notes, setNotes] = useState('');
  const [confirmVisible, setConfirmVisible] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string | undefined>>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  function handleReview() {
    setFieldErrors({});
    setSubmitError(null);
    const parsed = startSiteVisitSchema.safeParse({
      permitNumber,
      siteName,
      siteAddress,
      subCity,
      woreda,
      purpose,
      notes,
    });
    if (!parsed.success) {
      const flat = parsed.error.flatten().fieldErrors;
      setFieldErrors({
        permitNumber: flat.permitNumber?.[0],
        siteName: flat.siteName?.[0],
        siteAddress: flat.siteAddress?.[0],
        woreda: flat.woreda?.[0],
        purpose: flat.purpose?.[0],
      });
      return;
    }
    setConfirmVisible(true);
  }

  async function handleConfirmStart() {
    setSubmitting(true);
    setSubmitError(null);
    try {
      const parsed = startSiteVisitSchema.parse({
        permitNumber,
        siteName,
        siteAddress,
        subCity,
        woreda,
        purpose,
        notes,
      });
      const created = await apiClient.visits.start(parsed);
      setConfirmVisible(false);
      await queryClient.invalidateQueries({ queryKey: ['visits'] });
      navigation.replace('ActiveVisit', { visitId: created.id });
    } catch (error) {
      setConfirmVisible(false);
      if (error instanceof ApiClientError) {
        setSubmitError(error.message);
      } else {
        setSubmitError('Failed to start site visit. Please try again.');
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <View style={styles.root}>
      <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
        <NoticeBanner
          variant="info"
          icon="edit-note"
          message="Enter the Lemi Kura site address manually from the permit record. GPS and background location tracking are disabled."
        />

        <Card style={{ gap: spacing.md }}>
          <TextField
            label="Building permit number"
            required
            placeholder="e.g. AA-LK-2026-04182"
            value={permitNumber}
            onChangeText={setPermitNumber}
            error={fieldErrors.permitNumber}
          />
          <TextField
            label="Site / project name"
            required
            placeholder="e.g. Ayat Commercial Annex"
            value={siteName}
            onChangeText={setSiteName}
            error={fieldErrors.siteName}
          />
          <TextField
            label="Site address"
            required
            placeholder="e.g. Ayat Roundabout, Block 4"
            value={siteAddress}
            onChangeText={setSiteAddress}
            error={fieldErrors.siteAddress}
          />

          <View style={styles.twoCol}>
            <View style={{ flex: 1, gap: 4 }}>
              <Text style={styles.label}>Sub-city</Text>
              <View style={styles.lockedBox}>
                <Text style={styles.lockedText}>{subCity}</Text>
              </View>
            </View>
            <View style={{ flex: 1 }}>
              <TextField
                label="Woreda"
                required
                placeholder="e.g. 03"
                value={woreda}
                onChangeText={setWoreda}
                error={fieldErrors.woreda}
              />
            </View>
          </View>

          <TextField
            label="Visit purpose"
            required
            placeholder="e.g. Structural slab inspection"
            value={purpose}
            onChangeText={setPurpose}
            error={fieldErrors.purpose}
          />

          <TextField
            label="Visit notes (optional)"
            multiline
            placeholder="Inspection scope, structural phase, or site contact..."
            value={notes}
            onChangeText={setNotes}
          />

          {submitError ? <Text style={styles.err}>{submitError}</Text> : null}

          <Button label="Review & Start Visit" icon="play-arrow" onPress={handleReview} />
        </Card>
      </ScrollView>

      <ModalDialog
        visible={confirmVisible}
        title="Confirm Site Visit Start"
        subtitle="Start time will be recorded automatically in Ethiopian Calendar & Time (UTC+3)."
        onClose={() => setConfirmVisible(false)}
        footer={
          <>
            <Button label="Edit" variant="secondary" onPress={() => setConfirmVisible(false)} />
            <Button
              label="Confirm Start"
              variant="accent"
              loading={submitting}
              onPress={handleConfirmStart}
            />
          </>
        }
      >
        <View style={styles.summaryBox}>
          <Text style={styles.summaryLabel}>Permit &amp; Site</Text>
          <Text style={styles.summaryMono}>{permitNumber.trim()}</Text>
          <Text style={styles.summarySite}>{siteName.trim()}</Text>
          <Text style={styles.summaryLoc}>
            {subCity}, Woreda {woreda.trim()} · {siteAddress.trim()}
          </Text>
          <Text style={styles.summaryLoc}>Purpose: {purpose.trim()}</Text>
        </View>
      </ModalDialog>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
  body: { padding: spacing.md, gap: spacing.md },
  twoCol: { flexDirection: 'row', gap: spacing.sm },
  label: { fontSize: 12, fontWeight: '600', color: colors.onSurface },
  lockedBox: {
    minHeight: 44,
    borderRadius: radii.default,
    borderWidth: 1,
    borderColor: colors.outlineVariant,
    backgroundColor: colors.surfaceContainer,
    paddingHorizontal: 12,
    justifyContent: 'center',
  },
  lockedText: { fontSize: 14, fontWeight: '600', color: colors.onSurface },
  err: { fontSize: 12, color: colors.error },
  summaryBox: {
    backgroundColor: colors.surfaceLow,
    borderWidth: 1,
    borderColor: colors.outlineVariant,
    borderRadius: radii.default,
    padding: spacing.md,
    gap: 4,
  },
  summaryLabel: { fontSize: 11, fontWeight: '700', color: colors.onSurfaceVariant },
  summaryMono: { fontSize: 13, fontWeight: '600', color: colors.onSurface },
  summarySite: { fontSize: 16, fontWeight: '700', color: colors.onSurface },
  summaryLoc: { fontSize: 13, color: colors.onSurfaceVariant },
});
