import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';

import { MEAL_SHORT, isMeal } from '@/components/food/FoodItem';
import { Button, IconButton, ModalHeader, Segmented, Text } from '@/components/ui';
import { useDb } from '@/db';
import { addFoodEntry, getFood, lastPortions, setFavorite, setFoodUnit, type Portion } from '@/db/food';
import { defaultPortion, forAmount, formatGram, formatGramInput, formatKcal, mealForHour, type FoodUnit, type Meal } from '@/domain/nutrition';
import { parseDecimal } from '@/domain/training';
import { dayParam } from '@/lib/date';
import { haptic } from '@/lib/haptics';
import { closeAllModals } from '@/lib/navigation';
import { useLoad } from '@/lib/use-load';
import { fitFontSize, fontFamily } from '@/theme/fonts';
import { areas, colors, radius, space } from '@/theme/tokens';

const FOOD = areas.food;

/**
 * Menge wählen: Portion antippen oder Gramm eintippen, Nährwerte live, Speichern.
 * Alles sitzt in der oberen Hälfte – der Ziffernblock verdeckt nie den Button.
 */
export default function FoodAmount() {
  const db = useDb();
  const params = useLocalSearchParams<{ foodId: string; meal?: string; day?: string }>();
  const day = dayParam(params.day);
  const [meal, setMeal] = useState<Meal>(isMeal(params.meal) ? params.meal : mealForHour(new Date().getHours()));
  const [amount, setAmount] = useState<string | null>(null);
  const [portion, setPortion] = useState<string | null>(null);
  const [fav, setFav] = useState<boolean | null>(null);
  const [error, setError] = useState<string | null>(null);
  const { data, reload } = useLoad(async () => {
    const [food, portions] = await Promise.all([getFood(db, params.foodId), lastPortions(db, params.foodId)]);
    return food ? { food, portions } : null;
  }, params.foodId);
  const food = data === undefined ? undefined : (data?.food ?? null);

  if (food === undefined) return <View style={styles.root} />;
  if (food === null) {
    return (
      <View style={[styles.root, styles.content]}>
        <ModalHeader title="Nicht gefunden" />
        <Text tone="muted">Dieses Lebensmittel gibt es nicht mehr.</Text>
      </View>
    );
  }

  // Gemerkte Menge: zuerst die von genau dieser Mahlzeit, sonst die letzte überhaupt.
  const remembered: Portion | null = data?.portions.byMeal[meal] ?? data?.portions.last ?? null;
  const first = defaultPortion(food.portions, food.unit);
  const fallback: Portion = first ? { grams: first.grams, label: first.label } : { grams: 100, label: null };
  const preset = remembered ?? fallback;
  const text = amount ?? formatGramInput(preset.grams);
  const grams = parseDecimal(text);
  // Außerhalb von 1–5000 g lässt sich nicht speichern – dann Striche statt unsinniger Riesenzahlen.
  const n = grams !== null && grams > 0 && grams <= 5000 ? forAmount(food.per100, grams) : null;
  const favorite = fav ?? food.favorite;
  const unit = food.unit;

  const chips = [
    ...(remembered ? [{ label: remembered.label ?? `Zuletzt ${formatGram(remembered.grams)} ${unit}`, grams: remembered.grams }] : []),
    ...food.portions,
    { label: `100 ${unit}`, grams: 100 },
  ].filter((c, i, all) => all.findIndex((o) => o.grams === c.grams) === i);

  const save = async () => {
    if (grams === null) return;
    try {
      // Unveränderte Vorbelegung behält ihre Portionsbezeichnung („1 Apfel“).
      const portionLabel = portion ?? (amount === null ? preset.label : null);
      await addFoodEntry(db, { foodId: food.id, grams, meal, day, portionLabel });
      haptic.success();
      closeAllModals();
    } catch (e) {
      haptic.error();
      setError(e instanceof Error ? e.message : String(e));
    }
  };

  return (
    <ScrollView
      style={styles.root}
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled"
      automaticallyAdjustKeyboardInsets>
      <ModalHeader title={food.name} />
      <View style={styles.meta}>
        <Text variant="callout" tone="muted" style={{ flex: 1 }} numberOfLines={2}>
          {[food.brand, `${formatKcal(food.per100.kcal)} kcal · ${formatGram(food.per100.protein)} g Protein pro 100 ${unit}`]
            .filter(Boolean)
            .join(' · ')}
        </Text>
        <IconButton
          icon={favorite ? 'starFill' : 'star'}
          label={favorite ? 'Aus Favoriten entfernen' : 'Zu Favoriten'}
          area="food"
          onPress={async () => {
            setFav(!favorite);
            await setFavorite(db, food.id, !favorite);
          }}
        />
      </View>

      <Segmented options={MEAL_SHORT} value={meal} onChange={setMeal} color={FOOD.color} accessibilityLabel="Mahlzeit" />

      <View style={styles.amountRow}>
        <TextInput
          value={text}
          onChangeText={(v) => {
            setAmount(v);
            setPortion(null);
            setError(null);
          }}
          keyboardType="decimal-pad"
          selectTextOnFocus
          maxLength={6}
          maxFontSizeMultiplier={1}
          accessibilityLabel={unit === 'ml' ? 'Menge in Millilitern' : 'Menge in Gramm'}
          style={[styles.input, { fontSize: fitFontSize(text, 52, 150) }]}
        />
        <UnitSwitch
          value={unit}
          onChange={async (u) => {
            haptic.select();
            await setFoodUnit(db, food.id, u);
            setPortion(null);
            reload();
          }}
        />
      </View>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips} keyboardShouldPersistTaps="handled">
        {chips.map((c) => {
          const selected = grams === c.grams;
          return (
            <Pressable
              key={c.label}
              accessibilityRole="button"
              accessibilityState={{ selected }}
              onPress={() => {
                haptic.select();
                setAmount(formatGramInput(c.grams));
                setPortion(c.label.startsWith('Zuletzt ') || c.label === `100 ${unit}` ? null : c.label);
              }}
              style={[styles.chip, selected && styles.chipOn]}>
              <Text variant="callout" style={{ color: selected ? FOOD.color : colors.text, fontWeight: '600' }}>
                {c.label}
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>

      <View style={styles.nutrients}>
        <Nutrient label="kcal" value={n ? formatKcal(n.kcal) : '–'} highlight />
        <Nutrient label="Protein" value={n ? `${formatGram(n.proteinG)} g` : '–'} highlight />
        <Nutrient label="KH" value={n ? `${formatGram(n.carbsG)} g` : '–'} />
        <Nutrient label="Fett" value={n ? `${formatGram(n.fatG)} g` : '–'} />
      </View>

      {error ? (
        <Text variant="callout" tone="danger" align="center">
          {error}
        </Text>
      ) : null}
      <Button title="Eintragen" icon="plus" onPress={save} disabled={grams === null || grams <= 0} />
    </ScrollView>
  );
}

/** g oder ml – gilt fürs ganze Lebensmittel und bleibt gespeichert. */
function UnitSwitch({ value, onChange }: { value: FoodUnit; onChange: (u: FoodUnit) => void }) {
  return (
    <View style={styles.unitSwitch} accessibilityRole="radiogroup" accessibilityLabel="Einheit">
      {(['g', 'ml'] as const).map((u) => {
        const on = value === u;
        return (
          <Pressable
            key={u}
            accessibilityRole="radio"
            accessibilityState={{ selected: on }}
            accessibilityLabel={u === 'g' ? 'Gramm' : 'Milliliter'}
            hitSlop={4}
            onPress={() => (on ? undefined : onChange(u))}
            style={[styles.unitOption, on && styles.unitOn]}>
            <Text variant="headline" style={{ color: on ? FOOD.color : colors.textMuted }}>
              {u}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

function Nutrient({ label, value, highlight }: { label: string; value: string; highlight?: boolean }) {
  return (
    <View style={styles.nutrient}>
      <Text variant="headline" style={[{ fontVariant: ['tabular-nums'] }, highlight && { color: FOOD.color }]} numberOfLines={1} adjustsFontSizeToFit>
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
  content: { padding: space.lg, gap: space.md, paddingBottom: 48 },
  meta: { flexDirection: 'row', alignItems: 'center', gap: space.md, marginTop: -space.md },
  amountRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: space.md },
  unitSwitch: { flexDirection: 'row', padding: 3, gap: 2, borderRadius: radius.pill, backgroundColor: colors.surface },
  unitOption: { minWidth: 44, height: 36, paddingHorizontal: space.sm, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center' },
  unitOn: { backgroundColor: FOOD.soft },
  input: {
    width: 150,
    fontSize: 52,
    fontFamily: fontFamily('display', '700'), fontWeight: 'normal',
    color: colors.text,
    textAlign: 'center',
    fontVariant: ['tabular-nums'],
  },
  chips: { gap: space.sm },
  chip: {
    height: 36,
    paddingHorizontal: space.md,
    borderRadius: radius.pill,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: 'transparent',
    justifyContent: 'center',
  },
  chipOn: { borderColor: FOOD.color, backgroundColor: FOOD.soft },
  nutrients: { flexDirection: 'row', gap: space.sm },
  nutrient: {
    flex: 1,
    alignItems: 'center',
    gap: 2,
    paddingVertical: space.sm,
    borderRadius: radius.field,
    backgroundColor: colors.surface,
  },
});
