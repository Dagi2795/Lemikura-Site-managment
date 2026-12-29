import type {
  ApiErrorPayload,
  AppVersionInfo,
  AuditFilterParams,
  AuditLogDto,
  AuthTokensResponse,
  AuthUserDto,
  CreateUserResponse,
  DashboardMetricsDto,
  EmployeeWhereaboutsDto,
  PaginatedResponse,
  PermissionDto,
  PermissionKey,
  ProjectDetailDto,
  ProjectFilterParams,
  ProjectStepDto,
  ProjectSummaryDto,
  ResetPasswordResponse,
  RoleDetailDto,
  SiteVisitReportDto,
  UserListItemDto,
  VisitFilterParams,
} from '@repo/shared-types';

export type { AuditFilterParams, ProjectFilterParams, VisitFilterParams };

export class ApiClientError extends Error {
  readonly statusCode: number;
  readonly code?: string;
  readonly details?: unknown;

  constructor(payload: ApiErrorPayload) {
    super(payload.message);
    this.name = 'ApiClientError';
    this.statusCode = payload.statusCode;
    this.code = payload.code;
    this.details = payload.details;
  }
}

export interface ApiClientConfig {
  baseUrl: string;
  getAccessToken: () => Promise<string | null> | string | null;
  getRefreshToken: () => Promise<string | null> | string | null;
  onTokensRefreshed?: (tokens: AuthTokensResponse) => Promise<void> | void;
  onUnauthorized?: () => Promise<void> | void;
  fetchImpl?: typeof fetch;
}

function toQueryString(params: Record<string, string | number | boolean | undefined | null>): string {
  const entries = Object.entries(params).filter(([, v]) => v !== undefined && v !== null && v !== '');
  if (entries.length === 0) return '';
  const search = new URLSearchParams();
  for (const [key, val] of entries) {
    search.set(key, String(val));
  }
  return `?${search.toString()}`;
}

