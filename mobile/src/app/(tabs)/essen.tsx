import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';
import Animated, { FadeIn, FadeOut, LinearTransition } from 'react-native-reanimated';

import { MEAL_SHORT } from '@/components/food/FoodItem';
import { Button, Card, Icon, PressableScale, Screen, Segmented, Sheet, Text } from '@/components/ui';
import { useDb } from '@/db';
import { copyMeal, deleteEntry, listEntries, moveEntry, updateEntryAmount, type FoodEntry } from '@/db/food';
import { MEALS, formatGram, formatKcal, mealForHour, sumNutrients, type Meal, type Nutrients } from '@/domain/nutrition';
import { parseDecimal } from '@/domain/training';
import { addDays } from '@/domain/weight';
import { RING_COLOR } from '@/features/ring-settings';
import { loadTargets } from '@/features/targets';
import { formatDayShort, fromDayKey, toDayKey } from '@/lib/date';
import { haptic } from '@/lib/haptics';
import { useLoad } from '@/lib/use-load';
import { areas, colors, motion, radius, space } from '@/theme/tokens';

const FOOD = areas.food;
const layout = LinearTransition.springify().damping(motion.spring.damping).stiffness(motion.spring.stiffness);

function dayLabel(day: string, today: string): string {
  if (day === today) return 'Heute';
  if (day === addDays(today, -1)) return 'Gestern';
  return formatDayShort(fromDayKey(day));
}

/** Ernährungstagebuch: Was bleibt übrig, was wurde gegessen – eine Mahlzeit, ein Tap auf „+“. */
export default function FoodScreen() {
  const db = useDb();
  const today = toDayKey(new Date());
  const [day, setDay] = useState(today);
  const [editing, setEditing] = useState<FoodEntry | null>(null);

  const { data, reload } = useLoad(async () => {
    const [entries, yesterday, targets] = await Promise.all([
      listEntries(db, day),
      listEntries(db, addDays(day, -1)),
      loadTargets(db),
    ]);
    return { entries, yesterday, targets };
  }, day);

  const entries = data?.entries ?? [];
  const totals = sumNutrients(entries);
  const openSearch = (meal: Meal = mealForHour(new Date().getHours())) =>
    router.push({ pathname: '/essen-suche', params: { meal, day } });

  return (
    <Screen title="Essen" area="food">
      <DayNav day={day} today={today} onChange={setDay} />

      {data ? <Summary totals={totals} targets={data.targets.result} /> : <View style={{ height: 180 }} />}

      <View style={styles.actions}>
        <PressableScale
          accessibilityRole="search"
          onPress={() => {
            haptic.select();
            openSearch();
          }}
          style={styles.search}
          pressedStyle={{ backgroundColor: colors.surfacePressed }}>
          <Icon name="search" size={17} color={colors.textMuted} />
          <Text variant="callout" tone="muted">
            Lebensmittel suchen
          </Text>
        </PressableScale>
        <PressableScale
          accessibilityRole="button"
          accessibilityLabel="Barcode scannen"
          scaleTo={0.92}
          onPress={() => {
            haptic.select();
            router.push({ pathname: '/essen-scan', params: { meal: mealForHour(new Date().getHours()), day } });
          }}
          style={styles.scan}>
          <Icon name="barcode" size={22} color={FOOD.color} />
        </PressableScale>
      </View>

      {MEALS.map((m) => (
        <MealCard
          key={m.value}
          label={m.label}
          entries={entries.filter((e) => e.meal === m.value)}
          yesterday={data?.yesterday.filter((e) => e.meal === m.value) ?? []}
          onAdd={() => openSearch(m.value)}
          onEdit={setEditing}
          onCopy={async () => {
            await copyMeal(db, addDays(day, -1), day, m.value);
            haptic.success();
            reload();
          }}
        />
      ))}

      <EntrySheet
        entry={editing}
        onClose={() => setEditing(null)}
        onSave={async (grams, meal) => {
          if (!editing) return;
          if (grams !== null && grams !== editing.amountG) await updateEntryAmount(db, editing.id, grams);
          if (meal !== editing.meal) await moveEntry(db, editing.id, meal);
          haptic.success();
          setEditing(null);
          reload();
        }}
        onDelete={async () => {
          if (!editing) return;
          await deleteEntry(db, editing.id);
          haptic.impact();
          setEditing(null);
          reload();
        }}
      />
    </Screen>
  );
}

