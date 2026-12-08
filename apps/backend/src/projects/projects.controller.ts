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
  createProjectSchema,
  projectFilterSchema,
  renameProjectStepSchema,
  softDeleteSchema,
  updateProjectSchema,
} from '@repo/validation';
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
  @RequirePermissions()
  list(
    @Query(new ZodValidationPipe(projectFilterSchema))
    query: ReturnType<typeof projectFilterSchema.parse>,
    @CurrentUser() actor: AuthenticatedRequestUser,
  ) {
    if (query.deletedOnly) {
      const canSeeTrash =
        actor.permissions.includes(PERMISSION_KEYS.PROJECTS_RESTORE) ||
        actor.permissions.includes(PERMISSION_KEYS.PROJECTS_DELETE) ||
        actor.permissions.includes(PERMISSION_KEYS.PROJECTS_PERMANENT_DELETE);
      if (!canSeeTrash) {
        throw new ForbiddenException('You do not have permission to view deleted projects.');
      }
    } else if (!actor.permissions.includes(PERMISSION_KEYS.PROJECTS_READ)) {
      throw new ForbiddenException('You do not have permission to view projects.');
    }
    return this.projectsService.list(query, actor);
  }

  @Get('trash/steps')
  @RequirePermissions()
  listDeletedSteps(
    @Query(new ZodValidationPipe(projectFilterSchema))
    query: ReturnType<typeof projectFilterSchema.parse>,
    @CurrentUser() actor: AuthenticatedRequestUser,
  ) {
    const canSeeTrash =
      actor.permissions.includes(PERMISSION_KEYS.PROJECTS_RESTORE) ||
      actor.permissions.includes(PERMISSION_KEYS.PROJECTS_DELETE) ||
      actor.permissions.includes(PERMISSION_KEYS.PROJECTS_PERMANENT_DELETE);
    if (!canSeeTrash) {
      throw new ForbiddenException('You do not have permission to view deleted steps.');
    }
    return this.projectsService.listDeletedSteps(query, actor);
  }

  @Get(':id')
  @RequirePermissions(PERMISSION_KEYS.PROJECTS_READ)
  get(@Param('id') id: string, @CurrentUser() actor: AuthenticatedRequestUser) {
    return this.projectsService.getById(id, actor);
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

  @Patch(':id')
  @RequirePermissions(PERMISSION_KEYS.PROJECTS_UPDATE)
  update(
    @Param('id') id: string,
    @Body(new ZodValidationPipe(updateProjectSchema))
    body: ReturnType<typeof updateProjectSchema.parse>,
    @CurrentUser() actor: AuthenticatedRequestUser,
  ) {
    return this.projectsService.update(id, body, actor);
  }

  @Delete(':id')
  @RequirePermissions(PERMISSION_KEYS.PROJECTS_DELETE)
  softDelete(
    @Param('id') id: string,
    @Body(new ZodValidationPipe(softDeleteSchema))
    body: ReturnType<typeof softDeleteSchema.parse>,
    @CurrentUser() actor: AuthenticatedRequestUser,
  ) {
    return this.projectsService.softDelete(id, body.reason, actor);
  }

  @Post(':id/restore')
  @RequirePermissions(PERMISSION_KEYS.PROJECTS_RESTORE)
  restore(@Param('id') id: string, @CurrentUser() actor: AuthenticatedRequestUser) {
    return this.projectsService.restore(id, actor);
  }

  @Delete(':id/permanent')
  @RequirePermissions(PERMISSION_KEYS.PROJECTS_PERMANENT_DELETE)
  permanentDelete(@Param('id') id: string, @CurrentUser() actor: AuthenticatedRequestUser) {
    return this.projectsService.permanentDelete(id, actor);
  }

  @Patch(':id/steps/:stepId')
  @RequirePermissions(PERMISSION_KEYS.PROJECTS_UPDATE_STEP)
  renameStep(
    @Param('id') id: string,
    @Param('stepId') stepId: string,
    @Body(new ZodValidationPipe(renameProjectStepSchema))
    body: ReturnType<typeof renameProjectStepSchema.parse>,
    @CurrentUser() actor: AuthenticatedRequestUser,
  ) {
    return this.projectsService.renameStep(id, stepId, body.title, actor);
  }

  @Delete(':id/steps/:stepId')
  @RequirePermissions(PERMISSION_KEYS.PROJECTS_DELETE)
  softDeleteStep(
    @Param('id') id: string,
    @Param('stepId') stepId: string,
    @Body(new ZodValidationPipe(softDeleteSchema))
    body: ReturnType<typeof softDeleteSchema.parse>,
    @CurrentUser() actor: AuthenticatedRequestUser,
  ) {
    return this.projectsService.softDeleteStep(id, stepId, body.reason, actor);
  }

  @Post(':id/steps/:stepId/restore')
  @RequirePermissions(PERMISSION_KEYS.PROJECTS_RESTORE)
  restoreStep(
    @Param('id') id: string,
    @Param('stepId') stepId: string,
    @CurrentUser() actor: AuthenticatedRequestUser,
  ) {
    return this.projectsService.restoreStep(id, stepId, actor);
  }

  @Delete(':id/steps/:stepId/permanent')
  @RequirePermissions(PERMISSION_KEYS.PROJECTS_PERMANENT_DELETE)
  permanentDeleteStep(
    @Param('id') id: string,
    @Param('stepId') stepId: string,
    @CurrentUser() actor: AuthenticatedRequestUser,
  ) {
    return this.projectsService.permanentDeleteStep(id, stepId, actor);
  }
}
