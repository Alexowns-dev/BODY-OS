import { router } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';
import Animated, { FadeIn, FadeOut, LinearTransition } from 'react-native-reanimated';

import { Icon, Text } from '@/components/ui';
import { formatKg, type Progression } from '@/domain/training';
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
  /** Vorgeschlagene Aufwärmsätze (leer = keine nötig). */
  warmups?: { weightKg: number; reps: number }[];
  onAddWarmups?: () => void;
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
  warmups = [],
  onAddWarmups,
}: Props) {
  const [labelA, labelB] = COLUMN_LABELS[exercise.tracking];
  const prevWork = previous.filter((s) => s.setType === 'work');
  const showPrevious = !readOnly && prevWork.length > 0;
  // Laufende Nummer der Arbeitssätze; Aufwärm-/Abkühlsätze zählen nicht mit.
  const workNumbers = exercise.sets.reduce<number[]>(
    (acc, s) => [...acc, (acc[acc.length - 1] ?? 0) + (s.setType === 'work' ? 1 : 0)],
    [],
  );

  // Nur anbieten, solange noch nichts erledigt und kein Aufwärmsatz da ist.
  const offerWarmup =
    !readOnly && !!onAddWarmups && warmups.length > 0 && !exercise.sets.some((s) => s.completed || s.setType === 'warmup');

  return (
    <Animated.View
      entering={FadeIn.duration(motion.normal)}
      exiting={FadeOut.duration(motion.fast)}
      layout={layout}
      style={styles.card}>
      <View style={styles.header}>
        <Pressable
          accessibilityRole="link"
          style={styles.titleWrap}
          onPress={() => router.push({ pathname: '/uebung/[id]', params: { id: exercise.exerciseId } })}>
          <Text variant="headline" numberOfLines={2} style={{ color: areas.training.color }}>
            {exercise.name}
          </Text>
          {!readOnly && progression?.reason ? (
            <Text variant="caption" tone="accent">
              {progression.reason}
            </Text>
          ) : !readOnly && exercise.repMin !== null && exercise.repMax !== null ? (
            <Text variant="caption" tone="muted">
              Ziel {exercise.repMin}–{exercise.repMax} Wdh. · 1–2 in Reserve lassen
            </Text>
          ) : null}
        </Pressable>
        {onOptions ? (
          <Pressable accessibilityRole="button" accessibilityLabel="Übungsoptionen" hitSlop={8} onPress={onOptions}>
            <Icon name="more" size={22} color={colors.textMuted} />
          </Pressable>
        ) : null}
      </View>

      {offerWarmup ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Aufwärmsätze hinzufügen: ${warmups.map((w) => `${formatKg(w.weightKg)} Kilo mal ${w.reps}`).join(', ')}`}
          onPress={() => {
            haptic.select();
            onAddWarmups?.();
          }}
          style={({ pressed }) => [styles.warmup, pressed && { opacity: 0.7 }]}>
          <Icon name="flame" size={13} color={colors.warn} />
          <Text variant="caption" tone="muted" numberOfLines={1} style={{ flex: 1 }}>
            Aufwärmen: {warmups.map((w) => `${formatKg(w.weightKg)} × ${w.reps}`).join(' · ')}
          </Text>
          <Text variant="caption" tone="accent" style={{ fontWeight: '600' }}>
            Hinzufügen
          </Text>
        </Pressable>
      ) : null}

      <View style={styles.columns}>
        {/* Etwas breiter als die Spalte (negativer Rand), damit „SATZ“ nicht umbricht. */}
        <Text variant="overline" tone="faint" numberOfLines={1} style={styles.setLabel}>
          Satz
        </Text>
        {showPrevious ? (
          <Text variant="overline" tone="faint" style={{ width: SET_ROW_COLUMNS.prev, textAlign: 'center' }}>
            Zuletzt
          </Text>
        ) : null}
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
              showPrevious={showPrevious}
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
          <Icon name="plus" size={14} color={colors.textMuted} />
          <Text variant="callout" tone="muted">
            Satz hinzufügen
          </Text>
        </Pressable>
      ) : null}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  warmup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    paddingVertical: space.sm,
    paddingHorizontal: space.md,
    borderRadius: radius.field,
    backgroundColor: colors.warnSoft,
  },
  setLabel: { width: SET_ROW_COLUMNS.badge + 12, marginHorizontal: -6, textAlign: 'center', letterSpacing: 0.4 },
  card: {
    backgroundColor: colors.glass,
    borderRadius: radius.card,
    borderCurve: 'continuous',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    paddingVertical: space.md,
    paddingHorizontal: space.sm,
    gap: 2,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: space.sm,
    paddingHorizontal: space.xs,
    marginBottom: space.xs,
  },
  titleWrap: { flex: 1, gap: 2 },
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
    height: 38,
    marginTop: 2,
  },
});
