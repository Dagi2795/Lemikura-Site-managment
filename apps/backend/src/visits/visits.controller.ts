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
  correctTimestampsSchema,
  employeeWhereaboutsFilterSchema,
  finishSiteVisitSchema,
  mandatoryReasonSchema,
  softDeleteSchema,
  startSiteVisitSchema,
  visitHistoryFilterSchema,
} from '@repo/validation';
import {
  CurrentUser,
  RequirePermissions,
  type AuthenticatedRequestUser,
} from '../common/decorators/auth.decorators';
import { ZodValidationPipe } from '../common/pipes/zod-validation.pipe';
import { VisitsService } from './visits.service';

@ApiTags('visits')
@ApiBearerAuth()
@Controller('api/v1/visits')
export class VisitsController {
  constructor(private readonly visitsService: VisitsService) {}

  @Get('metrics')
  @RequirePermissions(PERMISSION_KEYS.VISITS_MONITOR)
  metrics() {
    return this.visitsService.getDashboardMetrics();
  }

  @Get('my')
  @RequirePermissions(PERMISSION_KEYS.VISITS_READ_OWN)
  listMy(
    @CurrentUser() actor: AuthenticatedRequestUser,
    @Query(new ZodValidationPipe(visitHistoryFilterSchema))
    query: ReturnType<typeof visitHistoryFilterSchema.parse>,
  ) {
    return this.visitsService.listMy(actor.id, query);
  }

  @Get('my-report')
  @RequirePermissions(PERMISSION_KEYS.REPORTS_READ_OWN)
  listMyReport(
    @CurrentUser() actor: AuthenticatedRequestUser,
    @Query(new ZodValidationPipe(visitHistoryFilterSchema))
    query: ReturnType<typeof visitHistoryFilterSchema.parse>,
  ) {
    return this.visitsService.listMy(actor.id, query);
  }

  @Get('active')
  @RequirePermissions(PERMISSION_KEYS.VISITS_MONITOR)
  listActive(
    @Query(new ZodValidationPipe(visitHistoryFilterSchema))
    query: ReturnType<typeof visitHistoryFilterSchema.parse>,
  ) {
    return this.visitsService.listActive(query);
  }

  @Get('whereabouts')
  @RequirePermissions(PERMISSION_KEYS.VISITS_MONITOR)
  whereabouts(
    @Query(new ZodValidationPipe(employeeWhereaboutsFilterSchema))
    query: ReturnType<typeof employeeWhereaboutsFilterSchema.parse>,
  ) {
    return this.visitsService.listEmployeeWhereabouts(query);
  }

  @Get()
  @RequirePermissions()
  listAll(
    @Query(new ZodValidationPipe(visitHistoryFilterSchema))
    query: ReturnType<typeof visitHistoryFilterSchema.parse>,
    @CurrentUser() actor: AuthenticatedRequestUser,
  ) {
    if (query.deletedOnly) {
      const canSeeTrash =
        actor.permissions.includes(PERMISSION_KEYS.VISITS_RESTORE) ||
        actor.permissions.includes(PERMISSION_KEYS.VISITS_DELETE) ||
        actor.permissions.includes(PERMISSION_KEYS.VISITS_PERMANENT_DELETE);
      if (!canSeeTrash) {
        throw new ForbiddenException('You do not have permission to view deleted site visits.');
      }
    } else if (!actor.permissions.includes(PERMISSION_KEYS.VISITS_READ_ALL)) {
      throw new ForbiddenException('You do not have permission to view all site visits.');
    }
    return this.visitsService.listAll(query);
  }

