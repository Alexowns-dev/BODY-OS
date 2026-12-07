import { router, useNavigation } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import ReanimatedSwipeable, { type SwipeableMethods } from 'react-native-gesture-handler/ReanimatedSwipeable';
import Animated, {
  FadeIn,
  FadeOut,
  interpolate,
  LinearTransition,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSpring,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';

import { MEAL_SHORT } from '@/components/food/FoodItem';
import { DayCalendar } from '@/components/food/DayCalendar';
import { SupplementCard } from '@/components/food/SupplementCard';
import { Button, Card, HeroDivider, Icon, PressableScale, Screen, Segmented, Sheet, Skeleton, Text } from '@/components/ui';
import { useDb } from '@/db';
import { listSupplements } from '@/db/supplements';
import {
  deleteEntry,
  listEntries,
  moveEntry,
  updateEntryAmount,
  type FoodEntry,
} from '@/db/food';
import { MEALS, formatGram, formatKcal, mealForHour, sumNutrients, type Meal, type Nutrients } from '@/domain/nutrition';
import { parseDecimal } from '@/domain/training';
import { addDays } from '@/domain/weight';
import { RING_COLOR } from '@/features/ring-settings';
import { loadTargets } from '@/features/targets';
import { formatDayShort, fromDayKey, toDayKey } from '@/lib/date';
import { haptic } from '@/lib/haptics';
import { useLoad } from '@/lib/use-load';
import { useToday } from '@/lib/use-today';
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
  const today = useToday();
  const [day, setDay] = useState(today);
  // Um Mitternacht (oder morgens beim Öffnen) wandert „heute“ mit – außer man schaut gerade bewusst einen anderen Tag an.
  const [anchor, setAnchor] = useState(today);
  if (anchor !== today) {
    setAnchor(today);
    if (day === anchor) setDay(today);
  }
  const [editing, setEditing] = useState<FoodEntry | null>(null);
  const [calendar, setCalendar] = useState(false);
  // Immer nur eine Zeile offen – wie in Apples Listen.
  const openRow = useRef<SwipeableMethods | null>(null);

  const { data, reload } = useLoad(async () => {
    const [entries, targets, supplements] = await Promise.all([listEntries(db, day), loadTargets(db), listSupplements(db, day)]);
    return { entries, targets, supplements };
  }, day);

  const entries = data?.entries ?? [];
  const totals = sumNutrients(entries);
  const remove = async (entry: FoodEntry) => {
    openRow.current = null;
    await deleteEntry(db, entry.id);
    haptic.remove();
    reload();
  };
  const openSearch = (meal: Meal = mealForHour(new Date().getHours())) =>
    router.push({ pathname: '/essen-suche', params: { meal, day } });

  // Tab erneut antippen springt zurück auf heute (Screen scrollt zusätzlich nach oben).
  const navigation = useNavigation();
  useEffect(() => {
    const nav = navigation as unknown as {
      addListener: (type: 'tabPress', cb: () => void) => () => void;
      isFocused: () => boolean;
    };
    return nav.addListener('tabPress', () => {
      if (nav.isFocused()) setDay(toDayKey(new Date()));
    });
  }, [navigation]);

  const pickDay = (d: string) => {
    openRow.current?.close();
    openRow.current = null;
    setCalendar(false);
    setDay(d);
  };

  const swipe = useDaySwipe(day < today, (dir) => {
    openRow.current?.close();
    openRow.current = null;
    setDay((d) => addDays(d, dir));
  });

  return (
    <Screen
      title="Essen"
      area="food"
      eyebrow={dayLabel(day, today)}
      onTitlePress={() => setCalendar(true)}
      titlePressLabel="Tagesübersicht öffnen">
      <GestureDetector gesture={swipe.gesture}>
        <Animated.View style={[styles.page, swipe.style]}>
          {data ? <Summary totals={totals} targets={data.targets.result} /> : <Skeleton height={180} />}
          {/* Wie auf „Heute“: Tagesbilanz oben, darunter Erfassen und die Mahlzeiten. */}
          <HeroDivider area="food" />

          <View style={styles.actions}>
            <PressableScale
              accessibilityRole="search"
              onPress={() => {
                haptic.select();
                openSearch();
              }}
              style={styles.search}
              pressedStyle={{ backgroundColor: colors.glassPressed }}>
              <Icon name="search" size={17} color={FOOD.color} />
              <Text variant="callout" tone="muted">
                Lebensmittel suchen
              </Text>
            </PressableScale>
            <PressableScale
              accessibilityRole="button"
              accessibilityLabel="Barcode scannen"
              scaleTo={0.92}
              pressedStyle={{ backgroundColor: colors.glassPressed }}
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
              meal={m.value}
              label={m.label}
              entries={entries.filter((e) => e.meal === m.value)}
              onAdd={() => openSearch(m.value)}
              onEdit={setEditing}
              onDelete={remove}
              onRowOpen={(row) => {
                if (openRow.current && openRow.current !== row) openRow.current.close();
                openRow.current = row;
              }}
            />
          ))}
          {data ? <SupplementCard day={day} today={today} list={data.supplements} onChange={reload} /> : null}
        </Animated.View>
      </GestureDetector>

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
          haptic.remove();
          setEditing(null);
          reload();
        }}
      />
      <Sheet
        visible={calendar}
        onClose={() => setCalendar(false)}
        actions={day !== today ? [{ label: 'Zu heute', onPress: () => pickDay(today) }] : []}>
        {calendar ? <DayCalendar selected={day} today={today} onPick={pickDay} /> : null}
      </Sheet>
    </Screen>
  );
}

