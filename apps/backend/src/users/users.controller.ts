import {
  Body,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { PERMISSION_KEYS } from '@repo/shared-types';
import {
  adminResetPasswordSchema,
  createUserSchema,
  softDeleteSchema,
  updateUserSchema,
} from '@repo/validation';
import { z } from 'zod';
import {
  CurrentUser,
  RequirePermissions,
  type AuthenticatedRequestUser,
} from '../common/decorators/auth.decorators';
import { ZodValidationPipe } from '../common/pipes/zod-validation.pipe';
import { UsersService } from './users.service';

const listUsersQuerySchema = z.object({
  search: z.string().optional(),
  active: z
    .enum(['true', 'false'])
    .transform((v) => v === 'true')
    .optional(),
  deletedOnly: z
    .enum(['true', 'false'])
    .transform((v) => v === 'true')
    .optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});

@ApiTags('users')
@ApiBearerAuth()
@Controller('api/v1/users')
export class UsersController {
  constructor(private readonly usersService: UsersService) {}

  @Get()
  @RequirePermissions()
  list(
    @Query(new ZodValidationPipe(listUsersQuerySchema)) query: ReturnType<typeof listUsersQuerySchema.parse>,
    @CurrentUser() actor: AuthenticatedRequestUser,
  ) {
    if (query.deletedOnly) {
      const canSeeTrash =
        actor.permissions.includes(PERMISSION_KEYS.USERS_RESTORE) ||
        actor.permissions.includes(PERMISSION_KEYS.USERS_DELETE) ||
        actor.permissions.includes(PERMISSION_KEYS.USERS_PERMANENT_DELETE);
      if (!canSeeTrash) {
        throw new ForbiddenException('You do not have permission to view deleted users.');
      }
    } else if (!actor.permissions.includes(PERMISSION_KEYS.USERS_READ)) {
      throw new ForbiddenException('You do not have permission to list users.');
    }
    return this.usersService.list(query);
  }

  @Get(':id')
  @RequirePermissions(PERMISSION_KEYS.USERS_READ)
  get(@Param('id') id: string) {
    return this.usersService.getById(id);
  }

  @Post()
  @RequirePermissions(PERMISSION_KEYS.USERS_CREATE)
  create(
    @Body(new ZodValidationPipe(createUserSchema)) body: ReturnType<typeof createUserSchema.parse>,
    @CurrentUser() actor: AuthenticatedRequestUser,
  ) {
    return this.usersService.create(body, actor);
  }

  @Patch(':id')
  @RequirePermissions(PERMISSION_KEYS.USERS_UPDATE)
  update(
    @Param('id') id: string,
    @Body(new ZodValidationPipe(updateUserSchema)) body: ReturnType<typeof updateUserSchema.parse>,
    @CurrentUser() actor: AuthenticatedRequestUser,
  ) {
    return this.usersService.update(id, body, actor);
  }

  @Post(':id/reset-password')
  @RequirePermissions(PERMISSION_KEYS.USERS_RESET_PASSWORD)
  resetPassword(
    @Param('id') id: string,
    @Body(new ZodValidationPipe(adminResetPasswordSchema))
    body: ReturnType<typeof adminResetPasswordSchema.parse> = {},
    @CurrentUser() actor: AuthenticatedRequestUser,
  ) {
    return this.usersService.resetPassword(id, actor, body);
  }

  @Delete(':id')
  @RequirePermissions(PERMISSION_KEYS.USERS_DELETE)
  softDelete(
    @Param('id') id: string,
    @Body(new ZodValidationPipe(softDeleteSchema)) body: ReturnType<typeof softDeleteSchema.parse>,
    @CurrentUser() actor: AuthenticatedRequestUser,
  ) {
    return this.usersService.softDelete(id, body.reason, actor);
  }

  @Post(':id/restore')
  @RequirePermissions(PERMISSION_KEYS.USERS_RESTORE)
  restore(
    @Param('id') id: string,
    @CurrentUser() actor: AuthenticatedRequestUser,
  ) {
    return this.usersService.restore(id, actor);
  }

  @Delete(':id/permanent')
  @RequirePermissions(PERMISSION_KEYS.USERS_PERMANENT_DELETE)
  permanentDelete(
    @Param('id') id: string,
    @CurrentUser() actor: AuthenticatedRequestUser,
  ) {
    return this.usersService.permanentDelete(id, actor);
  }
}
