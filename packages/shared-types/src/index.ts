export const APP_NAME = 'Lemikura Site' as const;

export const DISPLAY_TIMEZONE = 'Africa/Addis_Ababa' as const;

export const DEFAULT_COUNTRY_CODE = '+251' as const;

export const DEFAULT_SUB_CITY = 'Lemi Kura' as const;

export const ADDIS_ABABA_SUB_CITIES = ['Lemi Kura'] as const;

export type AddisAbabaSubCity = (typeof ADDIS_ABABA_SUB_CITIES)[number];

export const SYSTEM_ROLE_NAMES = {
  SUPER_ADMIN: 'Super Admin',
  ADMIN: 'Admin',
  OFFICE_OFFICER: 'Office Officer',
  EMPLOYEE: 'Employee',
} as const;

export const PERMISSION_KEYS = {
  USERS_READ: 'users.read',
  USERS_CREATE: 'users.create',
  USERS_UPDATE: 'users.update',
  USERS_DEACTIVATE: 'users.deactivate',
  USERS_RESET_PASSWORD: 'users.reset_password',
  USERS_ASSIGN_ROLES: 'users.assign_roles',
  USERS_DELETE: 'users.delete',
  USERS_RESTORE: 'users.restore',
  USERS_PERMANENT_DELETE: 'users.permanent_delete',

  ROLES_READ: 'roles.read',
  ROLES_CREATE: 'roles.create',
  ROLES_UPDATE: 'roles.update',
  ROLES_DISABLE: 'roles.disable',
  ROLES_MANAGE_PERMISSIONS: 'roles.manage_permissions',
  ROLES_DELETE: 'roles.delete',

  PERMISSIONS_READ: 'permissions.read',

  VISITS_START: 'visits.start',
  VISITS_FINISH_OWN: 'visits.finish_own',
  VISITS_CANCEL_OWN: 'visits.cancel_own',
  VISITS_READ_OWN: 'visits.read_own',
  REPORTS_READ_OWN: 'reports.read_own',
  VISITS_MONITOR: 'visits.monitor',
  VISITS_READ_ALL: 'visits.read_all',
  VISITS_FORCE_CLOSE: 'visits.force_close',
  VISITS_CANCEL_ANY: 'visits.cancel_any',
  VISITS_CORRECT_TIME: 'visits.correct_time',
  VISITS_DELETE: 'visits.delete',
  VISITS_RESTORE: 'visits.restore',
  VISITS_PERMANENT_DELETE: 'visits.permanent_delete',

  AUDIT_READ: 'audit.read',
  EXPORTS_CREATE: 'exports.create',

  PROJECTS_READ: 'projects.read',
  PROJECTS_READ_ALL: 'projects.read_all',
  PROJECTS_CREATE: 'projects.create',
  PROJECTS_UPDATE: 'projects.update',
  PROJECTS_UPDATE_STEP: 'projects.update_step',
  PROJECTS_DELETE: 'projects.delete',
  PROJECTS_RESTORE: 'projects.restore',
  PROJECTS_PERMANENT_DELETE: 'projects.permanent_delete',
} as const;

export type PermissionKey = (typeof PERMISSION_KEYS)[keyof typeof PERMISSION_KEYS];

export type PermissionCategory =
  | 'Users'
  | 'Roles'
  | 'Permissions'
  | 'Site Visits (Field)'
  | 'Site Visits (Governance)'
  | 'Projects'
  | 'Audit & Exports';

export interface PermissionDefinition {
  code: PermissionKey;
  category: PermissionCategory;
  description: string;
  protectedForSuperAdmin?: boolean;
}

