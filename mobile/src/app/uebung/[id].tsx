import { Stack, useLocalSearchParams } from 'expo-router';
import { ScrollView, StyleSheet, View } from 'react-native';

import { LineChart } from '@/components/charts/LineChart';
import { previousLabel } from '@/components/training/SetRow';
import { Card, EmptyState, Text } from '@/components/ui';
import { useDb } from '@/db';
import { getExercise } from '@/db/exercises';
import { bestsForExercise, exerciseHistory } from '@/db/workouts';
import { bestE1rm, formatKg } from '@/domain/training';
import { formatDayShort } from '@/lib/date';
import { useLoad } from '@/lib/use-load';
import { areas, colors, space } from '@/theme/tokens';

/** Übungsdetails: Bestwerte, Kraftkurve (e1RM pro Einheit) und Verlauf. */
export default function ExerciseDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const db = useDb();
  const { data } = useLoad(async () => {
    const [exercise, history, bests] = await Promise.all([
      getExercise(db, id),
      exerciseHistory(db, id),
      bestsForExercise(db, id),
    ]);
    return { exercise, history, bests };
  }, id);

  const exercise = data?.exercise;
  const tracking = exercise?.tracking ?? 'weight_reps';
  const showStrength = tracking === 'weight_reps';
  // Bester Satz je Einheit, älteste zuerst.
  const strengthPoints = (data?.history ?? [])
    .map((session) => ({
      t: Date.parse(session.startedAt),
      y: bestE1rm(session.sets.filter((s) => s.completed).map((s) => ({ ...s, completed: true }))) ?? 0,
    }))
    .filter((p) => p.y > 0)
    .reverse();

  return (
    <ScrollView style={styles.root} contentInsetAdjustmentBehavior="automatic" contentContainerStyle={styles.content}>
      {/* Der Name steht groß auf der Seite – oben reicht „Übung“, sonst steht er doppelt. */}
      <Stack.Screen options={{ title: 'Übung' }} />
      {exercise ? (
        <View style={{ gap: 4 }}>
          <Text variant="title">{exercise.name}</Text>
          <Text variant="callout" tone="muted">
            {[exercise.area, exercise.equipment].filter(Boolean).join(' · ')}
          </Text>
          {exercise.primaryMuscles.length ? (
            <Text variant="caption" tone="muted">
              Primär: {exercise.primaryMuscles.join(', ')}
              {exercise.secondaryMuscles.length ? ` · Sekundär: ${exercise.secondaryMuscles.join(', ')}` : ''}
            </Text>
          ) : null}
        </View>
      ) : null}

      {showStrength && data?.bests.hasHistory ? (
        <View style={styles.stats}>
          <Stat label="Bestes e1RM" value={data.bests.bests.maxE1rm ? `${formatKg(Math.round(data.bests.bests.maxE1rm * 10) / 10)} kg` : '–'} />
          <Stat label="Schwerstes Gewicht" value={data.bests.bests.maxWeightKg ? `${formatKg(data.bests.bests.maxWeightKg)} kg` : '–'} />
          <Stat label="Einheiten" value={String(data.history.length)} />
        </View>
      ) : null}

      {showStrength && data && strengthPoints.length >= 2 ? (
        <Card label="Kraftkurve · e1RM" icon="progress" area="training">
          <LineChart
            points={strengthPoints}
            color={areas.training.color}
            height={170}
            formatY={(v) => `${formatKg(Math.round(v * 10) / 10)} kg`}
            formatT={(t) => formatDayShort(new Date(t))}
          />
        </Card>
      ) : null}

      {data && data.history.length === 0 ? (
        <Card>
          <EmptyState
            area="training"
            icon="history"
            title="Noch kein Verlauf"
            message="Sobald du diese Übung trainierst, siehst du hier jede Einheit und deine Bestwerte."
          />
        </Card>
      ) : null}

      {data?.history.map((session) => {
        const done = session.sets.filter((s) => s.completed);
        const best = bestE1rm(done.map((s) => ({ ...s, completed: true })));
        return (
          <Card key={session.workoutId} label={`${formatDayShort(new Date(session.startedAt))} · ${session.title}`}>
            <Text variant="body" style={{ fontVariant: ['tabular-nums'] }}>
              {done.map((s) => previousLabel(s, tracking)).join('   ')}
            </Text>
            {showStrength && best ? (
              <Text variant="caption" tone="muted">
                Stärkster Satz: e1RM {formatKg(Math.round(best * 10) / 10)} kg
              </Text>
            ) : null}
          </Card>
        );
      })}
    </ScrollView>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.stat}>
      <Text variant="metricSmall">{value}</Text>
      <Text variant="caption" tone="muted">
        {label}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  content: { padding: space.lg, gap: space.md, paddingBottom: 64 },
  stats: { flexDirection: 'row', gap: space.sm },
  stat: {
    flex: 1,
    backgroundColor: colors.glass,
    borderRadius: 16,
    padding: space.md,
    gap: 2,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
  },
});
