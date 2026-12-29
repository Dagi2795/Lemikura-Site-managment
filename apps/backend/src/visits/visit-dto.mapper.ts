import { Prisma } from '@prisma/client';
import type { SiteVisitReportDto } from '@repo/shared-types';

export const visitInclude = {
  employee: { select: { id: true, fullName: true, phoneE164: true } },
  cancelledBy: { select: { id: true, fullName: true } },
  forceClosedBy: { select: { id: true, fullName: true } },
  correctedBy: { select: { id: true, fullName: true } },
  deletedBy: { select: { id: true, fullName: true } },
  projectStep: {
    select: {
      id: true,
      stepNumber: true,
      project: { select: { id: true, projectCode: true, name: true } },
    },
  },
} satisfies Prisma.SiteVisitReportInclude;

export type VisitWithRelations = Prisma.SiteVisitReportGetPayload<{ include: typeof visitInclude }>;

/**
 * Maps a Prisma SiteVisitReport record (with standard relations) into the public DTO.
 */
export function mapVisitToDto(row: VisitWithRelations): SiteVisitReportDto {
  return {
    id: row.id,
    ticketNumber: row.ticketNumber ?? `LK-TKT-${row.id.slice(-6).toUpperCase()}`,
    employeeId: row.employeeId,
    employeeName: row.employee.fullName,
    employeePhoneE164: row.employee.phoneE164,
    permitNumber: row.permitNumber,
    siteName: row.siteName,
    siteAddress: row.siteAddress,
    subCity: row.subCity,
    woreda: row.woreda,
    purpose: row.purpose,
    moneyRequested:
      row.moneyRequested !== null && row.moneyRequested !== undefined
        ? Number(row.moneyRequested)
        : null,
    notes: row.notes,
    completionNotes: row.completionNotes,
    status: row.status,
    startedAt: row.startedAt.toISOString(),
    finishedAt: row.finishedAt?.toISOString() ?? null,
    cancelledAt: row.cancelledAt?.toISOString() ?? null,
    cancelReason: row.cancelReason,
    cancelledByName: row.cancelledBy?.fullName ?? null,
    forceClosedAt: row.forceClosedAt?.toISOString() ?? null,
    forceCloseReason: row.forceCloseReason,
    forceClosedByName: row.forceClosedBy?.fullName ?? null,
    correctedAt: row.correctedAt?.toISOString() ?? null,
    correctionReason: row.correctionReason,
    correctedByName: row.correctedBy?.fullName ?? null,
    originalStartedAt: row.originalStartedAt?.toISOString() ?? null,
    originalFinishedAt: row.originalFinishedAt?.toISOString() ?? null,
    projectStepId: row.projectStep?.id ?? row.projectStepId ?? null,
    projectCode: row.projectStep?.project.projectCode ?? null,
    projectName: row.projectStep?.project.name ?? null,
    projectStepNumber: row.projectStep?.stepNumber ?? null,
    deletedAt: row.deletedAt?.toISOString() ?? null,
    deletedByName: row.deletedBy?.fullName ?? null,
    deleteReason: row.deleteReason ?? null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}
