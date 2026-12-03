import React from 'react';
import {
  ActivityIndicator,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  type StyleProp,
  type TextInputProps,
  type ViewStyle,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { MaterialIcons } from '@expo/vector-icons';
import { colors, radii, spacing } from '../theme/tokens';

export function SafeTopHeader({
  children,
  style,
}: {
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  const insets = useSafeAreaInsets();
  return (
    <View
      style={[
        styles.safeHeader,
        { paddingTop: Math.max(insets.top, 12) + 8 },
        style,
      ]}
    >
      {children}
    </View>
  );
}

export function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'ET';
  if (parts.length === 1) return parts[0]!.slice(0, 2).toUpperCase();
  return `${parts[0]![0]}${parts[parts.length - 1]![0]}`.toUpperCase();
}

export function Card({
  children,
  accentBorder,
  style,
}: {
  children: React.ReactNode;
  accentBorder?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <View
      style={[
        styles.card,
        accentBorder ? styles.cardAccent : styles.cardDefault,
        style,
      ]}
    >
      {children}
    </View>
  );
}

export type BadgeVariant = 'primary' | 'accent' | 'success' | 'warning' | 'error' | 'neutral';

const BADGE_STYLES: Record<BadgeVariant, { bg: string; text: string }> = {
  primary: { bg: colors.primaryContainer, text: colors.onPrimaryContainer },
  accent: { bg: colors.accentContainer, text: colors.onAccentContainer },
  success: { bg: colors.successContainer, text: colors.onSuccessContainer },
  warning: { bg: colors.warningContainer, text: colors.onWarningContainer },
  error: { bg: colors.errorContainer, text: colors.onErrorContainer },
  neutral: { bg: colors.surfaceContainer, text: colors.onSurfaceVariant },
};

export function Badge({
  label,
  variant = 'primary',
  dot,
}: {
  label: string;
  variant?: BadgeVariant;
  dot?: boolean;
}) {
  const palette = BADGE_STYLES[variant];
  return (
    <View style={[styles.badge, { backgroundColor: palette.bg }]}>
      {dot ? <View style={[styles.badgeDot, { backgroundColor: palette.text }]} /> : null}
      <Text style={[styles.badgeText, { color: palette.text }]}>{label}</Text>
    </View>
  );
}

export function VisitStatusBadge({ status }: { status: 'in_progress' | 'completed' | 'cancelled' }) {
  if (status === 'in_progress') return <Badge label="In Progress" variant="accent" dot />;
  if (status === 'completed') return <Badge label="Completed" variant="success" />;
  return <Badge label="Cancelled" variant="error" />;
}

export function Button({
  label,
  onPress,
  variant = 'primary',
  icon,
  disabled,
  loading,
  style,
}: {
  label: string;
  onPress: () => void;
  variant?: 'primary' | 'accent' | 'secondary' | 'destructive' | 'warning';
  icon?: keyof typeof MaterialIcons.glyphMap;
  disabled?: boolean;
  loading?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const isDisabled = Boolean(disabled || loading);
  const bg = isDisabled
    ? colors.surfaceHigh
    : variant === 'primary'
      ? colors.primary
      : variant === 'accent'
        ? colors.accent
        : variant === 'secondary'
          ? colors.surfaceLowest
          : variant === 'warning'
            ? colors.warningContainer
            : colors.surfaceLowest;

  const borderColor = isDisabled
    ? colors.outlineVariant
    : variant === 'destructive'
      ? colors.error
      : variant === 'secondary'
        ? colors.outlineVariant
        : bg;

  const textColor = isDisabled
    ? colors.onSurfaceVariant
    : variant === 'primary' || variant === 'accent'
      ? colors.onPrimary
      : variant === 'destructive'
        ? colors.error
        : variant === 'warning'
          ? colors.onWarningContainer
          : colors.primary;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: isDisabled, busy: Boolean(loading) }}
      disabled={isDisabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        { backgroundColor: bg, borderColor, opacity: pressed && !isDisabled ? 0.88 : 1 },
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator size="small" color={textColor} />
      ) : icon ? (
        <MaterialIcons name={icon} size={18} color={textColor} />
      ) : null}
      <Text style={[styles.buttonText, { color: textColor }]} numberOfLines={1}>
        {label}
      </Text>
    </Pressable>
  );
}

