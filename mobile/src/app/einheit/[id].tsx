import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ExerciseBlock } from '@/components/training/ExerciseBlock';
import { PrToast } from '@/components/training/PrToast';
import { RestTimerBar } from '@/components/training/RestTimerBar';
import { Button, EmptyState, Icon, Sheet, Text } from '@/components/ui';
import { DEFAULT_REST_SECONDS, useDb } from '@/db';
import { getProfile } from '@/db/profile';
import {
  addSet,
  addWarmups,
  completeSet,
  deleteSet,
  discardWorkout,
  exerciseHistory,
  finishWorkout,
  getWorkout,
  removeExercise,
  toLogged,
  uncompleteSet,
  updateSet,
  type WorkoutExercise,
  type WorkoutSet,
} from '@/db/workouts';
import {
  adjustProgression,
  exerciseContext,
  formatClock,
  suggestNext,
  warmupPlan,
  type ExerciseContext,
  type PersonalRecord,
  type SetType,
} from '@/domain/training';
import { restTimer } from '@/features/rest-timer';
import { toDayKey } from '@/lib/date';
import { useLoad } from '@/lib/use-load';
import { areas, colors, radius, space, touch } from '@/theme/tokens';

type SheetState =
  | { kind: 'set'; set: WorkoutSet }
  | { kind: 'exercise'; exercise: WorkoutExercise }
  | { kind: 'finish' }
  | { kind: 'discard' }
  | { kind: 'error'; message: string }
  | null;

const SET_TYPES: { type: SetType; label: string }[] = [
  { type: 'work', label: 'Arbeitssatz' },
  { type: 'warmup', label: 'Aufwärmsatz' },
  { type: 'cooldown', label: 'Abkühlsatz' },
];

