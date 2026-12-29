export type RootStackParamList = {
  Login: undefined;
  ForceChangePassword: undefined;
  RootTabs: undefined;
  EmployeeFieldHome: undefined;
  MyVisits: undefined;
  MyReport: undefined;
  ProjectDetail: { projectId: string };
  StartSiteVisit:
    | {
        projectStepId?: string;
        projectName?: string;
        permitNumber?: string;
        siteAddress?: string;
        woreda?: string;
        purpose?: string;
      }
    | undefined;
  ActiveVisit: { visitId: string };
  VisitDetail: { visitId: string };
  UsersList: undefined;
  UserForm: { mode: 'create' | 'edit'; userId?: string };
  RolesList: undefined;
  RoleDetail: { roleId: string };
  PermissionsCatalog: undefined;
  AuditLogs: undefined;
  Trash: undefined;
};
