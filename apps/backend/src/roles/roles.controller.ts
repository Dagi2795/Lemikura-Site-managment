import { Body, Controller, Delete, Get, Param, Patch, Post, Put } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { PERMISSION_KEYS } from '@repo/shared-types';
import {
  createRoleSchema,
  updateRolePermissionsSchema,
  updateRoleSchema,
} from '@repo/validation';
import {
  CurrentUser,
  RequirePermissions,
  type AuthenticatedRequestUser,
} from '../common/decorators/auth.decorators';
import { ZodValidationPipe } from '../common/pipes/zod-validation.pipe';
import { RolesService } from './roles.service';

@ApiTags('roles')
@ApiBearerAuth()
@Controller('api/v1/roles')
export class RolesController {
  constructor(private readonly rolesService: RolesService) {}

  @Get()
  @RequirePermissions(PERMISSION_KEYS.ROLES_READ)
  list() {
    return this.rolesService.listRoles();
  }

  @Get(':id')
  @RequirePermissions(PERMISSION_KEYS.ROLES_READ)
  get(@Param('id') id: string) {
    return this.rolesService.getRole(id);
  }

  @Post()
  @RequirePermissions(PERMISSION_KEYS.ROLES_CREATE)
  create(
    @Body(new ZodValidationPipe(createRoleSchema)) body: ReturnType<typeof createRoleSchema.parse>,
    @CurrentUser() actor: AuthenticatedRequestUser,
  ) {
    return this.rolesService.createRole(body, actor);
  }

  @Patch(':id')
  @RequirePermissions(PERMISSION_KEYS.ROLES_UPDATE)
  update(
    @Param('id') id: string,
    @Body(new ZodValidationPipe(updateRoleSchema)) body: ReturnType<typeof updateRoleSchema.parse>,
    @CurrentUser() actor: AuthenticatedRequestUser,
  ) {
    return this.rolesService.updateRole(id, body, actor);
  }

  @Put(':id/permissions')
  @RequirePermissions(PERMISSION_KEYS.ROLES_MANAGE_PERMISSIONS)
  updatePermissions(
    @Param('id') id: string,
    @Body(new ZodValidationPipe(updateRolePermissionsSchema))
    body: ReturnType<typeof updateRolePermissionsSchema.parse>,
    @CurrentUser() actor: AuthenticatedRequestUser,
  ) {
    return this.rolesService.updateRolePermissions(id, body.permissionCodes, actor);
  }

  @Delete(':id')
  @RequirePermissions(PERMISSION_KEYS.ROLES_DELETE)
  deleteRole(@Param('id') id: string, @CurrentUser() actor: AuthenticatedRequestUser) {
    return this.rolesService.deleteRole(id, actor);
  }
}