/** Ab hier zählt ein Wisch als Tageswechsel (oder schneller Schwung). */
const SWIPE_COMMIT = 70;
const SWIPE_VELOCITY = 650;

/**
 * Nach rechts wischen = Vortag, nach links = Folgetag (nicht über heute hinaus).
 * Der Inhalt folgt dem Finger nur gedämpft und gleitet dann von der Seite herein – ruhig, ohne Seitenwechsel-Effekt.
 */
function useDaySwipe(canNext: boolean, onStep: (dir: 1 | -1) => void) {
  const reduced = useReducedMotion();
  const offset = useSharedValue(0);
  const fade = useSharedValue(1);
  const gesture = usePanGesture({
    runOnJS: true,
    // Erst bei deutlich waagerechter Bewegung; senkrecht scrollt die Seite wie gewohnt.
    activeOffsetX: [-24, 24],
    failOffsetY: [-14, 14],
    onUpdate: (e) => {
      if (reduced) return;
      const blocked = e.translationX < 0 && !canNext;
      offset.set(e.translationX * (blocked ? 0.1 : 0.3));
    },
    onDeactivate: (e) => {
      const dir = e.translationX > 0 ? -1 : 1;
      const far = Math.abs(e.translationX) > SWIPE_COMMIT || Math.abs(e.velocityX) > SWIPE_VELOCITY;
      if (e.canceled || !far || (dir === 1 && !canNext)) {
        offset.set(withSpring(0, { damping: 20, stiffness: 260 }));
        return;
      }
      haptic.tick();
      onStep(dir);
      if (reduced) return;
      // Der neue Tag kommt von der Seite, aus der man ihn „hergezogen“ hat.
      offset.set(dir * 36);
      offset.set(withSpring(0, { damping: 22, stiffness: 240 }));
      fade.set(0.35);
      fade.set(withTiming(1, { duration: motion.normal }));
    },
  });
  const style = useAnimatedStyle(() => ({ opacity: fade.value, transform: [{ translateX: offset.value }] }));
  return { gesture, style };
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
        <Macro label="Protein" value={totals.proteinG} max={t.proteinG} />
        <Macro label="Kohlenhydrate" value={totals.carbsG} max={t.carbsG} />
        <Macro label="Fett" value={totals.fatG} max={t.fatG} />
      </View>
      <View style={styles.fiber}>
        <Text variant="caption" tone="muted">
          Ballaststoffe
        </Text>
        <View style={{ flex: 1 }}>
          <Bar value={totals.fiberG} max={t.fiberG} color={MACRO_BAR} height={4} />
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

/** Makro-Balken bleiben neutral, damit die Karte ruhig wirkt (Farben gibt es bei den Ringen). */
const MACRO_BAR = 'rgba(255, 255, 255, 0.45)';

function Macro({ label, value, max }: { label: string; value: number; max: number }) {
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
      <Bar value={value} max={max} color={MACRO_BAR} height={4} />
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
  meal,
  label,
  entries,
  onAdd,
  onEdit,
  onDelete,
  onRowOpen,
}: {
  meal: Meal;
  label: string;
  entries: FoodEntry[];
  onAdd: () => void;
  onEdit: (e: FoodEntry) => void;
  onDelete: (e: FoodEntry) => void;
  onRowOpen: (row: SwipeableMethods) => void;
}) {
  const sum = sumNutrients(entries);
  return (
    <Animated.View layout={layout} style={styles.meal}>
      {/* Kopfzeile als eigenes, leicht helleres Band – so heben sich Mahlzeit und Gerichte klar voneinander ab. */}
      <View style={styles.mealBand}>
      <View style={styles.mealHeader}>
        <View style={styles.mealIcon}>
          <Icon name={meal} size={15} color={FOOD.color} />
        </View>
        <View style={{ flex: 1, gap: 1 }}>
          {/* Einzeilig: auf schmalen iPhones wird der Titel etwas kleiner statt mitten im Wort umzubrechen. */}
          <Text variant="headline" style={styles.mealTitle} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>
            {label}
          </Text>
          {entries.length === 0 ? (
            <Text variant="caption" tone="faint">
              Noch nichts eingetragen
            </Text>
          ) : null}
        </View>
        {entries.length ? (
          <Text variant="callout" style={styles.mealKcal}>
            {formatKcal(sum.kcal)} kcal
          </Text>
        ) : null}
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
          <Icon name="plus" size={17} color={FOOD.color} />
        </PressableScale>
      </View>
      {/* Summe der Mahlzeit: Makros als ruhige Zeile unter dem Titel – Zahl hell, Einheit leise. */}
      {entries.length ? (
        <View
          style={styles.mealMacros}
          accessible
          accessibilityLabel={`${label}: ${formatGram(sum.proteinG)} Gramm Protein, ${formatGram(sum.carbsG)} Gramm Kohlenhydrate, ${formatGram(sum.fatG)} Gramm Fett`}>
          {/* Gleiche Farben wie die Ringe auf „Heute“. */}
          <MealMacro value={sum.proteinG} label="Protein" color={RING_COLOR.protein} />
          <MealMacro value={sum.carbsG} label="KH" color={RING_COLOR.carbs} />
          <MealMacro value={sum.fatG} label="Fett" color={RING_COLOR.fat} />
        </View>
      ) : null}
      </View>

      {/* Leichte Trennung zwischen Mahlzeit und Gerichten. */}
      {entries.length > 0 ? <View style={styles.mealDivider} /> : null}

      {entries.map((e, i) => (
        <Animated.View key={e.id} entering={FadeIn.duration(motion.normal)} exiting={FadeOut.duration(motion.fast)} layout={layout}>
          {i > 0 ? <View style={styles.entryDivider} /> : null}
          <EntryRow entry={e} onEdit={() => onEdit(e)} onDelete={() => onDelete(e)} onOpen={onRowOpen} />
        </Animated.View>
      ))}
    </Animated.View>
  );
}

