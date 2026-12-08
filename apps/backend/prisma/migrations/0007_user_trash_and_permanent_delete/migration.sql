-- Add soft-delete Trash metadata to User accounts (preserving linked visits & projects)
ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "deletedAt" TIMESTAMPTZ(3);
ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "deletedById" TEXT;
ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "deleteReason" TEXT;

CREATE INDEX IF NOT EXISTS "User_deletedAt_createdAt_idx" ON "User"("deletedAt", "createdAt");

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'User_deletedById_fkey') THEN
    ALTER TABLE "User"
      ADD CONSTRAINT "User_deletedById_fkey"
      FOREIGN KEY ("deletedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;

-- Seed Trash and Permanent Delete permissions across Users, Roles, Visits, and Projects
INSERT INTO "Permission" ("id", "code", "category", "description")
VALUES
  (
    'perm_users_delete',
    'users.delete',
    'Users',
    'Soft-delete users (move to Trash without deleting their visits or projects)'
  ),
  (
    'perm_users_restore',
    'users.restore',
    'Users',
    'View Trash and restore soft-deleted users'
  ),
  (
    'perm_users_permanent_delete',
    'users.permanent_delete',
    'Users',
    'Permanently delete users from Trash'
  ),
  (
    'perm_roles_delete',
    'roles.delete',
    'Roles',
    'Permanently delete custom non-system roles'
  ),
  (
    'perm_visits_permanent_delete',
    'visits.permanent_delete',
    'Site Visits (Governance)',
    'Permanently delete site visit reports from Trash'
  ),
  (
    'perm_projects_permanent_delete',
    'projects.permanent_delete',
    'Projects',
    'Permanently delete projects and steps from Trash'
  )
ON CONFLICT ("code") DO NOTHING;

INSERT INTO "RolePermission" ("roleId", "permissionId")
SELECT r."id", p."id"
FROM "Role" r
JOIN "Permission" p ON p."code" IN ('users.delete', 'users.restore', 'roles.delete')
WHERE r."name" IN ('Super Admin', 'Admin')
ON CONFLICT ("roleId", "permissionId") DO NOTHING;

INSERT INTO "RolePermission" ("roleId", "permissionId")
SELECT r."id", p."id"
FROM "Role" r
JOIN "Permission" p ON p."code" IN ('users.permanent_delete', 'visits.permanent_delete', 'projects.permanent_delete')
WHERE r."name" = 'Super Admin'
ON CONFLICT ("roleId", "permissionId") DO NOTHING;
