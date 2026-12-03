import { Controller, Get } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { PERMISSION_KEYS } from '@repo/shared-types';
import { RequirePermissions } from '../common/decorators/auth.decorators';
import { RolesService } from './roles.service';

@ApiTags('permissions')
@ApiBearerAuth()
@Controller('api/v1/permissions')
export class PermissionsController {
  constructor(private readonly rolesService: RolesService) {}

  @Get()
  @RequirePermissions(PERMISSION_KEYS.PERMISSIONS_READ)
  list() {
    return this.rolesService.listPermissionsCatalog();
  }
}
