-- Seed projects.read_all permission so officers/managers see all projects while employees see their own by default
INSERT INTO "Permission" ("id", "code", "category", "description")
VALUES (
    'perm_projects_read_all',
    'projects.read_all',
    'Projects',
    'View all projects and statuses across all employees (officers & managers)'
)
ON CONFLICT ("code") DO NOTHING;

UPDATE "Permission"
SET "description" = 'View own created projects, inspection steps, and progress'
WHERE "code" = 'projects.read';

INSERT INTO "RolePermission" ("roleId", "permissionId")
SELECT r."id", p."id"
FROM "Role" r
JOIN "Permission" p ON p."code" = 'projects.read_all'
WHERE r."name" IN ('Super Admin', 'Admin', 'Office Officer')
ON CONFLICT ("roleId", "permissionId") DO NOTHING;
