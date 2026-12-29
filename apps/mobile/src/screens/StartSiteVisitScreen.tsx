import React, { useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, Text, View } from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { MaterialIcons } from '@expo/vector-icons';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  DEFAULT_SUB_CITY,
  PERMISSION_KEYS,
  type ProjectDetailDto,
  type ProjectSummaryDto,
} from '@repo/shared-types';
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
  SearchBar,
  StateNotice,
  TextField,
} from '../components/ui';
import { apiClient } from '../lib/api';
import type { RootStackParamList } from '../navigation/types';
import { hasPermission, useAuthStore } from '../store/authStore';
import { useDebouncedValue, useResponsiveLayout } from '../theme/responsive';
import { colors, radii, spacing, createThemedStyles } from '../theme/tokens';

export function StartSiteVisitScreen({
  route,
  navigation,
}: NativeStackScreenProps<RootStackParamList, 'StartSiteVisit'>) {
  const styles = useStyles();
  const prefill = route.params;
  const user = useAuthStore((s) => s.user);
  const canReadProjects = hasPermission(user, PERMISSION_KEYS.PROJECTS_READ);
  const queryClient = useQueryClient();
  const { isCompact } = useResponsiveLayout();

  const [selectedStepId, setSelectedStepId] = useState<string | undefined>(prefill?.projectStepId);
  const [selectedProjectLabel, setSelectedProjectLabel] = useState<string | null>(
    prefill?.projectName ?? null,
  );
  const [pickerOpen, setPickerOpen] = useState(false);
  const [pickerSearch, setPickerSearch] = useState('');
  const debouncedPickerSearch = useDebouncedValue(pickerSearch, 250);
  const [pickedProject, setPickedProject] = useState<ProjectDetailDto | null>(null);
  const [loadingProjectDetail, setLoadingProjectDetail] = useState(false);

  const [permitNumber, setPermitNumber] = useState(prefill?.permitNumber ?? '');
  const [siteName, setSiteName] = useState(prefill?.projectName ?? '');
  const [siteAddress, setSiteAddress] = useState(prefill?.siteAddress ?? '');
  const subCity = DEFAULT_SUB_CITY;
  const [woreda, setWoreda] = useState(prefill?.woreda ?? '');
  const [purpose, setPurpose] = useState(prefill?.purpose ?? '');
  const [moneyRequested, setMoneyRequested] = useState('');
  const [notes, setNotes] = useState('');
  const [confirmVisible, setConfirmVisible] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string | undefined>>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const projectPickerQuery = useQuery({
    queryKey: ['projects', 'picker', debouncedPickerSearch],
    queryFn: () =>
      apiClient.projects.list({
        search: debouncedPickerSearch.trim() || undefined,
        page: 1,
        pageSize: 15,
      }),
    enabled: pickerOpen && canReadProjects,
  });

  async function selectProjectForStepPick(proj: ProjectSummaryDto) {
    setLoadingProjectDetail(true);
    try {
      const detail = await apiClient.projects.get(proj.id);
      setPickedProject(detail);
    } finally {
      setLoadingProjectDetail(false);
    }
  }

  function applyPickedStep(proj: ProjectDetailDto, step: ProjectDetailDto['steps'][number]) {
    setSelectedStepId(step.id);
    setSelectedProjectLabel(`${proj.projectCode} · ${proj.name} (${step.title})`);
    setPermitNumber(proj.permitNumber);
    setSiteName(proj.name);
    setSiteAddress(proj.siteAddress);
    setWoreda(proj.woreda);
    setPurpose(`${proj.name} - ${step.title}`);
    setFieldErrors({});
    setPickerOpen(false);
    setPickedProject(null);
  }

  function clearLinkedStep() {
    setSelectedStepId(undefined);
    setSelectedProjectLabel(null);
  }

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
      moneyRequested,
      notes,
      projectStepId: selectedStepId,
    });
    if (!parsed.success) {
      const flat = parsed.error.flatten().fieldErrors;
      setFieldErrors({
        permitNumber: flat.permitNumber?.[0],
        siteName: flat.siteName?.[0],
        siteAddress: flat.siteAddress?.[0],
        woreda: flat.woreda?.[0],
        purpose: flat.purpose?.[0],
        moneyRequested: flat.moneyRequested?.[0],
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
        moneyRequested,
        notes,
        projectStepId: selectedStepId,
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
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      keyboardVerticalOffset={80}
    >
      <ResponsiveScrollBody form keyboardShouldPersistTaps="handled">
        {selectedStepId ? (
          <View style={{ gap: spacing.xs }}>
            <NoticeBanner
              variant="info"
              icon="account-tree"
              title={`Linked Project Step: ${selectedProjectLabel ?? 'Project'}`}
              message="Project details are pre-filled. Finishing this visit automatically updates project completion progress and assigns a unique visit ticket."
            />
            {!prefill?.projectStepId ? (
              <Button
                label="Unlink Project Step"
                variant="secondary"
                compact
                icon="link-off"
                onPress={clearLinkedStep}
              />
            ) : null}
          </View>
        ) : (
          <Card tone="primary" style={{ gap: spacing.sm }}>
            <View style={styles.heroCard}>
              <IconBox icon="add-location-alt" tone="primary" size="md" />
              <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                <Text style={styles.heroTitle}>{subCity} Field Inspection</Text>
                <Text style={styles.heroSub}>
                  Generates unique ticket LK-TKT-... automatically on start. GPS is disabled.
                </Text>
              </View>
              <Badge label="Ticketed" variant="primary" />
            </View>
            {canReadProjects ? (
              <Button
                label="Link to Existing Project Step (Optional)"
                variant="secondary"
                icon="account-tree"
                compact
                onPress={() => {
                  setPickedProject(null);
                  setPickerSearch('');
                  setPickerOpen(true);
                }}
              />
            ) : null}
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
            label="Site / project name (Optional)"
            icon="business"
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
            label="Money requested / paid (ETB)"
            icon="payments"
            required
            placeholder="e.g. 500.00"
            keyboardType="decimal-pad"
            value={moneyRequested}
            onChangeText={(text) => {
              setMoneyRequested(text);
              if (fieldErrors.moneyRequested) {
                setFieldErrors((prev) => ({ ...prev, moneyRequested: undefined }));
              }
            }}
            error={fieldErrors.moneyRequested}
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
          <InfoRow label="Site" value={siteName.trim() || permitNumber.trim()} icon="business" />
          <InfoRow label="Location" value={`${subCity}, Woreda ${woreda.trim()}`} icon="place" />
          <InfoRow label="Address" value={siteAddress.trim()} icon="signpost" />
          <InfoRow
            label="Purpose"
            value={purpose.trim()}
            icon="assignment"
          />
          <InfoRow
            label="Amount (ETB)"
            value={`${moneyRequested.trim()} ETB`}
            icon="payments"
            mono
            valueColor={colors.primary}
            hideDivider
          />
        </View>
      </ModalDialog>

      <ModalDialog
        visible={pickerOpen}
        title={pickedProject ? `${pickedProject.projectCode} · Select Step` : 'Select Project to Link'}
        subtitle={
          pickedProject
            ? 'Choose an unvisited pending step below'
            : 'Search by project code (LK-PRJ-...), name, permit, or woreda'
        }
        onClose={() => {
          setPickerOpen(false);
          setPickedProject(null);
        }}
        footer={
          pickedProject ? (
            <Button
              label="Back to Projects"
              variant="secondary"
              compact
              icon="arrow-back"
              onPress={() => setPickedProject(null)}
            />
          ) : undefined
        }
      >
        {!pickedProject ? (
          <View style={{ gap: spacing.sm }}>
            <SearchBar
              value={pickerSearch}
              onChangeText={setPickerSearch}
              placeholder="Search LK-PRJ-..., permit, or name..."
            />
            {projectPickerQuery.isLoading || loadingProjectDetail ? (
              <StateNotice kind="loading" message="Loading projects..." />
            ) : (projectPickerQuery.data?.items.length ?? 0) === 0 ? (
              <StateNotice kind="empty" message="No matching active projects found." />
            ) : (
              (projectPickerQuery.data?.items ?? []).map((proj) => (
                <Pressable
                  key={proj.id}
                  style={styles.pickerRow}
                  onPress={() => void selectProjectForStepPick(proj)}
                >
                  <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                    <Text style={styles.pickerTitle} numberOfLines={1}>
                      {proj.name}
                    </Text>
                    <Text style={styles.pickerSub} numberOfLines={1}>
                      {proj.projectCode} · {proj.permitNumber} · {proj.completedSteps}/{proj.totalSteps} done
                    </Text>
                  </View>
                  <MaterialIcons name="chevron-right" size={18} color={colors.primary} />
                </Pressable>
              ))
            )}
          </View>
        ) : (
          <View style={{ gap: spacing.xs }}>
            {pickedProject.steps
              .filter((s) => s.status === 'pending')
              .map((step) => (
                <Pressable
                  key={step.id}
                  style={styles.pickerRow}
                  onPress={() => applyPickedStep(pickedProject, step)}
                >
                  <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                    <Text style={styles.pickerTitle}>
                      Step {step.stepNumber}: {step.title}
                    </Text>
                    <Text style={styles.pickerSub}>Pending · Tap to link and fill site info</Text>
                  </View>
                  <Badge label="Select" variant="primary" />
                </Pressable>
              ))}
            {pickedProject.steps.filter((s) => s.status === 'pending').length === 0 ? (
              <StateNotice
                kind="empty"
                message="All steps in this project are already active or completed."
              />
            ) : null}
          </View>
        )}
      </ModalDialog>
    </KeyboardAvoidingView>
  );
}

const useStyles = createThemedStyles((colors) => ({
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
    borderColor: colors.primaryBorder,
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
  pickerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    padding: 12,
    borderRadius: radii.default,
    borderWidth: 1,
    borderColor: colors.outlineVariant,
    backgroundColor: colors.surfaceLow,
  },
  pickerTitle: { fontSize: 14, fontWeight: '700', color: colors.onSurface },
  pickerSub: { fontSize: 12, color: colors.secondary },
}));