/** Eine Makro-Angabe im Mahlzeiten-Kopf: kleiner Farbpunkt, Zahl, Einheit. */
function MealMacro({ value, label, color }: { value: number; label: string; color: string }) {
  return (
    <View style={styles.mealMacro}>
      <View style={[styles.macroDot, { backgroundColor: color }]} />
      <Text variant="caption" style={styles.macroValue}>
        {formatGram(Math.round(value))}
        <Text variant="caption" tone="faint">
          {` g ${label}`}
        </Text>
      </Text>
    </View>
  );
}

const DELETE_WIDTH = 84;
const MEAL_ICON = 30;
const ENTRY_INSET = space.lg + MEAL_ICON + space.md;
/** Höhe von Suchfeld und Scanner – gleich hoch, damit sie als eine Zeile wirken. */
const ACTION_HEIGHT = 50;

/**
 * Eintrag: Tippen öffnet Menge/Mahlzeit/Löschen, nach links wischen zeigt „Löschen“ (wie bei Apple).
 */
function EntryRow({
  entry: e,
  onEdit,
  onDelete,
  onOpen,
}: {
  entry: FoodEntry;
  onEdit: () => void;
  onDelete: () => void;
  onOpen: (row: SwipeableMethods) => void;
}) {
  const ref = useRef<SwipeableMethods>(null);
  // Geschlossen reagiert die Zeile nur auf Wischen nach links (Löschen) – nach rechts wechselt die Seite den Tag.
  const [open, setOpen] = useState(false);
  return (
    <ReanimatedSwipeable
      ref={ref}
      friction={1.6}
      dragOffsetFromLeft={open ? 10 : 10000}
      onSwipeableWillClose={() => setOpen(false)}
      rightThreshold={DELETE_WIDTH / 2}
      overshootRight={false}
      onSwipeableWillOpen={() => {
        setOpen(true);
        haptic.tick();
        if (ref.current) onOpen(ref.current);
      }}
      renderRightActions={(progress, translation) => (
        <DeleteAction
          progress={progress}
          translation={translation}
          onPress={() => {
            ref.current?.close();
            onDelete();
          }}
        />
      )}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${e.name}, ${formatKcal(e.kcal)} kcal, bearbeiten`}
        accessibilityActions={[{ name: 'delete', label: 'Löschen' }]}
        onAccessibilityAction={(ev) => {
          if (ev.nativeEvent.actionName === 'delete') onDelete();
        }}
        onPress={() => {
          haptic.select();
          onEdit();
        }}
        style={({ pressed }) => [styles.entry, pressed && { backgroundColor: colors.surfacePressed }]}>
        <View style={{ flex: 1, gap: 1 }}>
          <Text variant="callout" numberOfLines={1}>
            {e.name}
          </Text>
          <Text variant="caption" tone="muted" numberOfLines={1}>
            {[e.amountG !== null ? `${formatGram(e.amountG)} ${e.unit}` : 'geschätzt', `${formatGram(e.proteinG)} g Protein`].join(' · ')}
          </Text>
        </View>
        <Text variant="callout" tone="muted" style={styles.entryKcal}>
          {formatKcal(e.kcal)}
        </Text>
      </Pressable>
    </ReanimatedSwipeable>
  );
}

function DeleteAction({
  progress,
  translation,
  onPress,
}: {
  progress: SharedValue<number>;
  translation: SharedValue<number>;
  onPress: () => void;
}) {
  // Rot nur genau so breit, wie die Zeile zur Seite geschoben ist – beim Zurückwischen bleibt nichts stehen.
  const fill = useAnimatedStyle(() => ({ width: Math.max(0, -translation.value) }));
  // Symbol und Text blenden mit dem Wischen ein, statt hart aufzutauchen.
  const content = useAnimatedStyle(() => ({
    opacity: interpolate(progress.value, [0.3, 0.9], [0, 1], 'clamp'),
    transform: [{ scale: interpolate(progress.value, [0, 1], [0.7, 1], 'clamp') }],
  }));
  return (
    <Pressable accessibilityRole="button" accessibilityLabel="Löschen" onPress={onPress} style={styles.deleteAction}>
      <Animated.View style={[styles.deleteFill, fill]}>
        <Animated.View style={[styles.deleteContent, content]}>
          <Icon name="trash" size={18} color="#fff" />
          <Text variant="caption" style={{ color: '#fff', fontWeight: '600' }}>
            Löschen
          </Text>
        </Animated.View>
      </Animated.View>
    </Pressable>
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
      haptic.error();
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
            accessibilityLabel={entry.unit === 'ml' ? 'Menge in Millilitern' : 'Menge in Gramm'}
            style={styles.amountInput}
          />
          <Text variant="headline" tone="muted">
            {entry.unit}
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
  page: { gap: space.md },
  metricRow: { flexDirection: 'row', alignItems: 'baseline', gap: space.sm, flexWrap: 'wrap' },
  track: { backgroundColor: colors.surface2, borderRadius: radius.pill, overflow: 'hidden' },
  macros: { flexDirection: 'row', gap: space.md, marginTop: space.xs },
  macro: { flex: 1, gap: 3 },
  fiber: { flexDirection: 'row', alignItems: 'center', gap: space.sm, marginTop: space.xs },
  // Etwas mehr Luft bis zu den Mahlzeiten, damit Erfassen als eigener Block steht.
  actions: { flexDirection: 'row', gap: space.sm, marginBottom: space.xs },
  // Suche und Scanner in derselben Glas-Form wie die Kacheln darüber und darunter – wirkt wie ein Teil der Seite.
  search: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    height: ACTION_HEIGHT,
    paddingHorizontal: space.lg,
    borderRadius: radius.card,
    borderCurve: 'continuous',
    backgroundColor: colors.glass,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.glassBorder,
    borderTopColor: colors.glassEdge,
  },
  scan: {
    width: ACTION_HEIGHT,
    height: ACTION_HEIGHT,
    borderRadius: radius.card,
    borderCurve: 'continuous',
    backgroundColor: colors.glass,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.glassBorder,
    borderTopColor: colors.glassEdge,
    alignItems: 'center',
    justifyContent: 'center',
  },
  meal: {
    backgroundColor: colors.glass,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.glassBorder,
    borderTopColor: colors.glassEdge,
    borderRadius: radius.card,
    borderCurve: 'continuous',
    overflow: 'hidden',
  },
  mealBand: { backgroundColor: 'rgba(255, 255, 255, 0.035)' },
  mealHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingHorizontal: space.lg,
    paddingVertical: space.md,
  },
  // Bündig unter dem Titel, rückt nah an die Kopfzeile heran.
  mealMacros: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    columnGap: space.md,
    rowGap: 2,
    paddingLeft: space.lg + MEAL_ICON + space.md,
    paddingRight: space.lg,
    marginTop: -space.sm,
    paddingBottom: space.md,
  },
  mealMacro: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  macroDot: { width: 6, height: 6, borderRadius: 3 },
  macroValue: { color: colors.textMuted, fontWeight: '600', fontVariant: ['tabular-nums'] },
  mealIcon: {
    width: MEAL_ICON,
    height: MEAL_ICON,
    borderRadius: 9,
    borderCurve: 'continuous',
    backgroundColor: FOOD.soft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  mealTitle: { fontSize: 18, fontWeight: '700', letterSpacing: 0.1 },
  mealKcal: { color: colors.textMuted, fontWeight: '600', fontVariant: ['tabular-nums'] },
  mealDivider: { height: StyleSheet.hairlineWidth * 2, backgroundColor: colors.separator },
  // Linien laufen durchgehend von Rand zu Rand; nur der Text der Gerichte steht bündig unter dem Titel.
  entryDivider: { height: StyleSheet.hairlineWidth * 2, backgroundColor: colors.separator },
  add: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: FOOD.soft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  entry: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    minHeight: 54,
    paddingLeft: ENTRY_INSET,
    paddingRight: space.lg,
    paddingVertical: space.sm,
  },
  entryKcal: { fontVariant: ['tabular-nums'], minWidth: 40, textAlign: 'right' },
  deleteAction: { width: DELETE_WIDTH, height: '100%' },
  deleteFill: {
    position: 'absolute',
    right: 0,
    top: 0,
    bottom: 0,
    backgroundColor: colors.danger,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  deleteContent: { alignItems: 'center', gap: 2, width: DELETE_WIDTH },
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
