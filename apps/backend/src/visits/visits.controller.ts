import { Body, Controller, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { PERMISSION_KEYS } from '@repo/shared-types';
import {
  correctTimestampsSchema,
  employeeWhereaboutsFilterSchema,
  finishSiteVisitSchema,
  mandatoryReasonSchema,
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
  @RequirePermissions(PERMISSION_KEYS.VISITS_READ_ALL)
  listAll(
    @Query(new ZodValidationPipe(visitHistoryFilterSchema))
    query: ReturnType<typeof visitHistoryFilterSchema.parse>,
  ) {
    return this.visitsService.listAll(query);
  }

  @Get(':id')
  @RequirePermissions(PERMISSION_KEYS.VISITS_READ_OWN)
  getById(@Param('id') id: string, @CurrentUser() actor: AuthenticatedRequestUser) {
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
}
