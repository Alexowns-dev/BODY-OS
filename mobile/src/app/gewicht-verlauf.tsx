import { Stack } from 'expo-router';
import { useState } from 'react';
import { FlatList, Pressable, StyleSheet, View } from 'react-native';

import { Sheet, Text } from '@/components/ui';
import { useDb } from '@/db';
import { deleteWeight, listWeights, type WeightEntry } from '@/db/weights';
import { deleteWeightFromHealth } from '@/features/health';
import { formatSigned, formatWeight } from '@/domain/weight';
import { formatDayShort, formatTime } from '@/lib/date';
import { useLoad } from '@/lib/use-load';
import { colors, space } from '@/theme/tokens';

const SOURCE_LABEL: Record<string, string> = { import_happyscale: 'Happy Scale', healthkit: 'Apple Health' };

/** Alle Gewichtsmessungen, neueste zuerst. Antippen → löschen. */
export default function WeightHistory() {
  const db = useDb();
  const [selected, setSelected] = useState<WeightEntry | null>(null);
  const { data, reload } = useLoad(async () => [...(await listWeights(db))].reverse());

  return (
    <>
      <Stack.Screen options={{ title: 'Messungen' }} />
      <FlatList
        style={styles.root}
        contentInsetAdjustmentBehavior="automatic"
        contentContainerStyle={styles.content}
        data={data ?? []}
        keyExtractor={(e) => e.id}
        ItemSeparatorComponent={() => <View style={styles.separator} />}
        ListEmptyComponent={
          data ? (
            <Text variant="callout" tone="muted" align="center" style={{ padding: space.xl }}>
              Noch keine Messung.
            </Text>
          ) : undefined
        }
        renderItem={({ item, index }) => {
          const prev = data?.[index + 1];
          const source = SOURCE_LABEL[item.source];
          return (
            <Pressable
              accessibilityRole="button"
              accessibilityHint="Öffnet Optionen zum Löschen"
              onPress={() => setSelected(item)}
              style={({ pressed }) => [styles.row, pressed && { backgroundColor: colors.surface }]}>
              <View style={{ flex: 1, gap: 2 }}>
                <Text variant="body">{formatDayShort(new Date(item.measuredAt))}</Text>
                <Text variant="caption" tone="muted">
                  {source ?? formatTime(new Date(item.measuredAt))}
                </Text>
              </View>
              {prev ? (
                <Text variant="caption" tone="faint">
                  {formatSigned(item.kg - prev.kg)}
                </Text>
              ) : null}
              <Text variant="headline" style={styles.kg}>
                {formatWeight(item.kg)} kg
              </Text>
            </Pressable>
          );
        }}
      />
      <Sheet
        visible={selected !== null}
        onClose={() => setSelected(null)}
        title={selected ? `${formatWeight(selected.kg)} kg · ${formatDayShort(new Date(selected.measuredAt))}` : undefined}
        actions={[
          {
            label: 'Messung löschen',
            tone: 'danger',
            onPress: async () => {
              if (selected) {
                await deleteWeight(db, selected.id);
                void deleteWeightFromHealth(db, selected.id);
              }
              setSelected(null);
              reload();
            },
          },
        ]}
      />
    </>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  content: { paddingVertical: space.sm, paddingBottom: 64 },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingHorizontal: space.lg, paddingVertical: space.md },
  separator: { height: StyleSheet.hairlineWidth * 2, backgroundColor: colors.separator },
  kg: { minWidth: 92, textAlign: 'right', fontVariant: ['tabular-nums'] },
});
