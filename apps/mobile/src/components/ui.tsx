import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ComponentRef,
} from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  View,
  type RefreshControlProps,
  type StyleProp,
  type TextInputProps,
  type ViewStyle,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { MaterialIcons } from '@expo/vector-icons';
import { useKeyboardHeight, useResponsiveLayout } from '../theme/responsive';
import { colors, createThemedStyles, getCardShadow, radii, spacing } from '../theme/tokens';

export type ScrollViewRef = ComponentRef<typeof ScrollView>;
export type ViewRef = ComponentRef<typeof View>;

export interface KeyboardScrollController {
  scrollToNode: (node: ViewRef | null) => void;
  onScrollOffset: (y: number) => void;
  onViewportLayout: (height: number) => void;
}

export const KeyboardScrollContext = createContext<KeyboardScrollController | null>(null);

export function useKeyboardScrollController(
  scrollRef: React.RefObject<ScrollViewRef | null>,
  innerRef: React.RefObject<ViewRef | null>,
  keyboardHeight: number,
  edgeMargin = 20,
): KeyboardScrollController {
  const lastFocusedRef = useRef<ViewRef | null>(null);
  const scrollOffsetRef = useRef(0);
  const viewportHeightRef = useRef(0);

  const onScrollOffset = useCallback((y: number) => {
    scrollOffsetRef.current = y;
  }, []);

  const onViewportLayout = useCallback((height: number) => {
    viewportHeightRef.current = height;
  }, []);

  const runScroll = useCallback(
    (node: ViewRef | null) => {
      if (!node || !scrollRef.current || !innerRef.current) return;
      const viewportHeight = viewportHeightRef.current;
      if (viewportHeight <= 0) return;

      node.measureLayout(
        innerRef.current,
        (_x: number, y: number, _w: number, h: number) => {
          const currentTop = scrollOffsetRef.current;
          const visibleTop = currentTop + edgeMargin;
          const visibleBottom = currentTop + viewportHeight - edgeMargin;
          const fieldTop = y;
          const fieldBottom = y + h;

          // Only scroll if the focused field is actually clipped above or below the viewport
          if (fieldTop < visibleTop) {
            scrollRef.current?.scrollTo({
              y: Math.max(0, fieldTop - edgeMargin),
              animated: true,
            });
          } else if (fieldBottom > visibleBottom) {
            scrollRef.current?.scrollTo({
              y: Math.max(0, fieldBottom - viewportHeight + edgeMargin),
              animated: true,
            });
          }
        },
        () => {
          // Ignore if view unmounted during layout measurement
        },
      );
    },
    [edgeMargin, innerRef, scrollRef],
  );

  const scrollToNode = useCallback(
    (node: ViewRef | null) => {
      lastFocusedRef.current = node;
      // Re-check after keyboard animation completes
      setTimeout(() => runScroll(node), 120);
      setTimeout(() => runScroll(node), 300);
    },
    [runScroll],
  );

  useEffect(() => {
    if (keyboardHeight > 0 && lastFocusedRef.current) {
      const timer = setTimeout(() => runScroll(lastFocusedRef.current), 120);
      return () => clearTimeout(timer);
    }
    return undefined;
  }, [keyboardHeight, runScroll]);

  return useMemo(
    () => ({ scrollToNode, onScrollOffset, onViewportLayout }),
    [onScrollOffset, onViewportLayout, scrollToNode],
  );
}

export type Tone = 'primary' | 'secondary' | 'accent' | 'success' | 'warning' | 'error' | 'neutral';

function getTonePalette(tone: Tone): { bg: string; fg: string; border: string } {
  switch (tone) {
    case 'primary':
      return { bg: colors.primaryContainer, fg: colors.primary, border: colors.primaryBorder };
    case 'secondary':
      return { bg: colors.secondaryContainer, fg: colors.secondary, border: colors.primaryBorder };
    case 'accent':
      return { bg: colors.accentContainer, fg: colors.accent, border: colors.accentBorder };
    case 'success':
      return { bg: colors.successContainer, fg: colors.onSuccessContainer, border: colors.accentBorder };
    case 'warning':
      return { bg: colors.warningContainer, fg: colors.onWarningContainer, border: colors.warningBorder };
    case 'error':
      return { bg: colors.errorContainer, fg: colors.onErrorContainer, border: colors.errorBorder };
    case 'neutral':
      return { bg: colors.surfaceContainer, fg: colors.onSurfaceVariant, border: colors.outlineVariant };
  }
}

