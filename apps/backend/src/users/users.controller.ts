import { Body, Controller, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { PERMISSION_KEYS } from '@repo/shared-types';
import { createUserSchema, updateUserSchema } from '@repo/validation';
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
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});

@ApiTags('users')
@ApiBearerAuth()
@Controller('api/v1/users')
export class UsersController {
  constructor(private readonly usersService: UsersService) {}

  @Get()
  @RequirePermissions(PERMISSION_KEYS.USERS_READ)
  list(@Query(new ZodValidationPipe(listUsersQuerySchema)) query: ReturnType<typeof listUsersQuerySchema.parse>) {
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
    @CurrentUser() actor: AuthenticatedRequestUser,
  ) {
    return this.usersService.resetPassword(id, actor);
  }
}
