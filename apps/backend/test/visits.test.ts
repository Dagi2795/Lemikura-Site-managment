import assert from 'node:assert/strict';
import test from 'node:test';
import { ConflictException, ForbiddenException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PERMISSION_KEYS } from '@repo/shared-types';
import { VisitsService } from '../src/visits/visits.service';
import type { AuthenticatedRequestUser } from '../src/common/decorators/auth.decorators';

const makeActor = (permissions: string[]): AuthenticatedRequestUser => ({
  id: 'emp-1',
  fullName: 'Dawit Tadesse',
  email: 'dawit@aacpa.gov.et',
  phoneE164: '+251911223344',
  active: true,
  mustChangePassword: false,
  tokenVersion: 0,
  roles: [],
  permissions: permissions as AuthenticatedRequestUser['permissions'],
});

test('VisitsService handles partial unique index violation (P2002) cleanly as 409 Conflict', async () => {
  const prismaMock = {
    $transaction: async () => {
      throw new Prisma.PrismaClientKnownRequestError('Unique constraint failed', {
        code: 'P2002',
        clientVersion: '6.2.1',
      });
    },
  };
  const auditMock = { record: async () => undefined };
  const service = new VisitsService(prismaMock as never, auditMock as never);

  await assert.rejects(
    () =>
      service.startVisit(
        {
          permitNumber: 'AA-LK-2026-04182',
          siteName: 'Lemi Kura Annex',
          siteAddress: 'Ayat Road',
          subCity: 'Lemi Kura',
          woreda: '03',
          purpose: 'Slab inspection',
          moneyRequested: 500,
        },
        makeActor([PERMISSION_KEYS.VISITS_START]),
      ),
    ConflictException,
  );
});

test('VisitsService preserves originalStartedAt on timestamp correction and writes audit event', async () => {
  const originalStart = new Date('2026-12-02T05:42:00.000Z');
  const originalFinish = new Date('2026-12-02T07:10:00.000Z');
  const correctedStart = new Date('2026-12-02T05:30:00.000Z');

  let updatedData: Record<string, unknown> | undefined;
  let recordedAudit: Record<string, unknown> | undefined;

  const prismaMock = {
    siteVisitReport: {
      findUnique: async () => ({
        id: 'visit-1',
        employeeId: 'emp-1',
        startedAt: originalStart,
        finishedAt: originalFinish,
        originalStartedAt: null,
        originalFinishedAt: null,
        status: 'completed',
      }),
      update: async ({ data }: { data: Record<string, unknown> }) => {
        updatedData = data;
        return {
          id: 'visit-1',
          ticketNumber: 'LK-TKT-000001',
          employeeId: 'emp-1',
          employee: { id: 'emp-1', fullName: 'Dawit Tadesse', phoneE164: '+251911223344' },
          permitNumber: 'AA-BL-2026-04182',
          siteName: 'Bole Medhanialem Annex',
          siteAddress: 'Cameroon St',
          subCity: 'Bole',
          woreda: '03',
          purpose: 'Inspection',
          notes: null,
          completionNotes: null,
          status: 'completed',
          startedAt: correctedStart,
          finishedAt: originalFinish,
          cancelledAt: null,
          cancelReason: null,
          cancelledBy: null,
          forceClosedAt: null,
          forceCloseReason: null,
          forceClosedBy: null,
          correctedAt: new Date(),
          correctionReason: 'Missed clock sync',
          correctedBy: { id: 'admin-1', fullName: 'Tigist Alemu' },
          originalStartedAt: originalStart,
          originalFinishedAt: originalFinish,
          createdAt: originalStart,
          updatedAt: new Date(),
        };
      },
    },
  };

  const auditMock = {
    record: async (entry: Record<string, unknown>) => {
      recordedAudit = entry;
    },
  };

  const service = new VisitsService(prismaMock as never, auditMock as never);
  const res = await service.correctTimestamps(
    'visit-1',
    { startedAt: correctedStart.toISOString(), reason: 'Missed clock sync' },
    { ...makeActor([PERMISSION_KEYS.VISITS_CORRECT_TIME]), id: 'admin-1', fullName: 'Tigist Alemu' },
  );

  assert.equal((updatedData?.originalStartedAt as Date).toISOString(), originalStart.toISOString());
  assert.equal(res.originalStartedAt, originalStart.toISOString());
  assert.equal(recordedAudit?.action, 'VISIT_TIMESTAMPS_CORRECTED');
  assert.equal(recordedAudit?.reason, 'Missed clock sync');
});

test('VisitsService blocks non-owner finish attempt', async () => {
  const prismaMock = {
    siteVisitReport: {
      findUnique: async () => ({
        id: 'visit-1',
        employeeId: 'other-emp',
        status: 'in_progress',
      }),
    },
  };
  const service = new VisitsService(prismaMock as never, { record: async () => undefined } as never);
  await assert.rejects(
    () => service.finishVisit('visit-1', undefined, makeActor([PERMISSION_KEYS.VISITS_FINISH_OWN])),
    ForbiddenException,
  );
});

