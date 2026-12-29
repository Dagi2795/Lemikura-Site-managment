import { useCallback, useEffect, useState } from 'react';
import { Keyboard, Platform, useWindowDimensions } from 'react-native';

export interface ResponsiveLayout {
  width: number;
  height: number;
  fontScale: number;
  isCompact: boolean;
  isTablet: boolean;
  isLargeTablet: boolean;
  isLandscape: boolean;
  horizontalPadding: number;
  sectionGap: number;
  gridColumns: number;
  twoColWhenTablet: number;
  contentMaxWidth: number | undefined;
  formMaxWidth: number | undefined;
  modalMaxWidth: number;
  scaleSize: (base: number) => number;
}

export function useResponsiveLayout(): ResponsiveLayout {
  const { width, height, fontScale } = useWindowDimensions();

  const isCompact = width < 360;
  const isTablet = width >= 600;
  const isLargeTablet = width >= 900;
  const isLandscape = width > height;

  const horizontalPadding = isCompact ? 12 : isTablet ? 20 : 16;
  const sectionGap = isCompact ? 12 : isTablet ? 18 : 16;
  const gridColumns = 1;
  const twoColWhenTablet = 1;
  const contentMaxWidth = undefined;
  const formMaxWidth = undefined;
  const modalMaxWidth = isTablet ? 560 : 420;

  const multiplier = isCompact ? 0.94 : isTablet ? 1.04 : 1;
  const scaleSize = (base: number) => Math.round(base * multiplier);

  return {
    width,
    height,
    fontScale,
    isCompact,
    isTablet,
    isLargeTablet,
    isLandscape,
    horizontalPadding,
    sectionGap,
    gridColumns,
    twoColWhenTablet,
    contentMaxWidth,
    formMaxWidth,
    modalMaxWidth,
    scaleSize,
  };
}

export function useKeyboardHeight(): number {
  const [keyboardHeight, setKeyboardHeight] = useState(0);

  useEffect(() => {
    const showEvent = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvent = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';
    const subShow = Keyboard.addListener(showEvent, (event) => {
      setKeyboardHeight(event.endCoordinates?.height ?? 0);
    });
    const subHide = Keyboard.addListener(hideEvent, () => setKeyboardHeight(0));
    return () => {
      subShow.remove();
      subHide.remove();
    };
  }, []);

  return keyboardHeight;
}

export function useKeyboardVisible(): boolean {
  return useKeyboardHeight() > 0;
}

export function useDebouncedValue<T>(value: T, delayMs = 300): T {
  const [debounced, setDebounced] = useState(value);

  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), delayMs);
    return () => clearTimeout(timer);
  }, [delayMs, value]);

  return debounced;
}

/**
 * Tracks only user-initiated pull-to-refresh gestures so silent background
 * polling never flashes the RefreshControl spinner over the screen.
 */
export function useManualRefresh(onRefresh: () => Promise<unknown>) {
  const [refreshing, setRefreshing] = useState(false);

  const handleRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      await onRefresh();
    } finally {
      setRefreshing(false);
    }
  }, [onRefresh]);

  return { refreshing, onRefresh: () => void handleRefresh() };
}
