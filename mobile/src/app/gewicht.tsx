import { closeModal } from '@/lib/navigation';
import { useState } from 'react';
import { ScrollView, StyleSheet, TextInput, View } from 'react-native';

import { Button, ModalHeader, Segmented, Text } from '@/components/ui';
import { useDb } from '@/db';
import { addWeight, dayToMeasuredAt, listWeights } from '@/db/weights';
import { parseDecimal } from '@/domain/training';
import { addDays, formatSigned, formatWeight } from '@/domain/weight';
import { haptic } from '@/lib/haptics';
import { toDayKey } from '@/lib/date';
import { nowIso } from '@/lib/id';
import { useLoad } from '@/lib/use-load';
import { areas, colors, radius, space } from '@/theme/tokens';

type When = 'heute' | 'gestern';

/** Gewicht eintragen: ein Feld, Ziffernblock, fertig – so schnell wie in Happy Scale. */
export default function WeightEntry() {
  const db = useDb();
  const [value, setValue] = useState('');
  const [when, setWhen] = useState<When>('heute');
  const [error, setError] = useState<string | null>(null);
  const { data: last } = useLoad(async () => (await listWeights(db)).at(-1) ?? null);

  const kg = parseDecimal(value);
  const diff = kg !== null && last ? kg - last.kg : null;

  const save = async () => {
    if (kg === null) return;
    try {
      const today = toDayKey(new Date());
      const measuredAt = when === 'heute' ? nowIso() : dayToMeasuredAt(addDays(today, -1));
      await addWeight(db, kg, measuredAt);
      haptic.success();
      closeModal();
    } catch (e) {
      haptic.impact();
      setError(e instanceof Error ? e.message : String(e));
    }
  };

  return (
    // Alles in der oberen Hälfte: Der Ziffernblock (ohne Enter-Taste) verdeckt nie den Speichern-Button.
    <ScrollView
      style={styles.root}
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled"
      automaticallyAdjustKeyboardInsets>
      <ModalHeader title="Gewicht" />

      <Segmented
        options={[
          { value: 'heute', label: 'Heute' },
          { value: 'gestern', label: 'Gestern' },
        ]}
        value={when}
        onChange={setWhen}
        color={areas.progress.color}
        accessibilityLabel="Tag der Messung"
      />

      <View style={styles.center}>
        <View style={styles.inputRow}>
          <TextInput
            value={value}
            onChangeText={(v) => {
              setValue(v);
              setError(null);
            }}
            placeholder={last ? formatWeight(last.kg) : '0,0'}
            placeholderTextColor={colors.textFaint}
            keyboardType="decimal-pad"
            autoFocus
            maxLength={6}
            accessibilityLabel="Gewicht in Kilogramm"
            style={styles.input}
            onSubmitEditing={save}
          />
          <Text variant="title" tone="muted">
            kg
          </Text>
        </View>
        <Text variant="callout" tone={error ? 'danger' : 'muted'} align="center">
          {error ??
            (diff !== null
              ? `${formatSigned(diff)} kg zur letzten Messung`
              : last
                ? `Zuletzt ${formatWeight(last.kg)} kg`
                : 'Am besten morgens, nach dem Aufstehen.')}
        </Text>
      </View>

      <Button title="Speichern" onPress={save} disabled={kg === null} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  content: { padding: space.lg, gap: space.lg },
  center: { justifyContent: 'center', gap: space.sm, paddingVertical: space.lg },
  inputRow: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'center', gap: space.sm },
  input: {
    width: 200,
    fontSize: 64,
    fontWeight: '700',
    color: colors.text,
    textAlign: 'center',
    fontVariant: ['tabular-nums'],
    borderRadius: radius.field,
  },
});
