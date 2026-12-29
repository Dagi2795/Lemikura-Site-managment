import React from 'react';
import { Pressable, Text, View } from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import { DEFAULT_SUB_CITY, PERMISSION_KEYS } from '@repo/shared-types';
import {
  Badge,
  Card,
  IconBox,
  ResponsiveGrid,
  ResponsiveScrollBody,
  SafeTopHeader,
  SectionHeader,
  type Tone,
} from '../components/ui';
import { hasAnyPermission, hasPermission, useAuthStore } from '../store/authStore';
import { useResponsiveLayout } from '../theme/responsive';
import { cardShadow, colors, radii, spacing, createThemedStyles } from '../theme/tokens';

export function ManagementHubScreen({
  navigation,
}: {
  navigation: { navigate: (route: string) => void };
}) {
  const styles = useStyles();
  const user = useAuthStore((s) => s.user);
  const primaryRole = user?.roles[0]?.name ?? 'Administrator';
  const { twoColWhenTablet } = useResponsiveLayout();
  const tabletCardFlex = twoColWhenTablet > 1 ? { flex: 1 } : undefined;

  const modules: {
    title: string;
    subtitle: string;
    icon: keyof typeof MaterialIcons.glyphMap;
    route: string;
    visible: boolean;
    tone: Tone;
    tag: string;
  }[] = [
    {
      title: 'User Management',
      subtitle: 'List, search, create, edit, assign roles, reset password',
      icon: 'group',
      route: 'UsersList',
      visible: hasPermission(user, PERMISSION_KEYS.USERS_READ),
      tone: 'primary',
      tag: 'Directory',
    },
    {
      title: 'Role Management',
      subtitle: 'Create, edit, disable database roles · Super Admin protected',
      icon: 'badge',
      route: 'RolesList',
      visible: hasPermission(user, PERMISSION_KEYS.ROLES_READ),
      tone: 'secondary',
      tag: 'Access',
    },
    {
      title: 'Permissions Catalog',
      subtitle: 'Read-only source-controlled permission definitions',
      icon: 'verified-user',
      route: 'PermissionsCatalog',
      visible: hasPermission(user, PERMISSION_KEYS.PERMISSIONS_READ),
      tone: 'accent',
      tag: 'Catalog',
    },
    {
      title: 'Audit Logs',
      subtitle: 'Immutable administrative & security action trail',
      icon: 'receipt-long',
      route: 'AuditLogs',
      visible: hasPermission(user, PERMISSION_KEYS.AUDIT_READ),
      tone: 'warning',
      tag: 'Security',
    },
    {
      title: 'Recycle Bin (Trash)',
      subtitle: 'Restore or permanently delete users, projects, steps, and reports',
      icon: 'restore-from-trash',
      route: 'Trash',
      visible: hasAnyPermission(user, [
        PERMISSION_KEYS.USERS_RESTORE,
        PERMISSION_KEYS.USERS_PERMANENT_DELETE,
        PERMISSION_KEYS.PROJECTS_RESTORE,
        PERMISSION_KEYS.PROJECTS_PERMANENT_DELETE,
        PERMISSION_KEYS.VISITS_RESTORE,
        PERMISSION_KEYS.VISITS_PERMANENT_DELETE,
      ]),
      tone: 'error',
      tag: 'Recovery',
    },
  ];

  const visibleModules = modules.filter((m) => m.visible);

  return (
    <View style={styles.root}>
      <SafeTopHeader
        title="Management"
        subtitle={`${DEFAULT_SUB_CITY} governance modules`}
        icon="admin-panel-settings"
        tone="primary"
        rightElement={<Badge label={primaryRole} variant="primary" />}
      />

      <ResponsiveScrollBody>
        <View style={[styles.heroCard, cardShadow]}>
          <View style={styles.heroIconWrap}>
            <MaterialIcons name="shield" size={24} color="#FFFFFF" />
          </View>
          <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
            <Text style={styles.heroTitle}>Governance &amp; RBAC</Text>
            <Text style={styles.heroSub}>
              {visibleModules.length} enabled module(s) · Permission-enforced by backend
            </Text>
          </View>
        </View>

        <SectionHeader title="Administration Modules" count={visibleModules.length} />

        <ResponsiveGrid columns={twoColWhenTablet}>
          {visibleModules.map((mod) => (
            <Pressable
              key={mod.route}
              style={tabletCardFlex}
              onPress={() => navigation.navigate(mod.route)}
            >
              <Card style={[styles.moduleCard, tabletCardFlex]}>
                <View style={styles.moduleLeft}>
                  <IconBox icon={mod.icon} tone={mod.tone} size="lg" />
                  <View style={{ flex: 1, minWidth: 0, gap: 3 }}>
                    <View style={styles.titleRow}>
                      <Text style={styles.modTitle}>{mod.title}</Text>
                      <Badge label={mod.tag} variant={mod.tone === 'secondary' ? 'primary' : mod.tone} />
                    </View>
                    <Text style={styles.modSub}>{mod.subtitle}</Text>
                  </View>
                </View>
                <View style={styles.chevronCircle}>
                  <MaterialIcons name="chevron-right" size={20} color={colors.primary} />
                </View>
              </Card>
            </Pressable>
          ))}
        </ResponsiveGrid>
      </ResponsiveScrollBody>
    </View>
  );
}

const useStyles = createThemedStyles((colors) => ({
  root: { flex: 1, backgroundColor: colors.background },
  heroCard: {
    backgroundColor: colors.heroSurface,
    borderWidth: 1,
    borderColor: colors.heroBorder,
    borderRadius: radii.md,
    padding: spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  heroIconWrap: {
    width: 44,
    height: 44,
    borderRadius: radii.default,
    backgroundColor: 'rgba(255,255,255,0.16)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroTitle: { fontSize: 16, fontWeight: '700', color: '#FFFFFF' },
  heroSub: { fontSize: 12, color: '#C7D2FE' },
  moduleCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  moduleLeft: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, flex: 1, minWidth: 0 },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
  modTitle: { fontSize: 15, fontWeight: '700', color: colors.onSurface },
  modSub: { fontSize: 12, color: colors.onSurfaceVariant, lineHeight: 17 },
  chevronCircle: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: colors.primaryContainer,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
}));