export function createApiClient(config: ApiClientConfig) {
  const baseUrl = config.baseUrl.replace(/\/+$/, '');
  const fetchFn = config.fetchImpl ?? fetch;
  let refreshPromise: Promise<string | null> | null = null;

  async function tryRefreshAccessToken(): Promise<string | null> {
    if (refreshPromise) return refreshPromise;
    refreshPromise = (async () => {
      const refreshToken = await config.getRefreshToken();
      if (!refreshToken) return null;
      const res = await fetchFn(`${baseUrl}/api/v1/auth/refresh`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refreshToken }),
      });
      if (!res.ok) {
        // Only invalidate local session on real auth rejections, not transient 5xx outages
        if (res.status === 401 || res.status === 403) {
          await config.onUnauthorized?.();
        }
        return null;
      }
      const tokens = (await res.json()) as AuthTokensResponse;
      await config.onTokensRefreshed?.(tokens);
      return tokens.accessToken;
    })().finally(() => {
      refreshPromise = null;
    });
    return refreshPromise;
  }

  async function request<T>(
    path: string,
    init: RequestInit = {},
    options: { skipAuth?: boolean; retried?: boolean } = {},
  ): Promise<T> {
    const headers = new Headers(init.headers);
    if (!headers.has('Content-Type') && init.body && typeof init.body === 'string') {
      headers.set('Content-Type', 'application/json');
    }

    if (!options.skipAuth) {
      const token = await config.getAccessToken();
      if (token) {
        headers.set('Authorization', `Bearer ${token}`);
      }
    }

    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timeoutId =
      controller && !init.signal
        ? setTimeout(() => controller.abort(), 15_000)
        : null;

    let res: Response;
    try {
      res = await fetchFn(`${baseUrl}${path}`, {
        ...init,
        headers,
        signal: init.signal ?? controller?.signal,
      });
    } catch (error) {
      if (error instanceof Error && error.name === 'AbortError') {
        throw new ApiClientError({
          statusCode: 408,
          code: 'REQUEST_TIMEOUT',
          message: `Connection timed out reaching ${baseUrl}. Check that the server is running and reachable on your Wi-Fi network.`,
        });
      }
      throw error;
    } finally {
      if (timeoutId !== null) {
        clearTimeout(timeoutId);
      }
    }

    if (res.status === 401 && !options.skipAuth && !options.retried) {
      const refreshedToken = await tryRefreshAccessToken();
      if (refreshedToken) {
        return request<T>(path, init, { ...options, retried: true });
      }
      await config.onUnauthorized?.();
    }

    if (!res.ok) {
      let errPayload: ApiErrorPayload = {
        statusCode: res.status,
        message: res.statusText || 'Request failed',
      };
      try {
        const parsed = (await res.json()) as Partial<ApiErrorPayload>;
        errPayload = {
          statusCode: res.status,
          code: parsed.code,
          message: typeof parsed.message === 'string' ? parsed.message : errPayload.message,
          details: parsed.details,
        };
      } catch {
        // Keep statusText fallback
      }
      throw new ApiClientError(errPayload);
    }

    if (res.status === 204) {
      return undefined as T;
    }
    return (await res.json()) as T;
  }

  return {
    baseUrl,
    buildExportUrl(format: 'csv' | 'pdf' | 'xlsx', params: VisitFilterParams = {}): string {
      return `${baseUrl}/api/v1/exports/visits/${format}${toQueryString({ ...params })}`;
    },
    buildAuditExportUrl(format: 'pdf' | 'xlsx', params: AuditFilterParams = {}): string {
      return `${baseUrl}/api/v1/exports/audit-logs/${format}${toQueryString({ ...params })}`;
    },
    async downloadBinary(url: string, retried = false): Promise<Uint8Array> {
      const headers = new Headers();
      const token = await config.getAccessToken();
      if (token) {
        headers.set('Authorization', `Bearer ${token}`);
      }

      const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
      const timeoutId = controller ? setTimeout(() => controller.abort(), 30_000) : null;

      let res: Response;
      try {
        res = await fetchFn(url, {
          method: 'GET',
          headers,
          signal: controller?.signal,
        });
      } catch (error) {
        if (error instanceof Error && error.name === 'AbortError') {
          throw new ApiClientError({
            statusCode: 408,
            code: 'REQUEST_TIMEOUT',
            message: `Export timed out reaching ${baseUrl}. Check that the server is running and reachable on your Wi-Fi network.`,
          });
        }
        throw error;
      } finally {
        if (timeoutId !== null) {
          clearTimeout(timeoutId);
        }
      }

      if (res.status === 401 && !retried) {
        const refreshedToken = await tryRefreshAccessToken();
        if (refreshedToken) {
          return this.downloadBinary(url, true);
        }
        await config.onUnauthorized?.();
      }

      if (!res.ok) {
        let message = res.statusText || 'Export failed.';
        try {
          const parsed = (await res.json()) as Partial<ApiErrorPayload>;
          if (typeof parsed.message === 'string') {
            message = parsed.message;
          }
        } catch {
          // Keep statusText fallback
        }
        throw new ApiClientError({ statusCode: res.status, message });
      }

      const buffer = await res.arrayBuffer();
      return new Uint8Array(buffer);
    },
    auth: {
      login(body: { identifier: string; password: string }) {
        return request<AuthTokensResponse>('/api/v1/auth/login', {
          method: 'POST',
          body: JSON.stringify(body),
        }, { skipAuth: true });
      },
      refresh(refreshToken: string) {
        return request<AuthTokensResponse>('/api/v1/auth/refresh', {
          method: 'POST',
          body: JSON.stringify({ refreshToken }),
        }, { skipAuth: true });
      },
      logout(refreshToken: string) {
        return request<{ success: boolean }>('/api/v1/auth/logout', {
          method: 'POST',
          body: JSON.stringify({ refreshToken }),
        });
      },
      changePassword(body: { currentPassword: string; newPassword: string; confirmPassword: string }) {
        return request<{ success: boolean; mustChangePassword: boolean }>('/api/v1/auth/change-password', {
          method: 'POST',
          body: JSON.stringify(body),
        });
      },
      me() {
        return request<AuthUserDto>('/api/v1/auth/me');
      },
    },
    users: {
      list(params: {
        search?: string;
        active?: boolean;
        deletedOnly?: boolean;
        page?: number;
        pageSize?: number;
      } = {}) {
        return request<PaginatedResponse<UserListItemDto>>(`/api/v1/users${toQueryString(params)}`);
      },
      get(id: string) {
        return request<UserListItemDto>(`/api/v1/users/${id}`);
      },
      create(body: { fullName: string; email?: string | null; phone?: string | null; roleIds: string[] }) {
        return request<CreateUserResponse>('/api/v1/users', {
          method: 'POST',
          body: JSON.stringify(body),
        });
      },
      update(
        id: string,
        body: {
          fullName?: string;
          email?: string | null;
          phone?: string | null;
          active?: boolean;
          roleIds?: string[];
        },
      ) {
        return request<UserListItemDto>(`/api/v1/users/${id}`, {
          method: 'PATCH',
          body: JSON.stringify(body),
        });
      },
      resetPassword(id: string, body?: { password?: string; mustChangePassword?: boolean }) {
        return request<ResetPasswordResponse>(`/api/v1/users/${id}/reset-password`, {
          method: 'POST',
          ...(body ? { body: JSON.stringify(body) } : {}),
        });
      },
      softDelete(id: string, reason?: string) {
        return request<UserListItemDto>(`/api/v1/users/${id}`, {
          method: 'DELETE',
          body: JSON.stringify(reason ? { reason } : {}),
        });
      },
      restore(id: string) {
        return request<UserListItemDto>(`/api/v1/users/${id}/restore`, {
          method: 'POST',
        });
      },
      permanentDelete(id: string) {
        return request<{ deleted: true; id: string }>(`/api/v1/users/${id}/permanent`, {
          method: 'DELETE',
        });
      },
    },
    roles: {
      list() {
        return request<RoleDetailDto[]>('/api/v1/roles');
      },
      get(id: string) {
        return request<RoleDetailDto>(`/api/v1/roles/${id}`);
      },
      create(body: { name: string; description: string; permissionCodes: PermissionKey[] }) {
        return request<RoleDetailDto>('/api/v1/roles', {
          method: 'POST',
          body: JSON.stringify(body),
        });
      },
      update(id: string, body: { name?: string; description?: string; isActive?: boolean }) {
        return request<RoleDetailDto>(`/api/v1/roles/${id}`, {
          method: 'PATCH',
          body: JSON.stringify(body),
        });
      },
      updatePermissions(id: string, permissionCodes: PermissionKey[]) {
        return request<RoleDetailDto>(`/api/v1/roles/${id}/permissions`, {
          method: 'PUT',
          body: JSON.stringify({ permissionCodes }),
        });
      },
      delete(id: string) {
        return request<{ deleted: true; id: string }>(`/api/v1/roles/${id}`, {
          method: 'DELETE',
        });
      },
    },
    permissions: {
      list() {
        return request<PermissionDto[]>('/api/v1/permissions');
      },
    },
    visits: {
      dashboardMetrics() {
        return request<DashboardMetricsDto>('/api/v1/visits/metrics');
      },
      my(params: VisitFilterParams = {}) {
        return request<PaginatedResponse<SiteVisitReportDto>>(`/api/v1/visits/my${toQueryString({ ...params })}`);
      },
      myReport(params: VisitFilterParams = {}) {
        return request<PaginatedResponse<SiteVisitReportDto>>(`/api/v1/visits/my-report${toQueryString({ ...params })}`);
      },
      active(params: VisitFilterParams = {}) {
        return request<PaginatedResponse<SiteVisitReportDto>>(`/api/v1/visits/active${toQueryString({ ...params })}`);
      },
      whereabouts(
        params: { search?: string; status?: 'on_site' | 'off_site'; page?: number; pageSize?: number } = {},
      ) {
        return request<PaginatedResponse<EmployeeWhereaboutsDto>>(
          `/api/v1/visits/whereabouts${toQueryString({ ...params })}`,
        );
      },
      listAll(params: VisitFilterParams = {}) {
        return request<PaginatedResponse<SiteVisitReportDto>>(`/api/v1/visits${toQueryString({ ...params })}`);
      },
      get(id: string) {
        return request<SiteVisitReportDto>(`/api/v1/visits/${id}`);
      },
      start(body: {
        permitNumber: string;
        siteName?: string;
        siteAddress: string;
        subCity: string;
        woreda: string;
        purpose: string;
        moneyRequested: number;
        notes?: string;
        projectStepId?: string;
      }) {
        return request<SiteVisitReportDto>('/api/v1/visits/start', {
          method: 'POST',
          body: JSON.stringify(body),
        });
      },
      finish(id: string, body: { completionNotes?: string } = {}) {
        return request<SiteVisitReportDto>(`/api/v1/visits/${id}/finish`, {
          method: 'POST',
          body: JSON.stringify(body),
        });
      },
      cancel(id: string, reason: string) {
        return request<SiteVisitReportDto>(`/api/v1/visits/${id}/cancel`, {
          method: 'POST',
          body: JSON.stringify({ reason }),
        });
      },
      forceClose(id: string, reason: string) {
        return request<SiteVisitReportDto>(`/api/v1/visits/${id}/force-close`, {
          method: 'POST',
          body: JSON.stringify({ reason }),
        });
      },
      correctTimestamps(
        id: string,
        body: { startedAt?: string; finishedAt?: string | null; reason: string },
      ) {
        return request<SiteVisitReportDto>(`/api/v1/visits/${id}/correct-timestamps`, {
          method: 'PATCH',
          body: JSON.stringify(body),
        });
      },
      softDelete(id: string, reason?: string) {
        return request<SiteVisitReportDto>(`/api/v1/visits/${id}`, {
          method: 'DELETE',
          body: JSON.stringify(reason ? { reason } : {}),
        });
      },
      restore(id: string) {
        return request<SiteVisitReportDto>(`/api/v1/visits/${id}/restore`, {
          method: 'POST',
        });
      },
      permanentDelete(id: string) {
        return request<{ deleted: true; id: string }>(`/api/v1/visits/${id}/permanent`, {
          method: 'DELETE',
        });
      },
    },
    auditLogs: {
      list(params: AuditFilterParams = {}) {
        return request<PaginatedResponse<AuditLogDto>>(`/api/v1/audit-logs${toQueryString({ ...params })}`);
      },
    },
    projects: {
      list(params: ProjectFilterParams = {}) {
        return request<PaginatedResponse<ProjectSummaryDto>>(`/api/v1/projects${toQueryString({ ...params })}`);
      },
      get(id: string) {
        return request<ProjectDetailDto>(`/api/v1/projects/${id}`);
      },
      create(body: {
        name: string;
        permitNumber: string;
        siteAddress: string;
        subCity: string;
        woreda: string;
        totalSteps: number;
      }) {
        return request<ProjectDetailDto>('/api/v1/projects', {
          method: 'POST',
          body: JSON.stringify(body),
        });
      },
      update(
        id: string,
        body: {
          name?: string;
          permitNumber?: string;
          siteAddress?: string;
          subCity?: string;
          woreda?: string;
          totalSteps?: number;
        },
      ) {
        return request<ProjectDetailDto>(`/api/v1/projects/${id}`, {
          method: 'PATCH',
          body: JSON.stringify(body),
        });
      },
      renameStep(projectId: string, stepId: string, title: string) {
        return request<ProjectDetailDto>(`/api/v1/projects/${projectId}/steps/${stepId}`, {
          method: 'PATCH',
          body: JSON.stringify({ title }),
        });
      },
      softDelete(id: string, reason?: string) {
        return request<ProjectSummaryDto>(`/api/v1/projects/${id}`, {
          method: 'DELETE',
          body: JSON.stringify(reason ? { reason } : {}),
        });
      },
      restore(id: string) {
        return request<ProjectDetailDto>(`/api/v1/projects/${id}/restore`, {
          method: 'POST',
        });
      },
      permanentDelete(id: string) {
        return request<{ deleted: true; id: string }>(`/api/v1/projects/${id}/permanent`, {
          method: 'DELETE',
        });
      },
      softDeleteStep(projectId: string, stepId: string, reason?: string) {
        return request<ProjectDetailDto>(`/api/v1/projects/${projectId}/steps/${stepId}`, {
          method: 'DELETE',
          body: JSON.stringify(reason ? { reason } : {}),
        });
      },
      restoreStep(projectId: string, stepId: string) {
        return request<ProjectDetailDto>(`/api/v1/projects/${projectId}/steps/${stepId}/restore`, {
          method: 'POST',
        });
      },
      permanentDeleteStep(projectId: string, stepId: string) {
        return request<{ deleted: true; id: string }>(
          `/api/v1/projects/${projectId}/steps/${stepId}/permanent`,
          {
            method: 'DELETE',
          },
        );
      },
      listDeletedSteps(params: { search?: string; page?: number; pageSize?: number } = {}) {
        return request<PaginatedResponse<ProjectStepDto>>(
          `/api/v1/projects/trash/steps${toQueryString({ ...params })}`,
        );
      },
    },
    app: {
      version() {
        return request<AppVersionInfo>('/api/v1/app-version');
      },
    },
  };
}
