import * as fs from 'node:fs';
import * as path from 'node:path';
import type { Request, Response } from 'express';
import { Controller, Get, Param, Req, Res } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import {
  APP_NAME,
  createHealthPayload,
  type AppVersionInfo,
  type HealthResponse,
} from '@repo/shared-types';
import { Public } from './common/decorators/auth.decorators';

// Naming agreement: Lemikura-Site_v1.0.apk, Lemikura-Site_v1.1.apk, Lemikura-Site_v1.2.3.apk
const VERSIONED_APK_RE = /^Lemikura-Site_v(\d+(?:\.\d+){1,2})\.apk$/i;

interface VersionedApkEntry {
  fileName: string;
  version: string;
  fullPath: string;
  sizeBytes: number;
}

function resolvePublicDir(): string {
  const candidates = [
    path.resolve(process.cwd(), 'public'),
    path.resolve(process.cwd(), '../../public'),
    path.resolve(__dirname, '../../../public'),
  ];
  for (const dir of candidates) {
    if (fs.existsSync(path.join(dir, 'index.html'))) {
      return dir;
    }
  }
  return candidates[0]!;
}

export function compareAppVersions(a: string, b: string): number {
  const pa = a
    .trim()
    .replace(/^v/i, '')
    .split('.')
    .map((p) => Number.parseInt(p, 10) || 0);
  const pb = b
    .trim()
    .replace(/^v/i, '')
    .split('.')
    .map((p) => Number.parseInt(p, 10) || 0);
  const len = Math.max(pa.length, pb.length, 3);
  for (let i = 0; i < len; i += 1) {
    const diff = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (diff !== 0) return diff;
  }
  return 0;
}

export function findLatestVersionedApk(downloadsDir: string): VersionedApkEntry | null {
  if (!fs.existsSync(downloadsDir)) {
    return null;
  }

  const found: VersionedApkEntry[] = [];
  for (const fileName of fs.readdirSync(downloadsDir)) {
    const match = VERSIONED_APK_RE.exec(fileName);
    if (!match) continue;
    const fullPath = path.join(downloadsDir, fileName);
    try {
      const stat = fs.statSync(fullPath);
      if (!stat.isFile()) continue;
      found.push({
        fileName,
        version: match[1]!,
        fullPath,
        sizeBytes: stat.size,
      });
    } catch {
      // Skip unreadable entries
    }
  }

  if (found.length === 0) return null;
  found.sort((a, b) => compareAppVersions(b.version, a.version));
  return found[0]!;
}

function resolveRequestOrigin(req: Request): string {
  const configured = process.env.APP_PUBLIC_URL?.trim();
  if (configured) return configured.replace(/\/+$/, '');
  const protoHeader = req.headers['x-forwarded-proto'];
  const proto =
    typeof protoHeader === 'string' && protoHeader.trim()
      ? protoHeader.split(',')[0]!.trim()
      : req.protocol || 'https';
  const host = req.get('host');
  if (host) return `${proto}://${host}`;
  return 'https://lemikura-site-managment.et';
}

function streamApkFile(res: Response, fullPath: string, downloadName: string): void {
  const stat = fs.statSync(fullPath);
  res.status(200);
  res.setHeader('Content-Type', 'application/vnd.android.package-archive');
  res.setHeader('Content-Disposition', `attachment; filename="${downloadName}"`);
  res.setHeader('Content-Length', String(stat.size));
  res.setHeader('Cache-Control', 'no-cache');

  const stream = fs.createReadStream(fullPath);
  stream.on('error', () => {
    if (!res.headersSent) {
      res.status(500).type('text/plain').send('Failed to read APK file.');
    } else {
      res.destroy();
    }
  });
  stream.pipe(res);
}

const COMING_SOON_HTML =
  '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>APK Not Uploaded Yet</title><style>body{margin:0;min-height:100vh;display:grid;place-items:center;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;background:#f4f7fb;color:#0f172a;padding:24px}.box{max-width:460px;background:#fff;border:1px solid #e2e8f0;border-radius:18px;padding:28px;text-align:center;box-shadow:0 12px 30px rgba(15,23,42,.06)}a{display:inline-block;margin-top:16px;padding:10px 18px;border-radius:10px;background:#157efb;color:#fff;text-decoration:none;font-weight:700}</style></head><body><div class="box"><h2>APK Coming Soon</h2><p>No Android APK (e.g. Lemikura-Site_v1.0.apk) has been uploaded to the server yet. Please check back shortly.</p><a href="/">Back to Home</a></div></body></html>';