export default function WorkoutScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const db = useDb();
  const insets = useSafeAreaInsets();
  const [sheet, setSheet] = useState<SheetState>(null);
  const [records, setRecords] = useState<PersonalRecord[] | null>(null);
  const clearRecords = useCallback(() => setRecords(null), []);

  const { data: workout, reload } = useLoad(() => getWorkout(db, id), id);
  const { data: profile } = useLoad(() => getProfile(db));
  const exerciseKey = [...new Set(workout?.exercises.map((e) => e.exerciseId) ?? [])].join(',');
  // Letzte Einheiten je Übung: die jüngste für den Vorschlag, die drei davor für Pause und Stillstand.
  const { data: history } = useLoad(async () => {
    const prev: Record<string, WorkoutSet[]> = {};
    const ctx: Record<string, ExerciseContext> = {};
    const today = toDayKey(new Date());
    for (const exId of exerciseKey.split(',').filter(Boolean)) {
      const sessions = (await exerciseHistory(db, exId, 4)).filter((s) => s.workoutId !== id);
      prev[exId] = sessions[0]?.sets ?? [];
      ctx[exId] = exerciseContext(
        sessions.map((s) => ({ day: toDayKey(new Date(s.startedAt)), sets: s.sets.map(toLogged) })),
        today,
      );
    }
    return { prev, ctx };
  }, `${id}|${exerciseKey}`);
  const previous = history?.prev;

  const act = async (fn: () => Promise<unknown>) => {
    try {
      await fn();
    } catch (e) {
      setSheet({ kind: 'error', message: e instanceof Error ? e.message : String(e) });
    }
    reload();
  };

  if (workout === null) {
    return (
      <View style={[styles.root, styles.center, { paddingTop: insets.top }]}>
        <Text variant="headline">Training nicht gefunden.</Text>
        <Button title="Zurück" variant="secondary" onPress={() => router.back()} />
      </View>
    );
  }
  if (!workout) return <View style={styles.root} />;

  const allSets = workout.exercises.flatMap((e) => e.sets);
  const doneCount = allSets.filter((s) => s.completed).length;

  return (
    <View style={styles.root}>
      <View style={[styles.header, { paddingTop: insets.top + space.sm }]}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Minimieren – Training läuft weiter"
          hitSlop={8}
          onPress={() => router.back()}
          style={styles.headerButton}>
          <Icon name="chevronDown" size={18} color={colors.text} />
        </Pressable>
        <View style={styles.headerTitle}>
          <Text variant="headline" numberOfLines={1}>
            {workout.title}
          </Text>
          <Elapsed startedAt={workout.startedAt} />
        </View>
        <Pressable
          accessibilityRole="button"
          onPress={() => setSheet({ kind: 'finish' })}
          style={({ pressed }) => [styles.finish, pressed && { opacity: 0.8 }]}>
          <Text variant="callout" tone="onAccent" style={{ fontWeight: '700' }}>
            Beenden
          </Text>
        </Pressable>
      </View>
      {/* Wie weit bist du? Ein dünner Balken statt Zahlenkolonnen. */}
      <View style={styles.progressTrack} accessibilityLabel={`${doneCount} von ${allSets.length} Sätzen erledigt`}>
        <View style={[styles.progressFill, { width: `${allSets.length ? (doneCount / allSets.length) * 100 : 0}%` }]} />
      </View>

      <KeyboardAvoidingView style={styles.root} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView
          contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 140 }]}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag">
          {workout.exercises.length === 0 ? (
            <View style={styles.empty}>
              <EmptyState
                area="training"
                icon="training"
                title="Los geht's"
                message="Füge deine erste Übung hinzu. Werte vom letzten Mal stehen dann grau als Vorschlag in den Feldern – ein Tap auf ✓ übernimmt sie."
              />
            </View>
          ) : null}

          {workout.exercises.map((ex) => {
            const prev = previous?.[ex.exerciseId] ?? [];
            const base = suggestNext(
              prev.map(toLogged),
              ex.repMin !== null && ex.repMax !== null ? { repMin: ex.repMin, repMax: ex.repMax, stepKg: ex.stepKg } : undefined,
            );
            // Nach Pause oder bei Stillstand leichter – sonst bleibt der normale Vorschlag.
            const ctx = history?.ctx[ex.exerciseId];
            const progression = ctx ? adjustProgression(base, ctx, { stepKg: ex.stepKg, repMin: ex.repMin }) : base;
            // Aufwärmen nach dem geplanten Arbeitsgewicht: Vorschlag > eingetragener Wert > letztes Mal.
            const workKg =
              progression.sets[0]?.weightKg ??
              ex.sets.find((s) => s.setType === 'work')?.weightKg ??
              prev.find((s) => s.setType === 'work')?.weightKg ??
              null;
            const warmups = ex.tracking === 'weight_reps' && workKg ? warmupPlan(workKg, ex.stepKg) : [];
            return (
              <ExerciseBlock
                key={`${ex.position}-${ex.exerciseId}`}
                exercise={ex}
                previous={prev}
                progression={progression}
                warmups={warmups}
                onAddWarmups={() => act(() => addWarmups(db, workout.id, ex.position, warmups))}
                onChangeSet={(set, patch) => act(() => updateSet(db, set.id, patch))}
                onToggleSet={(set, values) =>
                  act(async () => {
                    if (set.completed) {
                      await uncompleteSet(db, set.id);
                      return;
                    }
                    const prs = await completeSet(db, set.id, values);
                    if (prs.length) setRecords(prs);
                    restTimer.start(ex.restSeconds ?? profile?.restSeconds ?? DEFAULT_REST_SECONDS, ex.name);
                  })
                }
                onSetOptions={(set) => setSheet({ kind: 'set', set })}
                onAddSet={() => act(() => addSet(db, workout.id, ex.position))}
                onOptions={() => setSheet({ kind: 'exercise', exercise: ex })}
              />
            );
          })}

          <Button
            title="Übung hinzufügen"
            icon="plus"
            variant={workout.exercises.length === 0 ? 'primary' : 'secondary'}
            onPress={() => router.push({ pathname: '/uebungen', params: { workoutId: workout.id } })}
          />
        </ScrollView>
      </KeyboardAvoidingView>

      <RestTimerBar bottomInset={insets.bottom} />
      <PrToast records={records} topInset={insets.top} onDone={clearRecords} />

      <Sheet
        visible={sheet?.kind === 'set'}
        onClose={() => setSheet(null)}
        title="Satz"
        actions={
          sheet?.kind === 'set'
            ? [
                ...SET_TYPES.map((t) => ({
                  label: t.label,
                  selected: sheet.set.setType === t.type,
                  onPress: () => {
                    setSheet(null);
                    void act(() => updateSet(db, sheet.set.id, { setType: t.type }));
                  },
                })),
                {
                  label: 'Satz löschen',
                  tone: 'danger' as const,
                  onPress: () => {
                    setSheet(null);
                    void act(() => deleteSet(db, sheet.set.id));
                  },
                },
              ]
            : []
        }>
        {sheet?.kind === 'set' ? (
          <RirPicker
            value={sheet.set.rir}
            onPick={(rir) => {
              setSheet(null);
              void act(() => updateSet(db, sheet.set.id, { rir }));
            }}
          />
        ) : null}
      </Sheet>

      <Sheet
        visible={sheet?.kind === 'exercise'}
        onClose={() => setSheet(null)}
        title={sheet?.kind === 'exercise' ? sheet.exercise.name : undefined}
        actions={
          sheet?.kind === 'exercise'
            ? [
                {
                  label: 'Verlauf & Bestwerte',
                  onPress: () => {
                    setSheet(null);
                    router.push({ pathname: '/uebung/[id]', params: { id: sheet.exercise.exerciseId } });
                  },
                },
                {
                  label: 'Übung entfernen',
                  tone: 'danger',
                  onPress: () => {
                    setSheet(null);
                    void act(() => removeExercise(db, workout.id, sheet.exercise.position));
                  },
                },
              ]
            : []
        }
      />

      <Sheet
        visible={sheet?.kind === 'finish'}
        onClose={() => setSheet(null)}
        title="Training beenden?"
        message={`${doneCount} von ${allSets.length} Sätzen erledigt. Leere Sätze werden entfernt, angefangene als ausgelassen gespeichert.`}
        actions={[
          {
            label: 'Training beenden',
            tone: 'primary',
            onPress: async () => {
              setSheet(null);
              try {
                await finishWorkout(db, workout.id);
                restTimer.stop();
                router.replace({ pathname: '/verlauf/[id]', params: { id: workout.id, neu: '1' } });
              } catch (e) {
                setSheet({ kind: 'error', message: e instanceof Error ? e.message : String(e) });
              }
            },
          },
          { label: 'Training verwerfen', tone: 'danger', onPress: () => setSheet({ kind: 'discard' }) },
        ]}
      />

      <Sheet
        visible={sheet?.kind === 'discard'}
        onClose={() => setSheet(null)}
        title="Training wirklich verwerfen?"
        message="Alle Sätze dieses Trainings werden gelöscht."
        actions={[
          {
            label: 'Verwerfen',
            tone: 'danger',
            onPress: async () => {
              setSheet(null);
              await discardWorkout(db, workout.id);
              restTimer.stop();
              router.back();
            },
          },
        ]}
      />

      <Sheet
        visible={sheet?.kind === 'error'}
        onClose={() => setSheet(null)}
        title="Hinweis"
        message={sheet?.kind === 'error' ? sheet.message : undefined}
      />
    </View>
  );
}