  @Get(':id')
  @RequirePermissions()
  getById(@Param('id') id: string, @CurrentUser() actor: AuthenticatedRequestUser) {
    const canView =
      actor.permissions.includes(PERMISSION_KEYS.VISITS_READ_OWN) ||
      actor.permissions.includes(PERMISSION_KEYS.REPORTS_READ_OWN) ||
      actor.permissions.includes(PERMISSION_KEYS.VISITS_READ_ALL) ||
      actor.permissions.includes(PERMISSION_KEYS.VISITS_MONITOR) ||
      actor.permissions.includes(PERMISSION_KEYS.VISITS_DELETE) ||
      actor.permissions.includes(PERMISSION_KEYS.VISITS_RESTORE) ||
      actor.permissions.includes(PERMISSION_KEYS.VISITS_PERMANENT_DELETE);
    if (!canView) {
      throw new ForbiddenException('You do not have permission to view site visit reports.');
    }
    return this.visitsService.getById(id, actor);
  }

  @Post('start')
  @RequirePermissions(PERMISSION_KEYS.VISITS_START)
  start(
    @Body(new ZodValidationPipe(startSiteVisitSchema))
    body: ReturnType<typeof startSiteVisitSchema.parse>,
    @CurrentUser() actor: AuthenticatedRequestUser,
  ) {
    return this.visitsService.startVisit(body, actor);
  }

  @Post(':id/finish')
  @RequirePermissions(PERMISSION_KEYS.VISITS_FINISH_OWN)
  finish(
    @Param('id') id: string,
    @Body(new ZodValidationPipe(finishSiteVisitSchema))
    body: ReturnType<typeof finishSiteVisitSchema.parse>,
    @CurrentUser() actor: AuthenticatedRequestUser,
  ) {
    return this.visitsService.finishVisit(id, body.completionNotes, actor);
  }

  @Post(':id/cancel')
  @RequirePermissions(PERMISSION_KEYS.VISITS_CANCEL_OWN)
  cancel(
    @Param('id') id: string,
    @Body(new ZodValidationPipe(mandatoryReasonSchema))
    body: ReturnType<typeof mandatoryReasonSchema.parse>,
    @CurrentUser() actor: AuthenticatedRequestUser,
  ) {
    return this.visitsService.cancelVisit(id, body.reason, actor);
  }

  @Post(':id/force-close')
  @RequirePermissions(PERMISSION_KEYS.VISITS_FORCE_CLOSE)
  forceClose(
    @Param('id') id: string,
    @Body(new ZodValidationPipe(mandatoryReasonSchema))
    body: ReturnType<typeof mandatoryReasonSchema.parse>,
    @CurrentUser() actor: AuthenticatedRequestUser,
  ) {
    return this.visitsService.forceCloseVisit(id, body.reason, actor);
  }

  @Patch(':id/correct-timestamps')
  @RequirePermissions(PERMISSION_KEYS.VISITS_CORRECT_TIME)
  correctTimestamps(
    @Param('id') id: string,
    @Body(new ZodValidationPipe(correctTimestampsSchema))
    body: ReturnType<typeof correctTimestampsSchema.parse>,
    @CurrentUser() actor: AuthenticatedRequestUser,
  ) {
    return this.visitsService.correctTimestamps(id, body, actor);
  }

  @Delete(':id')
  @RequirePermissions(PERMISSION_KEYS.VISITS_DELETE)
  softDelete(
    @Param('id') id: string,
    @Body(new ZodValidationPipe(softDeleteSchema))
    body: ReturnType<typeof softDeleteSchema.parse>,
    @CurrentUser() actor: AuthenticatedRequestUser,
  ) {
    return this.visitsService.softDelete(id, body.reason, actor);
  }

  @Post(':id/restore')
  @RequirePermissions(PERMISSION_KEYS.VISITS_RESTORE)
  restore(@Param('id') id: string, @CurrentUser() actor: AuthenticatedRequestUser) {
    return this.visitsService.restore(id, actor);
  }

  @Delete(':id/permanent')
  @RequirePermissions(PERMISSION_KEYS.VISITS_PERMANENT_DELETE)
  permanentDelete(@Param('id') id: string, @CurrentUser() actor: AuthenticatedRequestUser) {
    return this.visitsService.permanentDelete(id, actor);
  }
}
