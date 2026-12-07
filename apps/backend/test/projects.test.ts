import assert from 'node:assert/strict';
import test from 'node:test';
import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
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
    PERMISSION_KEYS.VISITS_START,
  ],
};

test('ProjectsService creates N steps and computes 0-100% graphical progress accurately', async () => {
  const now = new Date('2026-12-07T10:00:00.000Z');
  let capturedStepsCount = 0;

  const prismaMock = {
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
          projectStepId: 'step-1',
        },
        actor,
      ),
    ConflictException,
  );
});
