import { Body, Controller, Get, Param, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { PERMISSION_KEYS } from '@repo/shared-types';
import { createProjectSchema, projectFilterSchema } from '@repo/validation';
import {
  CurrentUser,
  RequirePermissions,
  type AuthenticatedRequestUser,
} from '../common/decorators/auth.decorators';
import { ZodValidationPipe } from '../common/pipes/zod-validation.pipe';
import { ProjectsService } from './projects.service';

@ApiTags('projects')
@ApiBearerAuth()
@Controller('api/v1/projects')
export class ProjectsController {
  constructor(private readonly projectsService: ProjectsService) {}

  @Get()
  @RequirePermissions(PERMISSION_KEYS.PROJECTS_READ)
  list(
    @Query(new ZodValidationPipe(projectFilterSchema))
    query: ReturnType<typeof projectFilterSchema.parse>,
  ) {
    return this.projectsService.list(query);
  }

  @Get(':id')
  @RequirePermissions(PERMISSION_KEYS.PROJECTS_READ)
  get(@Param('id') id: string) {
    return this.projectsService.getById(id);
  }

  @Post()
  @RequirePermissions(PERMISSION_KEYS.PROJECTS_CREATE)
  create(
    @Body(new ZodValidationPipe(createProjectSchema))
    body: ReturnType<typeof createProjectSchema.parse>,
    @CurrentUser() actor: AuthenticatedRequestUser,
  ) {
    return this.projectsService.create(body, actor);
  }
}
