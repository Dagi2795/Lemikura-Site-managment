-- Create atomic Postgres sequences for 6-digit zero-padded ticket & project numbers
CREATE SEQUENCE IF NOT EXISTS "project_code_seq" START WITH 1 INCREMENT BY 1;
CREATE SEQUENCE IF NOT EXISTS "visit_ticket_seq" START WITH 1 INCREMENT BY 1;

-- Add projectCode and soft-delete columns on Project cleanly
ALTER TABLE "Project" ADD COLUMN "projectCode" TEXT;
ALTER TABLE "Project" ADD COLUMN "deletedAt" TIMESTAMPTZ(3);
ALTER TABLE "Project" ADD COLUMN "deletedById" TEXT;
ALTER TABLE "Project" ADD COLUMN "deleteReason" TEXT;

WITH numbered_projects AS (
    SELECT "id", row_number() OVER (ORDER BY "createdAt" ASC, "id" ASC) AS rn
    FROM "Project"
    WHERE "projectCode" IS NULL
)
UPDATE "Project" p
SET "projectCode" = 'LK-PRJ-' || lpad(np.rn::text, 6, '0')
FROM numbered_projects np
WHERE p."id" = np."id";

SELECT setval(
    'project_code_seq',
    GREATEST(COALESCE((SELECT MAX(substring("projectCode" FROM '(\d+)$')::bigint) FROM "Project"), 0), 1),
    EXISTS (SELECT 1 FROM "Project")
);

ALTER TABLE "Project" ALTER COLUMN "projectCode" SET NOT NULL;

-- Add soft-delete columns on ProjectStep cleanly
ALTER TABLE "ProjectStep" ADD COLUMN "deletedAt" TIMESTAMPTZ(3);
ALTER TABLE "ProjectStep" ADD COLUMN "deletedById" TEXT;
ALTER TABLE "ProjectStep" ADD COLUMN "deleteReason" TEXT;

-- Add ticketNumber and soft-delete columns on SiteVisitReport cleanly
ALTER TABLE "SiteVisitReport" ADD COLUMN "ticketNumber" TEXT;
ALTER TABLE "SiteVisitReport" ADD COLUMN "deletedAt" TIMESTAMPTZ(3);
ALTER TABLE "SiteVisitReport" ADD COLUMN "deletedById" TEXT;
ALTER TABLE "SiteVisitReport" ADD COLUMN "deleteReason" TEXT;

WITH numbered_visits AS (
    SELECT "id", row_number() OVER (ORDER BY "createdAt" ASC, "id" ASC) AS rn
    FROM "SiteVisitReport"
    WHERE "ticketNumber" IS NULL
)
UPDATE "SiteVisitReport" v
SET "ticketNumber" = 'LK-TKT-' || lpad(nv.rn::text, 6, '0')
FROM numbered_visits nv
WHERE v."id" = nv."id";

SELECT setval(
    'visit_ticket_seq',
    GREATEST(COALESCE((SELECT MAX(substring("ticketNumber" FROM '(\d+)$')::bigint) FROM "SiteVisitReport"), 0), 1),
    EXISTS (SELECT 1 FROM "SiteVisitReport")
);

ALTER TABLE "SiteVisitReport" ALTER COLUMN "ticketNumber" SET NOT NULL;

-- Scale & uniqueness indexes
CREATE UNIQUE INDEX "Project_projectCode_key" ON "Project"("projectCode");
CREATE INDEX "Project_deletedAt_createdAt_idx" ON "Project"("deletedAt", "createdAt");
CREATE INDEX "Project_woreda_idx" ON "Project"("woreda");

CREATE INDEX "ProjectStep_projectId_deletedAt_idx" ON "ProjectStep"("projectId", "deletedAt");

CREATE UNIQUE INDEX "SiteVisitReport_ticketNumber_key" ON "SiteVisitReport"("ticketNumber");
CREATE INDEX "SiteVisitReport_deletedAt_startedAt_idx" ON "SiteVisitReport"("deletedAt", "startedAt");

-- Soft-delete actor foreign keys
ALTER TABLE "Project" ADD CONSTRAINT "Project_deletedById_fkey" FOREIGN KEY ("deletedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "ProjectStep" ADD CONSTRAINT "ProjectStep_deletedById_fkey" FOREIGN KEY ("deletedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "SiteVisitReport" ADD CONSTRAINT "SiteVisitReport_deletedById_fkey" FOREIGN KEY ("deletedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Seed soft-delete and restore permissions safely
INSERT INTO "Permission" ("id", "code", "category", "description")
VALUES
    ('perm_projects_delete', 'projects.delete', 'Projects', 'Soft-delete projects and inspection steps (move to Trash)'),
    ('perm_projects_restore', 'projects.restore', 'Projects', 'View Trash and restore soft-deleted projects and steps'),
    ('perm_visits_delete', 'visits.delete', 'Site Visits (Governance)', 'Soft-delete closed site visit reports (move to Trash)'),
    ('perm_visits_restore', 'visits.restore', 'Site Visits (Governance)', 'View Trash and restore soft-deleted site visit reports')
ON CONFLICT ("code") DO NOTHING;

INSERT INTO "RolePermission" ("roleId", "permissionId")
SELECT r."id", p."id"
FROM "Role" r
JOIN "Permission" p ON p."code" IN ('projects.delete', 'projects.restore', 'visits.delete', 'visits.restore')
WHERE r."name" IN ('Super Admin', 'Admin')
ON CONFLICT ("roleId", "permissionId") DO NOTHING;
