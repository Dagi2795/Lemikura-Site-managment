import React, { useRef, useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { MaterialIcons } from '@expo/vector-icons';
import { APP_NAME } from '@repo/shared-types';
import { changePasswordSchema } from '@repo/validation';
import { ApiClientError } from '@repo/api-client';
import {
  Button,
  Card,
  IconBox,
  KeyboardScrollContext,
  NoticeBanner,
  TextField,
  useKeyboardOffset,
  useKeyboardScrollController,
  type ScrollViewRef,
  type ViewRef,
} from '../components/ui';
import { apiClient } from '../lib/api';
import { useAuthStore } from '../store/authStore';
import { useKeyboardHeight, useResponsiveLayout } from '../theme/responsive';
import { colors, spacing, createThemedStyles } from '../theme/tokens';

export function ForceChangePasswordScreen() {
  const styles = useStyles();
  const user = useAuthStore((s) => s.user);
  const refreshToken = useAuthStore((s) => s.refreshToken);
  const clearSession = useAuthStore((s) => s.clearSession);
  const insets = useSafeAreaInsets();
  const keyboardHeight = useKeyboardHeight();
  const keyboardVisible = keyboardHeight > 0;
  const { horizontalPadding, isTablet, scaleSize } = useResponsiveLayout();
  const compactPhoneKeyboard = keyboardVisible && !isTablet;
  const scrollRef = useRef<ScrollViewRef | null>(null);
  const innerRef = useRef<ViewRef | null>(null);
  const [containerHeight, setContainerHeight] = useState(0);
  const scrollController = useKeyboardScrollController(scrollRef, innerRef, keyboardHeight, 24);
  const extraKeyboardPadding = useKeyboardOffset(containerHeight, keyboardHeight);

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPasswords, setShowPasswords] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string | undefined>>({});
  const [serverError, setServerError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function handleSubmit() {
    setFieldErrors({});
    setServerError(null);

    const parsed = changePasswordSchema.safeParse({
      currentPassword,
      newPassword,
      confirmPassword,
    });

    if (!parsed.success) {
      const flat = parsed.error.flatten().fieldErrors;
      setFieldErrors({
        currentPassword: flat.currentPassword?.[0],
        newPassword: flat.newPassword?.[0],
        confirmPassword: flat.confirmPassword?.[0],
      });
      return;
    }

    setLoading(true);
    try {
      await apiClient.auth.changePassword(parsed.data);
      await clearSession();
    } catch (error) {
      if (error instanceof ApiClientError) {
        setServerError(error.message);
      } else {
        setServerError('Failed to update password. Please try again.');
      }
    } finally {
      setLoading(false);
    }
  }

  async function handleLogout() {
    try {
      if (refreshToken) {
        await apiClient.auth.logout(refreshToken);
      }
    } catch {
      // Ignore network errors on logout
    } finally {
      await clearSession();
    }
  }

  const eyeToggle = (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={showPasswords ? 'Hide passwords' : 'Show passwords'}
      onPress={() => setShowPasswords((prev) => !prev)}
      style={{ padding: 6 }}
    >
      <MaterialIcons
        name={showPasswords ? 'visibility-off' : 'visibility'}
        size={20}
        color={colors.onSurfaceVariant}
      />
    </Pressable>
  );

  return (
    <KeyboardAvoidingView
      onLayout={(e) => setContainerHeight(e.nativeEvent.layout.height)}
      style={[
        styles.root,
        {
          // Keep ScrollView viewport strictly BELOW status bar / selfie camera punch-hole
          paddingTop: Math.max(insets.top, 20),
          paddingBottom: extraKeyboardPadding,
        },
      ]}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <KeyboardScrollContext.Provider value={scrollController}>
        <ScrollView
          ref={scrollRef}
          automaticallyAdjustKeyboardInsets={Platform.OS === 'ios'}
          scrollEventThrottle={16}
          onScroll={(e) => scrollController.onScrollOffset(e.nativeEvent.contentOffset.y)}
          onLayout={(e) => scrollController.onViewportLayout(e.nativeEvent.layout.height)}
          contentContainerStyle={[
            styles.content,
            {
              justifyContent: compactPhoneKeyboard ? 'flex-start' : 'center',
              alignItems: 'center',
              paddingTop: spacing.md,
              paddingBottom:
                extraKeyboardPadding > 0 ? spacing.lg : Math.max(insets.bottom, 16) + spacing.lg,
              paddingLeft: Math.max(insets.left, horizontalPadding),
              paddingRight: Math.max(insets.right, horizontalPadding),
            },
          ]}
          keyboardShouldPersistTaps="handled"
        >
          <View
            ref={innerRef}
            collapsable={false}
            style={[styles.container, { maxWidth: isTablet ? 480 : 420 }]}
          >
          <View style={styles.heroHeader}>
            <IconBox icon="security" tone="warning" size="lg" />
            <Text style={[styles.title, { fontSize: scaleSize(22) }]}>Password Update Required</Text>
            <Text style={styles.subtitle}>
              Welcome, {user?.fullName ?? 'Team Member'}. Set a personal password to unlock {APP_NAME}.
            </Text>
          </View>

          <NoticeBanner
            variant="warning"
            icon="info-outline"
            title="First-Login / Reset Policy"
            message="Requires at least 8 characters with uppercase, lowercase, and a number. You will sign in again after updating."
          />

          <Card tone="primary" style={{ gap: spacing.md }}>
            <TextField
              label="Temporary / Current Password"
              icon="vpn-key"
              required
              secureTextEntry={!showPasswords}
              value={currentPassword}
              onChangeText={(text) => {
                setCurrentPassword(text);
                if (fieldErrors.currentPassword) {
                  setFieldErrors((prev) => ({ ...prev, currentPassword: undefined }));
                }
              }}
              error={fieldErrors.currentPassword}
              rightElement={eyeToggle}
            />
            <TextField
              label="New Password"
              icon="lock-outline"
              required
              secureTextEntry={!showPasswords}
              value={newPassword}
              onChangeText={(text) => {
                setNewPassword(text);
                if (fieldErrors.newPassword) {
                  setFieldErrors((prev) => ({ ...prev, newPassword: undefined }));
                }
              }}
              error={fieldErrors.newPassword}
            />
            <TextField
              label="Confirm New Password"
              icon="verified-user"
              required
              secureTextEntry={!showPasswords}
              value={confirmPassword}
              onChangeText={(text) => {
                setConfirmPassword(text);
                if (fieldErrors.confirmPassword) {
                  setFieldErrors((prev) => ({ ...prev, confirmPassword: undefined }));
                }
              }}
              error={fieldErrors.confirmPassword}
            />

            {serverError ? (
              <NoticeBanner variant="error" icon="error-outline" message={serverError} />
            ) : null}

            <Button label="Update Password & Continue" icon="check-circle" onPress={handleSubmit} loading={loading} />
            <Button label="Sign Out" variant="secondary" icon="logout" onPress={handleLogout} />
          </Card>
          </View>
        </ScrollView>
      </KeyboardScrollContext.Provider>
    </KeyboardAvoidingView>
  );
}

const useStyles = createThemedStyles((colors) => ({
  root: {
    flex: 1,
    backgroundColor: colors.background,
  },
  content: {
    flexGrow: 1,
    justifyContent: 'center',
  },
  container: {
    width: '100%',
    alignSelf: 'center',
    gap: spacing.md,
  },
  heroHeader: {
    alignItems: 'center',
    gap: spacing.xs,
    marginBottom: 4,
  },
  title: {
    fontWeight: '700',
    color: colors.onSurface,
    textAlign: 'center',
    marginTop: 4,
  },
  subtitle: {
    fontSize: 13,
    color: colors.onSurfaceVariant,
    lineHeight: 19,
    textAlign: 'center',
  },
}));
