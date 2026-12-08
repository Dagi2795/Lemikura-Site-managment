import { Injectable } from '@nestjs/common';
import type { PermissionKey, RoleSummary } from '@repo/shared-types';
import { PrismaService } from '../../prisma/prisma.service';

export interface ResolvedUserAuthState {
  id: string;
  fullName: string;
  email: string | null;
  phoneE164: string | null;
  active: boolean;
  mustChangePassword: boolean;
  tokenVersion: number;
  roles: RoleSummary[];
  permissions: PermissionKey[];
  cachedAt: number;
}

@Injectable()
export class AuthorizationCacheService {
  private readonly ttlMs = 30_000;
  private readonly cache = new Map<string, ResolvedUserAuthState>();

  constructor(private readonly prisma: PrismaService) {}

  invalidateUser(userId: string): void {
    this.cache.delete(userId);
  }

  invalidateAll(): void {
    this.cache.clear();
  }

  async resolveUserAuthState(userId: string): Promise<ResolvedUserAuthState | null> {
    const existing = this.cache.get(userId);
    if (existing && Date.now() - existing.cachedAt < this.ttlMs) {
      return existing;
    }

    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      include: {
        userRoles: {
          include: {
            role: {
              include: {
                rolePermissions: {
                  include: {
                    permission: true,
                  },
                },
              },
            },
          },
        },
      },
    });

    if (!user || user.deletedAt) {
      this.cache.delete(userId);
      return null;
    }

    const activeRoles: RoleSummary[] = [];
    const permissionSet = new Set<PermissionKey>();

    for (const ur of user.userRoles) {
      if (!ur.role.isActive) continue;
      activeRoles.push({
        id: ur.role.id,
        name: ur.role.name,
        description: ur.role.description,
        isSystem: ur.role.isSystem,
        isActive: ur.role.isActive,
      });
      for (const rp of ur.role.rolePermissions) {
        permissionSet.add(rp.permission.code as PermissionKey);
      }
    }

    const resolved: ResolvedUserAuthState = {
      id: user.id,
      fullName: user.fullName,
      email: user.email,
      phoneE164: user.phoneE164,
      active: user.active,
      mustChangePassword: user.mustChangePassword,
      tokenVersion: user.tokenVersion,
      roles: activeRoles,
      permissions: Array.from(permissionSet),
      cachedAt: Date.now(),
    };

    this.cache.set(userId, resolved);
    return resolved;
  }
}
