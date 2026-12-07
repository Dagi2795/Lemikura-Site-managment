-- CreateTable
CREATE TABLE "Project" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "permitNumber" TEXT NOT NULL,
    "siteAddress" TEXT NOT NULL,
    "subCity" TEXT NOT NULL,
    "woreda" TEXT NOT NULL,
    "totalSteps" INTEGER NOT NULL,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "Project_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ProjectStep" (
    "id" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "stepNumber" INTEGER NOT NULL,
    "title" TEXT NOT NULL,

    CONSTRAINT "ProjectStep_pkey" PRIMARY KEY ("id")
);

-- AlterTable
ALTER TABLE "SiteVisitReport" ADD COLUMN "projectStepId" TEXT;

-- CreateIndex
CREATE INDEX "Project_permitNumber_idx" ON "Project"("permitNumber");

-- CreateIndex
CREATE INDEX "Project_createdById_idx" ON "Project"("createdById");

-- CreateIndex
CREATE INDEX "ProjectStep_projectId_idx" ON "ProjectStep"("projectId");

-- CreateIndex
CREATE UNIQUE INDEX "ProjectStep_projectId_stepNumber_key" ON "ProjectStep"("projectId", "stepNumber");

-- CreateIndex
CREATE INDEX "SiteVisitReport_projectStepId_idx" ON "SiteVisitReport"("projectStepId");

-- AddForeignKey
ALTER TABLE "SiteVisitReport" ADD CONSTRAINT "SiteVisitReport_projectStepId_fkey" FOREIGN KEY ("projectStepId") REFERENCES "ProjectStep"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Project" ADD CONSTRAINT "Project_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProjectStep" ADD CONSTRAINT "ProjectStep_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Seed project permissions into catalog and existing default roles safely
INSERT INTO "Permission" ("id", "code", "category", "description")
VALUES
    ('perm_projects_read', 'projects.read', 'Projects', 'View construction projects, inspection steps, and progress'),
    ('perm_projects_create', 'projects.create', 'Projects', 'Create multi-step inspection projects')
ON CONFLICT ("code") DO NOTHING;

INSERT INTO "RolePermission" ("roleId", "permissionId")
SELECT r."id", p."id"
FROM "Role" r
JOIN "Permission" p ON p."code" IN ('projects.read', 'projects.create')
WHERE r."name" IN ('Super Admin', 'Admin', 'Office Officer', 'Employee')
ON CONFLICT ("roleId", "permissionId") DO NOTHING;
