import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';

import { Button, ModalHeader, Text } from '@/components/ui';
import { useDb } from '@/db';
import { adoptLibraryPlan, getPlan } from '@/db/plan';
import { estimateMinutes, formatScheme, GOALS, PLAN_LIBRARY } from '@/domain/plan';
import { haptic } from '@/lib/haptics';
import { closeAllModals } from '@/lib/navigation';
import { useLoad } from '@/lib/use-load';
import { areas, colors, radius, space } from '@/theme/tokens';

/** Vorschau einer Vorlage – erst ansehen, dann übernehmen. */
export default function PlanTemplate() {
  const { key } = useLocalSearchParams<{ key: string }>();
  const db = useDb();
  const plan = PLAN_LIBRARY.find((p) => p.key === key);
  const { data: active } = useLoad(() => getPlan(db));
  const [error, setError] = useState<string | null>(null);

  if (!plan) {
    return (
      <View style={styles.root}>
        <ModalHeader title="Vorlage" />
      </View>
    );
  }

  const adopt = async () => {
    try {
      await adoptLibraryPlan(db, plan.key);
      haptic.success();
      closeAllModals('/training');
      router.navigate('/training');
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  };

  return (
    <ScrollView style={styles.root} contentContainerStyle={styles.content}>
      <ModalHeader title={plan.name} />
      <Text variant="caption" style={{ color: areas.training.color, marginTop: -space.sm }}>
        {plan.daysPerWeek}× pro Woche · {GOALS[plan.goal]}
      </Text>
      <Text variant="callout" tone="muted">
        {plan.summary}
      </Text>

      {plan.sessions.map((s) => {
        const sets = s.exercises.reduce((n, e) => n + e.sets, 0);
        return (
          <View key={s.name} style={styles.session}>
            <View style={styles.sessionHead}>
              <Text variant="headline" style={{ flex: 1 }}>
                {s.name}
              </Text>
              <Text variant="caption" tone="muted">
                ca. {estimateMinutes(sets)} Min
              </Text>
            </View>
            {s.exercises.map((e) => (
              <View key={e.name} style={styles.exercise}>
                <Text variant="callout" style={{ flex: 1 }} numberOfLines={1}>
                  {e.name}
                </Text>
                <Text variant="callout" tone="muted" style={styles.scheme}>
                  {formatScheme(e)}
                </Text>
              </View>
            ))}
          </View>
        );
      })}

      <Text variant="caption" tone="muted">
        Startgewichte ergeben sich beim ersten Training. Danach steigen erst die Wiederholungen, dann das Gewicht.
      </Text>
      {error ? (
        <Text variant="callout" tone="danger">
          {error}
        </Text>
      ) : null}
      <Button title="Plan übernehmen" onPress={adopt} />
      {active ? (
        <Text variant="caption" tone="faint" align="center">
          Ersetzt „{active.name}“ als aktiven Plan. Deine bisherigen Trainings bleiben.
        </Text>
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  content: { padding: space.lg, paddingBottom: 64, gap: space.md },
  session: {
    backgroundColor: colors.surface,
    borderRadius: radius.card,
    borderCurve: 'continuous',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    paddingHorizontal: space.lg,
    paddingVertical: 14,
    gap: 6,
  },
  sessionHead: { flexDirection: 'row', alignItems: 'baseline', marginBottom: 2 },
  exercise: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  scheme: { fontVariant: ['tabular-nums'] },
});
