import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  PERMISSION_CATALOG,
  SYSTEM_ROLE_NAMES,
  type PermissionDto,
  type PermissionKey,
  type RoleDetailDto,
} from '@repo/shared-types';
import { AuditService } from '../audit/audit.service';
import type { AuthenticatedRequestUser } from '../common/decorators/auth.decorators';
import { AuthorizationCacheService } from '../common/rbac/authorization-cache.service';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class RolesService {
  private readonly protectedSuperAdminCodes = new Set<PermissionKey>(
    PERMISSION_CATALOG.filter((p) => p.protectedForSuperAdmin).map((p) => p.code),
  );

  constructor(
    private readonly prisma: PrismaService,
    private readonly authCache: AuthorizationCacheService,
    private readonly auditService: AuditService,
  ) {}

  async listRoles(): Promise<RoleDetailDto[]> {
    const roles = await this.prisma.role.findMany({
      include: {
        rolePermissions: { include: { permission: true } },
        _count: { select: { userRoles: true } },
      },
      orderBy: [{ isSystem: 'desc' }, { name: 'asc' }],
    });
    return roles.map((r) => this.toRoleDto(r));
  }

  async getRole(id: string): Promise<RoleDetailDto> {
    const role = await this.prisma.role.findUnique({
      where: { id },
      include: {
        rolePermissions: { include: { permission: true } },
        _count: { select: { userRoles: true } },
      },
    });
    if (!role) {
      throw new NotFoundException('Role not found.');
    }
    return this.toRoleDto(role);
  }

  async createRole(
    input: { name: string; description: string; permissionCodes: PermissionKey[] },
    actor: AuthenticatedRequestUser,
  ): Promise<RoleDetailDto> {
    const existing = await this.prisma.role.findUnique({ where: { name: input.name } });
    if (existing) {
      throw new ConflictException('A role with this name already exists.');
    }

    const perms = await this.prisma.permission.findMany({
      where: { code: { in: input.permissionCodes } },
    });
    if (perms.length !== new Set(input.permissionCodes).size) {
      throw new BadRequestException('One or more permission codes do not exist in catalog.');
    }

    const created = await this.prisma.role.create({
      data: {
        name: input.name,
        description: input.description,
        isSystem: false,
        isActive: true,
        rolePermissions: {
          create: perms.map((p) => ({ permissionId: p.id })),
        },
      },
      include: {
        rolePermissions: { include: { permission: true } },
        _count: { select: { userRoles: true } },
      },
    });

    await this.auditService.record({
      actorId: actor.id,
      action: 'ROLE_CREATED',
      targetType: 'Role',
      targetId: created.id,
      metadata: { name: created.name, permissionCodes: input.permissionCodes },
    });

    return this.toRoleDto(created);
  }

  async updateRole(
    id: string,
    input: { name?: string; description?: string; isActive?: boolean },
    actor: AuthenticatedRequestUser,
  ): Promise<RoleDetailDto> {
    const role = await this.prisma.role.findUnique({ where: { id } });
    if (!role) {
      throw new NotFoundException('Role not found.');
    }

    if (role.isSystem || role.name === SYSTEM_ROLE_NAMES.SUPER_ADMIN) {
      if (input.isActive === false) {
        throw new ForbiddenException('The protected Super Admin role cannot be disabled.');
      }
      if (input.name !== undefined && input.name !== role.name) {
        throw new ForbiddenException('The protected Super Admin role cannot be renamed.');
      }
    }

    if (input.name && input.name !== role.name) {
      const nameTaken = await this.prisma.role.findUnique({ where: { name: input.name } });
      if (nameTaken) {
        throw new ConflictException('Another role already uses that name.');
      }
    }

    const updated = await this.prisma.role.update({
      where: { id },
      data: {
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.description !== undefined ? { description: input.description } : {}),
        ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
      },
      include: {
        rolePermissions: { include: { permission: true } },
        _count: { select: { userRoles: true } },
      },
    });

    this.authCache.invalidateAll();

    await this.auditService.record({
      actorId: actor.id,
      action: input.isActive === false ? 'ROLE_DISABLED' : 'ROLE_UPDATED',
      targetType: 'Role',
      targetId: id,
      metadata: {
        before: { name: role.name, isActive: role.isActive },
        after: { name: updated.name, isActive: updated.isActive },
      },
    });

    return this.toRoleDto(updated);
  }

  async updateRolePermissions(
    id: string,
    permissionCodes: PermissionKey[],
    actor: AuthenticatedRequestUser,
  ): Promise<RoleDetailDto> {
    const role = await this.prisma.role.findUnique({
      where: { id },
      include: { rolePermissions: { include: { permission: true } } },
    });
    if (!role) {
      throw new NotFoundException('Role not found.');
    }

    const uniqueCodes = Array.from(new Set(permissionCodes));
    if (role.isSystem || role.name === SYSTEM_ROLE_NAMES.SUPER_ADMIN) {
      const nextSet = new Set<PermissionKey>(uniqueCodes);
      for (const requiredCode of this.protectedSuperAdminCodes) {
        if (!nextSet.has(requiredCode)) {
          throw new ForbiddenException(
            `Cannot remove protected Super Admin permission: ${requiredCode}`,
          );
        }
      }
    }

    const perms = await this.prisma.permission.findMany({
      where: { code: { in: uniqueCodes } },
    });
    if (perms.length !== uniqueCodes.length) {
      throw new BadRequestException('Permission keys must come from the seeded catalog.');
    }

    const previousCodes = role.rolePermissions.map((rp) => rp.permission.code);

    const updated = await this.prisma.$transaction(async (tx) => {
      await tx.rolePermission.deleteMany({ where: { roleId: id } });
      if (perms.length > 0) {
        await tx.rolePermission.createMany({
          data: perms.map((p) => ({ roleId: id, permissionId: p.id })),
        });
      }
      return tx.role.findUniqueOrThrow({
        where: { id },
        include: {
          rolePermissions: { include: { permission: true } },
          _count: { select: { userRoles: true } },
        },
      });
    });

    this.authCache.invalidateAll();

    await this.auditService.record({
      actorId: actor.id,
      action: 'ROLE_PERMISSIONS_UPDATED',
      targetType: 'Role',
      targetId: id,
      metadata: {
        roleName: role.name,
        beforeCount: previousCodes.length,
        afterCount: uniqueCodes.length,
        added: uniqueCodes.filter((c) => !previousCodes.includes(c)),
        removed: previousCodes.filter((c) => !uniqueCodes.includes(c as PermissionKey)),
      },
    });

    return this.toRoleDto(updated);
  }

  async listPermissionsCatalog(): Promise<PermissionDto[]> {
    const permissions = await this.prisma.permission.findMany({
      orderBy: [{ category: 'asc' }, { code: 'asc' }],
    });
    return permissions.map((p) => ({
      id: p.id,
      code: p.code as PermissionKey,
      category: p.category,
      description: p.description,
    }));
  }

  async deleteRole(
    id: string,
    actor: AuthenticatedRequestUser,
  ): Promise<{ deleted: true; id: string }> {
    const role = await this.prisma.role.findUnique({
      where: { id },
      include: { _count: { select: { userRoles: true } } },
    });
    if (!role) {
      throw new NotFoundException('Role not found.');
    }

    if (
      role.isSystem ||
      (Object.values(SYSTEM_ROLE_NAMES) as string[]).includes(role.name)
    ) {
      throw new ForbiddenException('System roles cannot be deleted.');
    }

    if (role._count.userRoles > 0) {
      throw new ConflictException(
        `Cannot delete role "${role.name}" while it is assigned to ${role._count.userRoles} user(s). Unassign this role from those users first.`,
      );
    }

    await this.prisma.role.delete({ where: { id } });
    this.authCache.invalidateAll();

    await this.auditService.record({
      actorId: actor.id,
      action: 'ROLE_PERMANENTLY_DELETED',
      targetType: 'Role',
      targetId: id,
      metadata: { name: role.name },
    });

    return { deleted: true, id };
  }

  private toRoleDto(role: {
    id: string;
    name: string;
    description: string;
    isSystem: boolean;
    isActive: boolean;
    rolePermissions: Array<{ permission: { code: string } }>;
    _count: { userRoles: number };
  }): RoleDetailDto {
    return {
      id: role.id,
      name: role.name,
      description: role.description,
      isSystem: role.isSystem,
      isActive: role.isActive,
      permissionCodes: role.rolePermissions.map((rp) => rp.permission.code as PermissionKey),
      userCount: role._count.userRoles,
    };
  }
}