export function WelcomeBanner({
  greeting,
  fullName,
  roleLabel,
  dateLabel,
  subtitle,
  highlightText,
}: {
  greeting: string;
  fullName: string;
  roleLabel?: string;
  dateLabel: string;
  subtitle?: string;
  highlightText?: string;
}) {
  const styles = useStyles();
  const { isCompact, scaleSize } = useResponsiveLayout();

  return (
    <View style={[styles.welcomeBanner, isCompact ? { padding: spacing.md } : null, getCardShadow()]}>
      <View style={styles.welcomeHeaderRow}>
        <Avatar name={fullName || 'LK'} size="md" variant="hero" />
        <View style={styles.welcomeTextCol}>
          <Text style={styles.welcomeGreeting} numberOfLines={1}>
            {greeting}
          </Text>
          <Text style={[styles.welcomeName, { fontSize: scaleSize(21) }]} numberOfLines={2}>
            {fullName}
          </Text>
          {subtitle ? (
            <Text style={styles.welcomeSubtitle} numberOfLines={1}>
              {subtitle}
            </Text>
          ) : null}
        </View>
      </View>

      <View style={styles.welcomeFooterStrip}>
        <View style={styles.welcomeDateGroup}>
          <MaterialIcons name="event" size={16} color="#A7F3D0" />
          <Text style={styles.welcomeDateText}>{dateLabel}</Text>
        </View>
        {highlightText || roleLabel ? (
          <View style={styles.welcomePill}>
            <Text style={styles.welcomePillText} numberOfLines={1}>
              {highlightText ?? roleLabel}
            </Text>
          </View>
        ) : null}
      </View>
    </View>
  );
}

