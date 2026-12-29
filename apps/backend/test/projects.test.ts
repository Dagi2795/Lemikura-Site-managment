import assert from 'node:assert/strict';
import test from 'node:test';
import { BadRequestException, ConflictException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { PERMISSION_KEYS } from '@repo/shared-types';
import type { AuthenticatedRequestUser } from '../src/common/decorators/auth.decorators';
import { ProjectsService } from '../src/projects/projects.service';
import { VisitsService } from '../src/visits/visits.service';

const actor: AuthenticatedRequestUser = {
  id: 'user-1',
  fullName: 'Rahel Girma',
  email: 'rahel@aacpa.gov.et',
  phoneE164: '+251911223344',
  active: true,
  mustChangePassword: false,
  tokenVersion: 0,
  roles: [],
  permissions: [
    PERMISSION_KEYS.PROJECTS_CREATE,
    PERMISSION_KEYS.PROJECTS_READ,
    PERMISSION_KEYS.PROJECTS_UPDATE,
    PERMISSION_KEYS.PROJECTS_UPDATE_STEP,
    PERMISSION_KEYS.PROJECTS_DELETE,
    PERMISSION_KEYS.PROJECTS_RESTORE,
    PERMISSION_KEYS.VISITS_START,
  ],
};

test('ProjectsService creates N steps and computes 0-100% graphical progress accurately', async () => {
  const now = new Date('2026-12-07T10:00:00.000Z');
  let capturedStepsCount = 0;

  const prismaMock = {
    $transaction: async (ops: Array<Promise<unknown>>) => Promise.all(ops),
    project: {
      create: async ({ data }: { data: { steps: { create: Array<{ stepNumber: number; title: string }> } } }) => {
        capturedStepsCount = data.steps.create.length;
        return {
          id: 'proj-1',
          name: 'Ayat Tower Inspection',
          permitNumber: 'AA-LK-2026-100',
          siteAddress: 'Ayat Block 4',
          subCity: 'Lemi Kura',
          woreda: '03',
          totalSteps: 10,
          createdById: 'user-1',
          createdBy: { id: 'user-1', fullName: 'Rahel Girma' },
          createdAt: now,
          updatedAt: now,
          steps: data.steps.create.map((s, idx) => ({
            id: `step-${s.stepNumber}`,
            projectId: 'proj-1',
            stepNumber: s.stepNumber,
            title: s.title,
            visits:
              idx < 3
                ? [
                    {
                      id: `v-${idx}`,
                      employeeId: 'user-1',
                      employee: { id: 'user-1', fullName: 'Rahel Girma', phoneE164: '+251911223344' },
                      permitNumber: 'AA-LK-2026-100',
                      siteName: 'Ayat Tower Inspection',
                      siteAddress: 'Ayat Block 4',
                      subCity: 'Lemi Kura',
                      woreda: '03',
                      purpose: s.title,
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
                      projectStepId: `step-${s.stepNumber}`,
                      projectStep: null,
                      createdAt: now,
                      updatedAt: now,
                    },
                  ]
                : [],
          })),
        };
      },
      findUnique: async () => null,
    },
  };

  const auditMock = { record: async () => undefined };
  const service = new ProjectsService(prismaMock as never, auditMock as never);

  const created = await service.create(
    {
      name: 'Ayat Tower Inspection',
      permitNumber: 'AA-LK-2026-100',
      siteAddress: 'Ayat Block 4',
      subCity: 'Lemi Kura',
      woreda: '03',
      totalSteps: 10,
    },
    actor,
  );

  assert.equal(capturedStepsCount, 10);
  assert.equal(created.totalSteps, 10);
  assert.equal(created.completedSteps, 3);
  assert.equal(created.progressPercent, 30);
  assert.equal(created.steps[0]?.status, 'completed');
  assert.equal(created.steps[3]?.status, 'pending');

  await assert.rejects(() => service.getById('missing'), NotFoundException);
  await assert.rejects(
    () =>
      service.create(
        {
          name: 'Other Subcity',
          permitNumber: 'AA-BL-1',
          siteAddress: 'Bole',
          subCity: 'Bole',
          woreda: '01',
          totalSteps: 5,
        },
        actor,
      ),
    BadRequestException,
  );
});

test('VisitsService blocks starting a second visit on an already completed or active project step', async () => {
  const prismaMock = {
    projectStep: {
      findUnique: async () => ({
        id: 'step-1',
        visits: [{ id: 'visit-existing', status: 'completed' }],
      }),
    },
  };
  const auditMock = { record: async () => undefined };
  const visitsService = new VisitsService(prismaMock as never, auditMock as never);

  await assert.rejects(
    () =>
      visitsService.startVisit(
        {
          permitNumber: 'AA-LK-2026-100',
          siteName: 'Ayat Tower Inspection',
          siteAddress: 'Ayat Block 4',
          subCity: 'Lemi Kura',
          woreda: '03',
          purpose: 'Step 1',
          moneyRequested: 500,
          projectStepId: 'step-1',
        },
        actor,
      ),
    ConflictException,
  );
});

test('ProjectsService renames a project step cleanly and audits the previous and new titles', async () => {
  const now = new Date('2026-12-07T12:00:00.000Z');
  let stepTitle = 'Step 1';
  const capturedAudits: Array<{ action: string; metadata?: Record<string, unknown> }> = [];

  const prismaMock = {
    $transaction: async (ops: Array<Promise<unknown>>) => Promise.all(ops),
    projectStep: {
      findFirst: async ({ where }: { where: { id: string; projectId: string } }) =>
        where.id === 'step-1' && where.projectId === 'proj-1'
          ? { id: 'step-1', projectId: 'proj-1', stepNumber: 1, title: stepTitle }
          : null,
      update: async ({ data }: { data: { title: string } }) => {
        stepTitle = data.title;
        return { id: 'step-1', title: stepTitle };
      },
    },
    project: {
      update: async () => ({ id: 'proj-1' }),
      findUnique: async ({ where }: { where: { id: string } }) =>
        where.id === 'proj-1'
          ? {
              id: 'proj-1',
              name: 'Ayat Tower Inspection',
              permitNumber: 'AA-LK-2026-100',
              siteAddress: 'Ayat Block 4',
              subCity: 'Lemi Kura',
              woreda: '03',
              totalSteps: 1,
              createdById: 'user-1',
              createdBy: { id: 'user-1', fullName: 'Rahel Girma' },
              createdAt: now,
              updatedAt: now,
              steps: [
                {
                  id: 'step-1',
                  projectId: 'proj-1',
                  stepNumber: 1,
                  title: stepTitle,
                  visits: [],
                },
              ],
            }
          : null,
    },
  };

  const auditMock = {
    record: async (entry: { action: string; metadata?: Record<string, unknown> }) => {
      capturedAudits.push(entry);
    },
  };
  const service = new ProjectsService(prismaMock as never, auditMock as never);

  const updated = await service.renameStep('proj-1', 'step-1', '  Foundation Pouring  ', actor);
  assert.equal(updated.steps[0]?.title, 'Foundation Pouring');
  assert.equal(capturedAudits[0]?.action, 'PROJECT_STEP_RENAMED');
  assert.equal(capturedAudits[0]?.metadata?.previousTitle, 'Step 1');
  assert.equal(capturedAudits[0]?.metadata?.newTitle, 'Foundation Pouring');

  await assert.rejects(
    () => service.renameStep('proj-1', 'missing-step', 'Slab Work', actor),
    NotFoundException,
  );
});

test('ProjectsService updates project details, adds/removes empty steps, and blocks removing visited steps', async () => {
  const now = new Date('2026-12-07T12:30:00.000Z');
  let projectRow = {
    id: 'proj-1',
    name: 'Ayat Tower',
    permitNumber: 'AA-LK-2026-100',
    siteAddress: 'Ayat Block 4',
    subCity: 'Lemi Kura',
    woreda: '03',
    totalSteps: 3,
    createdById: 'user-1',
    createdBy: { id: 'user-1', fullName: 'Rahel Girma' },
    createdAt: now,
    updatedAt: now,
  };
  let stepRows: Array<{
    id: string;
    projectId: string;
    stepNumber: number;
    title: string;
    visits: Array<{ id: string }>;
  }> = [
    { id: 's-1', projectId: 'proj-1', stepNumber: 1, title: 'Step 1', visits: [{ id: 'v-1' }] },
    { id: 's-2', projectId: 'proj-1', stepNumber: 2, title: 'Step 2', visits: [] },
    { id: 's-3', projectId: 'proj-1', stepNumber: 3, title: 'Step 3', visits: [] },
  ];
  const capturedAudits: Array<{ action: string; metadata?: Record<string, unknown> }> = [];

  const txMock = {
    projectStep: {
      createMany: async ({
        data,
      }: {
        data: Array<{ projectId: string; stepNumber: number; title: string }>;
      }) => {
        for (const item of data) {
          stepRows.push({
            id: `s-${item.stepNumber}`,
            projectId: item.projectId,
            stepNumber: item.stepNumber,
            title: item.title,
            visits: [],
          });
        }
        return { count: data.length };
      },
      deleteMany: async ({
        where,
      }: {
        where: { projectId: string; id?: { in: string[] }; stepNumber?: { gt: number } };
      }) => {
        const before = stepRows.length;
        if (where.id?.in) {
          stepRows = stepRows.filter((s) => !where.id!.in.includes(s.id));
        } else if (where.stepNumber?.gt !== undefined) {
          stepRows = stepRows.filter((s) => s.stepNumber <= where.stepNumber!.gt);
        }
        return { count: before - stepRows.length };
      },
    },
    project: {
      update: async ({ data }: { data: Partial<typeof projectRow> }) => {
        projectRow = { ...projectRow, ...data };
        return projectRow;
      },
    },
  };

  const prismaMock = {
    $transaction: async <T>(cb: (tx: typeof txMock) => Promise<T>) => cb(txMock),
    project: {
      findUnique: async ({
        where,
        include,
      }: {
        where: { id: string };
        include?: { steps?: { include?: { visits?: { select?: unknown } } } };
      }) => {
        if (where.id !== 'proj-1') return null;
        const countOnlyVisits = Boolean(include?.steps?.include?.visits?.select);
        return {
          ...projectRow,
          steps: stepRows.map((s) => ({
            ...s,
            visits: countOnlyVisits ? s.visits : [],
          })),
        };
      },
    },
  };

  const auditMock = {
    record: async (entry: { action: string; metadata?: Record<string, unknown> }) => {
      capturedAudits.push(entry);
    },
  };

  const service = new ProjectsService(prismaMock as never, auditMock as never);

  // Increasing 3 -> 5 adds Step 4 and Step 5
  const expanded = await service.update(
    'proj-1',
    { name: 'Ayat Tower Phase 2', totalSteps: 5 },
    actor,
  );
  assert.equal(expanded.name, 'Ayat Tower Phase 2');
  assert.equal(expanded.totalSteps, 5);
  assert.equal(expanded.steps.length, 5);
  assert.equal(expanded.steps[4]?.title, 'Step 5');
  assert.equal(capturedAudits[0]?.action, 'PROJECT_UPDATED');
  assert.equal(capturedAudits[0]?.metadata?.stepsAdded, 2);

  // Reducing 5 -> 2 removes empty Steps 3..5 cleanly
  const shrunk = await service.update('proj-1', { totalSteps: 2 }, actor);
  assert.equal(shrunk.totalSteps, 2);
  assert.equal(shrunk.steps.length, 2);

  // Trying to reduce 2 -> 0 or below visited Step 1 triggers ConflictException
  stepRows[1] = { id: 's-2', projectId: 'proj-1', stepNumber: 2, title: 'Step 2', visits: [{ id: 'v-2' }] };
  assert.rejects(() => service.update('proj-1', { totalSteps: 1 }, actor), ConflictException);
});

test('ProjectsService softDelete and restore preserve data cleanly and adjust deleted steps', async () => {
  const now = new Date('2026-12-07T14:00:00.000Z');
  let projectDeletedAt: Date | null = null;
  let projectDeleteReason: string | null = null;
  let stepDeletedAt: Date | null = null;
  let totalSteps = 2;

  const prismaMock = {
    $transaction: async (ops: Array<Promise<unknown>>) => Promise.all(ops),
    project: {
      findUnique: async () => ({
        id: 'proj-1',
        projectCode: 'LK-PRJ-000001',
        name: 'Ayat Tower',
        permitNumber: 'AA-LK-2026-100',
        siteAddress: 'Ayat Block 4',
        subCity: 'Lemi Kura',
        woreda: '03',
        totalSteps,
        createdById: 'user-1',
        createdBy: { id: 'user-1', fullName: 'Rahel Girma' },
        deletedAt: projectDeletedAt,
        deletedBy: projectDeletedAt ? { id: 'user-1', fullName: 'Rahel Girma' } : null,
        deleteReason: projectDeleteReason,
        createdAt: now,
        updatedAt: now,
        steps: [
          {
            id: 's-1',
            projectId: 'proj-1',
            stepNumber: 1,
            title: 'Step 1',
            deletedAt: null,
            deletedBy: null,
            deleteReason: null,
            visits: [],
          },
          {
            id: 's-2',
            projectId: 'proj-1',
            stepNumber: 2,
            title: 'Step 2',
            deletedAt: stepDeletedAt,
            deletedBy: stepDeletedAt ? { id: 'user-1', fullName: 'Rahel Girma' } : null,
            deleteReason: null,
            visits: [],
          },
        ],
      }),
      update: async ({
        data,
      }: {
        data: { deletedAt?: Date | null; deleteReason?: string | null; totalSteps?: number };
      }) => {
        if ('deletedAt' in data) projectDeletedAt = data.deletedAt ?? null;
        if ('deleteReason' in data) projectDeleteReason = data.deleteReason ?? null;
        if (typeof data.totalSteps === 'number') totalSteps = data.totalSteps;
        return {
          id: 'proj-1',
          projectCode: 'LK-PRJ-000001',
          name: 'Ayat Tower',
          permitNumber: 'AA-LK-2026-100',
          siteAddress: 'Ayat Block 4',
          subCity: 'Lemi Kura',
          woreda: '03',
          totalSteps,
          createdById: 'user-1',
          createdBy: { id: 'user-1', fullName: 'Rahel Girma' },
          deletedAt: projectDeletedAt,
          deletedBy: projectDeletedAt ? { id: 'user-1', fullName: 'Rahel Girma' } : null,
          deleteReason: projectDeleteReason,
          createdAt: now,
          updatedAt: now,
          steps: [],
        };
      },
    },
    projectStep: {
      findFirst: async ({ where }: { where: { id: string } }) =>
        where.id === 's-2'
          ? { id: 's-2', projectId: 'proj-1', stepNumber: 2, title: 'Step 2', deletedAt: stepDeletedAt, visits: [] }
          : null,
      count: async () => (stepDeletedAt ? 1 : 2),
      update: async ({ data }: { data: { deletedAt: Date | null } }) => {
        stepDeletedAt = data.deletedAt;
        return { id: 's-2', deletedAt: stepDeletedAt };
      },
    },
  };

  const service = new ProjectsService(prismaMock as never, { record: async () => undefined } as never);

  const stepDeleted = await service.softDeleteStep('proj-1', 's-2', 'Not needed', actor);
  assert.equal(stepDeleted.steps.length, 1);
  assert.equal(stepDeleted.deletedSteps?.length, 1);

  const stepRestored = await service.restoreStep('proj-1', 's-2', actor);
  assert.equal(stepRestored.steps.length, 2);
  assert.equal(stepRestored.deletedSteps?.length, 0);

  const deletedProj = await service.softDelete('proj-1', 'Archived', actor);
  assert.ok(deletedProj.deletedAt);
  assert.equal(deletedProj.deleteReason, 'Archived');

  const restoredProj = await service.restore('proj-1', actor);
  assert.equal(restoredProj.deletedAt, null);
});

test('ProjectsService scopes list and getById to creator unless actor holds projects.read_all', async () => {
  const now = new Date('2026-12-08T08:00:00.000Z');
  let capturedWhere: Record<string, unknown> | undefined;

  const prismaMock = {
    $transaction: async (ops: Array<Promise<unknown>>) => Promise.all(ops),
    project: {
      findMany: async ({ where }: { where: Record<string, unknown> }) => {
        capturedWhere = where;
        return [];
      },
      count: async () => 0,
      findUnique: async () => ({
        id: 'proj-other',
        projectCode: 'LK-PRJ-000009',
        name: 'Other Officer Site',
        permitNumber: 'AA-LK-2026-999',
        siteAddress: 'Bole Arabsa',
        subCity: 'Lemi Kura',
        woreda: '09',
        totalSteps: 1,
        createdById: 'user-other',
        createdBy: { id: 'user-other', fullName: 'Dawit Kebede' },
        deletedAt: null,
        deletedBy: null,
        deleteReason: null,
        createdAt: now,
        updatedAt: now,
        steps: [
          {
            id: 's-other-1',
            projectId: 'proj-other',
            stepNumber: 1,
            title: 'Step 1',
            deletedAt: null,
            deletedBy: null,
            deleteReason: null,
            visits: [],
          },
        ],
      }),
    },
  };

  const service = new ProjectsService(prismaMock as never, { record: async () => undefined } as never);

  // Employee without projects.read_all gets scoped list & ForbiddenException on another user's project
  await service.list({}, actor);
  assert.equal(capturedWhere?.createdById, 'user-1');
  await assert.rejects(() => service.getById('proj-other', actor), ForbiddenException);

  // Officer with projects.read_all sees all creators unless mineOnly is explicitly requested
  const officerActor: AuthenticatedRequestUser = {
    ...actor,
    id: 'officer-1',
    permissions: [...actor.permissions, PERMISSION_KEYS.PROJECTS_READ_ALL],
  };
  await service.list({}, officerActor);
  assert.equal(capturedWhere?.createdById, undefined);

  const fetched = await service.getById('proj-other', officerActor);
  assert.equal(fetched.id, 'proj-other');
  assert.equal(fetched.createdById, 'user-other');
});

test('ProjectsService permanentDelete requires Trash state before removing record forever', async () => {
  let deletedAt: Date | null = null;
  let permanentlyRemoved = false;

  const prismaMock = {
    project: {
      findUnique: async () => ({
        id: 'proj-del',
        projectCode: 'LK-PRJ-000012',
        name: 'Trash Site',
        createdById: 'user-1',
        deletedAt,
      }),
      delete: async () => {
        permanentlyRemoved = true;
        return { id: 'proj-del' };
      },
    },
  };

  const service = new ProjectsService(prismaMock as never, { record: async () => undefined } as never);
  await assert.rejects(() => service.permanentDelete('proj-del', actor), BadRequestException);

  deletedAt = new Date('2026-12-08T12:00:00.000Z');
  const res = await service.permanentDelete('proj-del', actor);
  assert.equal(res.deleted, true);
  assert.equal(permanentlyRemoved, true);
});