@ApiTags('health')
@Controller()
export class AppController {
  @Get()
  @Public()
  getLandingPage(@Res() res: Response): void {
    const indexPath = path.join(resolvePublicDir(), 'index.html');
    if (!fs.existsSync(indexPath)) {
      res.status(404).type('text/plain').send('Landing page not found.');
      return;
    }
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.sendFile(indexPath);
  }

  @Get('download')
  @Public()
  downloadLatestApk(@Res() res: Response): void {
    const downloadsDir = path.join(resolvePublicDir(), 'downloads');
    const latestVersioned = findLatestVersionedApk(downloadsDir);
    if (latestVersioned) {
      streamApkFile(res, latestVersioned.fullPath, latestVersioned.fileName);
      return;
    }

    const legacyPath = path.join(downloadsDir, 'latest.apk');
    if (fs.existsSync(legacyPath)) {
      streamApkFile(res, legacyPath, 'Lemikura-Site-latest.apk');
      return;
    }

    res.status(404).type('text/html; charset=utf-8').send(COMING_SOON_HTML);
  }

  @Get('download/:fileName')
  @Public()
  downloadNamedApk(@Param('fileName') fileName: string, @Res() res: Response): void {
    // Strictly validate against the agreed versioned APK filename pattern (prevents path traversal)
    if (!VERSIONED_APK_RE.test(fileName)) {
      res.status(400).type('text/plain').send('Invalid APK filename format.');
      return;
    }
    const apkPath = path.join(resolvePublicDir(), 'downloads', fileName);
    if (!fs.existsSync(apkPath) || !fs.statSync(apkPath).isFile()) {
      res.status(404).type('text/html; charset=utf-8').send(COMING_SOON_HTML);
      return;
    }
    streamApkFile(res, apkPath, fileName);
  }

  @Get('api/v1/app-version')
  @Public()
  getAppVersion(@Req() req: Request): AppVersionInfo {
    const downloadsDir = path.join(resolvePublicDir(), 'downloads');
    const latestApk = findLatestVersionedApk(downloadsDir);
    const origin = resolveRequestOrigin(req);

    let jsonMeta: Partial<AppVersionInfo> = {};
    const versionPath = path.join(downloadsDir, 'version.json');
    if (fs.existsSync(versionPath)) {
      try {
        jsonMeta = JSON.parse(fs.readFileSync(versionPath, 'utf8')) as Partial<AppVersionInfo>;
      } catch {
        jsonMeta = {};
      }
    }

    const envLatest = process.env.APP_LATEST_VERSION?.trim() || '1.0';
    const jsonLatest =
      typeof jsonMeta.latestVersion === 'string' && jsonMeta.latestVersion.trim()
        ? jsonMeta.latestVersion.trim()
        : null;

    // Auto-pick the highest version across uploaded Lemikura-Site_v*.apk files and version.json/env
    let latestVersion = latestApk?.version ?? jsonLatest ?? envLatest;
    if (latestApk && jsonLatest && compareAppVersions(jsonLatest, latestApk.version) > 0) {
      latestVersion = jsonLatest;
    }

    const minSupportedVersion =
      (typeof jsonMeta.minSupportedVersion === 'string' && jsonMeta.minSupportedVersion.trim()) ||
      process.env.APP_MIN_SUPPORTED_VERSION?.trim() ||
      '1.0';

    const releaseNotes =
      (typeof jsonMeta.releaseNotes === 'string' && jsonMeta.releaseNotes.trim()) ||
      process.env.APP_RELEASE_NOTES?.trim() ||
      undefined;

    const downloadUrl = latestApk
      ? `${origin}/download/${encodeURIComponent(latestApk.fileName)}`
      : (typeof jsonMeta.downloadUrl === 'string' && jsonMeta.downloadUrl.trim()) ||
        process.env.APP_DOWNLOAD_URL?.trim() ||
        `${origin}/download`;

    return {
      latestVersion,
      minSupportedVersion,
      fileName: latestApk?.fileName,
      fileSizeBytes: latestApk?.sizeBytes,
      releaseNotes,
      downloadUrl,
    };
  }

  @Get('status-lmk-7492')
  @Public()
  getHealth(): HealthResponse {
    return createHealthPayload(`${APP_NAME}-backend`);
  }
}