export function SafeTopHeader({
  children,
  title,
  subtitle,
  icon,
  tone = 'primary',
  rightElement,
  style,
}: {
  children?: React.ReactNode;
  title?: string;
  subtitle?: string;
  icon?: keyof typeof MaterialIcons.glyphMap;
  tone?: Tone;
  rightElement?: React.ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  const styles = useStyles();
  const insets = useSafeAreaInsets();
  const { horizontalPadding, contentMaxWidth, scaleSize } = useResponsiveLayout();

  return (
    <View
      style={[
        styles.safeHeaderOuter,
        {
          paddingTop: Math.max(insets.top, 10) + 10,
          paddingLeft: Math.max(insets.left, horizontalPadding),
          paddingRight: Math.max(insets.right, horizontalPadding),
        },
        style,
      ]}
    >
      <View
        style={[
          styles.safeHeaderInner,
          contentMaxWidth ? { maxWidth: contentMaxWidth, alignSelf: 'center', width: '100%' } : null,
        ]}
      >
        {children ?? (
          <>
            <View style={styles.headerTitleGroup}>
              {icon ? <IconBox icon={icon} tone={tone} size="md" /> : null}
              <View style={{ flex: 1, minWidth: 0 }}>
                {title ? (
                  <Text style={[styles.headerTitleText, { fontSize: scaleSize(18) }]} numberOfLines={1}>
                    {title}
                  </Text>
                ) : null}
                {subtitle ? (
                  <Text style={styles.headerSubtitleText} numberOfLines={1}>
                    {subtitle}
                  </Text>
                ) : null}
              </View>
            </View>
            {rightElement}
          </>
        )}
      </View>
    </View>
  );
}

export function ResponsiveContainer({
  children,
  form,
  style,
}: {
  children: React.ReactNode;
  form?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const insets = useSafeAreaInsets();
  const { horizontalPadding, contentMaxWidth, formMaxWidth, sectionGap } = useResponsiveLayout();
  const maxWidth = form ? formMaxWidth : contentMaxWidth;

  return (
    <View
      style={[
        {
          width: '100%',
          maxWidth,
          alignSelf: 'center',
          paddingLeft: Math.max(insets.left, horizontalPadding),
          paddingRight: Math.max(insets.right, horizontalPadding),
          gap: sectionGap,
        },
        style,
      ]}
    >
      {children}
    </View>
  );
}

export function useKeyboardOffset(containerHeight: number, keyboardHeight: number): number {
  const baselineHeightRef = useRef(0);

  if (keyboardHeight === 0 && containerHeight > 0) {
    // Track the unobstructed container height while the keyboard is closed
    // (updates cleanly on orientation change, split-screen, etc.)
    baselineHeightRef.current = containerHeight;
  }

  if (Platform.OS !== 'android' || keyboardHeight <= 0) {
    return 0;
  }

  if (baselineHeightRef.current <= 0 || containerHeight <= 0) {
    return keyboardHeight;
  }

  // Only add the height the OS did NOT already resize away (prevents double-padding)
  const alreadyShrunk = Math.max(0, baselineHeightRef.current - containerHeight);
  return Math.max(0, keyboardHeight - alreadyShrunk);
}

export function ResponsiveScrollBody({
  children,
  form,
  refreshControl,
  keyboardShouldPersistTaps,
  contentStyle,
}: {
  children: React.ReactNode;
  form?: boolean;
  refreshControl?: React.ReactElement<RefreshControlProps>;
  keyboardShouldPersistTaps?: 'always' | 'never' | 'handled';
  contentStyle?: StyleProp<ViewStyle>;
}) {
  const insets = useSafeAreaInsets();
  const keyboardHeight = useKeyboardHeight();
  const [containerHeight, setContainerHeight] = useState(0);
  const extraKeyboardPadding = useKeyboardOffset(containerHeight, keyboardHeight);
  const { horizontalPadding, contentMaxWidth, formMaxWidth, sectionGap } = useResponsiveLayout();
  const maxWidth = form ? formMaxWidth : contentMaxWidth;
  const scrollRef = useRef<ScrollViewRef | null>(null);
  const innerRef = useRef<ViewRef | null>(null);
  const scrollController = useKeyboardScrollController(scrollRef, innerRef, keyboardHeight);

  return (
    <KeyboardScrollContext.Provider value={scrollController}>
      <View
        style={{ flex: 1, paddingBottom: extraKeyboardPadding }}
        onLayout={(e) => setContainerHeight(e.nativeEvent.layout.height)}
      >
        <ScrollView
          ref={scrollRef}
          style={{ flex: 1 }}
          automaticallyAdjustKeyboardInsets={Platform.OS === 'ios'}
          keyboardShouldPersistTaps={keyboardShouldPersistTaps ?? 'handled'}
          scrollEventThrottle={16}
          onScroll={(e) => scrollController.onScrollOffset(e.nativeEvent.contentOffset.y)}
          onLayout={(e) => scrollController.onViewportLayout(e.nativeEvent.layout.height)}
          refreshControl={refreshControl}
          contentContainerStyle={{
            paddingTop: sectionGap,
            paddingBottom:
              keyboardHeight > 0 ? spacing.lg : Math.max(insets.bottom, 16) + spacing.lg,
            paddingLeft: Math.max(insets.left, horizontalPadding),
            paddingRight: Math.max(insets.right, horizontalPadding),
          }}
        >
          <View
            ref={innerRef}
            collapsable={false}
            style={[
              {
                width: '100%',
                maxWidth,
                alignSelf: 'center',
                gap: sectionGap,
              },
              contentStyle,
            ]}
          >
            {children}
          </View>
        </ScrollView>
      </View>
    </KeyboardScrollContext.Provider>
  );
}

export function ResponsiveGrid({
  children,
  columns,
  gap,
}: {
  children: React.ReactNode;
  columns?: number;
  gap?: number;
}) {
  const { gridColumns, isCompact, isTablet } = useResponsiveLayout();
  const colCount = Math.max(1, columns ?? gridColumns);
  const gridGap = gap ?? (isCompact ? 10 : isTablet ? 16 : 12);
  const items = React.Children.toArray(children).filter(Boolean);

  if (colCount === 1) {
    return <View style={{ gap: gridGap }}>{items}</View>;
  }

  const rows: React.ReactNode[][] = [];
  for (let i = 0; i < items.length; i += colCount) {
    rows.push(items.slice(i, i + colCount));
  }

  return (
    <View style={{ gap: gridGap }}>
      {rows.map((row, rowIdx) => (
        <View key={rowIdx} style={{ flexDirection: 'row', gap: gridGap, alignItems: 'stretch' }}>
          {row.map((child, cellIdx) => (
            <View key={cellIdx} style={{ flex: 1, minWidth: 0 }}>
              {child}
            </View>
          ))}
          {row.length < colCount
            ? Array.from({ length: colCount - row.length }).map((_, padIdx) => (
                <View key={`pad-${padIdx}`} style={{ flex: 1, minWidth: 0 }} />
              ))
            : null}
        </View>
      ))}
    </View>
  );
}

export function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'LK';
  if (parts.length === 1) return parts[0]!.slice(0, 2).toUpperCase();
  return `${parts[0]![0]}${parts[parts.length - 1]![0]}`.toUpperCase();
}

export function Avatar({
  name,
  size = 'md',
  variant = 'soft',
}: {
  name: string;
  size?: 'sm' | 'md' | 'lg';
  variant?: 'primary' | 'soft' | 'accent' | 'hero';
}) {
  const { isCompact } = useResponsiveLayout();
  const baseDim = size === 'sm' ? 30 : size === 'lg' ? 62 : 42;
  const dim = isCompact ? Math.round(baseDim * 0.92) : baseDim;
  const fontSize = size === 'sm' ? 11 : size === 'lg' ? 21 : 15;
  const bg =
    variant === 'hero'
      ? 'rgba(255, 255, 255, 0.16)'
      : variant === 'primary'
        ? colors.primary
        : variant === 'accent'
          ? colors.accentContainer
          : colors.primaryContainer;
  const fg =
    variant === 'hero' || variant === 'primary'
      ? '#FFFFFF'
      : variant === 'accent'
        ? colors.accent
        : colors.primary;

  return (
    <View
      style={{
        width: dim,
        height: dim,
        borderRadius: dim / 2,
        backgroundColor: bg,
        borderWidth: variant === 'hero' ? 1 : 0,
        borderColor: 'rgba(255, 255, 255, 0.28)',
        alignItems: 'center',
        justifyContent: 'center',
        flexShrink: 0,
      }}
    >
      <Text style={{ color: fg, fontSize, fontWeight: '700' }}>{getInitials(name)}</Text>
    </View>
  );
}

export function IconBox({
  icon,
  tone = 'primary',
  size = 'md',
}: {
  icon: keyof typeof MaterialIcons.glyphMap;
  tone?: Tone;
  size?: 'sm' | 'md' | 'lg';
}) {
  const { isCompact } = useResponsiveLayout();
  const palette = getTonePalette(tone);
  const baseDim = size === 'sm' ? 34 : size === 'lg' ? 48 : 42;
  const dim = isCompact ? Math.round(baseDim * 0.92) : baseDim;
  const iconSize = size === 'sm' ? 18 : size === 'lg' ? 23 : 20;
  const radius = size === 'sm' ? radii.sm : radii.default;

  return (
    <View
      style={{
        width: dim,
        height: dim,
        borderRadius: radius,
        backgroundColor: palette.bg,
        alignItems: 'center',
        justifyContent: 'center',
        flexShrink: 0,
      }}
    >
      <MaterialIcons name={icon} size={iconSize} color={palette.fg} />
    </View>
  );
}

export function SectionHeader({
  title,
  count,
  actionLabel,
  onAction,
}: {
  title: string;
  count?: number;
  actionLabel?: string;
  onAction?: () => void;
}) {
  const styles = useStyles();
  return (
    <View style={styles.sectionHeaderRow}>
      <View style={styles.sectionHeaderLeft}>
        <Text style={styles.sectionHeaderTitle}>{title}</Text>
        {typeof count === 'number' ? (
          <View style={styles.countPill}>
            <Text style={styles.countPillText}>{count}</Text>
          </View>
        ) : null}
      </View>
      {actionLabel && onAction ? (
        <Pressable onPress={onAction} hitSlop={8}>
          <Text style={styles.sectionActionText}>{actionLabel}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

export function InfoRow({
  label,
  value,
  icon,
  mono,
  valueColor = colors.onSurface,
  hideDivider,
}: {
  label: string;
  value: string;
  icon?: keyof typeof MaterialIcons.glyphMap;
  mono?: boolean;
  valueColor?: string;
  hideDivider?: boolean;
}) {
  const styles = useStyles();
  const { isCompact, fontScale } = useResponsiveLayout();
  const stackVertically = isCompact || fontScale >= 1.25;

  return (
    <View
      style={[
        styles.infoRow,
        stackVertically ? styles.infoRowStacked : null,
        hideDivider ? styles.infoRowNoBorder : null,
      ]}
    >
      <View style={styles.infoLabelGroup}>
        {icon ? <MaterialIcons name={icon} size={15} color={colors.onSurfaceVariant} /> : null}
        <Text style={styles.infoLabel}>{label}</Text>
      </View>
      <Text
        style={[
          styles.infoValue,
          stackVertically ? styles.infoValueStacked : null,
          mono ? styles.infoValueMono : null,
          { color: valueColor },
        ]}
      >
        {value}
      </Text>
    </View>
  );
}

export function PagerBar({
  page,
  totalPages,
  onPrev,
  onNext,
}: {
  page: number;
  totalPages: number;
  onPrev: () => void;
  onNext: () => void;
}) {
  const styles = useStyles();
  const { isCompact } = useResponsiveLayout();
  const safeTotal = Math.max(totalPages, 1);

  return (
    <View style={[styles.pagerBar, getCardShadow()]}>
      <Button
        label={isCompact ? 'Prev' : 'Previous'}
        variant="secondary"
        icon="chevron-left"
        compact
        disabled={page <= 1}
        onPress={onPrev}
      />
      <View style={styles.pagerPill}>
        <Text style={styles.pagerText}>
          {isCompact ? `${page} / ${safeTotal}` : `Page ${page} / ${safeTotal}`}
        </Text>
      </View>
      <Button
        label="Next"
        variant="secondary"
        icon="chevron-right"
        compact
        disabled={page >= safeTotal}
        onPress={onNext}
      />
    </View>
  );
}

export function Card({
  children,
  accentBorder,
  tone = 'default',
  style,
}: {
  children: React.ReactNode;
  accentBorder?: boolean;
  tone?: 'default' | 'accent' | 'primary';
  style?: StyleProp<ViewStyle>;
}) {
  const styles = useStyles();
  const { isCompact } = useResponsiveLayout();
  const borderStyle = accentBorder || tone === 'accent'
    ? styles.cardAccent
    : tone === 'primary'
      ? styles.cardPrimary
      : styles.cardDefault;

  return (
    <View
      style={[
        styles.card,
        isCompact ? { padding: 14 } : null,
        getCardShadow(),
        borderStyle,
        style,
      ]}
    >
      {children}
    </View>
  );
}

export type BadgeVariant = 'primary' | 'accent' | 'success' | 'warning' | 'error' | 'neutral';

export function Badge({
  label,
  variant = 'primary',
  dot,
}: {
  label: string;
  variant?: BadgeVariant;
  dot?: boolean;
}) {
  const styles = useStyles();
  const palette = getTonePalette(variant);
  return (
    <View style={[styles.badge, { backgroundColor: palette.bg }]}>
      {dot ? <View style={[styles.badgeDot, { backgroundColor: palette.fg }]} /> : null}
      <Text style={[styles.badgeText, { color: palette.fg }]} numberOfLines={1}>
        {label}
      </Text>
    </View>
  );
}

export function VisitStatusBadge({ status }: { status: 'in_progress' | 'completed' | 'cancelled' }) {
  if (status === 'in_progress') {
    return <Badge label="In Progress" variant="accent" dot />;
  }
  if (status === 'completed') {
    return <Badge label="Completed" variant="success" />;
  }
  return <Badge label="Cancelled" variant="error" />;
}

export function Button({
  label,
  onPress,
  variant = 'primary',
  icon,
  compact,
  disabled,
  loading,
  style,
}: {
  label: string;
  onPress: () => void;
  variant?: 'primary' | 'accent' | 'secondary' | 'destructive' | 'warning';
  icon?: keyof typeof MaterialIcons.glyphMap;
  compact?: boolean;
  disabled?: boolean;
  loading?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const styles = useStyles();
  const { isCompact } = useResponsiveLayout();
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
            : colors.errorContainer;

  const borderColor = isDisabled
    ? colors.outlineVariant
    : variant === 'destructive'
      ? colors.errorBorder
      : variant === 'warning'
        ? colors.warningBorder
        : variant === 'secondary'
          ? colors.outlineVariant
          : bg;

  const textColor = isDisabled
    ? colors.onSurfaceVariant
    : variant === 'primary' || variant === 'accent'
      ? colors.onPrimary
      : variant === 'destructive'
        ? colors.onErrorContainer
        : variant === 'warning'
          ? colors.onWarningContainer
          : colors.primary;

  const elevated = !isDisabled && (variant === 'primary' || variant === 'accent');

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: isDisabled, busy: Boolean(loading) }}
      disabled={isDisabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        isCompact ? styles.buttonPhoneCompact : null,
        compact ? styles.buttonCompact : null,
        elevated ? getCardShadow() : null,
        { backgroundColor: bg, borderColor, opacity: pressed && !isDisabled ? 0.85 : 1 },
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator size="small" color={textColor} />
      ) : icon ? (
        <MaterialIcons name={icon} size={compact || isCompact ? 16 : 18} color={textColor} />
      ) : null}
      <Text
        style={[
          styles.buttonText,
          compact || isCompact ? styles.buttonCompactText : null,
          { color: textColor, flexShrink: 1 },
        ]}
        numberOfLines={1}
      >
        {label}
      </Text>
    </Pressable>
  );
}

export function SearchBar({
  value,
  onChangeText,
  placeholder = 'Search...',
}: {
  value: string;
  onChangeText: (text: string) => void;
  placeholder?: string;
}) {
  const styles = useStyles();
  const [focused, setFocused] = useState(false);

  return (
    <View
      style={[
        styles.searchBar,
        getCardShadow(),
        focused ? { borderColor: colors.secondary } : null,
      ]}
    >
      <MaterialIcons
        name="search"
        size={20}
        color={focused ? colors.secondary : colors.onSurfaceVariant}
      />
      <TextInput
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={colors.outline}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        returnKeyType="search"
        style={styles.searchInput}
      />
      {value.length > 0 ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Clear search"
          onPress={() => onChangeText('')}
          style={styles.clearBtn}
        >
          <MaterialIcons name="close" size={16} color={colors.onSurfaceVariant} />
        </Pressable>
      ) : null}
    </View>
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
  onFocus,
  onBlur,
  ...rest
}: TextInputProps & {
  label?: string;
  required?: boolean;
  error?: string | null;
  icon?: keyof typeof MaterialIcons.glyphMap;
  rightElement?: React.ReactNode;
}) {
  const styles = useStyles();
  const [focused, setFocused] = useState(false);
  const wrapRef = useRef<ViewRef | null>(null);
  const keyboardScroll = useContext(KeyboardScrollContext);

  return (
    <View ref={wrapRef} collapsable={false} style={styles.fieldWrap}>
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
          focused ? { borderColor: colors.secondary, backgroundColor: colors.surfaceLowest } : null,
          error ? { borderColor: colors.error } : null,
        ]}
      >
        {icon ? (
          <MaterialIcons
            name={icon}
            size={20}
            color={focused ? colors.secondary : colors.outline}
            style={styles.inputLeftIcon}
          />
        ) : null}
        <TextInput
          placeholderTextColor={colors.outline}
          multiline={multiline}
          onFocus={(e) => {
            setFocused(true);
            keyboardScroll?.scrollToNode(wrapRef.current);
            onFocus?.(e);
          }}
          onBlur={(e) => {
            setFocused(false);
            onBlur?.(e);
          }}
          style={[styles.input, multiline ? styles.inputMultiline : null, style]}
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
  icon,
  onPress,
}: {
  label: string;
  selected: boolean;
  icon?: keyof typeof MaterialIcons.glyphMap;
  onPress: () => void;
}) {
  const styles = useStyles();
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
      {icon ? (
        <MaterialIcons
          name={icon}
          size={14}
          color={selected ? colors.onPrimary : colors.onSurfaceVariant}
        />
      ) : null}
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
  const styles = useStyles();
  const palette =
    variant === 'warning'
      ? { bg: colors.warningContainer, text: colors.onWarningContainer, border: colors.warningBorder }
      : variant === 'error'
        ? { bg: colors.errorContainer, text: colors.onErrorContainer, border: colors.errorBorder }
        : variant === 'success'
          ? { bg: colors.successContainer, text: colors.onSuccessContainer, border: colors.accentBorder }
          : { bg: colors.primaryContainer, text: colors.onPrimaryContainer, border: colors.primaryBorder };

  return (
    <View style={[styles.banner, { backgroundColor: palette.bg, borderColor: palette.border }]}>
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
  const styles = useStyles();
  return (
    <Card style={styles.stateBox}>
      {kind === 'loading' ? (
        <ActivityIndicator size="large" color={colors.primary} />
      ) : (
        <View
          style={[
            styles.stateIconWrap,
            kind === 'error' ? { backgroundColor: colors.errorContainer } : null,
          ]}
        >
          <MaterialIcons
            name={kind === 'error' ? 'error-outline' : 'inbox'}
            size={28}
            color={kind === 'error' ? colors.error : colors.secondary}
          />
        </View>
      )}
      <Text style={styles.stateMsg}>{message}</Text>
      {onRetry ? <Button label="Retry" variant="secondary" compact onPress={onRetry} /> : null}
    </Card>
  );
}

export function CreatorStrip({
  label = 'Created by',
  name,
  dateText,
  compact = false,
}: {
  label?: string;
  name: string;
  dateText?: string;
  compact?: boolean;
}) {
  const styles = useStyles();
  return (
    <View style={[styles.creatorStrip, compact ? styles.creatorStripCompact : null]}>
      <Avatar name={name || 'NA'} size={compact ? 'sm' : 'md'} variant="soft" />
      <View style={styles.creatorMeta}>
        <Text style={styles.creatorLabel} numberOfLines={1}>
          {label}
        </Text>
        <Text style={[styles.creatorName, compact ? styles.creatorNameCompact : null]} numberOfLines={1}>
          {name}
        </Text>
      </View>
      {dateText ? (
        <View style={styles.creatorDatePill}>
          <MaterialIcons name="event" size={12} color={colors.secondary} />
          <Text style={styles.creatorDateText} numberOfLines={1}>
            {dateText}
          </Text>
        </View>
      ) : null}
    </View>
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
  const styles = useStyles();
  const insets = useSafeAreaInsets();
  const keyboardHeight = useKeyboardHeight();
  const [backdropHeight, setBackdropHeight] = useState(0);
  useEffect(() => {
    if (!visible) {
      setBackdropHeight(0);
    }
  }, [visible]);
  const androidKeyboardOffset = useKeyboardOffset(backdropHeight, keyboardHeight);
  const { modalMaxWidth, horizontalPadding, height: windowHeight } = useResponsiveLayout();
  const scrollRef = useRef<ScrollViewRef | null>(null);
  const innerRef = useRef<ViewRef | null>(null);
  const scrollController = useKeyboardScrollController(scrollRef, innerRef, keyboardHeight, 18);

  const effectiveHeight = backdropHeight > 0 ? backdropHeight : windowHeight;
  const padTop = Math.max(insets.top, 12);
  const padBottom =
    androidKeyboardOffset > 0 ? androidKeyboardOffset + spacing.sm : spacing.md;
  const maxCardHeight = Math.max(220, effectiveHeight - padTop - padBottom);

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <KeyboardAvoidingView
        onLayout={(e) => setBackdropHeight(e.nativeEvent.layout.height)}
        style={[
          styles.modalBackdrop,
          {
            paddingHorizontal: horizontalPadding,
            paddingTop: padTop,
            paddingBottom: padBottom,
          },
        ]}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <View
          style={[
            styles.modalCard,
            getCardShadow(),
            { maxWidth: modalMaxWidth, maxHeight: maxCardHeight },
          ]}
        >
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
          <KeyboardScrollContext.Provider value={scrollController}>
            <ScrollView
              ref={scrollRef}
              style={styles.modalBody}
              contentContainerStyle={{ gap: spacing.sm, paddingBottom: spacing.md }}
              automaticallyAdjustKeyboardInsets={Platform.OS === 'ios'}
              keyboardShouldPersistTaps="handled"
              scrollEventThrottle={16}
              onScroll={(e) => scrollController.onScrollOffset(e.nativeEvent.contentOffset.y)}
              onLayout={(e) => scrollController.onViewportLayout(e.nativeEvent.layout.height)}
            >
              <View ref={innerRef} collapsable={false} style={{ gap: spacing.sm }}>
                {children}
              </View>
            </ScrollView>
          </KeyboardScrollContext.Provider>
          {footer ? <View style={styles.modalFooter}>{footer}</View> : null}
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

export function ProgressBar({
  percent,
  inProgressPercent = 0,
  height = 10,
  onDark = false,
}: {
  percent: number;
  inProgressPercent?: number;
  height?: number;
  onDark?: boolean;
}) {
  const safeDone = Math.max(0, Math.min(100, percent));
  const safeActive = Math.max(0, Math.min(100 - safeDone, inProgressPercent));
  const trackBg = onDark ? 'rgba(255,255,255,0.2)' : colors.surfaceContainer;
  const doneBg = safeDone >= 100 ? colors.accent : onDark ? '#34D399' : colors.accent;
  const activeBg = onDark ? '#A5B4FC' : colors.secondary;

  return (
    <View
      style={{
        width: '100%',
        height,
        borderRadius: radii.full,
        backgroundColor: trackBg,
        overflow: 'hidden',
        flexDirection: 'row',
      }}
    >
      {safeDone > 0 ? (
        <View
          style={{
            width: `${safeDone}%`,
            height: '100%',
            backgroundColor: doneBg,
          }}
        />
      ) : null}
      {safeActive > 0 ? (
        <View
          style={{
            width: `${safeActive}%`,
            height: '100%',
            backgroundColor: activeBg,
          }}
        />
      ) : null}
    </View>
  );
}

export function StepBlockMatrix({
  steps,
}: {
  steps: ReadonlyArray<{ stepNumber: number; status: 'pending' | 'in_progress' | 'completed' }>;
}) {
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
      {steps.map((s) => {
        const isDone = s.status === 'completed';
        const isActive = s.status === 'in_progress';
        const bg = isDone
          ? '#10B981'
          : isActive
            ? '#6366F1'
            : 'rgba(255,255,255,0.14)';
        const borderColor = isDone
          ? '#34D399'
          : isActive
            ? '#A5B4FC'
            : 'rgba(255,255,255,0.26)';
        return (
          <View
            key={s.stepNumber}
            style={{
              minWidth: 28,
              height: 28,
              paddingHorizontal: 6,
              borderRadius: radii.sm,
              backgroundColor: bg,
              borderWidth: 1,
              borderColor,
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Text style={{ fontSize: 11, fontWeight: '700', color: '#FFFFFF', fontVariant: ['tabular-nums'] }}>
              {s.stepNumber}
            </Text>
          </View>
        );
      })}
    </View>
  );
}

const useStyles = createThemedStyles((colors) => ({
  safeHeaderOuter: {
    backgroundColor: colors.surfaceLowest,
    borderBottomWidth: 1,
    borderBottomColor: colors.outlineVariant,
    paddingBottom: 14,
  },
  safeHeaderInner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  headerTitleGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    flex: 1,
    minWidth: 0,
  },
  headerTitleText: {
    fontWeight: '700',
    color: colors.onSurface,
  },
  headerSubtitleText: {
    fontSize: 12,
    color: colors.onSurfaceVariant,
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  sectionHeaderLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flex: 1,
    minWidth: 0,
  },
  sectionHeaderTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: colors.onSurface,
  },
  countPill: {
    backgroundColor: colors.primaryContainer,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: radii.full,
  },
  countPillText: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.primary,
  },
  sectionActionText: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.secondary,
  },
  infoRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: spacing.sm,
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: colors.surfaceContainer,
  },
  infoRowStacked: {
    flexDirection: 'column',
    alignItems: 'flex-start',
    gap: 3,
  },
  infoRowNoBorder: {
    borderBottomWidth: 0,
    paddingBottom: 2,
  },
  infoLabelGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexShrink: 0,
  },
  infoLabel: {
    fontSize: 12,
    color: colors.onSurfaceVariant,
  },
  infoValue: {
    fontSize: 13,
    fontWeight: '600',
    flex: 1,
    textAlign: 'right',
  },
  infoValueStacked: {
    flex: 0,
    textAlign: 'left',
  },
  infoValueMono: {
    fontVariant: ['tabular-nums'],
  },
  pagerBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: colors.surfaceLowest,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.outlineVariant,
    padding: spacing.sm,
    marginTop: spacing.xs,
    gap: spacing.xs,
  },
  pagerPill: {
    backgroundColor: colors.primaryContainer,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: radii.full,
  },
  pagerText: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.primary,
    fontVariant: ['tabular-nums'],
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
    borderWidth: 1.5,
    borderColor: colors.accent,
  },
  cardPrimary: {
    borderWidth: 1,
    borderColor: colors.primaryBorder,
  },
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: radii.full,
    alignSelf: 'flex-start',
    flexShrink: 0,
  },
  badgeDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  badgeText: {
    fontSize: 11,
    fontWeight: '700',
  },
  button: {
    minHeight: 46,
    minWidth: 0,
    paddingHorizontal: spacing.md,
    paddingVertical: 11,
    borderRadius: radii.default,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
  },
  buttonPhoneCompact: {
    minHeight: 42,
    paddingHorizontal: 12,
  },
  buttonCompact: {
    minHeight: 38,
    paddingHorizontal: 11,
    paddingVertical: 7,
  },
  buttonText: {
    fontSize: 14,
    fontWeight: '600',
  },
  buttonCompactText: {
    fontSize: 12,
  },
  searchBar: {
    minHeight: 46,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.outlineVariant,
    backgroundColor: colors.surfaceLowest,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    gap: 10,
  },
  searchInput: {
    flex: 1,
    minWidth: 0,
    fontSize: 14,
    color: colors.onSurface,
    paddingVertical: 10,
  },
  clearBtn: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: colors.surfaceContainer,
    alignItems: 'center',
    justifyContent: 'center',
  },
  fieldWrap: {
    gap: 6,
  },
  fieldLabel: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.onSurface,
  },
  inputRow: {
    minHeight: 46,
    borderRadius: radii.default,
    borderWidth: 1,
    borderColor: colors.outlineVariant,
    backgroundColor: colors.surfaceLow,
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
    minWidth: 0,
    fontSize: 14,
    color: colors.onSurface,
    paddingVertical: 9,
  },
  inputMultiline: {
    minHeight: 78,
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
    minHeight: 36,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingHorizontal: 13,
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
    padding: 14,
  },
  bannerTextWrap: {
    flex: 1,
    gap: 2,
  },
  bannerTitle: {
    fontSize: 13,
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
    paddingVertical: spacing.lg,
  },
  stateIconWrap: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: colors.primaryContainer,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stateMsg: {
    fontSize: 14,
    color: colors.onSurfaceVariant,
    textAlign: 'center',
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.52)',
    justifyContent: 'center',
    alignItems: 'center',
    paddingVertical: spacing.md,
  },
  modalCard: {
    width: '100%',
    backgroundColor: colors.surfaceLowest,
    borderRadius: radii.lg,
    borderWidth: 1,
    borderColor: colors.outlineVariant,
    maxHeight: '88%',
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
    borderRadius: radii.full,
    backgroundColor: colors.surfaceContainer,
  },
  modalBody: {
    padding: spacing.md,
  },
  modalFooter: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'flex-end',
    gap: spacing.sm,
    padding: spacing.md,
    backgroundColor: colors.surfaceLow,
    borderTopWidth: 1,
    borderTopColor: colors.outlineVariant,
  },
  welcomeBanner: {
    width: '100%',
    backgroundColor: colors.heroSurface,
    borderRadius: radii.lg,
    padding: spacing.lg,
    gap: spacing.md,
    borderWidth: 1,
    borderColor: colors.heroBorder,
  },
  welcomeHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  welcomeTextCol: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  welcomeGreeting: {
    fontSize: 13,
    fontWeight: '600',
    color: '#C7D2FE',
    letterSpacing: 0.2,
  },
  welcomeName: {
    fontWeight: '700',
    color: colors.onPrimary,
  },
  welcomeSubtitle: {
    fontSize: 12,
    color: 'rgba(255, 255, 255, 0.78)',
    marginTop: 2,
  },
  welcomeFooterStrip: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
    backgroundColor: 'rgba(255, 255, 255, 0.14)',
    borderRadius: radii.default,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  welcomeDateGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flexShrink: 1,
  },
  welcomeDateText: {
    fontSize: 13.5,
    fontWeight: '700',
    color: colors.onPrimary,
    flexShrink: 1,
  },
  welcomePill: {
    backgroundColor: colors.accent,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: radii.full,
  },
  welcomePillText: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.onAccent,
  },
  creatorStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: colors.surfaceContainer,
    borderWidth: 1,
    borderColor: colors.outlineVariant,
    borderRadius: radii.default,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  creatorStripCompact: {
    paddingHorizontal: 10,
    paddingVertical: 7,
    gap: 8,
  },
  creatorMeta: {
    flex: 1,
    minWidth: 0,
    gap: 1,
  },
  creatorLabel: {
    fontSize: 10,
    fontWeight: '700',
    color: colors.onSurfaceVariant,
    textTransform: 'uppercase',
    letterSpacing: 0.4,
  },
  creatorName: {
    fontSize: 14,
    fontWeight: '700',
    color: colors.onSurface,
  },
  creatorNameCompact: {
    fontSize: 12.5,
  },
  creatorDatePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: colors.surfaceLowest,
    borderWidth: 1,
    borderColor: colors.outlineVariant,
    borderRadius: radii.full,
    paddingHorizontal: 8,
    paddingVertical: 4,
    maxWidth: '52%',
  },
  creatorDateText: {
    fontSize: 11,
    fontWeight: '600',
    color: colors.secondary,
    flexShrink: 1,
  },
}));
