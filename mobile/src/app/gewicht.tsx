import { closeModal } from '@/lib/navigation';
import { useState } from 'react';
import { ScrollView, StyleSheet, TextInput, View } from 'react-native';

import { Button, ModalHeader, Segmented, Text } from '@/components/ui';
import { useDb } from '@/db';
import { addWeight, dayToMeasuredAt, latestWeight } from '@/db/weights';
import { saveWeightToHealth } from '@/features/health';
import { parseDecimal } from '@/domain/training';
import { addDays, checkWeight, formatSigned, formatWeight, type WeightCheck } from '@/domain/weight';
import { haptic } from '@/lib/haptics';
import { toDayKey } from '@/lib/date';
import { nowIso } from '@/lib/id';
import { useLoad } from '@/lib/use-load';
import { fitFontSize, fontFamily } from '@/theme/fonts';
import { areas, colors, radius, space } from '@/theme/tokens';

type When = 'heute' | 'gestern';

/** Gewicht eintragen: ein Feld, Ziffernblock, fertig – so schnell wie in Happy Scale. */
export default function WeightEntry() {
  const db = useDb();
  const [value, setValue] = useState('');
  const [when, setWhen] = useState<When>('heute');
  const [error, setError] = useState<string | null>(null);
  /** Auffälliger Wert: erst nachfragen, dann speichern. */
  const [warn, setWarn] = useState<WeightCheck | null>(null);
  const { data: last } = useLoad(() => latestWeight(db));

  const kg = parseDecimal(value);
  const diff = kg !== null && last ? kg - last.kg : null;

  const save = async (value = kg, confirmed = false) => {
    if (value === null) return;
    try {
      const today = toDayKey(new Date());
      const day = when === 'heute' ? today : addDays(today, -1);
      const check = confirmed ? null : checkWeight(value, last ? { day: last.day, kg: last.kg } : null, day);
      if (check) {
        haptic.error();
        setWarn(check);
        return;
      }
      const measuredAt = when === 'heute' ? nowIso() : dayToMeasuredAt(day);
      const id = await addWeight(db, value, measuredAt);
      void saveWeightToHealth(db, id);
      haptic.success();
      closeModal();
    } catch (e) {
      haptic.error();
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
              setWarn(null);
            }}
            placeholder={last ? formatWeight(last.kg) : '0,0'}
            placeholderTextColor={colors.textFaint}
            keyboardType="decimal-pad"
            autoFocus
            maxLength={6}
            maxFontSizeMultiplier={1}
            accessibilityLabel="Gewicht in Kilogramm"
            style={[styles.input, { fontSize: fitFontSize(value || (last ? formatWeight(last.kg) : '0,0'), 64, 200) }]}
            onSubmitEditing={() => save()}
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

      {warn ? (
        <View style={styles.warn}>
          <Text variant="headline">{warn.kind === 'typo' ? `Meintest du ${formatWeight(warn.suggestionKg)} kg?` : 'Ungewöhnlich großer Sprung'}</Text>
          <Text variant="callout" tone="muted">
            {warn.kind === 'typo'
              ? 'Der Wert weicht stark von deiner letzten Messung ab – vielleicht ist das Komma verrutscht.'
              : `${formatSigned(warn.diffKg)} kg ${warn.days === 1 ? 'seit der letzten Messung' : `in ${warn.days} Tagen`}. ${warn.days <= 7 ? 'Kurzfristig ist das meist Wasser – stimmt der Wert?' : 'Stimmt der Wert?'}`}
          </Text>
          <View style={styles.warnActions}>
            {warn.kind === 'typo' ? (
              <Button
                title={`${formatWeight(warn.suggestionKg)} kg speichern`}
                onPress={() => {
                  setValue(formatWeight(warn.suggestionKg));
                  void save(warn.suggestionKg, true);
                }}
              />
            ) : null}
            <Button title={warn.kind === 'typo' ? 'Nein, so speichern' : 'Ja, speichern'} variant={warn.kind === 'typo' ? 'secondary' : 'primary'} onPress={() => save(kg, true)} />
          </View>
        </View>
      ) : (
        <Button title="Speichern" onPress={() => save()} disabled={kg === null} />
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  content: { padding: space.lg, gap: space.lg },
  center: { justifyContent: 'center', gap: space.sm, paddingVertical: space.lg },
  warn: {
    gap: space.sm,
    padding: space.lg,
    borderRadius: radius.card,
    backgroundColor: colors.warnSoft,
  },
  warnActions: { gap: space.sm, marginTop: space.xs },
  inputRow: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'center', gap: space.sm },
  input: {
    width: 200,
    fontSize: 64,
    fontFamily: fontFamily('display', '700'), fontWeight: 'normal',
    color: colors.text,
    textAlign: 'center',
    fontVariant: ['tabular-nums'],
    borderRadius: radius.field,
  },
});