test('VisitsService listEmployeeWhereabouts shows on_site employees first and last known site for off_site', async () => {
  const now = new Date('2026-12-03T08:00:00.000Z');
  const prismaMock = {
    user: {
      findMany: async () => [
        {
          id: 'emp-off',
          fullName: 'Abebe Kebede',
          email: 'abebe@aacpa.gov.et',
          phoneE164: '+251911111111',
          active: true,
          siteVisitReports: [
            {
              id: 'v-old',
              ticketNumber: 'LK-TKT-000002',
              employeeId: 'emp-off',
              employee: { id: 'emp-off', fullName: 'Abebe Kebede', phoneE164: '+251911111111' },
              permitNumber: 'AA-LK-2026-01001',
              siteName: 'Summit Plaza',
              siteAddress: 'Summit Rd',
              subCity: 'Lemi Kura',
              woreda: '06',
              purpose: 'Follow-up',
              notes: null,
              completionNotes: null,
              status: 'completed',
              startedAt: now,
              finishedAt: now,
              cancelledAt: null,
              cancelReason: null,
              cancelledBy: null,
              forceClosedAt: null,
              forceCloseReason: null,
              forceClosedBy: null,
              correctedAt: null,
              correctionReason: null,
              correctedBy: null,
              originalStartedAt: null,
              originalFinishedAt: null,
              createdAt: now,
              updatedAt: now,
            },
          ],
        },
        {
          id: 'emp-on',
          fullName: 'Dawit Tadesse',
          email: 'dawit@aacpa.gov.et',
          phoneE164: '+251911223344',
          active: true,
          siteVisitReports: [
            {
              id: 'v-active',
              ticketNumber: 'LK-TKT-000003',
              employeeId: 'emp-on',
              employee: { id: 'emp-on', fullName: 'Dawit Tadesse', phoneE164: '+251911223344' },
              permitNumber: 'AA-LK-2026-04182',
              siteName: 'Ayat Commercial Block',
              siteAddress: 'Ayat Square',
              subCity: 'Lemi Kura',
              woreda: '03',
              purpose: 'Slab check',
              notes: null,
              completionNotes: null,
              status: 'in_progress',
              startedAt: now,
              finishedAt: null,
              cancelledAt: null,
              cancelReason: null,
              cancelledBy: null,
              forceClosedAt: null,
              forceCloseReason: null,
              forceClosedBy: null,
              correctedAt: null,
              correctionReason: null,
              correctedBy: null,
              originalStartedAt: null,
              originalFinishedAt: null,
              createdAt: now,
              updatedAt: now,
            },
          ],
        },
      ],
    },
  };

  const service = new VisitsService(prismaMock as never, { record: async () => undefined } as never);
  const res = await service.listEmployeeWhereabouts({ search: 'a' });
  assert.equal(res.total, 2);
  assert.equal(res.items[0]?.fullName, 'Dawit Tadesse');
  assert.equal(res.items[0]?.status, 'on_site');
  assert.equal(res.items[0]?.activeVisit?.siteName, 'Ayat Commercial Block');
  assert.equal(res.items[1]?.fullName, 'Abebe Kebede');
  assert.equal(res.items[1]?.status, 'off_site');
  assert.equal(res.items[1]?.lastVisit?.siteName, 'Summit Plaza');
});

