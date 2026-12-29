import * as fs from 'node:fs';
import * as path from 'node:path';
import { PrismaClient } from '@prisma/client';
import * as bcrypt from 'bcrypt';
import {
  PERMISSION_CATALOG,
  PERMISSION_KEYS,
  SYSTEM_ROLE_NAMES,
  type PermissionKey,
} from '@repo/shared-types';
import { normalizePhoneToE164 } from '@repo/validation';

const envPath = path.resolve(__dirname, '../.env');
if (fs.existsSync(envPath) && typeof process.loadEnvFile === 'function') {
  process.loadEnvFile(envPath);
}

const prisma = new PrismaClient();

export const DEFAULT_ROLE_PERMISSIONS: Record<string, PermissionKey[]> = {
  [SYSTEM_ROLE_NAMES.SUPER_ADMIN]: PERMISSION_CATALOG.map((p) => p.code),
  [SYSTEM_ROLE_NAMES.ADMIN]: [
    PERMISSION_KEYS.USERS_READ,
    PERMISSION_KEYS.USERS_CREATE,
    PERMISSION_KEYS.USERS_UPDATE,
    PERMISSION_KEYS.USERS_DEACTIVATE,
    PERMISSION_KEYS.USERS_RESET_PASSWORD,
    PERMISSION_KEYS.USERS_ASSIGN_ROLES,
    PERMISSION_KEYS.USERS_DELETE,
    PERMISSION_KEYS.USERS_RESTORE,
    PERMISSION_KEYS.ROLES_READ,
    PERMISSION_KEYS.ROLES_DELETE,
    PERMISSION_KEYS.PERMISSIONS_READ,
    PERMISSION_KEYS.VISITS_MONITOR,
    PERMISSION_KEYS.VISITS_READ_ALL,
    PERMISSION_KEYS.VISITS_FORCE_CLOSE,
    PERMISSION_KEYS.VISITS_CANCEL_ANY,
    PERMISSION_KEYS.VISITS_CORRECT_TIME,
    PERMISSION_KEYS.VISITS_DELETE,
    PERMISSION_KEYS.VISITS_RESTORE,
    PERMISSION_KEYS.AUDIT_READ,
    PERMISSION_KEYS.EXPORTS_CREATE,
    PERMISSION_KEYS.PROJECTS_READ,
    PERMISSION_KEYS.PROJECTS_READ_ALL,
    PERMISSION_KEYS.PROJECTS_CREATE,
    PERMISSION_KEYS.PROJECTS_UPDATE,
    PERMISSION_KEYS.PROJECTS_UPDATE_STEP,
    PERMISSION_KEYS.PROJECTS_DELETE,
    PERMISSION_KEYS.PROJECTS_RESTORE,
  ],
  [SYSTEM_ROLE_NAMES.OFFICE_OFFICER]: [
    PERMISSION_KEYS.VISITS_MONITOR,
    PERMISSION_KEYS.VISITS_READ_ALL,
    PERMISSION_KEYS.EXPORTS_CREATE,
    PERMISSION_KEYS.AUDIT_READ,
    PERMISSION_KEYS.PROJECTS_READ,
    PERMISSION_KEYS.PROJECTS_READ_ALL,
    PERMISSION_KEYS.PROJECTS_CREATE,
    PERMISSION_KEYS.PROJECTS_UPDATE,
    PERMISSION_KEYS.PROJECTS_UPDATE_STEP,
  ],
  [SYSTEM_ROLE_NAMES.EMPLOYEE]: [
    PERMISSION_KEYS.VISITS_START,
    PERMISSION_KEYS.VISITS_FINISH_OWN,
    PERMISSION_KEYS.VISITS_CANCEL_OWN,
    PERMISSION_KEYS.VISITS_READ_OWN,
    PERMISSION_KEYS.REPORTS_READ_OWN,
    PERMISSION_KEYS.PROJECTS_READ,
    PERMISSION_KEYS.PROJECTS_CREATE,
  ],
};

