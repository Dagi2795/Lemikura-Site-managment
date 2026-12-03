import { Controller, Get, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { PERMISSION_KEYS } from '@repo/shared-types';
import { auditLogFilterSchema } from '@repo/validation';
import {
  CurrentUser,
  RequirePermissions,
  type AuthenticatedRequestUser,
} from '../common/decorators/auth.decorators';
import { ZodValidationPipe } from '../common/pipes/zod-validation.pipe';
import { AuditService } from './audit.service';

@ApiTags('audit-logs')
@ApiBearerAuth()
@Controller('api/v1/audit-logs')
export class AuditController {
  constructor(private readonly auditService: AuditService) {}

  @Get()
  @RequirePermissions(PERMISSION_KEYS.AUDIT_READ)
  list(
    @Query(new ZodValidationPipe(auditLogFilterSchema)) query: ReturnType<typeof auditLogFilterSchema.parse>,
    @CurrentUser() user: AuthenticatedRequestUser,
  ) {
    return this.auditService.list(query, user.id);
  }
}
