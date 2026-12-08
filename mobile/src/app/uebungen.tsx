import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { FlatList, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Icon, IconButton, Text } from '@/components/ui';
import { useDb } from '@/db';
import { searchExercises, type Exercise } from '@/db/exercises';
import { addExercise, getWorkout } from '@/db/workouts';
import { deliverExercisePick } from '@/features/exercise-pick';
import { AREAS, type Area } from '@/domain/exercise-catalog';
import { formatDayShort } from '@/lib/date';
import { usePushed } from '@/lib/navigation';
import { haptic } from '@/lib/haptics';
import { useLoad } from '@/lib/use-load';
import { fontFamily } from '@/theme/fonts';
import { colors, radius, space, touch } from '@/theme/tokens';

/** Übungsauswahl (mit workoutId) bzw. Übungskatalog zum Stöbern (ohne). */
export default function ExercisePicker() {
  const { workoutId, mode } = useLocalSearchParams<{ workoutId?: string; mode?: string }>();
  const picking = mode === 'pick';
  const db = useDb();
  const insets = useSafeAreaInsets();
  const pushed = usePushed();
  const [query, setQuery] = useState('');
  const [area, setArea] = useState<Area | null>(null);
  const [busy, setBusy] = useState(false);

  const { data: exercises } = useLoad(() => searchExercises(db, { query, area }), `${query}|${area ?? ''}`);
  const { data: inWorkout } = useLoad(async () => {
    if (!workoutId) return new Set<string>();
    const w = await getWorkout(db, workoutId);
    return new Set(w?.exercises.map((e) => e.exerciseId) ?? []);
  }, workoutId ?? '');

  const pick = async (exercise: Exercise) => {
    if (picking) {
      haptic.success();
      deliverExercisePick(exercise);
      router.back();
      return;
    }
    if (!workoutId) {
      router.push({ pathname: '/uebung/[id]', params: { id: exercise.id } });
      return;
    }
    if (busy) return;
    // Schon im Training: nicht doppelt anlegen, einfach zurück zur Übung.
    if (inWorkout?.has(exercise.id)) {
      router.back();
      return;
    }
    setBusy(true);
    haptic.success();
    await addExercise(db, workoutId, exercise.id);
    router.back();
  };

  return (
    <View style={[styles.root, { paddingTop: workoutId || picking || pushed ? space.lg : insets.top + space.sm }]}>
      <View style={[styles.header, pushed && { gap: space.sm }]}>
        {pushed ? <IconButton icon="chevronLeft" label="Zurück" onPress={() => router.back()} /> : null}
        <Text variant="title" style={{ flex: 1 }}>
          {workoutId || picking ? 'Übung hinzufügen' : 'Übungen'}
        </Text>
        {pushed ? null : <IconButton icon="close" label="Schließen" onPress={() => router.back()} />}
      </View>

      <View style={styles.search}>
        <Icon name="search" size={18} color={colors.textMuted} />
        <TextInput
          value={query}
          onChangeText={setQuery}
          placeholder="Suchen, z. B. „Lat“ oder „Kabel“"
          placeholderTextColor={colors.textFaint}
          autoCorrect={false}
          clearButtonMode="while-editing"
          style={styles.searchInput}
          accessibilityLabel="Übung suchen"
        />
      </View>

      <View>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
          {[null, ...AREAS].map((a) => {
            const selected = area === a;
            return (
              <Pressable
                key={a ?? 'alle'}
                accessibilityRole="button"
                accessibilityState={{ selected }}
                onPress={() => setArea(a)}
                style={[styles.chip, selected && styles.chipSelected]}>
                <Text variant="callout" tone={selected ? 'onAccent' : 'default'}>
                  {a ?? 'Alle'}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>
      </View>

      <FlatList
        data={exercises ?? []}
        keyExtractor={(e) => e.id}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        contentContainerStyle={{ paddingBottom: insets.bottom + space.xxl }}
        ListFooterComponent={
          picking ? undefined : (
          <Pressable
            accessibilityRole="button"
            onPress={() =>
              router.push({ pathname: '/uebung-neu', params: { name: query, ...(workoutId ? { workoutId } : {}) } })
            }
            style={({ pressed }) => [styles.row, pressed && styles.pressed]}>
            <View style={[styles.rowIcon, { backgroundColor: colors.accentSoft }]}>
              <Icon name="plus" size={18} color={colors.accent} />
            </View>
            <Text variant="headline" tone="accent">
              Eigene Übung anlegen
            </Text>
          </Pressable>
          )
        }
        ListEmptyComponent={
          exercises ? (
            <Text variant="callout" tone="muted" style={{ padding: space.lg }}>
              Keine Übung gefunden.
            </Text>
          ) : undefined
        }
        renderItem={({ item }) => (
          <Pressable
            accessibilityRole="button"
            onPress={() => pick(item)}
            style={({ pressed }) => [styles.row, pressed && styles.pressed]}>
            <View style={styles.rowIcon}>
              <Text variant="caption" tone="muted">
                {item.area.slice(0, 2)}
              </Text>
            </View>
            <View style={{ flex: 1 }}>
              <Text variant="body" numberOfLines={2}>
                {item.name}
              </Text>
              <Text variant="caption" tone="muted" numberOfLines={1}>
                {[item.equipment, item.lastUsedAt ? `zuletzt ${formatDayShort(new Date(item.lastUsedAt))}` : null]
                  .filter(Boolean)
                  .join(' · ')}
              </Text>
            </View>
            {picking ? (
              <Icon name="plus" size={20} color={colors.accent} />
            ) : !workoutId ? (
              <Icon name="chevron" size={14} color={colors.textFaint} />
            ) : inWorkout?.has(item.id) ? (
              <Text variant="caption" tone="muted">
                Im Training ✓
              </Text>
            ) : (
              <Icon name="plus" size={20} color={colors.accent} />
            )}
          </Pressable>
        )}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: space.lg,
    marginBottom: space.md,
  },
  search: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    marginHorizontal: space.lg,
    paddingHorizontal: space.md,
    height: touch.min + 4,
    borderRadius: radius.field,
    backgroundColor: colors.surface2,
  },
  searchInput: { fontFamily: fontFamily('body'), flex: 1, color: colors.text, fontSize: 17, height: '100%' },
  chips: { gap: space.sm, paddingHorizontal: space.lg, paddingVertical: space.md },
  chip: {
    height: 36,
    paddingHorizontal: space.md,
    borderRadius: radius.pill,
    backgroundColor: colors.surface2,
    justifyContent: 'center',
  },
  chipSelected: { backgroundColor: colors.accent },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingHorizontal: space.lg,
    paddingVertical: space.md,
    minHeight: touch.large,
  },
  pressed: { backgroundColor: colors.surface },
  rowIcon: {
    width: 36,
    height: 36,
    borderRadius: radius.field,
    backgroundColor: colors.surface2,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
