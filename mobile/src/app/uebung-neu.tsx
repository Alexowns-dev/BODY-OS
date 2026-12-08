import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';

import { Button, IconButton, Text } from '@/components/ui';
import { useDb } from '@/db';
import { createExercise } from '@/db/exercises';
import { addExercise } from '@/db/workouts';
import { AREAS, EQUIPMENT, type Area, type Equipment, type Tracking } from '@/domain/exercise-catalog';
import { fontFamily } from '@/theme/fonts';
import { colors, radius, space, touch } from '@/theme/tokens';

const TRACKING: { value: Tracking; label: string }[] = [
  { value: 'weight_reps', label: 'Gewicht + Wdh.' },
  { value: 'reps', label: 'Nur Wdh.' },
  { value: 'time', label: 'Zeit' },
  { value: 'distance_time', label: 'Strecke + Zeit' },
];

export default function NewExercise() {
  const params = useLocalSearchParams<{ name?: string; workoutId?: string }>();
  const db = useDb();
  const [name, setName] = useState(params.name ?? '');
  const [area, setArea] = useState<Area>('Brust');
  const [equipment, setEquipment] = useState<Equipment>('Maschine');
  const [tracking, setTracking] = useState<Tracking>('weight_reps');
  const [error, setError] = useState<string | null>(null);

  const save = async () => {
    try {
      const id = await createExercise(db, { name, area, equipment, tracking });
      if (params.workoutId) {
        await addExercise(db, params.workoutId, id);
        router.dismissTo({ pathname: '/einheit/[id]', params: { id: params.workoutId } });
      } else {
        router.replace({ pathname: '/uebung/[id]', params: { id } });
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  };

  return (
    <ScrollView style={styles.root} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      <View style={styles.header}>
        <Text variant="title" style={{ flex: 1 }}>
          Eigene Übung
        </Text>
        <IconButton icon="close" label="Schließen" onPress={() => router.back()} />
      </View>

      <Text variant="overline" tone="muted">
        Name
      </Text>
      <TextInput
        value={name}
        onChangeText={(v) => {
          setName(v);
          setError(null);
        }}
        placeholder="z. B. Brustpresse Hammer Strength"
        placeholderTextColor={colors.textFaint}
        autoFocus
        style={styles.input}
      />
      {error ? (
        <Text variant="caption" tone="danger">
          {error}
        </Text>
      ) : null}

      <Choice label="Bereich" options={AREAS.map((a) => ({ value: a, label: a }))} value={area} onChange={setArea} />
      <Choice
        label="Ausrüstung"
        options={EQUIPMENT.map((e) => ({ value: e, label: e }))}
        value={equipment}
        onChange={setEquipment}
      />
      <Choice label="Erfassung" options={TRACKING} value={tracking} onChange={setTracking} />

      <Button title="Speichern" onPress={save} disabled={name.trim().length < 2} />
    </ScrollView>
  );
}

function Choice<T extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: { value: T; label: string }[];
  value: T;
  onChange: (v: T) => void;
}) {
  return (
    <View style={{ gap: space.sm }}>
      <Text variant="overline" tone="muted">
        {label}
      </Text>
      <View style={styles.chips}>
        {options.map((o) => {
          const selected = o.value === value;
          return (
            <Pressable
              key={o.value}
              accessibilityRole="button"
              accessibilityState={{ selected }}
              onPress={() => onChange(o.value)}
              style={[styles.chip, selected && styles.chipSelected]}>
              <Text variant="callout" tone={selected ? 'onAccent' : 'default'}>
                {o.label}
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
  content: { padding: space.lg, gap: space.lg, paddingBottom: 64 },
  header: { flexDirection: 'row', alignItems: 'center' },
  input: {
    fontFamily: fontFamily('body'),
    height: touch.large,
    borderRadius: radius.field,
    backgroundColor: colors.surface2,
    color: colors.text,
    fontSize: 17,
    paddingHorizontal: space.md,
    marginTop: -space.sm,
  },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  chip: {
    height: 38,
    paddingHorizontal: space.md,
    borderRadius: radius.pill,
    backgroundColor: colors.surface2,
    justifyContent: 'center',
  },
  chipSelected: { backgroundColor: colors.accent },
});
