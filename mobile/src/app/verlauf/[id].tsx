import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { ScrollView, StyleSheet, TextInput, View } from 'react-native';

import { ExerciseBlock } from '@/components/training/ExerciseBlock';
import { Button, Icon, Sheet, Text } from '@/components/ui';
import { useDb } from '@/db';
import { saveTemplateFromWorkout } from '@/db/templates';
import { discardWorkout, getWorkout, listWorkouts, workoutRecords } from '@/db/workouts';
import { formatDuration, formatKg } from '@/domain/training';
import { formatDayLong } from '@/lib/date';
import { useLoad } from '@/lib/use-load';
import { colors, radius, space, touch } from '@/theme/tokens';

export default function WorkoutDetail() {
  const { id, neu } = useLocalSearchParams<{ id: string; neu?: string }>();
  const db = useDb();
  const [sheet, setSheet] = useState<'template' | 'delete' | null>(null);
  const [templateName, setTemplateName] = useState('');
  const [message, setMessage] = useState<string | null>(null);

  const { data } = useLoad(async () => {
    const [workout, records, summaries] = await Promise.all([
      getWorkout(db, id),
      workoutRecords(db, id),
      listWorkouts(db, { ids: [id] }),
    ]);
    return { workout, records, summary: summaries[0] ?? null };
  }, id);

  const workout = data?.workout;
  const summary = data?.summary;
  const prCount = data?.records.size ?? 0;
  const recordIds = new Set(data?.records.keys() ?? []);
  const isNew = neu === '1';

  return (
    <>
      <Stack.Screen options={{ title: workout?.title ?? 'Training', headerLargeTitle: false }} />
      <ScrollView style={styles.root} contentInsetAdjustmentBehavior="automatic" contentContainerStyle={styles.content}>
        {isNew ? (
          <View style={styles.hero}>
            <Text variant="title">Training gespeichert. Stark.</Text>
            <Text variant="callout" tone="muted">
              {prCount > 0
                ? `${prCount} ${prCount === 1 ? 'neue Bestleistung' : 'neue Bestleistungen'} – das ist Fortschritt, den du sehen kannst.`
                : 'Jede Einheit zählt fürs Comeback. Nächstes Mal schlägt die App dir die Werte von heute vor.'}
            </Text>
          </View>
        ) : workout ? (
          <Text variant="callout" tone="muted">
            {formatDayLong(new Date(workout.startedAt))}
          </Text>
        ) : null}

        {summary ? (
          <View style={styles.stats}>
            <Stat label="Dauer" value={formatDuration(summary.durationS)} />
            <Stat label="Sätze" value={String(summary.setCount)} />
            <Stat label="Volumen (kg)" value={formatKg(Math.round(summary.volumeKg))} />
          </View>
        ) : null}

        {prCount > 0 ? (
          <View style={styles.prRow}>
            <Icon name="trophy" size={16} color={colors.warn} />
            <Text variant="callout" tone="warn">
              {prCount} {prCount === 1 ? 'Bestleistung' : 'Bestleistungen'}
            </Text>
          </View>
        ) : null}

        {workout?.exercises.map((ex) => (
          <ExerciseBlock
            key={`${ex.position}-${ex.exerciseId}`}
            exercise={ex}
            previous={[]}
            progression={undefined}
            readOnly
            records={recordIds}
          />
        ))}

        {message ? (
          <Text variant="callout" tone="accent" align="center">
            {message}
          </Text>
        ) : null}

        {workout ? (
          <View style={styles.actions}>
            {isNew ? <Button title="Fertig" onPress={() => router.back()} /> : null}
            <Button
              title="Als Vorlage speichern"
              variant="secondary"
              icon="list"
              onPress={() => {
                setTemplateName(workout.title);
                setSheet('template');
              }}
            />
            <Button title="Training löschen" variant="secondary" icon="trash" onPress={() => setSheet('delete')} />
          </View>
        ) : null}
      </ScrollView>

      <Sheet
        visible={sheet === 'template'}
        onClose={() => setSheet(null)}
        title="Als Vorlage speichern"
        message="Übungen und Satzanzahl werden übernommen. Starte die Vorlage später mit einem Tap."
        actions={[
          {
            label: 'Speichern',
            tone: 'primary',
            onPress: async () => {
              try {
                await saveTemplateFromWorkout(db, id, templateName);
                setSheet(null);
                setMessage(`Vorlage „${templateName.trim()}“ gespeichert.`);
              } catch (e) {
                setSheet(null);
                setMessage(e instanceof Error ? e.message : String(e));
              }
            },
          },
        ]}>
        <TextInput
          value={templateName}
          onChangeText={setTemplateName}
          placeholder="Name, z. B. Oberkörper"
          placeholderTextColor={colors.textFaint}
          autoFocus
          style={styles.input}
        />
      </Sheet>

      <Sheet
        visible={sheet === 'delete'}
        onClose={() => setSheet(null)}
        title="Training löschen?"
        message="Das Training und alle Sätze werden aus dem Verlauf entfernt."
        actions={[
          {
            label: 'Löschen',
            tone: 'danger',
            onPress: async () => {
              setSheet(null);
              await discardWorkout(db, id);
              router.back();
            },
          },
        ]}
      />
    </>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.stat}>
      <Text variant="metricSmall" numberOfLines={1} adjustsFontSizeToFit>
        {value}
      </Text>
      <Text variant="caption" tone="muted">
        {label}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  content: { padding: space.lg, gap: space.md, paddingBottom: 64 },
  hero: { gap: space.xs, marginBottom: space.xs },
  stats: { flexDirection: 'row', gap: space.sm },
  stat: {
    flex: 1,
    backgroundColor: colors.surface,
    borderRadius: 16,
    padding: space.md,
    gap: 2,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
  },
  prRow: { flexDirection: 'row', alignItems: 'center', gap: space.xs },
  actions: { gap: space.sm, marginTop: space.md },
  input: {
    height: touch.large,
    borderRadius: radius.field,
    backgroundColor: colors.surface2,
    color: colors.text,
    fontSize: 17,
    paddingHorizontal: space.md,
  },
});
