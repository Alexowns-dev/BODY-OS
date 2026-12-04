import { router } from 'expo-router';

import { Card, EmptyState, Text } from '@/components/ui';
import { useDb } from '@/db';
import { getActiveWorkoutId, listWorkouts } from '@/db/workouts';
import { formatDuration } from '@/domain/training';
import { formatDayShort, toDayKey } from '@/lib/date';
import { useLoad } from '@/lib/use-load';

/** Training auf „Heute“: laufendes Training, heutiges Training oder letzte Einheit. */
export function TodayTrainingCard() {
  const db = useDb();
  const { data } = useLoad(async () => {
    const [activeId, last] = await Promise.all([getActiveWorkoutId(db), listWorkouts(db, { limit: 1 })]);
    return { activeId, last: last[0] ?? null };
  });

  if (data?.activeId) {
    const id = data.activeId;
    return (
      <Card label="Training läuft" icon="timer" area="training" onPress={() => router.push({ pathname: '/einheit/[id]', params: { id } })}>
        <Text variant="title">Weiter trainieren</Text>
        <Text variant="callout" tone="muted">
          Tippe, um zu deinen Sätzen zurückzukehren.
        </Text>
      </Card>
    );
  }

  const last = data?.last;
  const today = last && toDayKey(new Date(last.startedAt)) === toDayKey(new Date());

  return (
    <Card label="Training" icon="training" area="training" onPress={() => router.push('/training')}>
      {last ? (
        <>
          <Text variant="title">{today ? 'Heute erledigt ✓' : last.title}</Text>
          <Text variant="callout" tone="muted">
            {today ? last.title : `Zuletzt ${formatDayShort(new Date(last.startedAt))}`} · {formatDuration(last.durationS)} ·{' '}
            {last.setCount} Sätze
          </Text>
        </>
      ) : (
        <EmptyState
          area="training"
          icon="training"
          title="Bereit für Einheit 1?"
          message="Starte ein Training – deine Werte von 2023/24 kommen mit dem Import, dein Startplan mit der Einrichtung."
        />
      )}
    </Card>
  );
}