function DayNav({ day, today, onChange }: { day: string; today: string; onChange: (d: string) => void }) {
  const isToday = day === today;
  const step = (n: number) => {
    haptic.select();
    onChange(addDays(day, n));
  };
  return (
    <View style={styles.dayNav}>
      <Pressable accessibilityRole="button" accessibilityLabel="Vorheriger Tag" hitSlop={8} onPress={() => step(-1)} style={styles.dayBtn}>
        <Icon name="chevronLeft" size={16} color={colors.text} />
      </Pressable>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Zu heute springen"
        disabled={isToday}
        onPress={() => {
          haptic.select();
          onChange(today);
        }}
        style={styles.dayLabel}>
        <Text variant="headline">{dayLabel(day, today)}</Text>
        {!isToday ? (
          <Text variant="caption" style={{ color: FOOD.color }}>
            Zu heute
          </Text>
        ) : null}
      </Pressable>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Nächster Tag"
        hitSlop={8}
        disabled={isToday}
        onPress={() => step(1)}
        style={[styles.dayBtn, isToday && { opacity: 0.25 }]}>
        <Icon name="chevron" size={16} color={colors.text} />
      </Pressable>
    </View>
  );
}

function Summary({ totals, targets }: { totals: Nutrients; targets: Awaited<ReturnType<typeof loadTargets>>['result'] }) {
  if (!targets.ok) {
    return (
      <Card label="Gegessen" icon="flame" area="food">
        <View style={styles.metricRow}>
          <Text variant="metric">{formatKcal(totals.kcal)}</Text>
          <Text variant="callout" tone="muted">
            kcal
          </Text>
        </View>
        <Text variant="callout" tone="muted">
          Für dein Tagesziel fehlt noch: {targets.missing.join(', ')}.
        </Text>
        <Button title="Ziele berechnen" variant="secondary" onPress={() => router.push('/profil')} />
      </Card>
    );
  }
  const t = targets.targets;
  const left = t.kcal - totals.kcal;
  return (
    <Card label={left >= 0 ? 'Übrig' : 'Über dem Ziel'} icon="flame" area="food">
      <View style={styles.metricRow}>
        <Text variant="metric" style={left < 0 ? { color: colors.warn } : undefined}>
          {formatKcal(Math.abs(left))}
        </Text>
        <Text variant="callout" tone="muted">
          kcal · {formatKcal(totals.kcal)} von {formatKcal(t.kcal)}
        </Text>
      </View>
      <Bar value={totals.kcal} max={t.kcal} color={left < 0 ? colors.warn : FOOD.color} height={8} />
      <View style={styles.macros}>
        <Macro label="Protein" value={totals.proteinG} max={t.proteinG} color={RING_COLOR.protein} />
        <Macro label="Kohlenhydrate" value={totals.carbsG} max={t.carbsG} color={RING_COLOR.carbs} />
        <Macro label="Fett" value={totals.fatG} max={t.fatG} color={RING_COLOR.fat} />
      </View>
      <View style={styles.fiber}>
        <Text variant="caption" tone="muted">
          Ballaststoffe
        </Text>
        <View style={{ flex: 1 }}>
          <Bar value={totals.fiberG} max={t.fiberG} color={RING_COLOR.fiber} height={4} />
        </View>
        <Text variant="caption" style={{ fontVariant: ['tabular-nums'] }}>
          {Math.round(totals.fiberG)}
          <Text variant="caption" tone="faint">
            {' '}
            / {t.fiberG} g
          </Text>
        </Text>
      </View>
    </Card>
  );
}

