import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import {
  DEFAULT_SUB_CITY,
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

const projectInclude = {
  createdBy: { select: { id: true, fullName: true } },
  steps: {
    orderBy: { stepNumber: 'asc' },
    include: {
      visits: {
        orderBy: { startedAt: 'desc' },
        include: visitInclude,
      },
    },
  },
} satisfies Prisma.ProjectInclude;

type ProjectWithRelations = Prisma.ProjectGetPayload<{ include: typeof projectInclude }>;

@Injectable()
export class ProjectsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
  ) {}

  async list(filters: ProjectFilterParams): Promise<PaginatedResponse<ProjectSummaryDto>> {
    const page = filters.page ?? 1;
    const pageSize = filters.pageSize ?? 20;
    const where: Prisma.ProjectWhereInput = {};

    if (filters.search?.trim()) {
      const q = filters.search.trim();
      where.OR = [
        { name: { contains: q, mode: 'insensitive' } },
        { permitNumber: { contains: q, mode: 'insensitive' } },
        { siteAddress: { contains: q, mode: 'insensitive' } },
        { woreda: { contains: q, mode: 'insensitive' } },
        { createdBy: { fullName: { contains: q, mode: 'insensitive' } } },
      ];
    }

    const [total, rows] = await this.prisma.$transaction([
      this.prisma.project.count({ where }),
      this.prisma.project.findMany({
        where,
        include: projectInclude,
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
    ]);

    return {
      items: rows.map((row) => this.toSummaryDto(row)),
      total,
      page,
      pageSize,
      totalPages: Math.max(1, Math.ceil(total / pageSize)),
    };
  }

  async getById(id: string): Promise<ProjectDetailDto> {
    const row = await this.prisma.project.findUnique({
      where: { id },
      include: projectInclude,
    });
    if (!row) {
      throw new NotFoundException('Project not found.');
    }
    return this.toDetailDto(row);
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

    const stepInputs = Array.from({ length: input.totalSteps }, (_, index) => ({
      stepNumber: index + 1,
      title: `Step ${index + 1}`,
    }));

    const created = await this.prisma.project.create({
      data: {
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
      include: projectInclude,
    });

    await this.auditService.record({
      actorId: actor.id,
      action: 'PROJECT_CREATED',
      targetType: 'Project',
      targetId: created.id,
      metadata: {
        permitNumber: created.permitNumber,
        totalSteps: created.totalSteps,
        woreda: created.woreda,
      },
    });

    return this.toDetailDto(created);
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
    if (!existing) {
      throw new NotFoundException('Project not found.');
    }

    const subCity = input.subCity !== undefined ? input.subCity.trim() || DEFAULT_SUB_CITY : undefined;
    if (subCity !== undefined && subCity !== DEFAULT_SUB_CITY) {
      throw new BadRequestException(`Only ${DEFAULT_SUB_CITY} sub-city is allowed.`);
    }

    const nextTotalSteps = input.totalSteps ?? existing.totalSteps;
    const stepsAdded = Math.max(0, nextTotalSteps - existing.totalSteps);
    const stepsRemoved = Math.max(0, existing.totalSteps - nextTotalSteps);

    if (stepsRemoved > 0) {
      const blockedStep = [...existing.steps]
        .reverse()
        .find((s) => s.stepNumber > nextTotalSteps && s.visits.length > 0);
      if (blockedStep) {
        throw new ConflictException(
          `Cannot reduce steps to ${nextTotalSteps} because Step ${blockedStep.stepNumber} ("${blockedStep.title}") already has recorded visits.`,
        );
      }
    }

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
          const stepNumber = existing.totalSteps + idx + 1;
          return {
            projectId: id,
            stepNumber,
            title: `Step ${stepNumber}`,
          };
        });
        await tx.projectStep.createMany({ data: newSteps });
      } else if (stepsRemoved > 0) {
        await tx.projectStep.deleteMany({
          where: {
            projectId: id,
            stepNumber: { gt: nextTotalSteps },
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
        previousTotalSteps: existing.totalSteps,
        newTotalSteps: nextTotalSteps,
        stepsAdded,
        stepsRemoved,
        permitNumber: input.permitNumber?.trim() ?? existing.permitNumber,
      },
    });

    return this.getById(id);
  }

  async renameStep(
    projectId: string,
    stepId: string,
    title: string,
    actor: AuthenticatedRequestUser,
  ): Promise<ProjectDetailDto> {
    const existing = await this.prisma.projectStep.findFirst({
      where: { id: stepId, projectId },
    });
    if (!existing) {
      throw new NotFoundException('Project step not found.');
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

    return this.getById(projectId);
  }

  private mapStep(step: ProjectWithRelations['steps'][number]): ProjectStepDto {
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
    };
  }

  private toSummaryDto(row: ProjectWithRelations): ProjectSummaryDto {
    const mappedSteps = row.steps.map((s) => this.mapStep(s));
    const completedSteps = mappedSteps.filter((s) => s.status === 'completed').length;
    const inProgressSteps = mappedSteps.filter((s) => s.status === 'in_progress').length;
    const progressPercent =
      row.totalSteps > 0 ? Math.min(100, Math.round((completedSteps / row.totalSteps) * 100)) : 0;

    return {
      id: row.id,
      name: row.name,
      permitNumber: row.permitNumber,
      siteAddress: row.siteAddress,
      subCity: row.subCity,
      woreda: row.woreda,
      totalSteps: row.totalSteps,
      completedSteps,
      inProgressSteps,
      progressPercent,
      createdById: row.createdById,
      createdByName: row.createdBy.fullName,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    };
  }

  private toDetailDto(row: ProjectWithRelations): ProjectDetailDto {
    const steps = row.steps.map((s) => this.mapStep(s));
    const summary = this.toSummaryDto(row);
    return {
      ...summary,
      steps,
    };
  }
}