export const PERMISSION_CATALOG: readonly PermissionDefinition[] = [
  {
    code: PERMISSION_KEYS.USERS_READ,
    category: 'Users',
    description: 'View and search user accounts and assigned roles',
    protectedForSuperAdmin: true,
  },
  {
    code: PERMISSION_KEYS.USERS_CREATE,
    category: 'Users',
    description: 'Create new employee, officer, or admin accounts',
    protectedForSuperAdmin: true,
  },
  {
    code: PERMISSION_KEYS.USERS_UPDATE,
    category: 'Users',
    description: 'Edit user profile details and account status',
    protectedForSuperAdmin: true,
  },
  {
    code: PERMISSION_KEYS.USERS_DEACTIVATE,
    category: 'Users',
    description: 'Activate or deactivate user accounts',
    protectedForSuperAdmin: true,
  },
  {
    code: PERMISSION_KEYS.USERS_RESET_PASSWORD,
    category: 'Users',
    description: 'Issue temporary one-time passwords for users',
    protectedForSuperAdmin: true,
  },
  {
    code: PERMISSION_KEYS.USERS_ASSIGN_ROLES,
    category: 'Users',
    description: 'Assign or revoke roles for users',
    protectedForSuperAdmin: true,
  },
  {
    code: PERMISSION_KEYS.USERS_DELETE,
    category: 'Users',
    description: 'Soft-delete users (move to Trash without deleting their visits or projects)',
  },
  {
    code: PERMISSION_KEYS.USERS_RESTORE,
    category: 'Users',
    description: 'View Trash and restore soft-deleted users',
  },
  {
    code: PERMISSION_KEYS.USERS_PERMANENT_DELETE,
    category: 'Users',
    description: 'Permanently delete users from Trash',
  },
  {
    code: PERMISSION_KEYS.ROLES_READ,
    category: 'Roles',
    description: 'View system and custom roles',
    protectedForSuperAdmin: true,
  },
  {
    code: PERMISSION_KEYS.ROLES_CREATE,
    category: 'Roles',
    description: 'Create new database-managed roles',
    protectedForSuperAdmin: true,
  },
  {
    code: PERMISSION_KEYS.ROLES_UPDATE,
    category: 'Roles',
    description: 'Rename or edit role descriptions',
    protectedForSuperAdmin: true,
  },
  {
    code: PERMISSION_KEYS.ROLES_DISABLE,
    category: 'Roles',
    description: 'Enable or disable non-system roles',
    protectedForSuperAdmin: true,
  },
  {
    code: PERMISSION_KEYS.ROLES_MANAGE_PERMISSIONS,
    category: 'Roles',
    description: 'Toggle catalog permissions on roles',
    protectedForSuperAdmin: true,
  },
  {
    code: PERMISSION_KEYS.ROLES_DELETE,
    category: 'Roles',
    description: 'Permanently delete custom non-system roles',
  },
  {
    code: PERMISSION_KEYS.PERMISSIONS_READ,
    category: 'Permissions',
    description: 'View read-only seeded permissions catalog',
    protectedForSuperAdmin: true,
  },
  {
    code: PERMISSION_KEYS.VISITS_START,
    category: 'Site Visits (Field)',
    description: 'Start a new site visit report',
  },
  {
    code: PERMISSION_KEYS.VISITS_FINISH_OWN,
    category: 'Site Visits (Field)',
    description: 'Finish own active site visit',
  },
  {
    code: PERMISSION_KEYS.VISITS_CANCEL_OWN,
    category: 'Site Visits (Field)',
    description: 'Cancel own active site visit with a mandatory reason',
  },
  {
    code: PERMISSION_KEYS.VISITS_READ_OWN,
    category: 'Site Visits (Field)',
    description: 'View own site visit history and details',
  },
  {
    code: PERMISSION_KEYS.REPORTS_READ_OWN,
    category: 'Site Visits (Field)',
    description: 'View own personal activity report (permits, sites, purposes, and times)',
  },
  {
    code: PERMISSION_KEYS.VISITS_MONITOR,
    category: 'Site Visits (Governance)',
    description: 'Monitor live active site visits across employees',
  },
  {
    code: PERMISSION_KEYS.VISITS_READ_ALL,
    category: 'Site Visits (Governance)',
    description: 'Search, filter, and inspect all site visit reports',
  },
  {
    code: PERMISSION_KEYS.VISITS_FORCE_CLOSE,
    category: 'Site Visits (Governance)',
    description: 'Force-close an employee active visit with mandatory reason',
  },
  {
    code: PERMISSION_KEYS.VISITS_CANCEL_ANY,
    category: 'Site Visits (Governance)',
    description: 'Cancel any active visit with mandatory reason',
  },
  {
    code: PERMISSION_KEYS.VISITS_CORRECT_TIME,
    category: 'Site Visits (Governance)',
    description: 'Correct visit start/finish timestamps with mandatory audit reason',
  },
  {
    code: PERMISSION_KEYS.VISITS_DELETE,
    category: 'Site Visits (Governance)',
    description: 'Soft-delete closed site visit reports (move to Trash)',
  },
  {
    code: PERMISSION_KEYS.VISITS_RESTORE,
    category: 'Site Visits (Governance)',
    description: 'View Trash and restore soft-deleted site visit reports',
  },
  {
    code: PERMISSION_KEYS.VISITS_PERMANENT_DELETE,
    category: 'Site Visits (Governance)',
    description: 'Permanently delete site visit reports from Trash',
  },
  {
    code: PERMISSION_KEYS.AUDIT_READ,
    category: 'Audit & Exports',
    description: 'Inspect immutable system audit logs',
    protectedForSuperAdmin: true,
  },
  {
    code: PERMISSION_KEYS.EXPORTS_CREATE,
    category: 'Audit & Exports',
    description: 'Export PDF/Excel/CSV reports (own visits only unless user also has visits.read_all)',
  },
  {
    code: PERMISSION_KEYS.PROJECTS_READ,
    category: 'Projects',
    description: 'View own created projects, inspection steps, and progress',
  },
  {
    code: PERMISSION_KEYS.PROJECTS_READ_ALL,
    category: 'Projects',
    description: 'View all projects and statuses across all employees (officers & managers)',
  },
  {
    code: PERMISSION_KEYS.PROJECTS_CREATE,
    category: 'Projects',
    description: 'Create multi-step inspection projects',
  },
  {
    code: PERMISSION_KEYS.PROJECTS_UPDATE,
    category: 'Projects',
    description: 'Edit project details and adjust number of inspection steps',
  },
  {
    code: PERMISSION_KEYS.PROJECTS_UPDATE_STEP,
    category: 'Projects',
    description: 'Edit or rename inspection steps on projects',
  },
  {
    code: PERMISSION_KEYS.PROJECTS_DELETE,
    category: 'Projects',
    description: 'Soft-delete projects and inspection steps (move to Trash)',
  },
  {
    code: PERMISSION_KEYS.PROJECTS_RESTORE,
    category: 'Projects',
    description: 'View Trash and restore soft-deleted projects and steps',
  },
  {
    code: PERMISSION_KEYS.PROJECTS_PERMANENT_DELETE,
    category: 'Projects',
    description: 'Permanently delete projects and steps from Trash',
  },
] as const;

