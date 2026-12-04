import { closeModal } from '@/lib/navigation';
import { useState } from 'react';
import { ScrollView, StyleSheet, TextInput, View } from 'react-native';

import { Button, ModalHeader, Text } from '@/components/ui';
import { useDb } from '@/db';
import { getProfile, updateProfile } from '@/db/profile';
import { parseDecimal } from '@/domain/training';
import { formatWeight } from '@/domain/weight';
import { haptic } from '@/lib/haptics';
import { useLoad } from '@/lib/use-load';
import { colors, radius, space, touch } from '@/theme/tokens';

/** Zielgewicht und Größe (für BMI). Beides optional und jederzeit änderbar. */
export default function GoalScreen() {
  const db = useDb();
  const [goal, setGoal] = useState<string | null>(null);
  const [height, setHeight] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const { data: profile } = useLoad(() => getProfile(db));

  // Felder zeigen die gespeicherten Werte, bis du sie änderst.
  const goalText = goal ?? (profile?.goalWeightKg != null ? formatWeight(profile.goalWeightKg) : '');
  const heightText = height ?? (profile?.heightCm != null ? String(Math.round(profile.heightCm)) : '');

  const save = async () => {
    try {
      const goalKg = goalText.trim() === '' ? null : parseDecimal(goalText);
      const heightCm = heightText.trim() === '' ? null : parseDecimal(heightText);
      if (goalText.trim() !== '' && goalKg === null) throw new Error('Zielgewicht ist keine gültige Zahl.');
      if (heightText.trim() !== '' && heightCm === null) throw new Error('Größe ist keine gültige Zahl.');
      await updateProfile(db, { goalWeightKg: goalKg, heightCm });
      haptic.success();
      closeModal();
    } catch (e) {
      haptic.impact();
      setError(e instanceof Error ? e.message : String(e));
    }
  };

  return (
    <ScrollView style={styles.root} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      <ModalHeader title="Ziel" />

      <Field
        label="Zielgewicht"
        unit="kg"
        value={goalText}
        onChange={(v) => {
          setGoal(v);
          setError(null);
        }}
        placeholder="z. B. 95"
        hint="Daraus berechnet die App dein voraussichtliches Zieldatum. Leer lassen = kein Ziel."
        autoFocus
      />
      <Field
        label="Größe"
        unit="cm"
        value={heightText}
        onChange={(v) => {
          setHeight(v);
          setError(null);
        }}
        placeholder="z. B. 185"
        hint="Nur für den BMI. Bleibt auf deinem Gerät."
      />

      {error ? (
        <Text variant="callout" tone="danger">
          {error}
        </Text>
      ) : null}

      <Button title="Speichern" onPress={save} />
    </ScrollView>
  );
}

function Field(props: {
  label: string;
  unit: string;
  value: string;
  onChange: (v: string) => void;
  placeholder: string;
  hint: string;
  autoFocus?: boolean;
}) {
  return (
    <View style={styles.field}>
      <Text variant="overline" tone="muted">
        {props.label}
      </Text>
      <View style={styles.inputRow}>
        <TextInput
          value={props.value}
          onChangeText={props.onChange}
          placeholder={props.placeholder}
          placeholderTextColor={colors.textFaint}
          keyboardType="decimal-pad"
          autoFocus={props.autoFocus}
          accessibilityLabel={props.label}
          style={styles.input}
        />
        <Text variant="headline" tone="muted">
          {props.unit}
        </Text>
      </View>
      <Text variant="caption" tone="muted">
        {props.hint}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  content: { padding: space.lg, gap: space.lg },
  field: { gap: space.sm },
  inputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    backgroundColor: colors.surface2,
    borderRadius: radius.field,
    paddingHorizontal: space.md,
  },
  input: { flex: 1, height: touch.large, color: colors.text, fontSize: 22, fontWeight: '600', fontVariant: ['tabular-nums'] },
});
