import { Controller, Get, Header, Query, Res } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import { PERMISSION_KEYS } from '@repo/shared-types';
import { auditLogFilterSchema, visitHistoryFilterSchema } from '@repo/validation';
import {
  CurrentUser,
  RequirePermissions,
  type AuthenticatedRequestUser,
} from '../common/decorators/auth.decorators';
import { ZodValidationPipe } from '../common/pipes/zod-validation.pipe';
import { ExportsService } from './exports.service';

@ApiTags('exports')
@ApiBearerAuth()
@Controller('api/v1/exports')
export class ExportsController {
  constructor(private readonly exportsService: ExportsService) {}

  @Get('visits/csv')
  @RequirePermissions(PERMISSION_KEYS.EXPORTS_CREATE)
  @Header('Content-Type', 'text/csv; charset=utf-8')
  @Header('Content-Disposition', 'attachment; filename="lemikura-site-tracker-visits.csv"')
  async exportCsv(
    @Query(new ZodValidationPipe(visitHistoryFilterSchema))
    query: ReturnType<typeof visitHistoryFilterSchema.parse>,
    @CurrentUser() actor: AuthenticatedRequestUser,
  ): Promise<string> {
    return this.exportsService.generateVisitsCsv(query, actor);
  }

  @Get('visits/pdf')
  @RequirePermissions(PERMISSION_KEYS.EXPORTS_CREATE)
  async exportPdf(
    @Query(new ZodValidationPipe(visitHistoryFilterSchema))
    query: ReturnType<typeof visitHistoryFilterSchema.parse>,
    @CurrentUser() actor: AuthenticatedRequestUser,
    @Res() res: Response,
  ): Promise<void> {
    const buffer = await this.exportsService.generateVisitsPdf(query, actor);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', 'attachment; filename="lemikura-site-tracker-visits.pdf"');
    res.setHeader('Content-Length', buffer.length);
    res.send(buffer);
  }

  @Get('visits/xlsx')
  @RequirePermissions(PERMISSION_KEYS.EXPORTS_CREATE)
  async exportVisitsXlsx(
    @Query(new ZodValidationPipe(visitHistoryFilterSchema))
    query: ReturnType<typeof visitHistoryFilterSchema.parse>,
    @CurrentUser() actor: AuthenticatedRequestUser,
    @Res() res: Response,
  ): Promise<void> {
    const buffer = await this.exportsService.generateVisitsExcel(query, actor);
    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    );
    res.setHeader(
      'Content-Disposition',
      'attachment; filename="lemikura-site-tracker-visits.xlsx"',
    );
    res.setHeader('Content-Length', buffer.length);
    res.send(buffer);
  }

  @Get('audit-logs/pdf')
  @RequirePermissions(PERMISSION_KEYS.AUDIT_READ, PERMISSION_KEYS.EXPORTS_CREATE)
  async exportAuditLogsPdf(
    @Query(new ZodValidationPipe(auditLogFilterSchema))
    query: ReturnType<typeof auditLogFilterSchema.parse>,
    @CurrentUser() actor: AuthenticatedRequestUser,
    @Res() res: Response,
  ): Promise<void> {
    const buffer = await this.exportsService.generateAuditLogsPdf(query, actor);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', 'attachment; filename="lemikura-site-audit-logs.pdf"');
    res.setHeader('Content-Length', buffer.length);
    res.send(buffer);
  }

  @Get('audit-logs/xlsx')
  @RequirePermissions(PERMISSION_KEYS.AUDIT_READ, PERMISSION_KEYS.EXPORTS_CREATE)
  async exportAuditLogsXlsx(
    @Query(new ZodValidationPipe(auditLogFilterSchema))
    query: ReturnType<typeof auditLogFilterSchema.parse>,
    @CurrentUser() actor: AuthenticatedRequestUser,
    @Res() res: Response,
  ): Promise<void> {
    const buffer = await this.exportsService.generateAuditLogsExcel(query, actor);
    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    );
    res.setHeader(
      'Content-Disposition',
      'attachment; filename="lemikura-site-audit-logs.xlsx"',
    );
    res.setHeader('Content-Length', buffer.length);
    res.send(buffer);
  }
}