export type VisitStatus = 'in_progress' | 'completed' | 'cancelled';

export interface HealthResponse {
  status: 'ok';
  service: string;
  timezone: typeof DISPLAY_TIMEZONE;
  timestampUtc: string;
}

export function createHealthPayload(service: string, now: Date = new Date()): HealthResponse {
  return {
    status: 'ok',
    service,
    timezone: DISPLAY_TIMEZONE,
    timestampUtc: now.toISOString(),
  };
}

export interface RoleSummary {
  id: string;
  name: string;
  description: string;
  isSystem: boolean;
  isActive: boolean;
}

export interface AuthUserDto {
  id: string;
  fullName: string;
  email: string | null;
  phoneE164: string | null;
  active: boolean;
  mustChangePassword: boolean;
  roles: RoleSummary[];
  permissions: PermissionKey[];
}

export interface AuthTokensResponse {
  accessToken: string;
  refreshToken: string;
  expiresInSeconds: number;
  user: AuthUserDto;
}

export interface UserListItemDto {
  id: string;
  fullName: string;
  email: string | null;
  phoneE164: string | null;
  active: boolean;
  mustChangePassword: boolean;
  roles: RoleSummary[];
  deletedAt?: string | null;
  deletedByName?: string | null;
  deleteReason?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface CreateUserResponse {
  user: UserListItemDto;
  temporaryPassword: string;
}

export interface ResetPasswordResponse {
  userId: string;
  temporaryPassword: string;
  mustChangePassword: boolean;
}

export interface RoleDetailDto extends RoleSummary {
  permissionCodes: PermissionKey[];
  userCount: number;
}

export interface PermissionDto {
  id: string;
  code: PermissionKey;
  category: string;
  description: string;
}

export interface SiteVisitReportDto {
  id: string;
  ticketNumber: string;
  employeeId: string;
  employeeName: string;
  employeePhoneE164: string | null;
  permitNumber: string;
  siteName: string;
  siteAddress: string;
  subCity: string;
  woreda: string;
  purpose: string;
  moneyRequested?: number | null;
  notes: string | null;
  completionNotes: string | null;
  status: VisitStatus;
  startedAt: string;
  finishedAt: string | null;
  cancelledAt: string | null;
  cancelReason: string | null;
  cancelledByName: string | null;
  forceClosedAt: string | null;
  forceCloseReason: string | null;
  forceClosedByName: string | null;
  correctedAt: string | null;
  correctionReason: string | null;
  correctedByName: string | null;
  originalStartedAt: string | null;
  originalFinishedAt: string | null;
  projectStepId?: string | null;
  projectCode?: string | null;
  projectName?: string | null;
  projectStepNumber?: number | null;
  deletedAt?: string | null;
  deletedByName?: string | null;
  deleteReason?: string | null;
  createdAt: string;
  updatedAt: string;
}

export type ProjectStepStatus = 'pending' | 'in_progress' | 'completed';

export interface ProjectStepDto {
  id: string;
  projectId: string;
  projectCode?: string;
  projectName?: string;
  stepNumber: number;
  title: string;
  status: ProjectStepStatus;
  activeVisit: SiteVisitReportDto | null;
  completedVisit: SiteVisitReportDto | null;
  lastVisit: SiteVisitReportDto | null;
  deletedAt?: string | null;
  deletedByName?: string | null;
  deleteReason?: string | null;
}

export interface ProjectSummaryDto {
  id: string;
  projectCode: string;
  name: string;
  permitNumber: string;
  siteAddress: string;
  subCity: string;
  woreda: string;
  totalSteps: number;
  completedSteps: number;
  inProgressSteps: number;
  progressPercent: number;
  createdById: string;
  createdByName: string;
  deletedAt?: string | null;
  deletedByName?: string | null;
  deleteReason?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ProjectDetailDto extends ProjectSummaryDto {
  steps: ProjectStepDto[];
  deletedSteps?: ProjectStepDto[];
}

export interface PaginatedResponse<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

export interface EmployeeWhereaboutsDto {
  employeeId: string;
  fullName: string;
  email: string | null;
  phoneE164: string | null;
  accountActive: boolean;
  status: 'on_site' | 'off_site';
  activeVisit: SiteVisitReportDto | null;
  lastVisit: SiteVisitReportDto | null;
}

export interface DashboardMetricsDto {
  activeVisitsCount: number;
  openOverFourHoursCount: number;
  totalEmployeesCount: number;
  activeEmployeesCount: number;
  completedTodayCount: number;
  cancelledTodayCount: number;
  distinctActiveSubCitiesCount: number;
}

export interface AuditLogDto {
  id: string;
  actorId: string | null;
  actorName: string | null;
  action: string;
  targetType: string;
  targetId: string | null;
  outcome: 'SUCCESS' | 'FAILURE';
  reason: string | null;
  metadata: Record<string, unknown> | null;
  occurredAt: string;
}

export interface ApiErrorPayload {
  statusCode: number;
  code?: string;
  message: string;
  details?: unknown;
}

export interface VisitFilterParams {
  search?: string;
  employeeId?: string;
  permitNumber?: string;
  subCity?: string;
  woreda?: string;
  status?: VisitStatus;
  fromDate?: string;
  toDate?: string;
  overHoursOnly?: boolean;
  deletedOnly?: boolean;
  sortBy?: 'startedAt' | 'finishedAt' | 'createdAt';
  sortOrder?: 'asc' | 'desc';
  page?: number;
  pageSize?: number;
}

export interface AuditFilterParams {
  search?: string;
  action?: string;
  actorId?: string;
  outcome?: 'SUCCESS' | 'FAILURE';
  fromDate?: string;
  toDate?: string;
  page?: number;
  pageSize?: number;
}

export interface ProjectFilterParams {
  search?: string;
  woreda?: string;
  status?: 'all' | 'in_progress' | 'completed' | 'pending';
  mineOnly?: boolean;
  deletedOnly?: boolean;
  page?: number;
  pageSize?: number;
}

export interface AppVersionInfo {
  latestVersion: string;
  minSupportedVersion: string;
  fileName?: string;
  fileSizeBytes?: number;
  releaseNotes?: string;
  downloadUrl: string;
}