function Macro({ label, value, max, color }: { label: string; value: number; max: number; color: string }) {
  return (
    <View style={styles.macro}>
      <Text variant="caption" tone="muted" numberOfLines={1}>
        {label}
      </Text>
      <Text variant="callout" style={{ fontVariant: ['tabular-nums'], fontWeight: '600' }}>
        {Math.round(value)}
        <Text variant="caption" tone="faint">
          {' '}
          / {max} g
        </Text>
      </Text>
      <Bar value={value} max={max} color={color} height={4} />
    </View>
  );
}

function Bar({ value, max, color, height }: { value: number; max: number; color: string; height: number }) {
  const pct = max > 0 ? Math.min(100, (value / max) * 100) : 0;
  return (
    <View style={[styles.track, { height }]}>
      <Animated.View layout={layout} style={{ width: `${pct}%`, height, borderRadius: height, backgroundColor: color }} />
    </View>
  );
}

function MealCard({
  label,
  entries,
  yesterday,
  onAdd,
  onEdit,
  onCopy,
}: {
  label: string;
  entries: FoodEntry[];
  yesterday: FoodEntry[];
  onAdd: () => void;
  onEdit: (e: FoodEntry) => void;
  onCopy: () => void;
}) {
  const kcal = entries.reduce((s, e) => s + e.kcal, 0);
  const yKcal = yesterday.reduce((s, e) => s + e.kcal, 0);
  return (
    <Animated.View layout={layout} style={styles.meal}>
      <View style={styles.mealHeader}>
        <View style={{ flex: 1 }}>
          <Text variant="headline">{label}</Text>
          <Text variant="caption" tone="muted">
            {entries.length ? `${formatKcal(kcal)} kcal` : 'Noch nichts eingetragen'}
          </Text>
        </View>
        <PressableScale
          accessibilityRole="button"
          accessibilityLabel={`${label} hinzufügen`}
          scaleTo={0.9}
          hitSlop={6}
          onPress={() => {
            haptic.select();
            onAdd();
          }}
          style={styles.add}>
          <Icon name="plus" size={18} color={FOOD.color} />
        </PressableScale>
      </View>

      {entries.map((e) => (
        <Animated.View key={e.id} entering={FadeIn.duration(motion.normal)} exiting={FadeOut.duration(motion.fast)} layout={layout}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`${e.name}, ${formatKcal(e.kcal)} kcal, bearbeiten`}
            onPress={() => {
              haptic.select();
              onEdit(e);
            }}
            style={({ pressed }) => [styles.entry, pressed && { backgroundColor: colors.surfacePressed }]}>
            <View style={{ flex: 1 }}>
              <Text variant="body" numberOfLines={1}>
                {e.name}
              </Text>
              <Text variant="caption" tone="muted">
                {[e.amountG !== null ? `${formatGram(e.amountG)} g` : 'geschätzt', `${formatGram(e.proteinG)} g Protein`].join(' · ')}
              </Text>
            </View>
            <Text variant="callout" style={{ fontVariant: ['tabular-nums'] }}>
              {formatKcal(e.kcal)}
            </Text>
          </Pressable>
        </Animated.View>
      ))}

      {entries.length === 0 && yesterday.length > 0 ? (
        <Pressable
          accessibilityRole="button"
          onPress={() => {
            haptic.select();
            onCopy();
          }}
          style={({ pressed }) => [styles.copy, pressed && { opacity: 0.7 }]}>
          <Icon name="copy" size={14} color={FOOD.color} />
          <Text variant="caption" style={{ color: FOOD.color, flex: 1 }} numberOfLines={1}>
            Wie gestern · {yesterday.length} {yesterday.length === 1 ? 'Eintrag' : 'Einträge'}, {formatKcal(yKcal)} kcal
          </Text>
        </Pressable>
      ) : null}
    </Animated.View>
  );
}

