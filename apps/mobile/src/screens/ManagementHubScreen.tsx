import React from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import { PERMISSION_KEYS } from '@repo/shared-types';
import { Badge, Card, NoticeBanner, SafeTopHeader } from '../components/ui';
import { hasPermission, useAuthStore } from '../store/authStore';
import { colors, radii, spacing } from '../theme/tokens';

export function ManagementHubScreen({
  navigation,
}: {
  navigation: { navigate: (route: string) => void };
}) {
  const user = useAuthStore((s) => s.user);
  const primaryRole = user?.roles[0]?.name ?? 'Administrator';

  const modules = [
    {
      title: 'User Management',
      subtitle: 'List, search, create, edit, assign roles, reset password',
      icon: 'group' as const,
      route: 'UsersList',
      visible: hasPermission(user, PERMISSION_KEYS.USERS_READ),
      tintBg: colors.primaryContainer,
      tintFg: colors.primary,
    },
    {
      title: 'Role Management',
      subtitle: 'Create, edit, disable database roles · Super Admin protected',
      icon: 'badge' as const,
      route: 'RolesList',
      visible: hasPermission(user, PERMISSION_KEYS.ROLES_READ),
      tintBg: colors.primaryContainer,
      tintFg: colors.primary,
    },
    {
      title: 'Permissions Catalog',
      subtitle: 'Read-only source-controlled permission definitions',
      icon: 'verified-user' as const,
      route: 'PermissionsCatalog',
      visible: hasPermission(user, PERMISSION_KEYS.PERMISSIONS_READ),
      tintBg: colors.accentContainer,
      tintFg: colors.accent,
    },
    {
      title: 'Audit Logs',
      subtitle: 'Immutable administrative & security action trail',
      icon: 'receipt-long' as const,
      route: 'AuditLogs',
      visible: hasPermission(user, PERMISSION_KEYS.AUDIT_READ),
      tintBg: colors.surfaceContainer,
      tintFg: colors.onSurfaceVariant,
    },
  ].filter((m) => m.visible);

  return (
    <View style={styles.root}>
      <SafeTopHeader>
        <View style={{ flex: 1 }}>
          <Text style={styles.title}>Management</Text>
          <Text style={styles.subtitle}>Permission-gated governance modules</Text>
        </View>
        <Badge label={primaryRole} variant="primary" />
      </SafeTopHeader>

      <ScrollView contentContainerStyle={styles.body}>
        {modules.map((mod) => (
          <Pressable key={mod.route} onPress={() => navigation.navigate(mod.route)}>
            <Card style={styles.moduleCard}>
              <View style={styles.moduleLeft}>
                <View style={[styles.iconBox, { backgroundColor: mod.tintBg }]}>
                  <MaterialIcons name={mod.icon} size={22} color={mod.tintFg} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.modTitle}>{mod.title}</Text>
                  <Text style={styles.modSub}>{mod.subtitle}</Text>
                </View>
              </View>
              <MaterialIcons name="chevron-right" size={22} color={colors.onSurfaceVariant} />
            </Card>
          </Pressable>
        ))}

        <NoticeBanner
          variant="warning"
          icon="shield"
          title="Super Admin Role Protected"
          message="System-level Super Admin permissions cannot be disabled or deleted to prevent administrative lockout."
        />
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
  header: {
    backgroundColor: colors.surfaceLowest,
    borderBottomWidth: 1,
    borderBottomColor: colors.outlineVariant,
    padding: spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  title: { fontSize: 18, fontWeight: '700', color: colors.onSurface },
  subtitle: { fontSize: 12, color: colors.onSurfaceVariant },
  body: { padding: spacing.md, gap: spacing.sm },
  moduleCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  moduleLeft: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, flex: 1 },
  iconBox: {
    width: 44,
    height: 44,
    borderRadius: radii.default,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modTitle: { fontSize: 15, fontWeight: '700', color: colors.onSurface },
  modSub: { fontSize: 12, color: colors.onSurfaceVariant },
});
