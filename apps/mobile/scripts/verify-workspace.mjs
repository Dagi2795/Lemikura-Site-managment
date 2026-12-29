import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { APP_NAME, createHealthPayload, DISPLAY_TIMEZONE } from '@repo/shared-types';
import { normalizePhoneToE164, startSiteVisitSchema } from '@repo/validation';
import { createApiClient } from '@repo/api-client';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const mobileRoot = path.resolve(__dirname, '..');
const monorepoRoot = path.resolve(mobileRoot, '../..');
const require = createRequire(import.meta.url);

// 1. Verify shared packages consumption from mobile workspace
const payload = createHealthPayload(`${APP_NAME}-mobile`, new Date('2026-12-02T09:00:00.000Z'));
assert.equal(payload.status, 'ok');
assert.equal(payload.timezone, DISPLAY_TIMEZONE);
assert.equal(normalizePhoneToE164('0911234567'), '+251911234567');
assert.equal(
  startSiteVisitSchema.parse({
    permitNumber: 'AA-LK-2026-04182',
    siteName: 'Lemi Kura Annex',
    siteAddress: 'Ayat Rd',
    subCity: 'Lemi Kura',
    woreda: '03',
    purpose: 'Inspection',
    moneyRequested: 500,
  }).subCity,
  'Lemi Kura',
);
const client = createApiClient({
  baseUrl: 'http://localhost:3000',
  getAccessToken: () => null,
  getRefreshToken: () => null,
});
assert.ok(client.buildExportUrl('pdf').includes('/api/v1/exports/visits/pdf'));

// 2. Verify single resolved React instance across pnpm store & workspaces
const reactFromMobile = require.resolve('react/package.json', { paths: [mobileRoot] });
const realReactPath = fs.realpathSync(reactFromMobile);
const pnpmStoreDir = path.join(monorepoRoot, 'node_modules', '.pnpm');
if (fs.existsSync(pnpmStoreDir)) {
  const reactDirs = fs
    .readdirSync(pnpmStoreDir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && entry.name.startsWith('react@'));
  assert.equal(
    reactDirs.length,
    1,
    `Expected exactly 1 react copy in .pnpm store, found: ${reactDirs.map((d) => d.name).join(', ')}`,
  );
}

// 3. Verify Metro config loads cleanly and configures monorepo watchFolders
const metroConfig = require(path.join(mobileRoot, 'metro.config.js'));
assert.ok(Array.isArray(metroConfig.watchFolders));
assert.ok(metroConfig.watchFolders.includes(monorepoRoot));

// 4. Verify app.json blocks location permissions (no GPS)
const appJson = JSON.parse(fs.readFileSync(path.join(mobileRoot, 'app.json'), 'utf8'));
const blocked = appJson.expo?.android?.blockedPermissions ?? [];
assert.ok(blocked.includes('android.permission.ACCESS_FINE_LOCATION'));
assert.ok(blocked.includes('android.permission.ACCESS_COARSE_LOCATION'));

console.log('Mobile workspace verification passed:', {
  realReactPath,
  sharedPackageTimezone: payload.timezone,
});
