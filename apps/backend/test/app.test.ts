import assert from 'node:assert/strict';
import test from 'node:test';
import { ForbiddenException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { APP_NAME, DISPLAY_TIMEZONE, PERMISSION_KEYS } from '@repo/shared-types';
import { AppController } from '../src/app.controller';
import { PermissionsGuard } from '../src/common/guards/permissions.guard';
import { sanitizeAuditMetadata } from '../src/audit/audit.service';

test('AppController health endpoint consumes @repo/shared-types', () => {
  const controller = new AppController();
  const result = controller.getHealth();

  assert.equal(result.status, 'ok');
  assert.equal(result.service, `${APP_NAME}-backend`);
  assert.equal(result.timezone, DISPLAY_TIMEZONE);
  assert.ok(!Number.isNaN(Date.parse(result.timestampUtc)));
});

test('PermissionsGuard enforces default-deny and multi-role permission union', () => {
  const makeContext = (
    requiredPermissions: string[] | undefined,
    userPermissions: string[],
    active = true,
  ) => {
    const reflector = {
      getAllAndOverride: (key: string) => {
        if (key === 'isPublic') return false;
        if (key === 'requirePermissions') return requiredPermissions;
        return undefined;
      },
    } as unknown as Reflector;

    const guard = new PermissionsGuard(reflector);
    const ctx = {
      getHandler: () => () => undefined,
      getClass: () => class Dummy {},
      switchToHttp: () => ({
        getRequest: () => ({
          user: {
            id: 'u1',
            active,
            permissions: userPermissions,
          },
        }),
      }),
    };
    return { guard, ctx };
  };

  // Unconfigured endpoint => default deny
  const unconfigured = makeContext(undefined, [PERMISSION_KEYS.USERS_READ]);
  assert.throws(() => unconfigured.guard.canActivate(unconfigured.ctx as never), ForbiddenException);

  // Missing required permission => deny
  const missingPerm = makeContext([PERMISSION_KEYS.VISITS_FORCE_CLOSE], [PERMISSION_KEYS.VISITS_START]);
  assert.throws(() => missingPerm.guard.canActivate(missingPerm.ctx as never), ForbiddenException);

  // Union of permissions from multiple roles => allow
  const unionPerm = makeContext(
    [PERMISSION_KEYS.VISITS_START, PERMISSION_KEYS.VISITS_FORCE_CLOSE],
    [PERMISSION_KEYS.VISITS_START, PERMISSION_KEYS.VISITS_FORCE_CLOSE, PERMISSION_KEYS.USERS_READ],
  );
  assert.equal(unionPerm.guard.canActivate(unionPerm.ctx as never), true);
});

test('sanitizeAuditMetadata strips sensitive credential and token keys recursively', () => {
  const sanitized = sanitizeAuditMetadata({
    fullName: 'Dawit',
    password: 'secret',
    temporaryPassword: 'Temp123!',
    nested: {
      refreshToken: 'tok-123',
      subCity: 'Bole',
    },
  }) as Record<string, unknown>;

  assert.equal(sanitized.fullName, 'Dawit');
  assert.equal('password' in sanitized, false);
  assert.equal('temporaryPassword' in sanitized, false);
  const nested = sanitized.nested as Record<string, unknown>;
  assert.equal('refreshToken' in nested, false);
  assert.equal(nested.subCity, 'Bole');
});
