import { router } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';
import Animated, { FadeIn, FadeOut, LinearTransition } from 'react-native-reanimated';

import { Icon, Text } from '@/components/ui';
import type { Progression } from '@/domain/training';
import type { SetPatch, WorkoutExercise, WorkoutSet } from '@/db/workouts';
import { haptic } from '@/lib/haptics';
import { areas, colors, motion, radius, space } from '@/theme/tokens';

import { COLUMN_LABELS, SET_ROW_COLUMNS, SetRow } from './SetRow';

const layout = LinearTransition.springify().damping(motion.spring.damping).stiffness(motion.spring.stiffness);

type Props = {
  exercise: WorkoutExercise;
  previous: WorkoutSet[];
  progression: Progression | undefined;
  readOnly?: boolean;
  /** Satz-IDs mit Bestleistung (Pokal-Markierung im Verlauf). */
  records?: Set<string>;
  onChangeSet?: (set: WorkoutSet, patch: SetPatch) => void;
  onToggleSet?: (set: WorkoutSet, values: SetPatch) => void;
  onSetOptions?: (set: WorkoutSet) => void;
  onAddSet?: () => void;
  onOptions?: () => void;
};

export function ExerciseBlock({
  exercise,
  previous,
  progression,
  readOnly,
  records,
  onChangeSet,
  onToggleSet,
  onSetOptions,
  onAddSet,
  onOptions,
}: Props) {
  const [labelA, labelB] = COLUMN_LABELS[exercise.tracking];
  const prevWork = previous.filter((s) => s.setType === 'work');
  // Laufende Nummer der Arbeitssätze; Aufwärm-/Abkühlsätze zählen nicht mit.
  const workNumbers = exercise.sets.reduce<number[]>(
    (acc, s) => [...acc, (acc[acc.length - 1] ?? 0) + (s.setType === 'work' ? 1 : 0)],
    [],
  );

  return (
    <Animated.View entering={FadeIn.duration(motion.normal)} exiting={FadeOut.duration(motion.fast)} layout={layout} style={styles.card}>
      <View style={styles.header}>
        <Pressable
          accessibilityRole="link"
          style={styles.titleWrap}
          onPress={() => router.push({ pathname: '/uebung/[id]', params: { id: exercise.exerciseId } })}>
          <View style={styles.nameRow}>
            <View style={styles.dot} />
            <Text variant="headline" numberOfLines={2} style={{ flex: 1 }}>
              {exercise.name}
            </Text>
          </View>
          {!readOnly && progression?.reason ? (
            <Text variant="caption" tone="accent">
              {progression.reason}
            </Text>
          ) : null}
        </Pressable>
        {onOptions ? (
          <Pressable accessibilityRole="button" accessibilityLabel="Übungsoptionen" hitSlop={8} onPress={onOptions}>
            <Icon name="more" size={22} color={colors.textMuted} />
          </Pressable>
        ) : null}
      </View>

      <View style={styles.columns}>
        <Text variant="overline" tone="faint" style={{ width: SET_ROW_COLUMNS.badge, textAlign: 'center' }}>
          Satz
        </Text>
        {readOnly ? null : (
          <Text variant="overline" tone="faint" style={{ width: SET_ROW_COLUMNS.prev, textAlign: 'center' }}>
            Vorher
          </Text>
        )}
        <Text variant="overline" tone="faint" style={styles.col}>
          {labelA ?? ''}
        </Text>
        <Text variant="overline" tone="faint" style={styles.col}>
          {labelB}
        </Text>
        <View style={{ width: SET_ROW_COLUMNS.check }} />
      </View>

      {exercise.sets.map((set, i) => {
        const isWork = set.setType === 'work';
        const workNo = workNumbers[i] ?? 0;
        const idx = workNo - 1;
        return (
          <Animated.View
            key={set.id}
            entering={readOnly ? undefined : FadeIn.duration(motion.normal)}
            exiting={FadeOut.duration(motion.fast)}
            layout={layout}>
            <SetRow
              set={set}
              number={workNo}
              tracking={exercise.tracking}
              previous={isWork ? prevWork[idx] : undefined}
              suggestion={isWork ? progression?.sets[idx] : undefined}
              readOnly={readOnly}
              onChange={(patch) => onChangeSet?.(set, patch)}
              onToggle={(values) => onToggleSet?.(set, values)}
              onOptions={() => onSetOptions?.(set)}
            />
            {records?.has(set.id) ? (
              <View style={styles.pr}>
                <Icon name="trophy" size={12} color={colors.warn} />
                <Text variant="caption" tone="warn">
                  Bestleistung
                </Text>
              </View>
            ) : null}
          </Animated.View>
        );
      })}

      {onAddSet ? (
        <Pressable
          accessibilityRole="button"
          onPress={() => {
            haptic.select();
            onAddSet();
          }}
          style={({ pressed }) => [styles.addSet, pressed && { opacity: 0.7 }]}>
          <Icon name="plus" size={16} color={colors.accent} />
          <Text variant="callout" tone="accent">
            Satz hinzufügen
          </Text>
        </Pressable>
      ) : null}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.card,
    borderCurve: 'continuous',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    padding: space.md,
    gap: space.xs,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: space.sm,
    paddingHorizontal: space.xs,
    marginBottom: space.xs,
  },
  titleWrap: { flex: 1, gap: 2 },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: areas.training.color },
  columns: {
    flexDirection: 'row',
    gap: space.sm,
    paddingHorizontal: space.xs,
  },
  col: { flex: 1, textAlign: 'center' },
  pr: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingLeft: SET_ROW_COLUMNS.badge + space.md,
    marginTop: -2,
  },
  addSet: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.xs,
    height: 44,
    marginTop: space.xs,
  },
});
