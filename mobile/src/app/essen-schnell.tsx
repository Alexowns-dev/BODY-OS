import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { ScrollView, StyleSheet, TextInput, View, type KeyboardTypeOptions } from 'react-native';

import { MEAL_SHORT, isMeal } from '@/components/food/FoodItem';
import { Button, ModalHeader, Segmented, Text } from '@/components/ui';
import { useDb } from '@/db';
import { addQuickEntry, saveFood } from '@/db/food';
import { estimateNote } from '@/domain/food-estimate';
import type { LabelReading } from '@/domain/label-reading';
import { formatGram, mealForHour, type FoodUnit, type Meal } from '@/domain/nutrition';
import { parseDecimal } from '@/domain/training';
import { coachReady, useCoachAi } from '@/features/coach-ai';
import { dayParam } from '@/lib/date';
import { haptic } from '@/lib/haptics';
import { closeAllModals } from '@/lib/navigation';
import { fontFamily } from '@/theme/fonts';
import { areas, colors, radius, space, touch } from '@/theme/tokens';

const FOOD = areas.food;
type Mode = 'quick' | 'custom';

type Read = Extract<LabelReading, { ok: true }>;

/** Vom Nährwert-Foto mitgegebene Werte (JSON im Link) – alles andere wird ignoriert. */
function readParam(raw: string | undefined): Read | null {
  if (!raw) return null;
  try {
    const r = JSON.parse(raw) as Read;
    return r && r.ok === true && typeof r.per100?.kcal === 'number' ? r : null;
  } catch {
    return null;
  }
}

/** 13.5 → „13,5“ fürs Eingabefeld. */
const field = (n: number | null | undefined) => (n === null || n === undefined ? '' : String(n).replace('.', ','));

/**
 * „Schnell“: nur Kalorien (+ Protein), wenn du auswärts isst und schätzen musst.
 * „Eigenes“: Lebensmittel mit Nährwerten pro 100 g anlegen (z. B. von der Packung) – danach immer in der Suche.
 * Vom Nährwert-Foto oder der KI-Schätzung kommend ist alles vorausgefüllt; gespeichert wird erst, wenn du es bestätigst.
 */
