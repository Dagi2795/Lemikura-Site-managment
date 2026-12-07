import React, { useState } from 'react';
import { KeyboardAvoidingView, Platform, StyleSheet, Text, View } from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { MaterialIcons } from '@expo/vector-icons';
import { useQueryClient } from '@tanstack/react-query';
import { DEFAULT_SUB_CITY } from '@repo/shared-types';
import { startSiteVisitSchema } from '@repo/validation';
import { ApiClientError } from '@repo/api-client';
import {
  Badge,
  Button,
  Card,
  IconBox,
  InfoRow,
  ModalDialog,
  NoticeBanner,
  ResponsiveScrollBody,
  TextField,
} from '../components/ui';
import { apiClient } from '../lib/api';
import type { RootStackParamList } from '../navigation/types';
import { useResponsiveLayout } from '../theme/responsive';
import { colors, radii, spacing } from '../theme/tokens';

export function StartSiteVisitScreen({
  route,
  navigation,
}: NativeStackScreenProps<RootStackParamList, 'StartSiteVisit'>) {
  const prefill = route.params;
  const queryClient = useQueryClient();
  const { isCompact } = useResponsiveLayout();

  const [permitNumber, setPermitNumber] = useState(prefill?.permitNumber ?? '');
  const [siteName, setSiteName] = useState(prefill?.projectName ?? '');
  const [siteAddress, setSiteAddress] = useState(prefill?.siteAddress ?? '');
  const subCity = DEFAULT_SUB_CITY;
  const [woreda, setWoreda] = useState(prefill?.woreda ?? '');
  const [purpose, setPurpose] = useState(prefill?.purpose ?? '');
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
      projectStepId: prefill?.projectStepId,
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
        projectStepId: prefill?.projectStepId,
      });
      const created = await apiClient.visits.start(parsed);
      setConfirmVisible(false);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['visits'] }),
        queryClient.invalidateQueries({ queryKey: ['projects'] }),
      ]);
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
    <KeyboardAvoidingView
      style={styles.root}
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      keyboardVerticalOffset={80}
    >
      <ResponsiveScrollBody form keyboardShouldPersistTaps="handled">
        {prefill?.projectStepId ? (
          <NoticeBanner
            variant="info"
            icon="account-tree"
            title={`Linked Project Step: ${prefill.projectName ?? 'Project'}`}
            message="Project details are pre-filled. Finishing this visit automatically updates project completion progress."
          />
        ) : (
          <Card tone="primary" style={styles.heroCard}>
            <IconBox icon="add-location-alt" tone="primary" size="md" />
            <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
              <Text style={styles.heroTitle}>{subCity} Field Inspection</Text>
              <Text style={styles.heroSub}>
                Enter site &amp; building permit details manually. GPS tracking is disabled.
              </Text>
            </View>
            <Badge label="Manual" variant="primary" />
          </Card>
        )}

        <Card style={{ gap: spacing.md }}>
          <Text style={styles.sectionTitle}>Permit &amp; Site Identity</Text>

          <TextField
            label="Building permit number"
            icon="confirmation-number"
            required
            placeholder="e.g. AA-LK-2026-04182"
            value={permitNumber}
            onChangeText={setPermitNumber}
            error={fieldErrors.permitNumber}
          />
          <TextField
            label="Site / project name"
            icon="business"
            required
            placeholder="e.g. Ayat Commercial Annex"
            value={siteName}
            onChangeText={setSiteName}
            error={fieldErrors.siteName}
          />
          <TextField
            label="Site address"
            icon="place"
            required
            placeholder="e.g. Ayat Roundabout, Block 4"
            value={siteAddress}
            onChangeText={setSiteAddress}
            error={fieldErrors.siteAddress}
          />

          <View style={[styles.twoCol, isCompact ? styles.twoColStacked : null]}>
            <View style={{ flex: 1, minWidth: 0, gap: 6 }}>
              <Text style={styles.label}>Sub-city</Text>
              <View style={styles.lockedBox}>
                <MaterialIcons name="lock-outline" size={16} color={colors.secondary} />
                <Text style={styles.lockedText}>{subCity}</Text>
              </View>
            </View>
            <View style={{ flex: 1, minWidth: 0 }}>
              <TextField
                label="Woreda"
                icon="pin-drop"
                required
                placeholder="e.g. 03"
                value={woreda}
                onChangeText={setWoreda}
                error={fieldErrors.woreda}
              />
            </View>
          </View>
        </Card>

        <Card style={{ gap: spacing.md }}>
          <Text style={styles.sectionTitle}>Inspection Details</Text>

          <TextField
            label="Visit purpose"
            icon="assignment"
            required
            placeholder="e.g. Structural slab inspection"
            value={purpose}
            onChangeText={setPurpose}
            error={fieldErrors.purpose}
          />

          <TextField
            label="Visit notes (optional)"
            icon="notes"
            multiline
            placeholder="Inspection scope, structural phase, or site contact..."
            value={notes}
            onChangeText={setNotes}
          />

          {submitError ? (
            <NoticeBanner variant="error" icon="error-outline" message={submitError} />
          ) : null}

          <Button label="Review & Start Visit" icon="play-arrow" onPress={handleReview} />
        </Card>
      </ResponsiveScrollBody>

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
              icon="play-arrow"
              loading={submitting}
              onPress={handleConfirmStart}
            />
          </>
        }
      >
        <View style={styles.summaryBox}>
          <InfoRow label="Permit No." value={permitNumber.trim()} icon="confirmation-number" mono />
          <InfoRow label="Site" value={siteName.trim()} icon="business" />
          <InfoRow label="Location" value={`${subCity}, Woreda ${woreda.trim()}`} icon="place" />
          <InfoRow label="Address" value={siteAddress.trim()} icon="signpost" />
          <InfoRow label="Purpose" value={purpose.trim()} icon="assignment" hideDivider />
        </View>
      </ModalDialog>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
  heroCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  heroTitle: { fontSize: 15, fontWeight: '700', color: colors.onSurface },
  heroSub: { fontSize: 12, color: colors.onSurfaceVariant, lineHeight: 17 },
  sectionTitle: { fontSize: 15, fontWeight: '700', color: colors.primary },
  twoCol: { flexDirection: 'row', gap: spacing.sm },
  twoColStacked: { flexDirection: 'column' },
  label: { fontSize: 13, fontWeight: '600', color: colors.onSurface },
  lockedBox: {
    minHeight: 46,
    borderRadius: radii.default,
    borderWidth: 1,
    borderColor: '#C7D2FE',
    backgroundColor: colors.primaryContainer,
    paddingHorizontal: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  lockedText: { fontSize: 14, fontWeight: '700', color: colors.primary },
  summaryBox: {
    backgroundColor: colors.surfaceLow,
    borderWidth: 1,
    borderColor: colors.outlineVariant,
    borderRadius: radii.default,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
  },
});
