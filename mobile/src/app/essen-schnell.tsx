import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { ScrollView, StyleSheet, TextInput, View, type KeyboardTypeOptions } from 'react-native';

import { MEAL_SHORT, isMeal } from '@/components/food/FoodItem';
import { Button, ModalHeader, Segmented, Text } from '@/components/ui';
import { useDb } from '@/db';
import { addQuickEntry, saveFood } from '@/db/food';
import { formatGram, mealForHour, type FoodUnit, type Meal } from '@/domain/nutrition';
import { parseDecimal } from '@/domain/training';
import { toDayKey } from '@/lib/date';
import { haptic } from '@/lib/haptics';
import { closeAllModals } from '@/lib/navigation';
import { areas, colors, radius, space, touch } from '@/theme/tokens';

const FOOD = areas.food;
type Mode = 'quick' | 'custom';

/**
 * „Schnell“: nur Kalorien (+ Protein), wenn du auswärts isst und schätzen musst.
 * „Eigenes“: Lebensmittel mit Nährwerten pro 100 g anlegen (z. B. von der Packung) – danach immer in der Suche.
 */
export default function QuickAdd() {
  const db = useDb();
  const params = useLocalSearchParams<{ meal?: string; day?: string; mode?: string; barcode?: string; name?: string }>();
  const day = params.day ?? toDayKey(new Date());
  const [mode, setMode] = useState<Mode>(params.mode === 'custom' ? 'custom' : 'quick');
  const [meal, setMeal] = useState<Meal>(isMeal(params.meal) ? params.meal : mealForHour(new Date().getHours()));
  const [f, setF] = useState({
    name: params.name ?? '',
    brand: '',
    kcal: '',
    protein: '',
    carbs: '',
    fat: '',
    portion: '',
  });
  const [unit, setUnit] = useState<FoodUnit>('g');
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
      const portion = f.portion.trim() ? parseDecimal(f.portion) : null;
      const foodId = await saveFood(
        db,
        {
          name: f.name,
          brand: f.brand.trim() || null,
          barcode: params.barcode ?? null,
          per100: { kcal, protein, carbs, fat },
          portions: portion && portion > 0 ? [{ label: `1 Portion (${formatGram(portion)} ${unit})`, grams: portion }] : [],
          unit,
        },
        'custom',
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
      {params.barcode ? null : (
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
          <Field label="Portion (optional)" unit={unit} value={f.portion} onChange={(portion) => set({ portion })} placeholder="z. B. 45" />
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
  field: { flex: 1, gap: 4 },
  inputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.xs,
    backgroundColor: colors.surface2,
    borderRadius: radius.field,
    paddingHorizontal: space.md,
  },
  input: { flex: 1, minWidth: 0, height: touch.min + 4, color: colors.text, fontSize: 17, fontWeight: '600' },
});
