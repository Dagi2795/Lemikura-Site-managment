-- Seed projects.update permission safely without affecting existing data
INSERT INTO "Permission" ("id", "code", "category", "description")
VALUES (
    'perm_projects_update',
    'projects.update',
    'Projects',
    'Edit project details and adjust number of inspection steps'
)
ON CONFLICT ("code") DO NOTHING;

INSERT INTO "RolePermission" ("roleId", "permissionId")
SELECT r."id", p."id"
FROM "Role" r
JOIN "Permission" p ON p."code" = 'projects.update'
WHERE r."name" IN ('Super Admin', 'Admin', 'Office Officer')
ON CONFLICT ("roleId", "permissionId") DO NOTHING;
