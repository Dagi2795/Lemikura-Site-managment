import React from 'react';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { DarkTheme, DefaultTheme, NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { MaterialIcons } from '@expo/vector-icons';
import { PERMISSION_KEYS } from '@repo/shared-types';
import { hasAnyPermission, hasPermission, useAuthStore } from '../store/authStore';
import { ActiveVisitScreen } from '../screens/ActiveVisitScreen';
import { AdminDashboardScreen } from '../screens/AdminDashboardScreen';
import { AuditLogsScreen } from '../screens/AuditLogsScreen';
import { EmployeeDashboardScreen } from '../screens/EmployeeDashboardScreen';
import { ForceChangePasswordScreen } from '../screens/ForceChangePasswordScreen';
import { LiveMonitoringScreen } from '../screens/LiveMonitoringScreen';
import { LoginScreen } from '../screens/LoginScreen';
import { ManagementHubScreen } from '../screens/ManagementHubScreen';
import { MyReportScreen } from '../screens/MyReportScreen';
import { MyVisitsScreen } from '../screens/MyVisitsScreen';
import { PermissionsCatalogScreen } from '../screens/PermissionsCatalogScreen';
import { ProfileScreen } from '../screens/ProfileScreen';
import { ProjectDetailScreen } from '../screens/ProjectDetailScreen';
import { ProjectsScreen } from '../screens/ProjectsScreen';
import { ReportsHistoryScreen } from '../screens/ReportsHistoryScreen';
import { RoleDetailScreen } from '../screens/RoleDetailScreen';
import { RolesListScreen } from '../screens/RolesListScreen';
import { StartSiteVisitScreen } from '../screens/StartSiteVisitScreen';
import { TrashScreen } from '../screens/TrashScreen';
import { UserFormScreen } from '../screens/UserFormScreen';
import { UsersListScreen } from '../screens/UsersListScreen';
import { VisitDetailScreen } from '../screens/VisitDetailScreen';
import type { RootStackParamList } from './types';
import { useAppTheme } from '../theme/ThemeProvider';
import { darkColors, lightColors } from '../theme/tokens';
import { useResponsiveLayout } from '../theme/responsive';

const Stack = createNativeStackNavigator<RootStackParamList>();
const Tab = createBottomTabNavigator();

function useTabBarScreenOptions() {
  const insets = useSafeAreaInsets();
  const { resolved } = useAppTheme();
  const palette = resolved === 'dark' ? darkColors : lightColors;
  const { isCompact, isTablet, isLargeTablet } = useResponsiveLayout();
  const bottomPad = Math.max(insets.bottom, 8);

  return {
    headerShown: false,
    sceneStyle: { backgroundColor: palette.background },
    tabBarAllowFontScaling: false,
    tabBarActiveTintColor: palette.primary,
    tabBarInactiveTintColor: palette.onSurfaceVariant,
    tabBarLabelPosition: (isLargeTablet ? 'beside-icon' : 'below-icon') as 'beside-icon' | 'below-icon',
    tabBarLabelStyle: {
      fontSize: isCompact ? 10 : isLargeTablet ? 13 : isTablet ? 12 : 11,
      fontWeight: '600' as const,
      marginTop: isLargeTablet ? 0 : 2,
    },
    tabBarItemStyle: { paddingHorizontal: isTablet ? 6 : 2 },
    tabBarStyle: {
      backgroundColor: palette.surfaceLowest,
      borderTopColor: palette.outlineVariant,
      borderTopWidth: 1,
      height: (isLargeTablet ? 64 : isTablet ? 66 : 62) + bottomPad,
      paddingTop: 7,
      paddingBottom: bottomPad,
      paddingLeft: Math.max(insets.left, 4),
      paddingRight: Math.max(insets.right, 4),
    },
  };
}

function EmployeeTabs() {
  const user = useAuthStore((s) => s.user);
  const screenOptions = useTabBarScreenOptions();
  const canProjects = hasPermission(user, PERMISSION_KEYS.PROJECTS_READ);
  const canMyReport = hasPermission(user, PERMISSION_KEYS.REPORTS_READ_OWN);

  return (
    <Tab.Navigator screenOptions={screenOptions}>
      <Tab.Screen
        name="HomeTab"
        component={EmployeeDashboardScreen}
        options={{
          title: 'Home',
          tabBarIcon: ({ color, size }) => <MaterialIcons name="home" size={size} color={color} />,
        }}
      />
      <Tab.Screen
        name="MyVisits"
        component={MyVisitsScreen}
        options={{
          title: 'My Visits',
          tabBarIcon: ({ color, size }) => (
            <MaterialIcons name="history" size={size} color={color} />
          ),
        }}
      />
      {canMyReport ? (
        <Tab.Screen
          name="MyReportTab"
          component={MyReportScreen}
          options={{
            title: 'My Report',
            tabBarIcon: ({ color, size }) => (
              <MaterialIcons name="assignment" size={size} color={color} />
            ),
          }}
        />
      ) : null}
      {canProjects ? (
        <Tab.Screen
          name="ProjectsTab"
          component={ProjectsScreen}
          options={{
            title: 'Projects',
            tabBarIcon: ({ color, size }) => (
              <MaterialIcons name="account-tree" size={size} color={color} />
            ),
          }}
        />
      ) : null}
      <Tab.Screen
        name="ProfileTab"
        component={ProfileScreen}
        options={{
          title: 'Profile',
          tabBarIcon: ({ color, size }) => (
            <MaterialIcons name="person" size={size} color={color} />
          ),
        }}
      />
    </Tab.Navigator>
  );
}

function AdminTabs() {
  const user = useAuthStore((s) => s.user);
  const screenOptions = useTabBarScreenOptions();
  const canMonitor = hasPermission(user, PERMISSION_KEYS.VISITS_MONITOR);
  const canProjects = hasPermission(user, PERMISSION_KEYS.PROJECTS_READ);
  const canManage = hasAnyPermission(user, [
    PERMISSION_KEYS.USERS_READ,
    PERMISSION_KEYS.USERS_DELETE,
    PERMISSION_KEYS.USERS_RESTORE,
    PERMISSION_KEYS.USERS_PERMANENT_DELETE,
    PERMISSION_KEYS.ROLES_READ,
    PERMISSION_KEYS.ROLES_DELETE,
    PERMISSION_KEYS.PERMISSIONS_READ,
    PERMISSION_KEYS.AUDIT_READ,
    PERMISSION_KEYS.PROJECTS_RESTORE,
    PERMISSION_KEYS.PROJECTS_PERMANENT_DELETE,
    PERMISSION_KEYS.VISITS_RESTORE,
    PERMISSION_KEYS.VISITS_PERMANENT_DELETE,
  ]);
  const canReports = hasAnyPermission(user, [
    PERMISSION_KEYS.VISITS_READ_ALL,
    PERMISSION_KEYS.EXPORTS_CREATE,
  ]);

  return (
    <Tab.Navigator screenOptions={screenOptions}>
      <Tab.Screen
        name="DashboardTab"
        component={AdminDashboardScreen}
        options={{
          title: 'Home',
          tabBarIcon: ({ color, size }) => (
            <MaterialIcons name="dashboard" size={size} color={color} />
          ),
        }}
      />
      {canProjects ? (
        <Tab.Screen
          name="ProjectsTab"
          component={ProjectsScreen}
          options={{
            title: 'Projects',
            tabBarIcon: ({ color, size }) => (
              <MaterialIcons name="account-tree" size={size} color={color} />
            ),
          }}
        />
      ) : null}
      {canMonitor ? (
        <Tab.Screen
          name="SiteVisitsTab"
          component={LiveMonitoringScreen}
          options={{
            title: 'Visits',
            tabBarIcon: ({ color, size }) => (
              <MaterialIcons name="engineering" size={size} color={color} />
            ),
          }}
        />
      ) : null}
      {canManage ? (
        <Tab.Screen
          name="ManageTab"
          component={ManagementHubScreen}
          options={{
            title: 'Manage',
            tabBarIcon: ({ color, size }) => (
              <MaterialIcons name="admin-panel-settings" size={size} color={color} />
            ),
          }}
        />
      ) : null}
      {canReports ? (
        <Tab.Screen
          name="ReportsTab"
          component={ReportsHistoryScreen}
          options={{
            title: 'Reports',
            tabBarIcon: ({ color, size }) => (
              <MaterialIcons name="summarize" size={size} color={color} />
            ),
          }}
        />
      ) : null}
      <Tab.Screen
        name="ProfileTab"
        component={ProfileScreen}
        options={{
          title: 'Profile',
          tabBarIcon: ({ color, size }) => (
            <MaterialIcons name="person" size={size} color={color} />
          ),
        }}
      />
    </Tab.Navigator>
  );
}

export function AppNavigator() {
  const user = useAuthStore((s) => s.user);
  const { resolved } = useAppTheme();
  const palette = resolved === 'dark' ? darkColors : lightColors;
  const baseNavTheme = resolved === 'dark' ? DarkTheme : DefaultTheme;
  const navTheme = {
    ...baseNavTheme,
    colors: {
      ...baseNavTheme.colors,
      primary: palette.primary,
      background: palette.background,
      card: palette.surfaceLowest,
      text: palette.onSurface,
      border: palette.outlineVariant,
      notification: palette.secondary,
    },
  };
  const isGovernanceUser = hasAnyPermission(user, [
    PERMISSION_KEYS.VISITS_MONITOR,
    PERMISSION_KEYS.USERS_READ,
    PERMISSION_KEYS.USERS_DELETE,
    PERMISSION_KEYS.USERS_RESTORE,
    PERMISSION_KEYS.USERS_PERMANENT_DELETE,
    PERMISSION_KEYS.ROLES_READ,
    PERMISSION_KEYS.ROLES_DELETE,
    PERMISSION_KEYS.AUDIT_READ,
    PERMISSION_KEYS.VISITS_READ_ALL,
    PERMISSION_KEYS.PROJECTS_RESTORE,
    PERMISSION_KEYS.PROJECTS_PERMANENT_DELETE,
    PERMISSION_KEYS.VISITS_RESTORE,
    PERMISSION_KEYS.VISITS_PERMANENT_DELETE,
  ]);

  return (
    <NavigationContainer theme={navTheme}>
      <Stack.Navigator
        screenOptions={{
          headerStyle: { backgroundColor: palette.surfaceLowest },
          headerTintColor: palette.primary,
          headerTitleStyle: { fontWeight: '700', fontSize: 17, color: palette.onSurface },
          headerShadowVisible: false,
          contentStyle: { backgroundColor: palette.background },
        }}
      >
        {!user ? (
          <Stack.Screen
            name="Login"
            component={LoginScreen}
            options={{ headerShown: false }}
          />
        ) : user.mustChangePassword ? (
          <Stack.Screen
            name="ForceChangePassword"
            component={ForceChangePasswordScreen}
            options={{ headerShown: false }}
          />
        ) : (
          <>
            <Stack.Screen
              name="RootTabs"
              component={isGovernanceUser ? AdminTabs : EmployeeTabs}
              options={{ headerShown: false }}
            />
            <Stack.Screen
              name="EmployeeFieldHome"
              component={EmployeeDashboardScreen}
              options={{ title: 'My Field Visits' }}
            />
            <Stack.Screen
              name="MyVisits"
              component={MyVisitsScreen}
              options={{ title: 'My Visits' }}
            />
            <Stack.Screen
              name="MyReport"
              component={MyReportScreen}
              options={{ title: 'My Report' }}
            />
            <Stack.Screen
              name="ProjectDetail"
              component={ProjectDetailScreen}
              options={{ title: 'Project Progress' }}
            />
            <Stack.Screen
              name="StartSiteVisit"
              component={StartSiteVisitScreen}
              options={{ title: 'Start Site Visit' }}
            />
            <Stack.Screen
              name="ActiveVisit"
              component={ActiveVisitScreen}
              options={{ title: 'Active Site Visit' }}
            />
            <Stack.Screen
              name="VisitDetail"
              component={VisitDetailScreen}
              options={{ title: 'Site Visit Report' }}
            />
            <Stack.Screen
              name="UsersList"
              component={UsersListScreen}
              options={{ title: 'User Management' }}
            />
            <Stack.Screen
              name="UserForm"
              component={UserFormScreen}
              options={{ title: 'User Account' }}
            />
            <Stack.Screen
              name="RolesList"
              component={RolesListScreen}
              options={{ title: 'Role Management' }}
            />
            <Stack.Screen
              name="RoleDetail"
              component={RoleDetailScreen}
              options={{ title: 'Role Permissions' }}
            />
            <Stack.Screen
              name="PermissionsCatalog"
              component={PermissionsCatalogScreen}
              options={{ title: 'Permissions Catalog' }}
            />
            <Stack.Screen
              name="AuditLogs"
              component={AuditLogsScreen}
              options={{ title: 'Audit Logs' }}
            />
            <Stack.Screen
              name="Trash"
              component={TrashScreen}
              options={{ title: 'Recycle Bin (Trash)' }}
            />
          </>
        )}
      </Stack.Navigator>
    </NavigationContainer>
  );
}