function EntrySheet({
  entry,
  onClose,
  onSave,
  onDelete,
}: {
  entry: FoodEntry | null;
  onClose: () => void;
  onSave: (grams: number | null, meal: Meal) => Promise<void>;
  onDelete: () => Promise<void>;
}) {
  const [amount, setAmount] = useState<{ id: string; value: string } | null>(null);
  const [meal, setMeal] = useState<{ id: string; value: Meal } | null>(null);
  const [error, setError] = useState<string | null>(null);
  if (!entry) return <Sheet visible={false} onClose={onClose} />;

  const amountText = amount?.id === entry.id ? amount.value : entry.amountG !== null ? formatGram(entry.amountG) : '';
  const mealValue = meal?.id === entry.id ? meal.value : entry.meal;
  const grams = entry.amountG !== null ? parseDecimal(amountText) : null;

  const run = (fn: () => Promise<void>) => async () => {
    try {
      setError(null);
      await fn();
    } catch (e) {
      haptic.impact();
      setError(e instanceof Error ? e.message : String(e));
    }
  };

  return (
    <Sheet
      visible
      onClose={() => {
        setError(null);
        onClose();
      }}
      title={entry.name}
      message={`${formatKcal(entry.kcal)} kcal · ${formatGram(entry.proteinG)} g Protein · ${formatGram(entry.carbsG)} g KH · ${formatGram(entry.fatG)} g Fett`}
      actions={[
        { label: 'Speichern', tone: 'primary', onPress: run(() => onSave(grams, mealValue)) },
        { label: 'Löschen', tone: 'danger', onPress: run(onDelete) },
      ]}>
      {entry.amountG !== null ? (
        <View style={styles.amountRow}>
          <TextInput
            value={amountText}
            onChangeText={(value) => setAmount({ id: entry.id, value })}
            keyboardType="decimal-pad"
            selectTextOnFocus
            accessibilityLabel="Menge in Gramm"
            style={styles.amountInput}
          />
          <Text variant="headline" tone="muted">
            g
          </Text>
        </View>
      ) : null}
      <Segmented
        options={MEAL_SHORT}
        value={mealValue}
        onChange={(value) => setMeal({ id: entry.id, value })}
        color={FOOD.color}
        accessibilityLabel="Mahlzeit"
      />
      {error ? (
        <Text variant="callout" tone="danger" align="center">
          {error}
        </Text>
      ) : null}
    </Sheet>
  );
}

const styles = StyleSheet.create({
  dayNav: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: -space.sm },
  dayBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: colors.surface2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dayLabel: { alignItems: 'center', minWidth: 140 },
  metricRow: { flexDirection: 'row', alignItems: 'baseline', gap: space.sm, flexWrap: 'wrap' },
  track: { backgroundColor: colors.surface2, borderRadius: radius.pill, overflow: 'hidden' },
  macros: { flexDirection: 'row', gap: space.md, marginTop: space.xs },
  macro: { flex: 1, gap: 3 },
  fiber: { flexDirection: 'row', alignItems: 'center', gap: space.md, marginTop: space.xs },
  actions: { flexDirection: 'row', gap: space.sm },
  search: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    height: 48,
    paddingHorizontal: space.lg,
    borderRadius: radius.pill,
    backgroundColor: colors.surface,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
  },
  scan: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: FOOD.soft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  meal: {
    backgroundColor: colors.surface,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    borderRadius: radius.card,
    borderCurve: 'continuous',
    paddingVertical: space.sm,
    overflow: 'hidden',
  },
  mealHeader: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: space.lg, paddingVertical: space.xs },
  add: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: FOOD.soft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  entry: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingHorizontal: space.lg,
    paddingVertical: space.sm,
  },
  copy: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    marginHorizontal: space.lg,
    marginTop: space.xs,
    marginBottom: space.xs,
    paddingVertical: space.sm,
    paddingHorizontal: space.md,
    borderRadius: radius.field,
    backgroundColor: FOOD.soft,
    alignSelf: 'flex-start',
    maxWidth: '100%',
  },
  amountRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.sm,
    backgroundColor: colors.surface2,
    borderRadius: radius.field,
    paddingHorizontal: space.lg,
  },
  amountInput: {
    minWidth: 100,
    height: 56,
    color: colors.text,
    fontSize: 32,
    fontWeight: '700',
    textAlign: 'center',
    fontVariant: ['tabular-nums'],
  },
});
