-- Seed projects.update_step permission safely without affecting existing data
INSERT INTO "Permission" ("id", "code", "category", "description")
VALUES (
    'perm_projects_update_step',
    'projects.update_step',
    'Projects',
    'Edit or rename inspection steps on projects'
)
ON CONFLICT ("code") DO NOTHING;

INSERT INTO "RolePermission" ("roleId", "permissionId")
SELECT r."id", p."id"
FROM "Role" r
JOIN "Permission" p ON p."code" = 'projects.update_step'
WHERE r."name" IN ('Super Admin', 'Admin', 'Office Officer')
ON CONFLICT ("roleId", "permissionId") DO NOTHING;
