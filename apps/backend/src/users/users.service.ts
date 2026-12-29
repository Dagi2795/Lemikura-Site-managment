import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import * as bcrypt from 'bcrypt';
import {
  PERMISSION_KEYS,
  SYSTEM_ROLE_NAMES,
  type CreateUserResponse,
  type PaginatedResponse,
  type ResetPasswordResponse,
  type UserListItemDto,
} from '@repo/shared-types';
import { AuditService } from '../audit/audit.service';
import { generateTemporaryPassword } from '../auth/auth.service';
import type { AuthenticatedRequestUser } from '../common/decorators/auth.decorators';
import { AuthorizationCacheService } from '../common/rbac/authorization-cache.service';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class UsersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly authCache: AuthorizationCacheService,
    private readonly auditService: AuditService,
  ) {}

  async list(params: {
    search?: string;
    active?: boolean;
    deletedOnly?: boolean;
    page?: number;
    pageSize?: number;
  }): Promise<PaginatedResponse<UserListItemDto>> {
    const page = params.page ?? 1;
    const pageSize = params.pageSize ?? 20;
    const where: Prisma.UserWhereInput = {
      deletedAt: params.deletedOnly ? { not: null } : null,
    };

    if (!params.deletedOnly && params.active !== undefined) {
      where.active = params.active;
    }
    if (params.search?.trim()) {
      const q = params.search.trim();
      where.OR = [
        { fullName: { contains: q } },
        { email: { contains: q } },
        { phoneE164: { contains: q } },
      ];
    }

    const [total, users] = await this.prisma.$transaction([
      this.prisma.user.count({ where }),
      this.prisma.user.findMany({
        where,
        include: {
          userRoles: { include: { role: true } },
          deletedBy: { select: { fullName: true } },
        },
        orderBy: params.deletedOnly ? { deletedAt: 'desc' } : { createdAt: 'desc' },
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
    ]);

    return {
      items: users.map((u) => this.toUserDto(u)),
      total,
      page,
      pageSize,
      totalPages: Math.max(1, Math.ceil(total / pageSize)),
    };
  }

  async getById(id: string): Promise<UserListItemDto> {
    const user = await this.prisma.user.findUnique({
      where: { id },
      include: {
        userRoles: { include: { role: true } },
        deletedBy: { select: { fullName: true } },
      },
    });
    if (!user) {
      throw new NotFoundException('User not found.');
    }
    return this.toUserDto(user);
  }

  async create(
    input: {
      fullName: string;
      email?: string | null;
      phone?: string | null;
      roleIds: string[];
    },
    actor: AuthenticatedRequestUser,
  ): Promise<CreateUserResponse> {
    const email = input.email ? input.email.toLowerCase() : null;
    const phoneE164 = input.phone ?? null;

    if (!email && !phoneE164) {
      throw new BadRequestException('Provide at least an email or a phone number.');
    }

    const uniqueRoleIds = Array.from(new Set(input.roleIds));
    const roles = await this.prisma.role.findMany({
      where: { id: { in: uniqueRoleIds }, isActive: true },
    });
    if (roles.length !== uniqueRoleIds.length) {
      throw new BadRequestException('One or more selected roles are invalid or disabled.');
    }

    const assigningSuperAdmin = roles.some((r) => r.name === SYSTEM_ROLE_NAMES.SUPER_ADMIN);
    if (
      assigningSuperAdmin &&
      !actor.roles.some((r) => r.name === SYSTEM_ROLE_NAMES.SUPER_ADMIN)
    ) {
      throw new ForbiddenException('Only a Super Admin can assign the Super Admin role.');
    }

    const existing = await this.prisma.user.findFirst({
      where: {
        OR: [
          ...(email ? [{ email }] : []),
          ...(phoneE164 ? [{ phoneE164 }] : []),
        ],
      },
    });
    if (existing) {
      throw new ConflictException('A user with this email or phone number already exists.');
    }

    const temporaryPassword = generateTemporaryPassword();
    const passwordHash = await bcrypt.hash(temporaryPassword, 12);

    const created = await this.prisma.user.create({
      data: {
        fullName: input.fullName,
        email,
        phoneE164,
        passwordHash,
        active: true,
        mustChangePassword: true,
        userRoles: {
          create: uniqueRoleIds.map((roleId) => ({ roleId })),
        },
      },
      include: {
        userRoles: { include: { role: true } },
        deletedBy: { select: { fullName: true } },
      },
    });

    await this.auditService.record({
      actorId: actor.id,
      action: 'USER_CREATED',
      targetType: 'User',
      targetId: created.id,
      metadata: {
        fullName: created.fullName,
        email: created.email,
        phoneE164: created.phoneE164,
        roleNames: roles.map((r) => r.name),
      },
    });

    return {
      user: this.toUserDto(created),
      temporaryPassword,
    };
  }

  async update(
    id: string,
    input: {
      fullName?: string;
      email?: string | null;
      phone?: string | null;
      active?: boolean;
      roleIds?: string[];
    },
    actor: AuthenticatedRequestUser,
  ): Promise<UserListItemDto> {
    const existing = await this.prisma.user.findUnique({
      where: { id },
      include: { userRoles: { include: { role: true } } },
    });
    if (!existing) {
      throw new NotFoundException('User not found.');
    }

    const existingIsSuperAdmin = existing.userRoles.some(
      (ur) => ur.role.name === SYSTEM_ROLE_NAMES.SUPER_ADMIN,
    );

    if (input.active === false) {
      if (!actor.permissions.includes(PERMISSION_KEYS.USERS_DEACTIVATE)) {
        throw new ForbiddenException('Missing permission to deactivate users.');
      }
      if (id === actor.id) {
        throw new BadRequestException('You cannot deactivate your own account.');
      }
      if (existingIsSuperAdmin) {
        const activeSuperAdmins = await this.countActiveSuperAdmins();
        if (activeSuperAdmins <= 1) {
          throw new BadRequestException('Cannot deactivate the last active Super Admin.');
        }
      }
    }

    if (input.roleIds !== undefined) {
      if (!actor.permissions.includes(PERMISSION_KEYS.USERS_ASSIGN_ROLES)) {
        throw new ForbiddenException('Missing permission to assign roles.');
      }
      const uniqueRoleIds = Array.from(new Set(input.roleIds));
      const newRoles = await this.prisma.role.findMany({
        where: { id: { in: uniqueRoleIds }, isActive: true },
      });
      if (newRoles.length !== uniqueRoleIds.length) {
        throw new BadRequestException('One or more selected roles are invalid or disabled.');
      }

      const actorIsSuperAdmin = actor.roles.some((r) => r.name === SYSTEM_ROLE_NAMES.SUPER_ADMIN);
      const nextIsSuperAdmin = newRoles.some((r) => r.name === SYSTEM_ROLE_NAMES.SUPER_ADMIN);

      if (nextIsSuperAdmin !== existingIsSuperAdmin && !actorIsSuperAdmin) {
        throw new ForbiddenException('Only a Super Admin can grant or remove the Super Admin role.');
      }

      if (existingIsSuperAdmin && !nextIsSuperAdmin) {
        const activeSuperAdmins = await this.countActiveSuperAdmins();
        if (activeSuperAdmins <= 1) {
          throw new BadRequestException('Cannot remove Super Admin role from the last active Super Admin.');
        }
      }
    }

    const nextEmail = input.email !== undefined ? input.email : existing.email;
    const nextPhone = input.phone !== undefined ? input.phone : existing.phoneE164;
    if (!nextEmail && !nextPhone) {
      throw new BadRequestException('User must retain at least an email or a phone number.');
    }

    if (input.email !== undefined || input.phone !== undefined) {
      const conflict = await this.prisma.user.findFirst({
        where: {
          id: { not: id },
          OR: [
            ...(nextEmail ? [{ email: nextEmail }] : []),
            ...(nextPhone ? [{ phoneE164: nextPhone }] : []),
          ],
        },
      });
      if (conflict) {
        throw new ConflictException('Another user already uses that email or phone number.');
      }
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      if (input.roleIds !== undefined) {
        await tx.userRole.deleteMany({ where: { userId: id } });
        await tx.userRole.createMany({
          data: Array.from(new Set(input.roleIds)).map((roleId) => ({
            userId: id,
            roleId,
          })),
        });
      }

      const shouldRevokeSessions = input.active === false;
      if (shouldRevokeSessions) {
        await tx.refreshSession.updateMany({
          where: { userId: id, revokedAt: null },
          data: { revokedAt: new Date() },
        });
      }

      return tx.user.update({
        where: { id },
        data: {
          ...(input.fullName !== undefined ? { fullName: input.fullName } : {}),
          ...(input.email !== undefined ? { email: input.email } : {}),
          ...(input.phone !== undefined ? { phoneE164: input.phone } : {}),
          ...(input.active !== undefined ? { active: input.active } : {}),
          ...(shouldRevokeSessions ? { tokenVersion: { increment: 1 } } : {}),
        },
        include: {
          userRoles: { include: { role: true } },
          deletedBy: { select: { fullName: true } },
        },
      });
    });

    this.authCache.invalidateUser(id);

    await this.auditService.record({
      actorId: actor.id,
      action: input.active === false ? 'USER_DEACTIVATED' : 'USER_UPDATED',
      targetType: 'User',
      targetId: id,
      metadata: {
        before: {
          fullName: existing.fullName,
          active: existing.active,
          roles: existing.userRoles.map((ur) => ur.role.name),
        },
        after: {
          fullName: updated.fullName,
          active: updated.active,
          roles: updated.userRoles.map((ur) => ur.role.name),
        },
      },
    });

    return this.toUserDto(updated);
  }

  async resetPassword(
    id: string,
    actor: AuthenticatedRequestUser,
    options?: { password?: string; mustChangePassword?: boolean },
  ): Promise<ResetPasswordResponse> {
    const existing = await this.prisma.user.findUnique({ where: { id } });
    if (!existing) {
      throw new NotFoundException('User not found.');
    }

    const customPassword = options?.password?.trim() || '';
    const isCustom = customPassword.length > 0;
    const temporaryPassword = isCustom ? customPassword : generateTemporaryPassword();
    const mustChangePassword = options?.mustChangePassword ?? !isCustom;
    const passwordHash = await bcrypt.hash(temporaryPassword, 12);

    await this.prisma.$transaction(async (tx) => {
      await tx.user.update({
        where: { id },
        data: {
          passwordHash,
          mustChangePassword,
          tokenVersion: { increment: 1 },
        },
      });
      await tx.refreshSession.updateMany({
        where: { userId: id, revokedAt: null },
        data: { revokedAt: new Date() },
      });
    });

    this.authCache.invalidateUser(id);

    await this.auditService.record({
      actorId: actor.id,
      action: 'USER_PASSWORD_RESET_BY_ADMIN',
      targetType: 'User',
      targetId: id,
      metadata: {
        mustChangePassword,
        mode: isCustom ? 'custom' : 'generated',
      },
    });

    return {
      userId: id,
      temporaryPassword,
      mustChangePassword,
    };
  }

  async softDelete(
    id: string,
    reason: string | undefined,
    actor: AuthenticatedRequestUser,
  ): Promise<UserListItemDto> {
    if (id === actor.id) {
      throw new BadRequestException('You cannot move your own account to Trash.');
    }

    const existing = await this.prisma.user.findUnique({
      where: { id },
      include: { userRoles: { include: { role: true } } },
    });
    if (!existing || existing.deletedAt) {
      throw new NotFoundException('User not found.');
    }

    const existingIsSuperAdmin = existing.userRoles.some(
      (ur) => ur.role.name === SYSTEM_ROLE_NAMES.SUPER_ADMIN,
    );
    if (existingIsSuperAdmin) {
      const activeSuperAdmins = await this.countActiveSuperAdmins();
      if (activeSuperAdmins <= 1) {
        throw new BadRequestException('Cannot delete the last active Super Admin.');
      }
    }

    const now = new Date();
    const cleanReason = reason?.trim() || null;

    const updated = await this.prisma.$transaction(async (tx) => {
      await tx.refreshSession.updateMany({
        where: { userId: id, revokedAt: null },
        data: { revokedAt: now },
      });

      return tx.user.update({
        where: { id },
        data: {
          active: false,
          deletedAt: now,
          deletedById: actor.id,
          deleteReason: cleanReason,
          tokenVersion: { increment: 1 },
        },
        include: {
          userRoles: { include: { role: true } },
          deletedBy: { select: { fullName: true } },
        },
      });
    });

    this.authCache.invalidateUser(id);

    await this.auditService.record({
      actorId: actor.id,
      action: 'USER_SOFT_DELETED',
      targetType: 'User',
      targetId: id,
      reason: cleanReason ?? undefined,
      metadata: {
        fullName: existing.fullName,
        email: existing.email,
        phoneE164: existing.phoneE164,
        visitsPreserved: true,
      },
    });

    return this.toUserDto(updated);
  }

  async restore(id: string, actor: AuthenticatedRequestUser): Promise<UserListItemDto> {
    const existing = await this.prisma.user.findUnique({
      where: { id },
      include: { userRoles: { include: { role: true } } },
    });
    if (!existing) {
      throw new NotFoundException('User not found.');
    }
    if (!existing.deletedAt) {
      throw new BadRequestException('User is not in Trash.');
    }

    const restored = await this.prisma.user.update({
      where: { id },
      data: {
        deletedAt: null,
        deletedById: null,
        deleteReason: null,
        active: true,
      },
      include: {
        userRoles: { include: { role: true } },
        deletedBy: { select: { fullName: true } },
      },
    });

    this.authCache.invalidateUser(id);

    await this.auditService.record({
      actorId: actor.id,
      action: 'USER_RESTORED',
      targetType: 'User',
      targetId: id,
      metadata: { fullName: existing.fullName, email: existing.email },
    });

    return this.toUserDto(restored);
  }

  async permanentDelete(
    id: string,
    actor: AuthenticatedRequestUser,
  ): Promise<{ deleted: true; id: string }> {
    if (id === actor.id) {
      throw new BadRequestException('You cannot permanently delete your own account.');
    }

    const existing = await this.prisma.user.findUnique({
      where: { id },
      include: {
        userRoles: { include: { role: true } },
        _count: {
          select: {
            siteVisitReports: true,
            createdProjects: true,
          },
        },
      },
    });
    if (!existing) {
      throw new NotFoundException('User not found.');
    }
    if (!existing.deletedAt) {
      throw new BadRequestException('Move user to Trash first before permanently deleting.');
    }

    const isSuperAdmin = existing.userRoles.some(
      (ur) => ur.role.name === SYSTEM_ROLE_NAMES.SUPER_ADMIN,
    );
    if (isSuperAdmin) {
      throw new ForbiddenException('Protected Super Admin accounts cannot be permanently deleted.');
    }

    if (existing._count.siteVisitReports > 0 || existing._count.createdProjects > 0) {
      throw new ConflictException(
        `Cannot permanently delete "${existing.fullName}" because ${existing._count.siteVisitReports} site visit(s) and ${existing._count.createdProjects} project(s) reference this account for audit history. Leave this user in Trash so those records stay intact.`,
      );
    }

    await this.prisma.user.delete({ where: { id } });
    this.authCache.invalidateUser(id);

    await this.auditService.record({
      actorId: actor.id,
      action: 'USER_PERMANENTLY_DELETED',
      targetType: 'User',
      targetId: id,
      metadata: {
        fullName: existing.fullName,
        email: existing.email,
        phoneE164: existing.phoneE164,
      },
    });

    return { deleted: true, id };
  }

  private async countActiveSuperAdmins(): Promise<number> {
    return this.prisma.user.count({
      where: {
        active: true,
        deletedAt: null,
        userRoles: {
          some: {
            role: {
              name: SYSTEM_ROLE_NAMES.SUPER_ADMIN,
              isActive: true,
            },
          },
        },
      },
    });
  }

  private toUserDto(user: {
    id: string;
    fullName: string;
    email: string | null;
    phoneE164: string | null;
    active: boolean;
    mustChangePassword: boolean;
    deletedAt?: Date | null;
    deletedBy?: { fullName: string } | null;
    deleteReason?: string | null;
    createdAt: Date;
    updatedAt: Date;
    userRoles: Array<{
      role: {
        id: string;
        name: string;
        description: string;
        isSystem: boolean;
        isActive: boolean;
      };
    }>;
  }): UserListItemDto {
    return {
      id: user.id,
      fullName: user.fullName,
      email: user.email,
      phoneE164: user.phoneE164,
      active: user.active,
      mustChangePassword: user.mustChangePassword,
      roles: user.userRoles.map((ur) => ({
        id: ur.role.id,
        name: ur.role.name,
        description: ur.role.description,
        isSystem: ur.role.isSystem,
        isActive: ur.role.isActive,
      })),
      deletedAt: user.deletedAt ? user.deletedAt.toISOString() : null,
      deletedByName: user.deletedBy?.fullName ?? null,
      deleteReason: user.deleteReason ?? null,
      createdAt: user.createdAt.toISOString(),
      updatedAt: user.updatedAt.toISOString(),
    };
  }
}
