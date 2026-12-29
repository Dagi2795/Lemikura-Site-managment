import * as crypto from 'node:crypto';
import * as fs from 'node:fs';
import * as path from 'node:path';
import type { Response } from 'express';
import { Controller, Get, NotFoundException, Param, Res } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { APP_NAME, createHealthPayload, type HealthResponse } from '@repo/shared-types';
import { Public } from './common/decorators/auth.decorators';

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

function isValidHealthToken(provided: string | undefined): boolean {
  const expected = process.env.HEALTH_CHECK_TOKEN?.trim();
  if (!expected || !provided) return false;
  const expectedBuf = Buffer.from(expected, 'utf8');
  const providedBuf = Buffer.from(provided, 'utf8');
  if (expectedBuf.length !== providedBuf.length) return false;
  return crypto.timingSafeEqual(expectedBuf, providedBuf);
}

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
    const apkPath = path.join(resolvePublicDir(), 'downloads', 'latest.apk');
    if (!fs.existsSync(apkPath)) {
      res
        .status(404)
        .type('text/html; charset=utf-8')
        .send(
          '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>APK Not Uploaded Yet</title><style>body{margin:0;min-height:100vh;display:grid;place-items:center;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;background:#f4f7fb;color:#0f172a;padding:24px}.box{max-width:460px;background:#fff;border:1px solid #e2e8f0;border-radius:18px;padding:28px;text-align:center;box-shadow:0 12px 30px rgba(15,23,42,.06)}a{display:inline-block;margin-top:16px;padding:10px 18px;border-radius:10px;background:#157efb;color:#fff;text-decoration:none;font-weight:700}</style></head><body><div class="box"><h2>APK Coming Soon</h2><p>The latest Android APK has not been uploaded to the server yet. Please check back shortly.</p><a href="/">Back to Home</a></div></body></html>',
        );
      return;
    }

    const stat = fs.statSync(apkPath);
    res.status(200);
    res.setHeader('Content-Type', 'application/vnd.android.package-archive');
    res.setHeader('Content-Disposition', 'attachment; filename="Lemikura-Site-latest.apk"');
    res.setHeader('Content-Length', String(stat.size));
    res.setHeader('Cache-Control', 'no-cache');

    const stream = fs.createReadStream(apkPath);
    stream.on('error', () => {
      if (!res.headersSent) {
        res.status(500).type('text/plain').send('Failed to read APK file.');
      } else {
        res.destroy();
      }
    });
    stream.pipe(res);
  }

  getHealth(): HealthResponse {
    return createHealthPayload(`${APP_NAME}-backend`);
  }

  @Get('internal/health/:token')
  @Public()
  getPrivateHealth(@Param('token') token: string): HealthResponse {
    if (!isValidHealthToken(token)) {
      throw new NotFoundException();
    }
    return this.getHealth();
  }
}
