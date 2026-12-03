export type RootStackParamList = {
  Login: undefined;
  ForceChangePassword: undefined;
  RootTabs: undefined;
  EmployeeFieldHome: undefined;
  MyVisits: undefined;
  StartSiteVisit: undefined;
  ActiveVisit: { visitId: string };
  VisitDetail: { visitId: string };
  UsersList: undefined;
  UserForm: { mode: 'create' | 'edit'; userId?: string };
  RolesList: undefined;
  RoleDetail: { roleId: string };
  PermissionsCatalog: undefined;
  AuditLogs: undefined;
};
