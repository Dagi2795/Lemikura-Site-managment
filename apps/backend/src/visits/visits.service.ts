import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import {
  DEFAULT_SUB_CITY,
  PERMISSION_KEYS,
  type DashboardMetricsDto,
  type EmployeeWhereaboutsDto,
  type PaginatedResponse,
  type SiteVisitReportDto,
  type VisitFilterParams,
} from '@repo/shared-types';
import { AuditService } from '../audit/audit.service';
import type { AuthenticatedRequestUser } from '../common/decorators/auth.decorators';
import { PrismaService } from '../prisma/prisma.service';
import { mapVisitToDto, visitInclude, type VisitWithRelations } from './visit-dto.mapper';

@Injectable()
export class VisitsService {
  private readonly lastReportViewLoggedAt = new Map<string, number>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
  ) {}

  private async nextTicketNumber(): Promise<string> {
    if (typeof this.prisma.counter?.upsert === 'function') {
      const counter = await this.prisma.counter.upsert({
        where: { name: 'visit_ticket' },
        create: { name: 'visit_ticket', value: 1 },
        update: { value: { increment: 1 } },
      });
      return `LK-TKT-${String(counter.value).padStart(6, '0')}`;
    }
    return `LK-TKT-${Date.now().toString().slice(-6)}`;
  }

  async startVisit(
    input: {
      permitNumber: string;
      siteName?: string;
      siteAddress: string;
      subCity: string;
      woreda: string;
      purpose: string;
      moneyRequested: number;
      notes?: string;
      projectStepId?: string;
    },
    actor: AuthenticatedRequestUser,
  ): Promise<SiteVisitReportDto> {
    const startedAt = new Date();
    const subCity = input.subCity.trim() || DEFAULT_SUB_CITY;
    if (subCity !== DEFAULT_SUB_CITY) {
      throw new BadRequestException(`Only ${DEFAULT_SUB_CITY} sub-city is allowed.`);
    }

    if (input.projectStepId) {
      const step = await this.prisma.projectStep.findUnique({
        where: { id: input.projectStepId },
        include: {
          project: { select: { deletedAt: true, createdById: true } },
          visits: {
            where: { deletedAt: null, status: { in: ['in_progress', 'completed'] } },
            select: { id: true, status: true },
          },
        },
      });
      if (!step || step.deletedAt || step.project?.deletedAt) {
        throw new NotFoundException('Project step not found.');
      }
      if (
        step.project?.createdById &&
        step.project.createdById !== actor.id &&
        !actor.permissions.includes(PERMISSION_KEYS.PROJECTS_READ_ALL)
      ) {
        throw new ForbiddenException(
          'You only have permission to start visits on your own projects.',
        );
      }
      if (step.visits.length > 0) {
        throw new ConflictException({
          code: 'PROJECT_STEP_ALREADY_VISITED',
          message: 'This project step already has an active or completed visit.',
        });
      }
    }

    const ticketNumber = await this.nextTicketNumber();

    try {
      const created = await this.prisma.$transaction(async (tx) => {
        if (typeof tx.siteVisitReport.findFirst === 'function') {
          const activeVisit = await tx.siteVisitReport.findFirst({
            where: { employeeId: actor.id, status: 'in_progress' },
            select: { id: true },
          });
          if (activeVisit) {
            throw new ConflictException({
              code: 'ACTIVE_VISIT_EXISTS',
              message:
                'You already have an active site visit in progress. Finish or cancel it before starting a new one.',
            });
          }
        }
        return tx.siteVisitReport.create({
          data: {
            ticketNumber,
            employeeId: actor.id,
            permitNumber: input.permitNumber.trim(),
            siteName: input.siteName?.trim() || input.permitNumber.trim(),
            siteAddress: input.siteAddress.trim(),
            subCity,
            woreda: input.woreda.trim(),
            purpose: input.purpose.trim(),
            moneyRequested: input.moneyRequested,
            notes: input.notes?.trim() || null,
            projectStepId: input.projectStepId ?? null,
            status: 'in_progress',
            startedAt,
          },
          include: visitInclude,
        });
      });

      await this.auditService.record({
        actorId: actor.id,
        action: 'VISIT_STARTED',
        targetType: 'SiteVisitReport',
        targetId: created.id,
        metadata: {
          ticketNumber: created.ticketNumber,
          permitNumber: created.permitNumber,
          subCity: created.subCity,
          woreda: created.woreda,
          ...(created.moneyRequested !== null && created.moneyRequested !== undefined
            ? { moneyRequestedEtb: Number(created.moneyRequested) }
            : {}),
          startedAtUtc: created.startedAt.toISOString(),
        },
      });

      return this.toDto(created);
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        throw new ConflictException({
          code: 'ACTIVE_VISIT_EXISTS',
          message:
            'You already have an active site visit in progress. Finish or cancel it before starting a new one.',
        });
      }
      throw error;
    }
  }

  async finishVisit(
    id: string,
    completionNotes: string | undefined,
    actor: AuthenticatedRequestUser,
  ): Promise<SiteVisitReportDto> {
    const existing = await this.prisma.siteVisitReport.findUnique({ where: { id } });
    if (!existing || existing.deletedAt) {
      throw new NotFoundException('Site visit report not found.');
    }
    if (existing.employeeId !== actor.id) {
      throw new ForbiddenException('You can only finish your own active site visit.');
    }
    if (existing.status !== 'in_progress') {
      throw new BadRequestException('Only an in-progress site visit can be finished.');
    }

    const finishedAt = new Date();
    const updated = await this.prisma.siteVisitReport.update({
      where: { id },
      data: {
        status: 'completed',
        finishedAt,
        completionNotes: completionNotes?.trim() || existing.completionNotes,
      },
      include: visitInclude,
    });

    await this.auditService.record({
      actorId: actor.id,
      action: 'VISIT_FINISHED',
      targetType: 'SiteVisitReport',
      targetId: id,
      metadata: {
        startedAtUtc: existing.startedAt.toISOString(),
        finishedAtUtc: finishedAt.toISOString(),
      },
    });

    return this.toDto(updated);
  }

  async cancelVisit(
    id: string,
    reason: string,
    actor: AuthenticatedRequestUser,
  ): Promise<SiteVisitReportDto> {
    const existing = await this.prisma.siteVisitReport.findUnique({ where: { id } });
    if (!existing || existing.deletedAt) {
      throw new NotFoundException('Site visit report not found.');
    }

    const isOwner = existing.employeeId === actor.id;
    const canCancelAny = actor.permissions.includes(PERMISSION_KEYS.VISITS_CANCEL_ANY);
    const canCancelOwn = isOwner && actor.permissions.includes(PERMISSION_KEYS.VISITS_CANCEL_OWN);

    if (!canCancelAny && !canCancelOwn) {
      throw new ForbiddenException('You do not have permission to cancel this site visit.');
    }

    if (existing.status !== 'in_progress') {
      throw new BadRequestException('Only an active in-progress site visit can be cancelled.');
    }

    const cancelledAt = new Date();
    const updated = await this.prisma.siteVisitReport.update({
      where: { id },
      data: {
        status: 'cancelled',
        cancelledAt,
        cancelReason: reason.trim(),
        cancelledById: actor.id,
      },
      include: visitInclude,
    });

    await this.auditService.record({
      actorId: actor.id,
      action: 'VISIT_CANCELLED',
      targetType: 'SiteVisitReport',
      targetId: id,
      reason: reason.trim(),
      metadata: {
        ownerEmployeeId: existing.employeeId,
        cancelledBySelf: isOwner,
      },
    });

    return this.toDto(updated);
  }

  async forceCloseVisit(
    id: string,
    reason: string,
    actor: AuthenticatedRequestUser,
  ): Promise<SiteVisitReportDto> {
    const existing = await this.prisma.siteVisitReport.findUnique({ where: { id } });
    if (!existing || existing.deletedAt) {
      throw new NotFoundException('Site visit report not found.');
    }
    if (existing.status !== 'in_progress') {
      throw new BadRequestException('Only an active in-progress site visit can be force-closed.');
    }

    const now = new Date();
    const updated = await this.prisma.siteVisitReport.update({
      where: { id },
      data: {
        status: 'completed',
        finishedAt: now,
        forceClosedAt: now,
        forceCloseReason: reason.trim(),
        forceClosedById: actor.id,
      },
      include: visitInclude,
    });

    await this.auditService.record({
      actorId: actor.id,
      action: 'VISIT_FORCE_CLOSED',
      targetType: 'SiteVisitReport',
      targetId: id,
      reason: reason.trim(),
      metadata: {
        ownerEmployeeId: existing.employeeId,
        forceClosedAtUtc: now.toISOString(),
      },
    });

    return this.toDto(updated);
  }

  async correctTimestamps(
    id: string,
    input: { startedAt?: string; finishedAt?: string | null; reason: string },
    actor: AuthenticatedRequestUser,
  ): Promise<SiteVisitReportDto> {
    const existing = await this.prisma.siteVisitReport.findUnique({ where: { id } });
    if (!existing || existing.deletedAt) {
      throw new NotFoundException('Site visit report not found.');
    }

    const nextStartedAt = input.startedAt ? new Date(input.startedAt) : existing.startedAt;
    const nextFinishedAt =
      input.finishedAt === undefined
        ? existing.finishedAt
        : input.finishedAt === null
          ? null
          : new Date(input.finishedAt);

    if (nextFinishedAt && nextFinishedAt.getTime() < nextStartedAt.getTime()) {
      throw new BadRequestException('Finish time cannot be earlier than start time.');
    }

    const now = new Date();
    const updated = await this.prisma.siteVisitReport.update({
      where: { id },
      data: {
        startedAt: nextStartedAt,
        finishedAt: nextFinishedAt,
        originalStartedAt: existing.originalStartedAt ?? existing.startedAt,
        originalFinishedAt: existing.originalFinishedAt ?? existing.finishedAt,
        correctedAt: now,
        correctionReason: input.reason.trim(),
        correctedById: actor.id,
      },
      include: visitInclude,
    });

    await this.auditService.record({
      actorId: actor.id,
      action: 'VISIT_TIMESTAMPS_CORRECTED',
      targetType: 'SiteVisitReport',
      targetId: id,
      reason: input.reason.trim(),
      metadata: {
        before: {
          startedAtUtc: existing.startedAt.toISOString(),
          finishedAtUtc: existing.finishedAt?.toISOString() ?? null,
        },
        after: {
          startedAtUtc: nextStartedAt.toISOString(),
          finishedAtUtc: nextFinishedAt?.toISOString() ?? null,
        },
      },
    });

    return this.toDto(updated);
  }

  async getDashboardMetrics(): Promise<DashboardMetricsDto> {
    const fourHoursAgo = new Date(Date.now() - 4 * 60 * 60 * 1000);
    // Addis Ababa day start in UTC (EAT is fixed UTC+3)
    const nowEatMs = Date.now() + 3 * 60 * 60 * 1000;
    const eatDate = new Date(nowEatMs);
    const startOfEatDayUtc = new Date(
      Date.UTC(eatDate.getUTCFullYear(), eatDate.getUTCMonth(), eatDate.getUTCDate()) -
        3 * 60 * 60 * 1000,
    );

    const [
      activeVisitsCount,
      openOverFourHoursCount,
      totalEmployeesCount,
      activeEmployeesCount,
      completedTodayCount,
      cancelledTodayCount,
      activeSubCities,
    ] = await this.prisma.$transaction([
      this.prisma.siteVisitReport.count({ where: { status: 'in_progress', deletedAt: null } }),
      this.prisma.siteVisitReport.count({
        where: { status: 'in_progress', deletedAt: null, startedAt: { lt: fourHoursAgo } },
      }),
      this.prisma.user.count(),
      this.prisma.user.count({ where: { active: true } }),
      this.prisma.siteVisitReport.count({
        where: { status: 'completed', deletedAt: null, finishedAt: { gte: startOfEatDayUtc } },
      }),
      this.prisma.siteVisitReport.count({
        where: { status: 'cancelled', deletedAt: null, cancelledAt: { gte: startOfEatDayUtc } },
      }),
      this.prisma.siteVisitReport.findMany({
        where: { status: 'in_progress', deletedAt: null },
        select: { subCity: true },
        distinct: ['subCity'],
      }),
    ]);

    return {
      activeVisitsCount,
      openOverFourHoursCount,
      totalEmployeesCount,
      activeEmployeesCount,
      completedTodayCount,
      cancelledTodayCount,
      distinctActiveSubCitiesCount: activeSubCities.length,
    };
  }

  async listMy(
    employeeId: string,
    filters: VisitFilterParams,
  ): Promise<PaginatedResponse<SiteVisitReportDto>> {
    return this.queryReports({ ...filters, employeeId });
  }

  async listActive(filters: VisitFilterParams): Promise<PaginatedResponse<SiteVisitReportDto>> {
    return this.queryReports({ ...filters, status: 'in_progress' });
  }

  async listEmployeeWhereabouts(filters: {
    search?: string;
    status?: 'on_site' | 'off_site';
    page?: number;
    pageSize?: number;
  }): Promise<PaginatedResponse<EmployeeWhereaboutsDto>> {
    const page = filters.page ?? 1;
    const pageSize = filters.pageSize ?? 50;
    const q = filters.search?.trim();

    const userWhere: Prisma.UserWhereInput = {
      active: true,
      deletedAt: null,
      ...(filters.status === 'on_site'
        ? { siteVisitReports: { some: { status: 'in_progress', deletedAt: null } } }
        : filters.status === 'off_site'
          ? { siteVisitReports: { none: { status: 'in_progress', deletedAt: null } } }
          : {}),
      ...(q
        ? {
            OR: [
              { fullName: { contains: q } },
              { email: { contains: q } },
              { phoneE164: { contains: q } },
              {
                siteVisitReports: {
                  some: {
                    deletedAt: null,
                    OR: [
                      { ticketNumber: { contains: q } },
                      { siteName: { contains: q } },
                      { siteAddress: { contains: q } },
                      { permitNumber: { contains: q } },
                      { woreda: { contains: q } },
                    ],
                  },
                },
              },
            ],
          }
        : {}),
    };

    const users = await this.prisma.user.findMany({
      where: userWhere,
      include: {
        siteVisitReports: {
          where: { deletedAt: null },
          include: visitInclude,
          orderBy: { startedAt: 'desc' },
          take: 2,
        },
      },
      orderBy: { fullName: 'asc' },
    });

    const mapped: EmployeeWhereaboutsDto[] = users.map((u) => {
      const activeVisitRow = u.siteVisitReports.find((r) => r.status === 'in_progress') ?? null;
      const latestVisitRow = u.siteVisitReports[0] ?? null;
      const lastVisitRow = activeVisitRow
        ? u.siteVisitReports.find((r) => r.id !== activeVisitRow.id) ?? null
        : latestVisitRow;

      return {
        employeeId: u.id,
        fullName: u.fullName,
        email: u.email,
        phoneE164: u.phoneE164,
        accountActive: u.active,
        status: activeVisitRow ? 'on_site' : 'off_site',
        activeVisit: activeVisitRow ? this.toDto(activeVisitRow) : null,
        lastVisit: lastVisitRow ? this.toDto(lastVisitRow) : null,
      };
    });

    const filtered = filters.status
      ? mapped.filter((item) => item.status === filters.status)
      : mapped;

    // Show currently on-site employees first, then alphabetically
    filtered.sort((a, b) => {
      if (a.status !== b.status) {
        return a.status === 'on_site' ? -1 : 1;
      }
      return a.fullName.localeCompare(b.fullName);
    });

    const total = filtered.length;
    const items = filtered.slice((page - 1) * pageSize, page * pageSize);

    return {
      items,
      total,
      page,
      pageSize,
      totalPages: Math.max(1, Math.ceil(total / pageSize)),
    };
  }

  async listAll(filters: VisitFilterParams): Promise<PaginatedResponse<SiteVisitReportDto>> {
    return this.queryReports(filters);
  }

  async getById(id: string, actor: AuthenticatedRequestUser): Promise<SiteVisitReportDto> {
    const report = await this.prisma.siteVisitReport.findUnique({
      where: { id },
      include: visitInclude,
    });
    if (!report) {
      throw new NotFoundException('Site visit report not found.');
    }

    const canSeeTrash =
      actor.permissions.includes(PERMISSION_KEYS.VISITS_RESTORE) ||
      actor.permissions.includes(PERMISSION_KEYS.VISITS_DELETE) ||
      actor.permissions.includes(PERMISSION_KEYS.VISITS_PERMANENT_DELETE);

    if (report.deletedAt && !canSeeTrash) {
      throw new NotFoundException('Site visit report not found.');
    }

    const canReadAll =
      actor.permissions.includes(PERMISSION_KEYS.VISITS_READ_ALL) ||
      actor.permissions.includes(PERMISSION_KEYS.VISITS_MONITOR);

    if (!canReadAll && report.employeeId !== actor.id) {
      throw new ForbiddenException('You do not have permission to view this report.');
    }

    // Audit report inspection (deduplicated 60s per actor+report so background polling doesn't spam)
    const viewKey = `${actor.id}:${report.id}`;
    const now = Date.now();
    const prev = this.lastReportViewLoggedAt.get(viewKey) ?? 0;
    if (now - prev >= 60_000) {
      this.lastReportViewLoggedAt.set(viewKey, now);
      await this.auditService.record({
        actorId: actor.id,
        action: 'VISIT_REPORT_VIEWED',
        targetType: 'SiteVisitReport',
        targetId: report.id,
        metadata: {
          ticketNumber: report.ticketNumber,
          permitNumber: report.permitNumber,
          ownerEmployeeId: report.employeeId,
          viewedOwnReport: report.employeeId === actor.id,
        },
      });
    }

    return this.toDto(report);
  }

  async softDelete(
    id: string,
    reason: string | undefined,
    actor: AuthenticatedRequestUser,
  ): Promise<SiteVisitReportDto> {
    const existing = await this.prisma.siteVisitReport.findUnique({ where: { id } });
    if (!existing || existing.deletedAt) {
      throw new NotFoundException('Site visit report not found.');
    }
    const canReadAll =
      actor.permissions.includes(PERMISSION_KEYS.VISITS_READ_ALL) ||
      actor.permissions.includes(PERMISSION_KEYS.VISITS_MONITOR);
    if (!canReadAll && existing.employeeId !== actor.id) {
      throw new ForbiddenException('You can only delete your own site visit reports.');
    }
    if (existing.status === 'in_progress') {
      throw new ConflictException(
        'Cannot delete an active in-progress visit. Force-close or cancel it first.',
      );
    }

    const cleanReason = reason?.trim() || null;
    const updated = await this.prisma.siteVisitReport.update({
      where: { id },
      data: {
        deletedAt: new Date(),
        deletedById: actor.id,
        deleteReason: cleanReason,
      },
      include: visitInclude,
    });

    await this.auditService.record({
      actorId: actor.id,
      action: 'VISIT_SOFT_DELETED',
      targetType: 'SiteVisitReport',
      targetId: id,
      reason: cleanReason ?? undefined,
      metadata: { ticketNumber: existing.ticketNumber, permitNumber: existing.permitNumber },
    });

    return this.toDto(updated);
  }

  async restore(id: string, actor: AuthenticatedRequestUser): Promise<SiteVisitReportDto> {
    const existing = await this.prisma.siteVisitReport.findUnique({
      where: { id },
      include: {
        projectStep: {
          include: {
            project: { select: { deletedAt: true } },
            visits: {
              where: { deletedAt: null, status: { in: ['in_progress', 'completed'] } },
              select: { id: true },
            },
          },
        },
      },
    });
    if (!existing) {
      throw new NotFoundException('Site visit report not found.');
    }
    if (!existing.deletedAt) {
      throw new BadRequestException('Site visit report is not deleted.');
    }

    if (existing.projectStep) {
      if (existing.projectStep.deletedAt || existing.projectStep.project.deletedAt) {
        throw new ConflictException(
          'Restore the parent project and step first before restoring this linked visit.',
        );
      }
      if (
        (existing.status === 'completed' || existing.status === 'in_progress') &&
        existing.projectStep.visits.length > 0
      ) {
        throw new ConflictException(
          'This project step was already completed by another visit while this report was in Trash.',
        );
      }
    }

    const updated = await this.prisma.siteVisitReport.update({
      where: { id },
      data: {
        deletedAt: null,
        deletedById: null,
        deleteReason: null,
      },
      include: visitInclude,
    });

    await this.auditService.record({
      actorId: actor.id,
      action: 'VISIT_RESTORED',
      targetType: 'SiteVisitReport',
      targetId: id,
      metadata: { ticketNumber: existing.ticketNumber, permitNumber: existing.permitNumber },
    });

    return this.toDto(updated);
  }

  async permanentDelete(
    id: string,
    actor: AuthenticatedRequestUser,
  ): Promise<{ deleted: true; id: string }> {
    const existing = await this.prisma.siteVisitReport.findUnique({ where: { id } });
    if (!existing) {
      throw new NotFoundException('Site visit report not found.');
    }
    if (!existing.deletedAt) {
      throw new BadRequestException('Move site visit report to Trash first before permanently deleting.');
    }

    await this.prisma.siteVisitReport.delete({ where: { id } });

    await this.auditService.record({
      actorId: actor.id,
      action: 'VISIT_PERMANENTLY_DELETED',
      targetType: 'SiteVisitReport',
      targetId: id,
      metadata: { ticketNumber: existing.ticketNumber, permitNumber: existing.permitNumber },
    });

    return { deleted: true, id };
  }

  async findAllForExport(
    filters: VisitFilterParams,
    actor: AuthenticatedRequestUser,
  ): Promise<SiteVisitReportDto[]> {
    const canReadAll = actor.permissions.includes(PERMISSION_KEYS.VISITS_READ_ALL);
    const effectiveFilters = canReadAll ? filters : { ...filters, employeeId: actor.id };
    const where = this.buildWhereClause(effectiveFilters);

    const rows = await this.prisma.siteVisitReport.findMany({
      where,
      include: visitInclude,
      orderBy: { startedAt: 'desc' },
      take: 2000,
    });

    return rows.map((r) => this.toDto(r));
  }

  private async queryReports(
    filters: VisitFilterParams,
  ): Promise<PaginatedResponse<SiteVisitReportDto>> {
    const page = filters.page ?? 1;
    const pageSize = filters.pageSize ?? 20;
    const sortBy = filters.sortBy ?? 'startedAt';
    const sortOrder = filters.sortOrder ?? 'desc';
    const where = this.buildWhereClause(filters);

    const [total, rows] = await this.prisma.$transaction([
      this.prisma.siteVisitReport.count({ where }),
      this.prisma.siteVisitReport.findMany({
        where,
        include: visitInclude,
        orderBy: { [sortBy]: sortOrder },
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
    ]);

    return {
      items: rows.map((r) => this.toDto(r)),
      total,
      page,
      pageSize,
      totalPages: Math.max(1, Math.ceil(total / pageSize)),
    };
  }

  private buildWhereClause(filters: VisitFilterParams): Prisma.SiteVisitReportWhereInput {
    const where: Prisma.SiteVisitReportWhereInput = {
      deletedAt: filters.deletedOnly ? { not: null } : null,
    };
    if (filters.employeeId) where.employeeId = filters.employeeId;
    if (filters.status) where.status = filters.status;
    if (filters.subCity) where.subCity = filters.subCity;
    if (filters.woreda) where.woreda = { contains: filters.woreda };
    if (filters.permitNumber) {
      where.permitNumber = { contains: filters.permitNumber };
    }
    if (filters.overHoursOnly) {
      const fourHoursAgo = new Date(Date.now() - 4 * 60 * 60 * 1000);
      where.status = 'in_progress';
      where.startedAt = { lt: fourHoursAgo };
    }
    if (filters.search) {
      const q = filters.search.trim();
      where.OR = [
        { ticketNumber: { contains: q } },
        { siteName: { contains: q } },
        { siteAddress: { contains: q } },
        { permitNumber: { contains: q } },
        { subCity: { contains: q } },
        { woreda: { contains: q } },
        { employee: { fullName: { contains: q } } },
        { employee: { email: { contains: q } } },
        { employee: { phoneE164: { contains: q } } },
        { projectStep: { project: { projectCode: { contains: q } } } },
      ];
    }
    if (filters.fromDate || filters.toDate) {
      const existingFilter =
        where.startedAt && typeof where.startedAt === 'object' && !(where.startedAt instanceof Date)
          ? where.startedAt
          : {};
      const parseFilterDate = (raw: string, bound: 'start' | 'end'): Date | null => {
        const trimmed = raw.trim();
        if (!trimmed) return null;
        // Bare YYYY-MM-DD dates are interpreted in Addis Ababa time (UTC+3)
        if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
          const time = bound === 'start' ? '00:00:00.000' : '23:59:59.999';
          const d = new Date(`${trimmed}T${time}+03:00`);
          return Number.isNaN(d.getTime()) ? null : d;
        }
        const d = new Date(trimmed);
        return Number.isNaN(d.getTime()) ? null : d;
      };
      const from = filters.fromDate ? parseFilterDate(filters.fromDate, 'start') : null;
      const to = filters.toDate ? parseFilterDate(filters.toDate, 'end') : null;
      if (from || to) {
        where.startedAt = {
          ...existingFilter,
          ...(from ? { gte: from } : {}),
          ...(to ? { lte: to } : {}),
        };
      }
    }
    return where;
  }

  private toDto(row: VisitWithRelations): SiteVisitReportDto {
    return mapVisitToDto(row);
  }
}
