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
  type PaginatedResponse,
  type ProjectDetailDto,
  type ProjectFilterParams,
  type ProjectStepDto,
  type ProjectStepStatus,
  type ProjectSummaryDto,
} from '@repo/shared-types';
import { AuditService } from '../audit/audit.service';
import type { AuthenticatedRequestUser } from '../common/decorators/auth.decorators';
import { PrismaService } from '../prisma/prisma.service';
import { mapVisitToDto, visitInclude } from '../visits/visit-dto.mapper';

const projectDetailInclude = {
  createdBy: { select: { id: true, fullName: true } },
  deletedBy: { select: { id: true, fullName: true } },
  steps: {
    orderBy: { stepNumber: 'asc' },
    include: {
      deletedBy: { select: { id: true, fullName: true } },
      visits: {
        where: { deletedAt: null },
        orderBy: { startedAt: 'desc' },
        include: visitInclude,
      },
    },
  },
} satisfies Prisma.ProjectInclude;

const projectListInclude = {
  createdBy: { select: { id: true, fullName: true } },
  deletedBy: { select: { id: true, fullName: true } },
  steps: {
    where: { deletedAt: null },
    select: {
      id: true,
      visits: {
        where: { deletedAt: null, status: { in: ['in_progress', 'completed'] } },
        select: { status: true },
      },
    },
  },
} satisfies Prisma.ProjectInclude;

type ProjectWithDetail = Prisma.ProjectGetPayload<{ include: typeof projectDetailInclude }>;
type ProjectWithList = Prisma.ProjectGetPayload<{ include: typeof projectListInclude }>;

