import React, { useMemo } from 'react';
import { RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { Badge, Card, NoticeBanner, StateNotice } from '../components/ui';
import { apiClient } from '../lib/api';
import { colors, spacing } from '../theme/tokens';

export function PermissionsCatalogScreen() {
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
    <ScrollView
      style={styles.root}
      contentContainerStyle={styles.body}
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
        grouped.map(([category, items]) => (
          <Card key={category} style={{ gap: spacing.sm }}>
            <View style={styles.rowBetween}>
              <Text style={styles.category}>{category}</Text>
              <Badge label={`${items.length}`} variant="neutral" />
            </View>
            {items.map((item) => (
              <View key={item.id} style={styles.item}>
                <Text style={styles.code}>{item.code}</Text>
                <Text style={styles.desc}>{item.description}</Text>
              </View>
            ))}
          </Card>
        ))
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
  body: { padding: spacing.md, gap: spacing.md },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  category: { fontSize: 15, fontWeight: '700', color: colors.primary },
  item: {
    paddingTop: spacing.xs,
    borderTopWidth: 1,
    borderTopColor: colors.outlineVariant,
    gap: 2,
  },
  code: { fontSize: 13, fontWeight: '700', color: colors.onSurface },
  desc: { fontSize: 12, color: colors.onSurfaceVariant },
});