export function TextField({
  label,
  required,
  error,
  icon,
  rightElement,
  multiline,
  style,
  ...rest
}: TextInputProps & {
  label?: string;
  required?: boolean;
  error?: string | null;
  icon?: keyof typeof MaterialIcons.glyphMap;
  rightElement?: React.ReactNode;
}) {
  return (
    <View style={styles.fieldWrap}>
      {label ? (
        <Text style={styles.fieldLabel}>
          {label}
          {required ? <Text style={{ color: colors.error }}> *</Text> : null}
        </Text>
      ) : null}
      <View
        style={[
          styles.inputRow,
          multiline ? styles.inputRowMultiline : null,
          error ? { borderColor: colors.error } : null,
        ]}
      >
        {icon ? (
          <MaterialIcons
            name={icon}
            size={20}
            color={colors.outline}
            style={styles.inputLeftIcon}
          />
        ) : null}
        <TextInput
          placeholderTextColor={colors.outline}
          multiline={multiline}
          style={[
            styles.input,
            multiline ? styles.inputMultiline : null,
            style,
          ]}
          {...rest}
        />
        {rightElement}
      </View>
      {error ? (
        <View style={styles.errorRow}>
          <MaterialIcons name="error-outline" size={14} color={colors.error} />
          <Text style={styles.errorText}>{error}</Text>
        </View>
      ) : null}
    </View>
  );
}

export function Chip({
  label,
  selected,
  onPress,
}: {
  label: string;
  selected: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected }}
      onPress={onPress}
      style={[
        styles.chip,
        selected
          ? { backgroundColor: colors.primary, borderColor: colors.primary }
          : { backgroundColor: colors.surfaceLowest, borderColor: colors.outlineVariant },
      ]}
    >
      <Text
        style={[
          styles.chipText,
          { color: selected ? colors.onPrimary : colors.onSurfaceVariant },
        ]}
      >
        {label}
      </Text>
    </Pressable>
  );
}

export function NoticeBanner({
  variant = 'info',
  icon,
  title,
  message,
}: {
  variant?: 'info' | 'warning' | 'error' | 'success';
  icon: keyof typeof MaterialIcons.glyphMap;
  title?: string;
  message: string;
}) {
  const palette =
    variant === 'warning'
      ? { bg: colors.warningContainer, text: colors.onWarningContainer }
      : variant === 'error'
        ? { bg: colors.errorContainer, text: colors.onErrorContainer }
        : variant === 'success'
          ? { bg: colors.successContainer, text: colors.onSuccessContainer }
          : { bg: colors.primaryContainer, text: colors.onPrimaryContainer };

  return (
    <View style={[styles.banner, { backgroundColor: palette.bg }]}>
      <MaterialIcons name={icon} size={20} color={palette.text} />
      <View style={styles.bannerTextWrap}>
        {title ? <Text style={[styles.bannerTitle, { color: palette.text }]}>{title}</Text> : null}
        <Text style={[styles.bannerMsg, { color: palette.text }]}>{message}</Text>
      </View>
    </View>
  );
}

export function StateNotice({
  kind,
  message,
  onRetry,
}: {
  kind: 'loading' | 'empty' | 'error';
  message: string;
  onRetry?: () => void;
}) {
  return (
    <Card style={styles.stateBox}>
      {kind === 'loading' ? (
        <ActivityIndicator size="large" color={colors.primary} />
      ) : (
        <MaterialIcons
          name={kind === 'error' ? 'error-outline' : 'inbox'}
          size={36}
          color={kind === 'error' ? colors.error : colors.outline}
        />
      )}
      <Text style={styles.stateMsg}>{message}</Text>
      {onRetry ? <Button label="Retry" variant="secondary" onPress={onRetry} /> : null}
    </Card>
  );
}