export async function runSeed(client: PrismaClient = prisma): Promise<void> {
  // 0. Ensure atomic counters exist for ticket & project codes
  for (const name of ['project_code', 'visit_ticket']) {
    await client.counter.upsert({
      where: { name },
      update: {},
      create: { name, value: 0 },
    });
  }

  // 1. Seed source-controlled permission catalog
  const permissionMap = new Map<string, string>();
  for (const def of PERMISSION_CATALOG) {
    const perm = await client.permission.upsert({
      where: { code: def.code },
      update: {
        category: def.category,
        description: def.description,
      },
      create: {
        code: def.code,
        category: def.category,
        description: def.description,
      },
    });
    permissionMap.set(perm.code, perm.id);
  }

  // 2. Seed default roles
  const roleDescriptions: Record<string, { description: string; isSystem: boolean }> = {
    [SYSTEM_ROLE_NAMES.SUPER_ADMIN]: {
      description: 'Protected full system administration in the mobile app',
      isSystem: true,
    },
    [SYSTEM_ROLE_NAMES.ADMIN]: {
      description: 'Operational and user administration within assigned permissions',
      isSystem: false,
    },
    [SYSTEM_ROLE_NAMES.OFFICE_OFFICER]: {
      description: 'Monitor site visits, review reports, and export permitted data',
      isSystem: false,
    },
    [SYSTEM_ROLE_NAMES.EMPLOYEE]: {
      description: 'Start, finish, cancel active site visits and view own reports',
      isSystem: false,
    },
  };

  for (const [roleName, permCodes] of Object.entries(DEFAULT_ROLE_PERMISSIONS)) {
    const meta = roleDescriptions[roleName]!;
    const role = await client.role.upsert({
      where: { name: roleName },
      update: {
        description: meta.description,
        isSystem: meta.isSystem,
        ...(meta.isSystem ? { isActive: true } : {}),
      },
      create: {
        name: roleName,
        description: meta.description,
        isSystem: meta.isSystem,
        isActive: true,
      },
    });

    // Ensure Super Admin always retains all catalog permissions; for other roles seed only if empty
    const existingCount = await client.rolePermission.count({ where: { roleId: role.id } });
    if (meta.isSystem || existingCount === 0) {
      for (const code of permCodes) {
        const permissionId = permissionMap.get(code);
        if (!permissionId) continue;
        await client.rolePermission.upsert({
          where: { roleId_permissionId: { roleId: role.id, permissionId } },
          update: {},
          create: { roleId: role.id, permissionId },
        });
      }
    }
  }

  // 3. Optional initial Super Admin bootstrap when explicitly configured
  const bootstrapEmail = process.env.SEED_SUPER_ADMIN_EMAIL?.trim().toLowerCase() || null;
  const bootstrapPhoneRaw = process.env.SEED_SUPER_ADMIN_PHONE?.trim() || null;
  const bootstrapPassword = process.env.SEED_SUPER_ADMIN_PASSWORD?.trim() || null;
  const bootstrapName = process.env.SEED_SUPER_ADMIN_NAME?.trim() || 'System Super Admin';

  if (bootstrapPassword && (bootstrapEmail || bootstrapPhoneRaw)) {
    const phoneE164 = bootstrapPhoneRaw ? normalizePhoneToE164(bootstrapPhoneRaw) : null;
    const superAdminRole = await client.role.findUniqueOrThrow({
      where: { name: SYSTEM_ROLE_NAMES.SUPER_ADMIN },
    });

    const existing = await client.user.findFirst({
      where: {
        OR: [
          ...(bootstrapEmail ? [{ email: bootstrapEmail }] : []),
          ...(phoneE164 ? [{ phoneE164 }] : []),
        ],
      },
    });

    if (!existing) {
      const passwordHash = await bcrypt.hash(bootstrapPassword, 12);
      const user = await client.user.create({
        data: {
          fullName: bootstrapName,
          email: bootstrapEmail,
          phoneE164,
          passwordHash,
          active: true,
          mustChangePassword: true,
        },
      });
      await client.userRole.create({
        data: {
          userId: user.id,
          roleId: superAdminRole.id,
        },
      });
    }
  }
}

if (require.main === module) {
  runSeed()
    .then(async () => {
      await prisma.$disconnect();
      console.log('Seed completed successfully.');
    })
    .catch(async (error) => {
      console.error('Seed failed:', error);
      await prisma.$disconnect();
      process.exit(1);
    });
}
