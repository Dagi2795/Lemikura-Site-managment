import React, { useCallback, useEffect, useState } from 'react';
import { AppState, Linking, Text, View } from 'react-native';
import Constants from 'expo-constants';
import type { AppVersionInfo } from '@repo/shared-types';
import { apiClient } from '../lib/api';
import { createThemedStyles, radii, spacing } from '../theme/tokens';
import { Button, ModalDialog, NoticeBanner } from './ui';

function parseVersion(version: string): number[] {
  return version
    .trim()
    .replace(/^v/i, '')
    .split('.')
    .map((part) => {
      const n = Number.parseInt(part, 10);
      return Number.isFinite(n) && n >= 0 ? n : 0;
    });
}

function isVersionOlder(current: string, target: string): boolean {
  const a = parseVersion(current);
  const b = parseVersion(target);
  const len = Math.max(a.length, b.length, 3);
  for (let i = 0; i < len; i += 1) {
    const av = a[i] ?? 0;
    const bv = b[i] ?? 0;
    if (av < bv) return true;
    if (av > bv) return false;
  }
  return false;
}

function formatFileSizeMb(bytes?: number): string | null {
  if (!bytes || bytes <= 0) return null;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function UpdatePrompt() {
  const styles = useStyles();
  const currentVersion = Constants.expoConfig?.version ?? '1.0.0';
  const [info, setInfo] = useState<AppVersionInfo | null>(null);
  const [dismissedVersion, setDismissedVersion] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const checkForUpdate = useCallback(async () => {
    try {
      const latest = await apiClient.app.version();
      setInfo(latest);
    } catch {
      // Silently ignore offline/transient errors during background version check
    }
  }, []);

  useEffect(() => {
    void checkForUpdate();
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        void checkForUpdate();
      }
    });
    return () => sub.remove();
  }, [checkForUpdate]);

  if (!info) return null;

  const hasUpdate = isVersionOlder(currentVersion, info.latestVersion);
  if (!hasUpdate) return null;

  const isForced = isVersionOlder(currentVersion, info.minSupportedVersion);
  if (!isForced && dismissedVersion === info.latestVersion) return null;

  const sizeLabel = formatFileSizeMb(info.fileSizeBytes);
  const versionSummary = [
    `Installed: v${currentVersion.replace(/\.0$/, '')}`,
    `New: v${info.latestVersion}`,
    ...(sizeLabel ? [sizeLabel] : []),
  ].join(' · ');

  async function handleUpdatePress() {
    setErrorMsg(null);
    const url = info?.downloadUrl;
    if (!url) return;
    try {
      await Linking.openURL(url);
    } catch {
      setErrorMsg(`Could not open download link. Please visit ${url}`);
    }
  }

  return (
    <ModalDialog
      visible
      title={isForced ? 'Update Required' : 'New Version Available'}
      subtitle={versionSummary}
      onClose={() => {
        if (!isForced) {
          setDismissedVersion(info.latestVersion);
        }
      }}
      footer={
        <>
          {!isForced ? (
            <Button
              label="Later"
              variant="secondary"
              compact
              onPress={() => setDismissedVersion(info.latestVersion)}
            />
          ) : null}
          <Button
            label="Download & Update"
            icon="system-update"
            compact
            onPress={() => void handleUpdatePress()}
          />
        </>
      }
    >
      <NoticeBanner
        variant={isForced ? 'warning' : 'info'}
        icon="system-update"
        title={
          isForced
            ? 'Please update to continue'
            : `Lemikura Site v${info.latestVersion} is ready`
        }
        message={
          info.releaseNotes ||
          (info.fileName
            ? `Found ${info.fileName} on the server with newer updates and improvements.`
            : 'A newer version with fixes and improvements is available.')
        }
      />
      <View style={styles.stepsBox}>
        <Text style={styles.stepsTitle}>How to install the update</Text>
        <Text style={styles.stepsText}>
          1. Tap Download &amp; Update to download {info.fileName ?? 'the new APK'}.{'\n'}
          2. Open the downloaded file when it finishes.{'\n'}
          3. If Android asks for permission to install updates, tap Allow, then tap Update.
          Your login and data stay intact.
        </Text>
      </View>
      {errorMsg ? <NoticeBanner variant="error" icon="error-outline" message={errorMsg} /> : null}
    </ModalDialog>
  );
}

const useStyles = createThemedStyles((colors) => ({
  stepsBox: {
    backgroundColor: colors.surfaceLow,
    borderRadius: radii.default,
    borderWidth: 1,
    borderColor: colors.outlineVariant,
    padding: spacing.sm,
    gap: 4,
  },
  stepsTitle: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.onSurface,
  },
  stepsText: {
    fontSize: 12,
    color: colors.onSurfaceVariant,
    lineHeight: 18,
  },
}));
