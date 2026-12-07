import assert from 'node:assert/strict';
import test from 'node:test';
import { ForbiddenException, UnauthorizedException } from '@nestjs/common';
import * as bcrypt from 'bcrypt';
import { PERMISSION_KEYS, SYSTEM_ROLE_NAMES } from '@repo/shared-types';
import { AuthService, hashRefreshToken } from '../src/auth/auth.service';
import { ExportsService } from '../src/exports/exports.service';
import { RolesService } from '../src/roles/roles.service';
import type { AuthenticatedRequestUser } from '../src/common/decorators/auth.decorators';

const superActor: AuthenticatedRequestUser = {
  id: 'admin-1',
  fullName: 'Tigist Alemu',
  email: 'tigist@aacpa.gov.et',
  phoneE164: '+251911000001',
  active: true,
  mustChangePassword: false,
  tokenVersion: 0,
  roles: [
    {
      id: 'role-sa',
      name: SYSTEM_ROLE_NAMES.SUPER_ADMIN,
      description: 'Super Admin',
      isSystem: true,
      isActive: true,
    },
  ],
  permissions: [
    PERMISSION_KEYS.ROLES_UPDATE,
    PERMISSION_KEYS.ROLES_MANAGE_PERMISSIONS,
    PERMISSION_KEYS.EXPORTS_CREATE,
  ],
};

test('AuthService normalizes Ethiopian local phone numbers on login and issues 15m JWT', async () => {
  const passwordHash = await bcrypt.hash('TempPass123!', 4);
  let lookedUpPhone: string | undefined;

  const prismaMock = {
    user: {
      findUnique: async ({ where }: { where: { phoneE164?: string } }) => {
        lookedUpPhone = where.phoneE164;
        return {
          id: 'u1',
          fullName: 'Dawit Tadesse',
          email: 'dawit@aacpa.gov.et',
          phoneE164: '+251911234567',
          passwordHash,
          active: true,
          mustChangePassword: true,
          tokenVersion: 0,
        };
      },
    },
    refreshSession: {
      create: async () => ({ id: 'sess-1' }),
    },
  };

  const authCacheMock = {
    invalidateUser: () => undefined,
    resolveUserAuthState: async () => ({
      id: 'u1',
      fullName: 'Dawit Tadesse',
      email: 'dawit@aacpa.gov.et',
      phoneE164: '+251911234567',
      active: true,
      mustChangePassword: true,
      tokenVersion: 0,
      roles: [],
      permissions: [PERMISSION_KEYS.VISITS_START],
      cachedAt: Date.now(),
    }),
  };

  const service = new AuthService(
    prismaMock as never,
    { signAsync: async () => 'jwt-access-token' } as never,
    { getOrThrow: () => 'test-secret-key-at-least-32-characters' } as never,
    authCacheMock as never,
    { record: async () => undefined } as never,
  );

  const tokens = await service.login('0911234567', 'TempPass123!');
  assert.equal(lookedUpPhone, '+251911234567');
  assert.equal(tokens.expiresInSeconds, 900);
  assert.equal(tokens.user.mustChangePassword, true);
  assert.ok(tokens.refreshToken.length >= 64);

  await assert.rejects(() => service.login('0911234567', 'wrong-pass'), UnauthorizedException);
});

test('AuthService revokes all sessions when revoked refresh token is reused', async () => {
  let revokedAllCalled = false;
  const prismaMock = {
    refreshSession: {
      findUnique: async ({ where }: { where: { tokenHash: string } }) => {
        assert.equal(where.tokenHash, hashRefreshToken('reused-token'));
        return {
          id: 'sess-old',
          userId: 'u1',
          revokedAt: new Date(),
          expiresAt: new Date(Date.now() + 60_000),
          user: { active: true, tokenVersion: 0 },
        };
      },
      updateMany: async () => {
        revokedAllCalled = true;
        return { count: 1 };
      },
    },
    user: {
      update: async () => ({ id: 'u1' }),
    },
    $transaction: async (cb: (tx: unknown) => Promise<void>) => cb(prismaMock),
  };

  const service = new AuthService(
    prismaMock as never,
    { signAsync: async () => 'jwt' } as never,
    { getOrThrow: () => 'secret' } as never,
    { invalidateUser: () => undefined } as never,
    { record: async () => undefined } as never,
  );

  await assert.rejects(() => service.refresh('reused-token'), UnauthorizedException);
  assert.equal(revokedAllCalled, true);
});

test('RolesService protects Super Admin from disabling or stripping protected permissions', async () => {
  const prismaMock = {
    role: {
      findUnique: async () => ({
        id: 'role-sa',
        name: SYSTEM_ROLE_NAMES.SUPER_ADMIN,
        description: 'Super Admin',
        isSystem: true,
        isActive: true,
        rolePermissions: [],
      }),
    },
  };

  const service = new RolesService(
    prismaMock as never,
    { invalidateAll: () => undefined } as never,
    { record: async () => undefined } as never,
  );

  await assert.rejects(
    () => service.updateRole('role-sa', { isActive: false }, superActor),
    ForbiddenException,
  );

  await assert.rejects(
    () => service.updateRolePermissions('role-sa', [PERMISSION_KEYS.VISITS_START], superActor),
    ForbiddenException,
  );
});

test('ExportsService generates EAT-labeled CSV and real PDF binary and audits export', async () => {
  const actions: string[] = [];
  const visitsMock = {
    findAllForExport: async () => [
      {
        id: 'v1',
        ticketNumber: 'LK-TKT-000001',
        employeeId: 'u1',
        employeeName: 'Dawit Tadesse',
        employeePhoneE164: '+251911234567',
        permitNumber: 'AA-LK-2026-04182',
        siteName: 'Lemi Kura Commercial Annex',
        siteAddress: 'Ayat Rd',
        subCity: 'Lemi Kura',
        woreda: '03',
        purpose: 'Slab inspection',
        notes: null,
        completionNotes: null,
        status: 'completed',
        startedAt: '2026-12-02T05:42:00.000Z',
        finishedAt: '2026-12-02T07:10:00.000Z',
        cancelledAt: null,
        cancelReason: null,
        cancelledByName: null,
        forceClosedAt: null,
        forceCloseReason: null,
        forceClosedByName: null,
        correctedAt: null,
        correctionReason: null,
        correctedByName: null,
        originalStartedAt: null,
        originalFinishedAt: null,
        createdAt: '2026-12-02T05:42:00.000Z',
        updatedAt: '2026-12-02T07:10:00.000Z',
      },
    ],
  };

  const service = new ExportsService(visitsMock as never, {
    record: async (entry: { action: string }) => {
      actions.push(entry.action);
    },
  } as never);

  const csv = await service.generateVisitsCsv({}, superActor);
  assert.ok(csv.includes('Ethiopian Calendar & Time'));
  assert.ok(csv.includes('AA-LK-2026-04182'));

  const pdf = await service.generateVisitsPdf({}, superActor);
  assert.equal(pdf.subarray(0, 4).toString('utf8'), '%PDF');
  assert.deepEqual(actions, ['EXPORT_CSV_GENERATED', 'EXPORT_PDF_GENERATED']);
});
