import React, { useMemo } from 'react';
import { RefreshControl, StyleSheet, Text, View } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import {
  Badge,
  Card,
  IconBox,
  NoticeBanner,
  ResponsiveGrid,
  ResponsiveScrollBody,
  StateNotice,
} from '../components/ui';
import { apiClient } from '../lib/api';
import { useResponsiveLayout } from '../theme/responsive';
import { colors, radii, spacing } from '../theme/tokens';

export function PermissionsCatalogScreen() {
  const { twoColWhenTablet } = useResponsiveLayout();
  const query = useQuery({
    queryKey: ['permissions', 'catalog'],
    queryFn: () => apiClient.permissions.list(),
  });

  const grouped = useMemo(() => {
    const map = new Map<string, NonNullable<typeof query.data>>();
    for (const perm of query.data ?? []) {
      const list = map.get(perm.category) ?? [];
      list.push(perm);
      map.set(perm.category, list);
    }
    return Array.from(map.entries());
  }, [query.data]);

  return (
    <View style={styles.root}>
      <ResponsiveScrollBody
        refreshControl={
          <RefreshControl refreshing={query.isRefetching} onRefresh={() => void query.refetch()} />
        }
      >
        <NoticeBanner
          variant="info"
          icon="verified-user"
          title="Read-Only Permission Catalog"
          message="Permission keys are source-controlled and seeded by the backend. Custom permissions cannot be created from the UI."
        />

        {query.isLoading ? (
          <StateNotice kind="loading" message="Loading permission catalog..." />
        ) : query.isError ? (
          <StateNotice kind="error" message="Failed to load permissions." onRetry={() => void query.refetch()} />
        ) : (
          <ResponsiveGrid columns={twoColWhenTablet}>
            {grouped.map(([category, items]) => (
              <Card key={category} style={{ flex: 1, gap: spacing.sm }}>
                <View style={styles.rowBetween}>
                  <View style={styles.catLeft}>
                    <IconBox icon="lock-open" tone="primary" size="sm" />
                    <Text style={styles.category}>{category}</Text>
                  </View>
                  <Badge label={`${items.length} keys`} variant="primary" />
                </View>
                {items.map((item) => (
                  <View key={item.id} style={styles.item}>
                    <View style={styles.codePill}>
                      <Text style={styles.code}>{item.code}</Text>
                    </View>
                    <Text style={styles.desc}>{item.description}</Text>
                  </View>
                ))}
              </Card>
            ))}
          </ResponsiveGrid>
        )}
      </ResponsiveScrollBody>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  catLeft: { flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1, minWidth: 0 },
  category: { fontSize: 15, fontWeight: '700', color: colors.primary },
  item: {
    paddingTop: spacing.sm,
    borderTopWidth: 1,
    borderTopColor: colors.surfaceContainer,
    gap: 4,
  },
  codePill: {
    alignSelf: 'flex-start',
    backgroundColor: colors.primaryContainer,
    borderRadius: radii.sm,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  code: { fontSize: 12, fontWeight: '700', color: colors.primary },
  desc: { fontSize: 12, color: colors.onSurfaceVariant, lineHeight: 17 },
});