@Injectable()
export class ProjectsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
  ) {}

  private canReadAll(actor?: AuthenticatedRequestUser): boolean {
    return !actor || actor.permissions.includes(PERMISSION_KEYS.PROJECTS_READ_ALL);
  }

  private assertProjectAccess(createdById: string, actor?: AuthenticatedRequestUser): void {
    if (!this.canReadAll(actor) && actor && createdById !== actor.id) {
      throw new ForbiddenException('You only have permission to view or manage your own projects.');
    }
  }

  async list(
    filters: ProjectFilterParams,
    actor?: AuthenticatedRequestUser,
  ): Promise<PaginatedResponse<ProjectSummaryDto>> {
    const page = filters.page ?? 1;
    const pageSize = filters.pageSize ?? 20;
    const canReadAll = this.canReadAll(actor);
    const where: Prisma.ProjectWhereInput = {
      deletedAt: filters.deletedOnly ? { not: null } : null,
    };

    if (filters.woreda?.trim()) {
      where.woreda = { contains: filters.woreda.trim(), mode: 'insensitive' };
    }
    if ((!canReadAll || filters.mineOnly) && actor) {
      where.createdById = actor.id;
    }

    if (filters.search?.trim()) {
      const q = filters.search.trim();
      where.OR = [
        { projectCode: { contains: q, mode: 'insensitive' } },
        { name: { contains: q, mode: 'insensitive' } },
        { permitNumber: { contains: q, mode: 'insensitive' } },
        { siteAddress: { contains: q, mode: 'insensitive' } },
        { woreda: { contains: q, mode: 'insensitive' } },
        { createdBy: { fullName: { contains: q, mode: 'insensitive' } } },
      ];
    }

    if (filters.status === 'in_progress') {
      where.steps = {
        some: {
          deletedAt: null,
          visits: { some: { deletedAt: null, status: 'in_progress' } },
        },
      };
    } else if (filters.status === 'pending') {
      where.steps = {
        none: {
          deletedAt: null,
          visits: { some: { deletedAt: null, status: { in: ['in_progress', 'completed'] } } },
        },
      };
    }

    if (filters.status === 'completed') {
      // Exact completed filter ensures every active step has a completed visit
      const allCandidateRows = await this.prisma.project.findMany({
        where,
        include: projectListInclude,
        orderBy: { createdAt: 'desc' },
        take: 500,
      });
      const completedItems = allCandidateRows
        .map((row) => this.toSummaryFromList(row))
        .filter((p) => p.progressPercent >= 100);
      const total = completedItems.length;
      const items = completedItems.slice((page - 1) * pageSize, page * pageSize);
      return {
        items,
        total,
        page,
        pageSize,
        totalPages: Math.max(1, Math.ceil(total / pageSize)),
      };
    }

    const [total, rows] = await this.prisma.$transaction([
      this.prisma.project.count({ where }),
      this.prisma.project.findMany({
        where,
        include: projectListInclude,
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
    ]);

    return {
      items: rows.map((row) => this.toSummaryFromList(row)),
      total,
      page,
      pageSize,
      totalPages: Math.max(1, Math.ceil(total / pageSize)),
    };
  }

  async getById(id: string, actor?: AuthenticatedRequestUser): Promise<ProjectDetailDto> {
    const row = await this.prisma.project.findUnique({
      where: { id },
      include: projectDetailInclude,
    });
    if (!row) {
      throw new NotFoundException('Project not found.');
    }
    this.assertProjectAccess(row.createdById, actor);
    if (
      row.deletedAt &&
      actor &&
      !actor.permissions.includes(PERMISSION_KEYS.PROJECTS_RESTORE) &&
      !actor.permissions.includes(PERMISSION_KEYS.PROJECTS_DELETE)
    ) {
      throw new ForbiddenException('This project is in Trash.');
    }
    return this.toDetailDto(row, actor);
  }

  private async nextProjectCode(): Promise<string> {
    if (typeof (this.prisma as { $queryRaw?: unknown }).$queryRaw === 'function') {
      const result = await this.prisma.$queryRaw<Array<{ nextval: bigint }>>`
        SELECT nextval('project_code_seq')
      `;
      const seq = result[0]?.nextval;
      if (seq !== undefined) {
        return `LK-PRJ-${String(seq).padStart(6, '0')}`;
      }
    }
    return `LK-PRJ-${Date.now().toString().slice(-6)}`;
  }

  async create(
    input: {
      name: string;
      permitNumber: string;
      siteAddress: string;
      subCity: string;
      woreda: string;
      totalSteps: number;
    },
    actor: AuthenticatedRequestUser,
  ): Promise<ProjectDetailDto> {
    const subCity = input.subCity.trim() || DEFAULT_SUB_CITY;
    if (subCity !== DEFAULT_SUB_CITY) {
      throw new BadRequestException(`Only ${DEFAULT_SUB_CITY} sub-city is allowed.`);
    }

    const projectCode = await this.nextProjectCode();
    const stepInputs = Array.from({ length: input.totalSteps }, (_, index) => ({
      stepNumber: index + 1,
      title: `Step ${index + 1}`,
    }));

    const created = await this.prisma.project.create({
      data: {
        projectCode,
        name: input.name.trim(),
        permitNumber: input.permitNumber.trim(),
        siteAddress: input.siteAddress.trim(),
        subCity,
        woreda: input.woreda.trim(),
        totalSteps: input.totalSteps,
        createdById: actor.id,
        steps: {
          create: stepInputs,
        },
      },
      include: projectDetailInclude,
    });

    await this.auditService.record({
      actorId: actor.id,
      action: 'PROJECT_CREATED',
      targetType: 'Project',
      targetId: created.id,
      metadata: {
        projectCode: created.projectCode,
        permitNumber: created.permitNumber,
        totalSteps: created.totalSteps,
        woreda: created.woreda,
      },
    });

    return this.toDetailDto(created, actor);
  }

  async update(
    id: string,
    input: {
      name?: string;
      permitNumber?: string;
      siteAddress?: string;
      subCity?: string;
      woreda?: string;
      totalSteps?: number;
    },
    actor: AuthenticatedRequestUser,
  ): Promise<ProjectDetailDto> {
    const existing = await this.prisma.project.findUnique({
      where: { id },
      include: {
        steps: {
          orderBy: { stepNumber: 'asc' },
          include: {
            visits: { select: { id: true } },
          },
        },
      },
    });
    if (!existing || existing.deletedAt) {
      throw new NotFoundException('Project not found.');
    }
    this.assertProjectAccess(existing.createdById, actor);

    const activeSteps = existing.steps.filter((s) => !s.deletedAt);
    const subCity = input.subCity !== undefined ? input.subCity.trim() || DEFAULT_SUB_CITY : undefined;
    if (subCity !== undefined && subCity !== DEFAULT_SUB_CITY) {
      throw new BadRequestException(`Only ${DEFAULT_SUB_CITY} sub-city is allowed.`);
    }

    const nextTotalSteps = input.totalSteps ?? existing.totalSteps;
    const stepsAdded = Math.max(0, nextTotalSteps - activeSteps.length);
    const stepsRemoved = Math.max(0, activeSteps.length - nextTotalSteps);

    if (stepsRemoved > 0) {
      const trailingActive = [...activeSteps].slice(nextTotalSteps).reverse();
      const blockedStep = trailingActive.find((s) => s.visits.length > 0);
      if (blockedStep) {
        throw new ConflictException(
          `Cannot reduce steps to ${nextTotalSteps} because Step ${blockedStep.stepNumber} ("${blockedStep.title}") already has recorded visits.`,
        );
      }
    }

    const maxStepNumber = existing.steps.reduce((max, s) => Math.max(max, s.stepNumber), 0);
    const data: Prisma.ProjectUpdateInput = {
      ...(input.name !== undefined ? { name: input.name.trim() } : {}),
      ...(input.permitNumber !== undefined ? { permitNumber: input.permitNumber.trim() } : {}),
      ...(input.siteAddress !== undefined ? { siteAddress: input.siteAddress.trim() } : {}),
      ...(subCity !== undefined ? { subCity } : {}),
      ...(input.woreda !== undefined ? { woreda: input.woreda.trim() } : {}),
      ...(input.totalSteps !== undefined ? { totalSteps: nextTotalSteps } : {}),
    };

    await this.prisma.$transaction(async (tx) => {
      if (stepsAdded > 0) {
        const newSteps = Array.from({ length: stepsAdded }, (_, idx) => {
          const stepNumber = maxStepNumber + idx + 1;
          return {
            projectId: id,
            stepNumber,
            title: `Step ${activeSteps.length + idx + 1}`,
          };
        });
        await tx.projectStep.createMany({ data: newSteps });
      } else if (stepsRemoved > 0) {
        const idsToRemove = activeSteps.slice(nextTotalSteps).map((s) => s.id);
        await tx.projectStep.deleteMany({
          where: {
            projectId: id,
            id: { in: idsToRemove },
          },
        });
      }

      await tx.project.update({
        where: { id },
        data,
      });
    });

    await this.auditService.record({
      actorId: actor.id,
      action: 'PROJECT_UPDATED',
      targetType: 'Project',
      targetId: id,
      metadata: {
        previousTotalSteps: activeSteps.length,
        newTotalSteps: nextTotalSteps,
        stepsAdded,
        stepsRemoved,
        permitNumber: input.permitNumber?.trim() ?? existing.permitNumber,
      },
    });

    return this.getById(id, actor);
  }

  async softDelete(
    id: string,
    reason: string | undefined,
    actor: AuthenticatedRequestUser,
  ): Promise<ProjectSummaryDto> {
    const existing = await this.prisma.project.findUnique({
      where: { id },
      include: projectDetailInclude,
    });
    if (!existing || existing.deletedAt) {
      throw new NotFoundException('Project not found.');
    }
    this.assertProjectAccess(existing.createdById, actor);

    const hasActiveVisit = existing.steps.some((step) =>
      !step.deletedAt && step.visits.some((v) => v.status === 'in_progress' && !v.deletedAt),
    );
    if (hasActiveVisit) {
      throw new ConflictException(
        'Cannot delete a project while one of its steps has an active in-progress visit.',
      );
    }

    const now = new Date();
    const cleanReason = reason?.trim() || null;
    const updated = await this.prisma.project.update({
      where: { id },
      data: {
        deletedAt: now,
        deletedById: actor.id,
        deleteReason: cleanReason,
      },
      include: projectListInclude,
    });

    await this.auditService.record({
      actorId: actor.id,
      action: 'PROJECT_SOFT_DELETED',
      targetType: 'Project',
      targetId: id,
      reason: cleanReason ?? undefined,
      metadata: { projectCode: existing.projectCode, name: existing.name },
    });

    return this.toSummaryFromList(updated);
  }

  async restore(id: string, actor: AuthenticatedRequestUser): Promise<ProjectDetailDto> {
    const existing = await this.prisma.project.findUnique({
      where: { id },
    });
    if (!existing) {
      throw new NotFoundException('Project not found.');
    }
    this.assertProjectAccess(existing.createdById, actor);
    if (!existing.deletedAt) {
      throw new BadRequestException('Project is not deleted.');
    }

    await this.prisma.project.update({
      where: { id },
      data: {
        deletedAt: null,
        deletedById: null,
        deleteReason: null,
      },
    });

    await this.auditService.record({
      actorId: actor.id,
      action: 'PROJECT_RESTORED',
      targetType: 'Project',
      targetId: id,
      metadata: { projectCode: existing.projectCode, name: existing.name },
    });

    return this.getById(id, actor);
  }

  async permanentDelete(
    id: string,
    actor: AuthenticatedRequestUser,
  ): Promise<{ deleted: true; id: string }> {
    const existing = await this.prisma.project.findUnique({ where: { id } });
    if (!existing) {
      throw new NotFoundException('Project not found.');
    }
    this.assertProjectAccess(existing.createdById, actor);
    if (!existing.deletedAt) {
      throw new BadRequestException('Move project to Trash first before permanently deleting.');
    }

    await this.prisma.project.delete({ where: { id } });

    await this.auditService.record({
      actorId: actor.id,
      action: 'PROJECT_PERMANENTLY_DELETED',
      targetType: 'Project',
      targetId: id,
      metadata: { projectCode: existing.projectCode, name: existing.name },
    });

    return { deleted: true, id };
  }

  async softDeleteStep(
    projectId: string,
    stepId: string,
    reason: string | undefined,
    actor: AuthenticatedRequestUser,
  ): Promise<ProjectDetailDto> {
    const step = await this.prisma.projectStep.findFirst({
      where: { id: stepId, projectId, deletedAt: null },
      include: {
        project: { select: { createdById: true } },
        visits: { where: { deletedAt: null, status: 'in_progress' }, select: { id: true } },
      },
    });
    if (!step) {
      throw new NotFoundException('Project step not found.');
    }
    if (step.project) {
      this.assertProjectAccess(step.project.createdById, actor);
    }
    if (step.visits.length > 0) {
      throw new ConflictException(
        'Cannot delete a project step with an active in-progress visit.',
      );
    }

    const activeCount = await this.prisma.projectStep.count({
      where: { projectId, deletedAt: null },
    });
    if (activeCount <= 1) {
      throw new BadRequestException('Project must keep at least 1 active step.');
    }

    const now = new Date();
    const cleanReason = reason?.trim() || null;

    await this.prisma.$transaction([
      this.prisma.projectStep.update({
        where: { id: stepId },
        data: {
          deletedAt: now,
          deletedById: actor.id,
          deleteReason: cleanReason,
        },
      }),
      this.prisma.project.update({
        where: { id: projectId },
        data: { totalSteps: activeCount - 1, updatedAt: now },
      }),
    ]);

    await this.auditService.record({
      actorId: actor.id,
      action: 'PROJECT_STEP_SOFT_DELETED',
      targetType: 'ProjectStep',
      targetId: stepId,
      reason: cleanReason ?? undefined,
      metadata: { projectId, stepNumber: step.stepNumber, title: step.title },
    });

    return this.getById(projectId, actor);
  }

  async restoreStep(
    projectId: string,
    stepId: string,
    actor: AuthenticatedRequestUser,
  ): Promise<ProjectDetailDto> {
    const step = await this.prisma.projectStep.findFirst({
      where: { id: stepId, projectId },
      include: {
        project: { select: { createdById: true } },
      },
    });
    if (!step) {
      throw new NotFoundException('Project step not found.');
    }
    if (step.project) {
      this.assertProjectAccess(step.project.createdById, actor);
    }
    if (!step.deletedAt) {
      throw new BadRequestException('Project step is not deleted.');
    }

    const activeCount = await this.prisma.projectStep.count({
      where: { projectId, deletedAt: null },
    });

    await this.prisma.$transaction([
      this.prisma.projectStep.update({
        where: { id: stepId },
        data: {
          deletedAt: null,
          deletedById: null,
          deleteReason: null,
        },
      }),
      this.prisma.project.update({
        where: { id: projectId },
        data: { totalSteps: activeCount + 1, updatedAt: new Date() },
      }),
    ]);

    await this.auditService.record({
      actorId: actor.id,
      action: 'PROJECT_STEP_RESTORED',
      targetType: 'ProjectStep',
      targetId: stepId,
      metadata: { projectId, stepNumber: step.stepNumber, title: step.title },
    });

    return this.getById(projectId, actor);
  }

  async permanentDeleteStep(
    projectId: string,
    stepId: string,
    actor: AuthenticatedRequestUser,
  ): Promise<{ deleted: true; id: string }> {
    const step = await this.prisma.projectStep.findFirst({
      where: { id: stepId, projectId },
      include: { project: { select: { createdById: true } } },
    });
    if (!step) {
      throw new NotFoundException('Project step not found.');
    }
    if (step.project) {
      this.assertProjectAccess(step.project.createdById, actor);
    }
    if (!step.deletedAt) {
      throw new BadRequestException('Move step to Trash first before permanently deleting.');
    }

    await this.prisma.projectStep.delete({ where: { id: stepId } });

    await this.auditService.record({
      actorId: actor.id,
      action: 'PROJECT_STEP_PERMANENTLY_DELETED',
      targetType: 'ProjectStep',
      targetId: stepId,
      metadata: { projectId, stepNumber: step.stepNumber, title: step.title },
    });

    return { deleted: true, id: stepId };
  }

  async listDeletedSteps(
    filters: ProjectFilterParams,
    actor?: AuthenticatedRequestUser,
  ): Promise<PaginatedResponse<ProjectStepDto>> {
    const page = filters.page ?? 1;
    const pageSize = filters.pageSize ?? 20;
    const q = filters.search?.trim();
    const canReadAll = this.canReadAll(actor);

    const where: Prisma.ProjectStepWhereInput = {
      deletedAt: { not: null },
      project: {
        deletedAt: null,
        ...(!canReadAll && actor ? { createdById: actor.id } : {}),
      },
      ...(q
        ? {
            OR: [
              { title: { contains: q, mode: 'insensitive' } },
              { project: { name: { contains: q, mode: 'insensitive' } } },
              { project: { projectCode: { contains: q, mode: 'insensitive' } } },
              { project: { permitNumber: { contains: q, mode: 'insensitive' } } },
            ],
          }
        : {}),
    };

    const [total, rows] = await this.prisma.$transaction([
      this.prisma.projectStep.count({ where }),
      this.prisma.projectStep.findMany({
        where,
        include: {
          deletedBy: { select: { id: true, fullName: true } },
          project: { select: { id: true, projectCode: true, name: true } },
          visits: {
            where: { deletedAt: null },
            orderBy: { startedAt: 'desc' },
            include: visitInclude,
          },
        },
        orderBy: { deletedAt: 'desc' },
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
    ]);

    return {
      items: rows.map((step) => ({
        ...this.mapStep(step),
        projectCode: step.project.projectCode,
        projectName: step.project.name,
      })),
      total,
      page,
      pageSize,
      totalPages: Math.max(1, Math.ceil(total / pageSize)),
    };
  }

  async renameStep(
    projectId: string,
    stepId: string,
    title: string,
    actor: AuthenticatedRequestUser,
  ): Promise<ProjectDetailDto> {
    const existing = await this.prisma.projectStep.findFirst({
      where: { id: stepId, projectId },
      include: {
        project: { select: { createdById: true } },
      },
    });
    if (!existing) {
      throw new NotFoundException('Project step not found.');
    }
    if (existing.project) {
      this.assertProjectAccess(existing.project.createdById, actor);
    }

    const trimmedTitle = title.trim();
    if (trimmedTitle !== existing.title) {
      await this.prisma.$transaction([
        this.prisma.projectStep.update({
          where: { id: stepId },
          data: { title: trimmedTitle },
        }),
        this.prisma.project.update({
          where: { id: projectId },
          data: { updatedAt: new Date() },
        }),
      ]);

      await this.auditService.record({
        actorId: actor.id,
        action: 'PROJECT_STEP_RENAMED',
        targetType: 'ProjectStep',
        targetId: stepId,
        metadata: {
          projectId,
          stepNumber: existing.stepNumber,
          previousTitle: existing.title,
          newTitle: trimmedTitle,
        },
      });
    }

    return this.getById(projectId, actor);
  }

  private mapStep(step: ProjectWithDetail['steps'][number]): ProjectStepDto {
    const visitDtos = step.visits.map((v) => mapVisitToDto(v));
    const completedVisit = visitDtos.find((v) => v.status === 'completed') ?? null;
    const activeVisit = visitDtos.find((v) => v.status === 'in_progress') ?? null;
    const lastVisit = visitDtos[0] ?? null;

    const status: ProjectStepStatus = completedVisit
      ? 'completed'
      : activeVisit
        ? 'in_progress'
        : 'pending';

    return {
      id: step.id,
      projectId: step.projectId,
      stepNumber: step.stepNumber,
      title: step.title,
      status,
      activeVisit,
      completedVisit,
      lastVisit,
      deletedAt: step.deletedAt?.toISOString() ?? null,
      deletedByName: step.deletedBy?.fullName ?? null,
      deleteReason: step.deleteReason ?? null,
    };
  }

  private toSummaryFromList(row: ProjectWithList): ProjectSummaryDto {
    const completedSteps = row.steps.filter((s) =>
      s.visits.some((v) => v.status === 'completed'),
    ).length;
    const inProgressSteps = row.steps.filter(
      (s) =>
        !s.visits.some((v) => v.status === 'completed') &&
        s.visits.some((v) => v.status === 'in_progress'),
    ).length;
    const activeTotal = row.steps.length || row.totalSteps;
    const progressPercent =
      activeTotal > 0 ? Math.min(100, Math.round((completedSteps / activeTotal) * 100)) : 0;

    return {
      id: row.id,
      projectCode: row.projectCode ?? `LK-PRJ-${row.id.slice(-6).toUpperCase()}`,
      name: row.name,
      permitNumber: row.permitNumber,
      siteAddress: row.siteAddress,
      subCity: row.subCity,
      woreda: row.woreda,
      totalSteps: activeTotal,
      completedSteps,
      inProgressSteps,
      progressPercent,
      createdById: row.createdById,
      createdByName: row.createdBy.fullName,
      deletedAt: row.deletedAt?.toISOString() ?? null,
      deletedByName: row.deletedBy?.fullName ?? null,
      deleteReason: row.deleteReason ?? null,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    };
  }

  private toDetailDto(row: ProjectWithDetail, actor?: AuthenticatedRequestUser): ProjectDetailDto {
    const activeStepRows = row.steps.filter((s) => !s.deletedAt);
    const deletedStepRows = row.steps.filter((s) => Boolean(s.deletedAt));
    const steps = activeStepRows.map((s) => this.mapStep(s));
    const completedSteps = steps.filter((s) => s.status === 'completed').length;
    const inProgressSteps = steps.filter((s) => s.status === 'in_progress').length;
    const activeTotal = steps.length || row.totalSteps;
    const progressPercent =
      activeTotal > 0 ? Math.min(100, Math.round((completedSteps / activeTotal) * 100)) : 0;

    const canSeeDeletedSteps =
      !actor ||
      actor.permissions.includes(PERMISSION_KEYS.PROJECTS_RESTORE) ||
      actor.permissions.includes(PERMISSION_KEYS.PROJECTS_DELETE);

    return {
      id: row.id,
      projectCode: row.projectCode ?? `LK-PRJ-${row.id.slice(-6).toUpperCase()}`,
      name: row.name,
      permitNumber: row.permitNumber,
      siteAddress: row.siteAddress,
      subCity: row.subCity,
      woreda: row.woreda,
      totalSteps: activeTotal,
      completedSteps,
      inProgressSteps,
      progressPercent,
      createdById: row.createdById,
      createdByName: row.createdBy.fullName,
      deletedAt: row.deletedAt?.toISOString() ?? null,
      deletedByName: row.deletedBy?.fullName ?? null,
      deleteReason: row.deleteReason ?? null,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
      steps,
      ...(canSeeDeletedSteps
        ? { deletedSteps: deletedStepRows.map((s) => this.mapStep(s)) }
        : {}),
    };
  }
}
