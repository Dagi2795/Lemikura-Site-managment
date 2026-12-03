import Constants from 'expo-constants';
import { Directory, File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { NativeModules } from 'react-native';
import { createApiClient, type VisitFilterParams } from '@repo/api-client';
import { useAuthStore } from '../store/authStore';

const IPV4_HOST_RE = /^(\d{1,3}\.){3}\d{1,3}$/;

function extractIpv4Host(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const cleaned = raw.replace(/^https?:\/\//, '');
  const host = cleaned.split('/')[0]?.split(':')[0]?.trim();
  if (host && IPV4_HOST_RE.test(host) && host !== '127.0.0.1') {
    return host;
  }
  return null;
}

function resolveApiBaseUrl(): string {
  const configured = process.env.EXPO_PUBLIC_API_URL?.trim();
  if (configured && configured.startsWith('https://')) {
    return configured;
  }

  // In Expo Go / Metro dev mode, reuse the active Metro LAN IPv4 host so DHCP IP changes never break API calls
  const metroHost =
    extractIpv4Host(Constants.expoConfig?.hostUri) ??
    extractIpv4Host(NativeModules?.SourceCode?.scriptURL);
  if (metroHost) {
    return `http://${metroHost}:3000`;
  }

  return configured || 'http://localhost:3000';
}

export const API_BASE_URL = resolveApiBaseUrl();

export const apiClient = createApiClient({
  baseUrl: API_BASE_URL,
  getAccessToken: () => useAuthStore.getState().accessToken,
  getRefreshToken: () => useAuthStore.getState().refreshToken,
  onTokensRefreshed: async (tokens) => {
    await useAuthStore.getState().setSession(tokens);
  },
  onUnauthorized: async () => {
    await useAuthStore.getState().clearSession();
  },
});

async function fetchExportToCache(
  format: 'csv' | 'pdf',
  filters: VisitFilterParams = {},
): Promise<{ file: File; fileName: string; mimeType: string }> {
  const token = useAuthStore.getState().accessToken;
  if (!token) {
    throw new Error('Authentication required to export reports.');
  }

  const url = apiClient.buildExportUrl(format, filters);
  const ext = format === 'pdf' ? 'pdf' : 'csv';
  const fileName = `lemikura-site-tracker-visits-${Date.now()}.${ext}`;
  const mimeType = format === 'pdf' ? 'application/pdf' : 'text/csv';
  const destination = new File(Paths.cache, fileName);

  const file = await File.downloadFileAsync(url, destination, {
    headers: {
      Authorization: `Bearer ${token}`,
    },
    idempotent: true,
  });

  return { file, fileName, mimeType };
}

export async function downloadVisitExportToDevice(
  format: 'csv' | 'pdf',
  filters: VisitFilterParams = {},
): Promise<{ fileName: string; uri: string }> {
  const { file, fileName, mimeType } = await fetchExportToCache(format, filters);

  let targetDir: Directory;
  try {
    targetDir = await Directory.pickDirectoryAsync();
  } catch {
    throw new Error('Download folder selection was cancelled.');
  }

  const savedFile = targetDir.createFile(fileName, mimeType);
  const bytes = await file.bytes();
  await savedFile.write(bytes);

  return { fileName, uri: savedFile.uri };
}

export async function downloadAndShareVisitExport(
  format: 'csv' | 'pdf',
  filters: VisitFilterParams = {},
): Promise<void> {
  const { file, mimeType } = await fetchExportToCache(format, filters);

  const canShare = await Sharing.isAvailableAsync();
  if (!canShare) {
    throw new Error('Native sharing is not available on this device.');
  }

  await Sharing.shareAsync(file.uri, {
    mimeType,
    dialogTitle: `Share Lemikura Site Tracker ${format.toUpperCase()} Report`,
  });
}