function Elapsed({ startedAt }: { startedAt: string }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  return (
    <Text variant="caption" style={{ fontVariant: ['tabular-nums'], color: areas.training.color }}>
      {formatClock((now - Date.parse(startedAt)) / 1000)}
    </Text>
  );
}

const RIR_VALUES = [0, 1, 2, 3, 4];

function RirPicker({ value, onPick }: { value: number | null; onPick: (rir: number | null) => void }) {
  return (
    <View style={styles.rir}>
      <Text variant="caption" tone="muted" align="center">
        Wie viele Wiederholungen wären noch gegangen? (RIR)
      </Text>
      <View style={styles.rirRow}>
        {RIR_VALUES.map((v) => {
          const selected = value === v;
          return (
            <Pressable
              key={v}
              accessibilityRole="button"
              accessibilityState={{ selected }}
              onPress={() => onPick(selected ? null : v)}
              style={[styles.rirChip, selected && styles.rirChipSelected]}>
              <Text variant="headline" tone={selected ? 'onAccent' : 'default'}>
                {v === 4 ? '4+' : String(v)}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  center: { alignItems: 'center', justifyContent: 'center', gap: space.lg },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingHorizontal: space.lg,
    paddingBottom: space.sm,
    backgroundColor: colors.bg,
  },
  progressTrack: { height: 2, backgroundColor: colors.border },
  progressFill: { height: 2, backgroundColor: areas.training.color },
  headerButton: {
    width: 36,
    height: 36,
    borderRadius: radius.pill,
    backgroundColor: colors.surface2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: { flex: 1, alignItems: 'center' },
  finish: {
    height: 36,
    paddingHorizontal: space.md + 2,
    borderRadius: radius.pill,
    backgroundColor: colors.accent,
    justifyContent: 'center',
  },
  content: { padding: space.sm, paddingTop: space.md, gap: space.sm },
  empty: { padding: space.lg },
  rir: { gap: space.sm, marginTop: space.sm },
  rirRow: { flexDirection: 'row', gap: space.sm, justifyContent: 'center' },
  rirChip: {
    width: touch.large,
    height: touch.min,
    borderRadius: radius.field,
    backgroundColor: colors.surface2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rirChipSelected: { backgroundColor: colors.accent },
});
