import { Injectable } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import type { AuditFilterParams, AuditLogDto, PaginatedResponse } from '@repo/shared-types';
import { PrismaService } from '../prisma/prisma.service';

const REDACTED_KEYS = new Set([
  'password',
  'passwordhash',
  'currentpassword',
  'newpassword',
  'temporarypassword',
  'accesstoken',
  'refreshtoken',
  'token',
  'tokenhash',
  'secret',
  'authorization',
]);

export function sanitizeAuditMetadata(
  input: Record<string, unknown> | null | undefined,
): Prisma.InputJsonValue | undefined {
  if (!input) return undefined;
  const clean: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(input)) {
    if (REDACTED_KEYS.has(key.toLowerCase())) {
      continue;
    }
    if (value && typeof value === 'object' && !Array.isArray(value) && !(value instanceof Date)) {
      clean[key] = sanitizeAuditMetadata(value as Record<string, unknown>);
    } else if (value instanceof Date) {
      clean[key] = value.toISOString();
    } else {
      clean[key] = value;
    }
  }
  return clean as Prisma.InputJsonValue;
}

export interface RecordAuditInput {
  actorId?: string | null;
  action: string;
  targetType: string;
  targetId?: string | null;
  outcome?: 'SUCCESS' | 'FAILURE';
  reason?: string | null;
  metadata?: Record<string, unknown> | null;
}

@Injectable()
export class AuditService {
  private readonly lastViewLoggedAt = new Map<string, number>();

  constructor(private readonly prisma: PrismaService) {}

  async record(input: RecordAuditInput): Promise<void> {
    await this.prisma.auditLog.create({
      data: {
        actorId: input.actorId ?? null,
        action: input.action,
        targetType: input.targetType,
        targetId: input.targetId ?? null,
        outcome: input.outcome ?? 'SUCCESS',
        reason: input.reason ?? null,
        metadata: sanitizeAuditMetadata(input.metadata),
      },
    });
  }

  private buildWhereClause(filters: AuditFilterParams): Prisma.AuditLogWhereInput {
    const where: Prisma.AuditLogWhereInput = {};

    if (filters.action) {
      where.action = { contains: filters.action };
    }
    if (filters.actorId) {
      where.actorId = filters.actorId;
    }
    if (filters.outcome) {
      where.outcome = filters.outcome;
    }
    if (filters.search) {
      where.OR = [
        { action: { contains: filters.search } },
        { targetType: { contains: filters.search } },
        { targetId: { contains: filters.search } },
        { reason: { contains: filters.search } },
        { actor: { fullName: { contains: filters.search } } },
      ];
    }
    if (filters.fromDate || filters.toDate) {
      const parseFilterDate = (raw: string, bound: 'start' | 'end'): Date | null => {
        const trimmed = raw.trim();
        if (!trimmed) return null;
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
        where.occurredAt = {
          ...(from ? { gte: from } : {}),
          ...(to ? { lte: to } : {}),
        };
      }
    }

    return where;
  }

  async findAllForExport(filters: AuditFilterParams): Promise<AuditLogDto[]> {
    const where = this.buildWhereClause(filters);
    const rows = await this.prisma.auditLog.findMany({
      where,
      include: { actor: { select: { id: true, fullName: true } } },
      orderBy: { occurredAt: 'desc' },
      take: 2000,
    });

    return rows.map((row) => ({
      id: row.id,
      actorId: row.actorId,
      actorName: row.actor?.fullName ?? null,
      action: row.action,
      targetType: row.targetType,
      targetId: row.targetId,
      outcome: row.outcome,
      reason: row.reason,
      metadata: (row.metadata as Record<string, unknown> | null) ?? null,
      occurredAt: row.occurredAt.toISOString(),
    }));
  }

  async list(
    filters: AuditFilterParams,
    viewerActorId?: string,
  ): Promise<PaginatedResponse<AuditLogDto>> {
    const page = filters.page ?? 1;
    const pageSize = filters.pageSize ?? 25;
    const where = this.buildWhereClause(filters);

    const [total, rows] = await this.prisma.$transaction([
      this.prisma.auditLog.count({ where }),
      this.prisma.auditLog.findMany({
        where,
        include: { actor: { select: { id: true, fullName: true } } },
        orderBy: { occurredAt: 'desc' },
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
    ]);

    if (viewerActorId) {
      const now = Date.now();
      const prev = this.lastViewLoggedAt.get(viewerActorId) ?? 0;
      if (now - prev >= 60_000) {
        this.lastViewLoggedAt.set(viewerActorId, now);
        const applied: string[] = [];
        if (filters.search?.trim()) applied.push(`Search: "${filters.search.trim()}"`);
        if (filters.outcome) {
          applied.push(
            filters.outcome === 'SUCCESS' ? 'Success events only' : 'Failure events only',
          );
        }
        if (filters.fromDate || filters.toDate) applied.push('Filtered by date range');
        await this.record({
          actorId: viewerActorId,
          action: 'AUDIT_LOGS_VIEWED',
          targetType: 'AuditLog',
          metadata: {
            summary:
              applied.length > 0
                ? `Viewed audit logs (${applied.join(', ')})`
                : 'Viewed all audit logs',
            recordsShown: rows.length,
          },
        });
      }
    }

    return {
      items: rows.map((row) => ({
        id: row.id,
        actorId: row.actorId,
        actorName: row.actor?.fullName ?? null,
        action: row.action,
        targetType: row.targetType,
        targetId: row.targetId,
        outcome: row.outcome,
        reason: row.reason,
        metadata: (row.metadata as Record<string, unknown> | null) ?? null,
        occurredAt: row.occurredAt.toISOString(),
      })),
      total,
      page,
      pageSize,
      totalPages: Math.max(1, Math.ceil(total / pageSize)),
    };
  }
}
