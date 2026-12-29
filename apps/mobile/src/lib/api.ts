import Constants from 'expo-constants';
import { Directory, File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { NativeModules } from 'react-native';
import {
  createApiClient,
  type AuditFilterParams,
  type VisitFilterParams,
} from '@repo/api-client';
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

async function fetchBinaryToCache(
  url: string,
  fileName: string,
  mimeType: string,
): Promise<{ file: File; fileName: string; mimeType: string }> {
  const bytes = await apiClient.downloadBinary(url);
  const destination = new File(Paths.cache, fileName);
  if (destination.exists) {
    destination.delete();
  }
  destination.create();
  await destination.write(bytes);

  return { file: destination, fileName, mimeType };
}

const XLSX_MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

async function fetchExportToCache(
  format: 'csv' | 'pdf' | 'xlsx',
  filters: VisitFilterParams = {},
): Promise<{ file: File; fileName: string; mimeType: string }> {
  const url = apiClient.buildExportUrl(format, filters);
  const fileName = `lemikura-site-tracker-visits-${Date.now()}.${format}`;
  const mimeType =
    format === 'pdf' ? 'application/pdf' : format === 'xlsx' ? XLSX_MIME : 'text/csv';
  return fetchBinaryToCache(url, fileName, mimeType);
}

async function saveCacheFileToDevice(
  file: File,
  fileName: string,
  mimeType: string,
): Promise<{ fileName: string; uri: string }> {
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

export async function downloadVisitExportToDevice(
  format: 'csv' | 'pdf' | 'xlsx',
  filters: VisitFilterParams = {},
): Promise<{ fileName: string; uri: string }> {
  const { file, fileName, mimeType } = await fetchExportToCache(format, filters);
  return saveCacheFileToDevice(file, fileName, mimeType);
}

export async function downloadAndShareVisitExport(
  format: 'csv' | 'pdf' | 'xlsx',
  filters: VisitFilterParams = {},
): Promise<void> {
  const { file, mimeType } = await fetchExportToCache(format, filters);

  const canShare = await Sharing.isAvailableAsync();
  if (!canShare) {
    throw new Error('Native sharing is not available on this device.');
  }

  await Sharing.shareAsync(file.uri, {
    mimeType,
    dialogTitle: `Share Lemikura Site ${format === 'xlsx' ? 'Excel' : format.toUpperCase()} Report`,
  });
}

export async function downloadAuditLogExportToDevice(
  filters: AuditFilterParams = {},
  format: 'pdf' | 'xlsx' = 'pdf',
): Promise<{ fileName: string; uri: string }> {
  const url = apiClient.buildAuditExportUrl(format, filters);
  const fileName = `lemikura-site-audit-logs-${Date.now()}.${format}`;
  const mimeType = format === 'xlsx' ? XLSX_MIME : 'application/pdf';
  const { file } = await fetchBinaryToCache(url, fileName, mimeType);
  return saveCacheFileToDevice(file, fileName, mimeType);
}

export async function downloadAndShareAuditLogExport(
  filters: AuditFilterParams = {},
  format: 'pdf' | 'xlsx' = 'pdf',
): Promise<void> {
  const url = apiClient.buildAuditExportUrl(format, filters);
  const fileName = `lemikura-site-audit-logs-${Date.now()}.${format}`;
  const mimeType = format === 'xlsx' ? XLSX_MIME : 'application/pdf';
  const { file } = await fetchBinaryToCache(url, fileName, mimeType);

  const canShare = await Sharing.isAvailableAsync();
  if (!canShare) {
    throw new Error('Native sharing is not available on this device.');
  }

  await Sharing.shareAsync(file.uri, {
    mimeType,
    dialogTitle: `Share Lemikura Site Audit Logs ${format === 'xlsx' ? 'Excel' : 'PDF'}`,
  });
}