test('VisitsService softDelete blocks in-progress visits and restore clears deletedAt', async () => {
  const now = new Date('2026-12-07T10:00:00.000Z');
  let rowState: {
    status: 'in_progress' | 'completed';
    deletedAt: Date | null;
    deletedById: string | null;
    deleteReason: string | null;
  } = {
    status: 'in_progress',
    deletedAt: null,
    deletedById: null,
    deleteReason: null,
  };

  const prismaMock = {
    siteVisitReport: {
      findUnique: async () => ({
        id: 'visit-1',
        ticketNumber: 'LK-TKT-000001',
        employeeId: 'emp-1',
        permitNumber: 'AA-LK-2026-04182',
        siteName: 'Ayat Commercial',
        siteAddress: 'Ayat Rd',
        subCity: 'Lemi Kura',
        woreda: '03',
        purpose: 'Slab check',
        notes: null,
        completionNotes: null,
        status: rowState.status,
        startedAt: now,
        finishedAt: rowState.status === 'completed' ? now : null,
        cancelledAt: null,
        cancelReason: null,
        cancelledBy: null,
        forceClosedAt: null,
        forceCloseReason: null,
        forceClosedBy: null,
        correctedAt: null,
        correctionReason: null,
        correctedBy: null,
        originalStartedAt: null,
        originalFinishedAt: null,
        deletedAt: rowState.deletedAt,
        deletedBy: null,
        deleteReason: rowState.deleteReason,
        projectStepId: null,
        projectStep: null,
        createdAt: now,
        updatedAt: now,
      }),
      update: async ({
        data,
      }: {
        data: { deletedAt: Date | null; deletedById: string | null; deleteReason: string | null };
      }) => {
        rowState = { ...rowState, ...data };
        return {
          id: 'visit-1',
          ticketNumber: 'LK-TKT-000001',
          employeeId: 'emp-1',
          employee: { id: 'emp-1', fullName: 'Dawit Tadesse', phoneE164: '+251911223344' },
          permitNumber: 'AA-LK-2026-04182',
          siteName: 'Ayat Commercial',
          siteAddress: 'Ayat Rd',
          subCity: 'Lemi Kura',
          woreda: '03',
          purpose: 'Slab check',
          notes: null,
          completionNotes: null,
          status: rowState.status,
          startedAt: now,
          finishedAt: now,
          cancelledAt: null,
          cancelReason: null,
          cancelledBy: null,
          forceClosedAt: null,
          forceCloseReason: null,
          forceClosedBy: null,
          correctedAt: null,
          correctionReason: null,
          correctedBy: null,
          originalStartedAt: null,
          originalFinishedAt: null,
          deletedAt: rowState.deletedAt,
          deletedBy: rowState.deletedById ? { id: rowState.deletedById, fullName: 'Admin User' } : null,
          deleteReason: rowState.deleteReason,
          projectStepId: null,
          projectStep: null,
          createdAt: now,
          updatedAt: now,
        };
      },
    },
  };

  const adminActor = makeActor([PERMISSION_KEYS.VISITS_DELETE, PERMISSION_KEYS.VISITS_RESTORE]);
  const service = new VisitsService(prismaMock as never, { record: async () => undefined } as never);

  // Active in-progress visit cannot be soft-deleted
  await assert.rejects(() => service.softDelete('visit-1', 'Duplicate', adminActor), ConflictException);

  // Completed visit can be soft-deleted and restored
  rowState.status = 'completed';
  const deleted = await service.softDelete('visit-1', 'Duplicate entry', adminActor);
  assert.ok(deleted.deletedAt);
  assert.equal(deleted.deleteReason, 'Duplicate entry');

  const restored = await service.restore('visit-1', adminActor);
  assert.equal(restored.deletedAt, null);
  assert.equal(restored.deleteReason, null);
});

test('VisitsService permanentDelete removes soft-deleted visit report forever', async () => {
  let permanentlyRemoved = false;
  const prismaMock = {
    siteVisitReport: {
      findUnique: async () => ({
        id: 'visit-trash',
        ticketNumber: 'LK-TKT-000044',
        permitNumber: 'AA-LK-2026-009',
        deletedAt: new Date('2026-12-08T12:00:00.000Z'),
      }),
      delete: async () => {
        permanentlyRemoved = true;
        return { id: 'visit-trash' };
      },
    },
  };

  const service = new VisitsService(prismaMock as never, { record: async () => undefined } as never);
  const res = await service.permanentDelete(
    'visit-trash',
    makeActor([PERMISSION_KEYS.VISITS_PERMANENT_DELETE]),
  );
  assert.equal(res.deleted, true);
  assert.equal(permanentlyRemoved, true);
});

test('VisitsService getById enforces own vs read_all permissions and audits VISIT_REPORT_VIEWED', async () => {
  const now = new Date('2026-12-08T12:00:00.000Z');
  const recorded: string[] = [];
  const prismaMock = {
    siteVisitReport: {
      findUnique: async () => ({
        id: 'visit-42',
        ticketNumber: 'LK-TKT-000042',
        employeeId: 'owner-1',
        employee: { id: 'owner-1', fullName: 'Owner Employee', phoneE164: '+251911000042' },
        permitNumber: 'AA-LK-2026-042',
        siteName: 'Site 42',
        siteAddress: 'Ayat Rd',
        subCity: 'Lemi Kura',
        woreda: '04',
        purpose: 'Inspection',
        notes: null,
        completionNotes: null,
        status: 'completed',
        startedAt: now,
        finishedAt: now,
        cancelledAt: null,
        cancelReason: null,
        cancelledBy: null,
        forceClosedAt: null,
        forceCloseReason: null,
        forceClosedBy: null,
        correctedAt: null,
        correctionReason: null,
        correctedBy: null,
        originalStartedAt: null,
        originalFinishedAt: null,
        deletedAt: null,
        deletedBy: null,
        deleteReason: null,
        projectStepId: null,
        projectStep: null,
        createdAt: now,
        updatedAt: now,
      }),
    },
  };

  const service = new VisitsService(prismaMock as never, {
    record: async (entry: { action: string }) => {
      recorded.push(entry.action);
    },
  } as never);

  const otherEmployee = makeActor([PERMISSION_KEYS.VISITS_READ_OWN]);
  await assert.rejects(() => service.getById('visit-42', otherEmployee), ForbiddenException);

  const officer = { ...makeActor([PERMISSION_KEYS.VISITS_READ_ALL]), id: 'officer-1' };
  const result = await service.getById('visit-42', officer);
  assert.equal(result.ticketNumber, 'LK-TKT-000042');
  // Second view within 60s should be deduplicated
  await service.getById('visit-42', officer);
  assert.deepEqual(recorded, ['VISIT_REPORT_VIEWED']);
});