export function ModalDialog({
  visible,
  title,
  subtitle,
  titleColor = colors.onSurface,
  onClose,
  children,
  footer,
}: {
  visible: boolean;
  title: string;
  subtitle?: string;
  titleColor?: string;
  onClose: () => void;
  children: React.ReactNode;
  footer?: React.ReactNode;
}) {
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.modalBackdrop}>
        <View style={styles.modalCard}>
          <View style={styles.modalHeader}>
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={[styles.modalTitle, { color: titleColor }]}>{title}</Text>
              {subtitle ? <Text style={styles.modalSubtitle}>{subtitle}</Text> : null}
            </View>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Close dialog"
              onPress={onClose}
              style={styles.modalCloseBtn}
            >
              <MaterialIcons name="close" size={20} color={colors.onSurfaceVariant} />
            </Pressable>
          </View>
          <ScrollView style={styles.modalBody} contentContainerStyle={{ gap: spacing.sm }}>
            {children}
          </ScrollView>
          {footer ? <View style={styles.modalFooter}>{footer}</View> : null}
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  safeHeader: {
    backgroundColor: colors.surfaceLowest,
    borderBottomWidth: 1,
    borderBottomColor: colors.outlineVariant,
    paddingHorizontal: spacing.md,
    paddingBottom: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  card: {
    backgroundColor: colors.surfaceLowest,
    borderRadius: radii.md,
    padding: spacing.md,
  },
  cardDefault: {
    borderWidth: 1,
    borderColor: colors.outlineVariant,
  },
  cardAccent: {
    borderWidth: 2,
    borderColor: colors.accent,
  },
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: radii.full,
    alignSelf: 'flex-start',
  },
  badgeDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
  },
  badgeText: {
    fontSize: 11,
    fontWeight: '700',
  },
  button: {
    minHeight: 44,
    paddingHorizontal: spacing.md,
    paddingVertical: 10,
    borderRadius: radii.default,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  buttonText: {
    fontSize: 14,
    fontWeight: '600',
  },
  fieldWrap: {
    gap: 4,
  },
  fieldLabel: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.onSurface,
  },
  inputRow: {
    minHeight: 44,
    borderRadius: radii.default,
    borderWidth: 1,
    borderColor: colors.outlineVariant,
    backgroundColor: colors.surfaceLowest,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
  },
  inputRowMultiline: {
    alignItems: 'flex-start',
    paddingVertical: 8,
  },
  inputLeftIcon: {
    marginRight: 8,
  },
  input: {
    flex: 1,
    fontSize: 14,
    color: colors.onSurface,
    paddingVertical: 8,
  },
  inputMultiline: {
    minHeight: 72,
    textAlignVertical: 'top',
  },
  errorRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginTop: 2,
  },
  errorText: {
    fontSize: 12,
    color: colors.error,
  },
  chip: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: radii.full,
    borderWidth: 1,
  },
  chipText: {
    fontSize: 12,
    fontWeight: '600',
  },
  banner: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.sm,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.outlineVariant,
    padding: spacing.md,
  },
  bannerTextWrap: {
    flex: 1,
    gap: 2,
  },
  bannerTitle: {
    fontSize: 12,
    fontWeight: '700',
  },
  bannerMsg: {
    fontSize: 12,
    lineHeight: 17,
  },
  stateBox: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    paddingVertical: spacing.xl,
  },
  stateMsg: {
    fontSize: 14,
    color: colors.onSurfaceVariant,
    textAlign: 'center',
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 41, 74, 0.45)',
    justifyContent: 'center',
    padding: spacing.md,
  },
  modalCard: {
    backgroundColor: colors.surfaceLowest,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.outlineVariant,
    maxHeight: '85%',
    overflow: 'hidden',
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    padding: spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: colors.outlineVariant,
    gap: spacing.sm,
  },
  modalTitle: {
    fontSize: 17,
    fontWeight: '700',
  },
  modalSubtitle: {
    fontSize: 12,
    color: colors.onSurfaceVariant,
  },
  modalCloseBtn: {
    padding: 4,
  },
  modalBody: {
    padding: spacing.md,
  },
  modalFooter: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: spacing.sm,
    padding: spacing.md,
    backgroundColor: colors.surfaceLow,
    borderTopWidth: 1,
    borderTopColor: colors.outlineVariant,
  },
});