export default function QuickAdd() {
  const db = useDb();
  const params = useLocalSearchParams<{
    meal?: string;
    day?: string;
    mode?: string;
    barcode?: string;
    name?: string;
    brand?: string;
    label?: string;
    /** '1' = Werte von der KI geschätzt (aus der Suche), sonst vom Nährwert-Foto. */
    estimate?: string;
  }>();
  const day = dayParam(params.day);
  const ai = useCoachAi();
  const [read] = useState(() => readParam(params.label));
  const estimated = read !== null && params.estimate === '1';
  const [mode, setMode] = useState<Mode>(params.mode === 'custom' || read ? 'custom' : 'quick');
  const [meal, setMeal] = useState<Meal>(isMeal(params.meal) ? params.meal : mealForHour(new Date().getHours()));
  const readPortion = read?.portions.find((p) => p.label.startsWith('1 Portion'));
  const [f, setF] = useState({
    name: read?.name ?? params.name ?? '',
    brand: read?.brand ?? params.brand ?? '',
    kcal: field(read?.per100.kcal),
    protein: field(read?.per100.protein),
    carbs: field(read?.per100.carbs),
    fat: field(read?.per100.fat),
    fiber: field(read?.per100.fiber),
    portion: field(readPortion?.grams),
  });
  const [unit, setUnit] = useState<FoodUnit>(read?.unit ?? 'g');
  const [error, setError] = useState<string | null>(null);
  const set = (patch: Partial<typeof f>) => {
    setError(null);
    setF({ ...f, ...patch });
  };

  const num = (s: string) => (s.trim() === '' ? 0 : parseDecimal(s));
  const kcal = parseDecimal(f.kcal);

  const save = async () => {
    try {
      if (kcal === null) throw new Error('Bitte Kalorien eingeben.');
      if (mode === 'quick') {
        await addQuickEntry(db, { name: f.name, kcal, proteinG: num(f.protein), meal, day });
        haptic.success();
        closeAllModals();
        return;
      }
      const [protein, carbs, fat] = [num(f.protein), num(f.carbs), num(f.fat)];
      if (protein === null || carbs === null || fat === null) throw new Error('Bitte gültige Zahlen eingeben.');
      const fiber = f.fiber.trim() ? parseDecimal(f.fiber) : null;
      if (f.fiber.trim() && fiber === null) throw new Error('Bitte gültige Zahlen eingeben.');
      const portion = f.portion.trim() ? parseDecimal(f.portion) : null;
      // Vom Foto: die ganze Packung als zweite Menge mitnehmen (Einheit wie jetzt gewählt).
      const pack = read?.portions.find((p) => p.label.startsWith('Ganze Packung') && p.grams !== portion);
      const portions = [
        ...(portion && portion > 0 ? [{ label: `1 Portion (${formatGram(portion)} ${unit})`, grams: portion }] : []),
        ...(pack ? [{ label: `Ganze Packung (${formatGram(pack.grams)} ${unit})`, grams: pack.grams }] : []),
      ];
      const foodId = await saveFood(
        db,
        {
          name: f.name,
          brand: f.brand.trim() || null,
          barcode: params.barcode ?? null,
          per100: { kcal, protein, carbs, fat, fiber },
          portions,
          unit,
        },
        read && !estimated ? 'label_photo' : 'custom',
      );
      haptic.success();
      router.replace({ pathname: '/essen-menge', params: { foodId, meal, day } });
    } catch (e) {
      haptic.error();
      setError(e instanceof Error ? e.message : String(e));
    }
  };

  const quick = mode === 'quick';

  return (
    <ScrollView
      style={styles.root}
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled"
      automaticallyAdjustKeyboardInsets>
      <ModalHeader title={quick ? 'Schnelleintrag' : 'Eigenes Lebensmittel'} />
      {read ? (
        <View style={styles.readNote}>
          <Text variant="callout" style={{ fontWeight: '600' }}>
            {estimated ? 'Von der KI geschätzt' : 'Vom Foto abgelesen'}
          </Text>
          <Text variant="caption" tone="muted">
            {estimated ? estimateNote(read.unit) : `Bitte kurz mit der Packung vergleichen – die Werte gelten pro 100 ${read.unit}.`}
          </Text>
          {read.warning ? (
            <Text variant="caption" tone="warn">
              {read.warning}
            </Text>
          ) : null}
        </View>
      ) : null}
      {!quick && !read && coachReady(ai) ? (
        <Button
          title="Nährwerte abfotografieren"
          icon="camera"
          variant="secondary"
          onPress={() =>
            router.replace({
              pathname: '/essen-etikett',
              params: { meal, day, barcode: params.barcode, name: f.name.trim() || undefined },
            })
          }
        />
      ) : null}
      {params.barcode || read ? null : (
        <Segmented
          options={[
            { value: 'quick', label: 'Nur Kalorien' },
            { value: 'custom', label: 'Mit Nährwerten' },
          ]}
          value={mode}
          onChange={setMode}
          color={FOOD.color}
        />
      )}

      {quick ? (
        <Segmented options={MEAL_SHORT} value={meal} onChange={setMeal} color={FOOD.color} accessibilityLabel="Mahlzeit" />
      ) : null}

      <Field
        label="Name"
        value={f.name}
        onChange={(name) => set({ name })}
        placeholder={quick ? 'z. B. Döner, Restaurant' : 'z. B. Proteinriegel Schoko'}
        keyboardType="default"
        autoFocus={!f.name}
      />
      {!quick ? <Field label="Marke (optional)" value={f.brand} onChange={(brand) => set({ brand })} placeholder="–" keyboardType="default" /> : null}

      {!quick ? (
        <>
          <Segmented
            options={[
              { value: 'g', label: 'Pro 100 g' },
              { value: 'ml', label: 'Pro 100 ml (Getränk)' },
            ]}
            value={unit}
            onChange={setUnit}
            color={FOOD.color}
            accessibilityLabel="Nährwerte gelten pro"
          />
          {params.barcode ? (
            <Text variant="caption" tone="muted">
              Barcode {params.barcode}
            </Text>
          ) : null}
        </>
      ) : null}
      <View style={styles.row}>
        <Field label="Kalorien" unit="kcal" value={f.kcal} onChange={(v) => set({ kcal: v })} placeholder="0" />
        <Field label="Protein" unit="g" value={f.protein} onChange={(protein) => set({ protein })} placeholder="0" />
      </View>
      {!quick ? (
        <>
          <View style={styles.row}>
            <Field label="Kohlenhydrate" unit="g" value={f.carbs} onChange={(carbs) => set({ carbs })} placeholder="0" />
            <Field label="Fett" unit="g" value={f.fat} onChange={(fat) => set({ fat })} placeholder="0" />
          </View>
          <View style={styles.row}>
            <Field label="Ballaststoffe (optional)" unit="g" value={f.fiber} onChange={(fiber) => set({ fiber })} placeholder="–" />
            <Field label="Portion (optional)" unit={unit} value={f.portion} onChange={(portion) => set({ portion })} placeholder="z. B. 45" />
          </View>
        </>
      ) : (
        <Text variant="caption" tone="muted">
          Geschätzt ist besser als gar nicht eingetragen. Protein hilft dem Coach am meisten.
        </Text>
      )}

      {error ? (
        <Text variant="callout" tone="danger">
          {error}
        </Text>
      ) : null}
      <Button
        title={quick ? 'Eintragen' : 'Speichern & Menge wählen'}
        icon={quick ? 'plus' : undefined}
        onPress={save}
        disabled={kcal === null}
      />
    </ScrollView>
  );
}

function Field(props: {
  label: string;
  unit?: string;
  value: string;
  onChange: (v: string) => void;
  placeholder: string;
  keyboardType?: KeyboardTypeOptions;
  autoFocus?: boolean;
}) {
  return (
    <View style={styles.field}>
      <Text variant="caption" tone="muted">
        {props.label}
      </Text>
      <View style={styles.inputRow}>
        <TextInput
          value={props.value}
          onChangeText={props.onChange}
          placeholder={props.placeholder}
          placeholderTextColor={colors.textFaint}
          keyboardType={props.keyboardType ?? 'decimal-pad'}
          autoFocus={props.autoFocus}
          accessibilityLabel={props.label}
          style={styles.input}
        />
        {props.unit ? (
          <Text variant="callout" tone="muted">
            {props.unit}
          </Text>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  content: { padding: space.lg, gap: space.md, paddingBottom: 64 },
  row: { flexDirection: 'row', gap: space.sm },
  readNote: { gap: 4, padding: space.md, borderRadius: radius.field, backgroundColor: FOOD.soft },
  field: { flex: 1, gap: 4 },
  inputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.xs,
    backgroundColor: colors.surface2,
    borderRadius: radius.field,
    paddingHorizontal: space.md,
  },
  input: { flex: 1, minWidth: 0, height: touch.min + 4, color: colors.text, fontSize: 17, fontFamily: fontFamily('body', '600'), fontWeight: 'normal' },
});
