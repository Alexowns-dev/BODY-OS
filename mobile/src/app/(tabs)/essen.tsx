import { router, useNavigation } from 'expo-router';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import ReanimatedSwipeable, { type SwipeableMethods } from 'react-native-gesture-handler/ReanimatedSwipeable';
import Animated, {
  Easing,
  FadeIn,
  interpolate,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSpring,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import { MEAL_SHORT } from '@/components/food/FoodItem';
import { DayCalendar } from '@/components/food/DayCalendar';
import { SupplementCard } from '@/components/food/SupplementCard';
import {
  Button,
  Card,
  CardSurface,
  FillBar,
  Icon,
  PressableScale,
  Rise,
  Screen,
  Segmented,
  Sheet,
  Skeleton,
  Text,
  UndoToast,
  useCountUp,
} from '@/components/ui';
import { SPRINGY } from '@/components/ui/motion';
import { useDb } from '@/db';
import { listSupplements } from '@/db/supplements';
import {
  deleteEntry,
  listEntries,
  moveEntry,
  restoreEntry,
  updateEntryAmount,
  type FoodEntry,
} from '@/db/food';
import { MEALS, formatGram, formatGramInput, formatKcal, mealForHour, sumNutrients, type Meal, type Nutrients } from '@/domain/nutrition';
import { parseDecimal } from '@/domain/training';
import { addDays } from '@/domain/weight';
import { RING_COLOR } from '@/features/ring-settings';
import { loadTargets } from '@/features/targets';
import { formatDayShort, fromDayKey, toDayKey } from '@/lib/date';
import { haptic } from '@/lib/haptics';
import { useLoad } from '@/lib/use-load';
import { useToday } from '@/lib/use-today';
import { fitFontSize, fontFamily } from '@/theme/fonts';
import { areas, colors, motion, radius, space } from '@/theme/tokens';

const FOOD = areas.food;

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
  // Löschen in zwei Schritten: erst klappt die Zeile sichtbar zu (alles darunter rückt Bild für Bild nach),
  // danach verschwindet der Eintrag aus der Datenbank. So springt und überlappt nichts.
  const [removing, setRemoving] = useState<ReadonlySet<string>>(new Set());
  // Versehentlich gelöscht? Ein paar Sekunden lang lässt sich der Eintrag zurückholen.
  const [undo, setUndo] = useState<FoodEntry | null>(null);
  const remove = (entry: FoodEntry) => {
    openRow.current = null;
    haptic.remove();
    setRemoving((r) => new Set(r).add(entry.id));
  };
  const removed = async (entry: FoodEntry) => {
    await deleteEntry(db, entry.id);
    setUndo(entry);
    reload();
  };
  const restore = async () => {
    const entry = undo;
    if (!entry) return;
    setUndo(null);
    setRemoving((r) => {
      const next = new Set(r);
      next.delete(entry.id);
      return next;
    });
    await restoreEntry(db, entry.id);
    reload();
  };
  const totals = sumNutrients(entries.filter((e) => !removing.has(e.id)));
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
      titlePressLabel="Tagesübersicht öffnen"
      stagger={false}
      overlay={
        <UndoToast
          id={undo?.id ?? null}
          message={undo ? `„${undo.name}“ gelöscht` : ''}
          color={FOOD.color}
          onUndo={() => void restore()}
          onHide={() => setUndo(null)}
        />
      }>
      <GestureDetector gesture={swipe.gesture}>
        <Animated.View style={[styles.page, swipe.style]}>
          <Rise i={0}>{data ? <Summary totals={totals} targets={data.targets.result} /> : <Skeleton height={180} />}</Rise>

          <Rise i={1} style={styles.actions}>
            <PressableScale
              accessibilityRole="search"
              onPress={() => {
                haptic.select();
                openSearch();
              }}
              style={styles.search}>
              <CardSurface radius={ACTION_HEIGHT / 2} />
              <Icon name="search" size={18} color={FOOD.color} />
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
              <CardSurface radius={ACTION_HEIGHT / 2} />
              <Icon name="barcode" size={22} color={FOOD.color} />
            </PressableScale>
          </Rise>

          {MEALS.map((m, i) => (
            <Rise key={m.value} i={i + 2}>
              <MealCard
                meal={m.value}
                label={m.label}
                entries={entries.filter((e) => e.meal === m.value)}
                onAdd={() => openSearch(m.value)}
                onEdit={setEditing}
                onDelete={remove}
                onRemoved={removed}
                removing={removing}
                onRowOpen={(row) => {
                  if (openRow.current && openRow.current !== row) openRow.current.close();
                  openRow.current = row;
                }}
              />
            </Rise>
          ))}
          {data ? (
            <Rise i={6}>
              <SupplementCard day={day} today={today} list={data.supplements} onChange={reload} />
            </Rise>
          ) : null}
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
          remove(editing);
          setEditing(null);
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
  const t = targets.ok ? targets.targets : null;
  const left = t ? t.kcal - totals.kcal : 0;
  const big = useCountUp(t ? Math.abs(left) : totals.kcal);
  if (!targets.ok || !t) {
    return (
      <Card label="Gegessen" icon="flame" area="food" glow>
        <View style={styles.big}>
          <Text variant="metric" style={styles.bigNumber}>
            {formatKcal(Math.round(big))}
          </Text>
          <Text variant="callout" tone="muted" style={styles.bigUnit}>
            kcal
          </Text>
        </View>
        <Text variant="callout" tone="muted">
          Für dein Tagesziel fehlt noch: {targets.ok ? '' : targets.missing.join(', ')}.
        </Text>
        <Button title="Ziele berechnen" variant="secondary" onPress={() => router.push('/profil')} />
      </Card>
    );
  }
  const over = left < 0;
  return (
    <Card
      label={over ? 'Über dem Ziel' : 'Übrig'}
      icon="flame"
      area="food"
      glow
      right={
        <Text variant="caption" tone="muted" style={styles.headValue}>
          <Text variant="caption" style={styles.headStrong}>
            {formatKcal(totals.kcal)}
          </Text>{' '}
          von {formatKcal(t.kcal)} kcal
        </Text>
      }>
      <View style={styles.big}>
        <Text variant="metric" style={[styles.bigNumber, over && { color: colors.warn }]}>
          {formatKcal(Math.round(big))}
        </Text>
        <Text variant="callout" tone="muted" style={styles.bigUnit}>
          kcal
        </Text>
      </View>
      <FillBar progress={totals.kcal / t.kcal} color={over ? colors.warn : FOOD.color} height={8} />
      <View style={styles.macros}>
        <Macro label="Protein" value={totals.proteinG} max={t.proteinG} color={RING_COLOR.protein} delay={150} />
        <Macro label="Kohlenh." value={totals.carbsG} max={t.carbsG} color={RING_COLOR.carbs} delay={250} />
        <Macro label="Fett" value={totals.fatG} max={t.fatG} color={RING_COLOR.fat} delay={350} />
      </View>
      <View style={styles.fiber}>
        <Text variant="caption" tone="muted" style={styles.fiberLabel}>
          Ballaststoffe
        </Text>
        <FillBar progress={totals.fiberG / t.fiberG} color={RING_COLOR.fiber} height={5} delay={450} style={{ flex: 1 }} />
        <Text variant="caption" style={styles.fiberValue}>
          {Math.round(totals.fiberG)}
          <Text variant="caption" tone="muted">
            {' '}
            / {t.fiberG} g
          </Text>
        </Text>
      </View>
    </Card>
  );
}

/** Ein Makro: Punkt und Name, darunter Wert von Ziel und eine dünne Leiste in seiner Farbe. */
function Macro({ label, value, max, color, delay }: { label: string; value: number; max: number; color: string; delay: number }) {
  return (
    <View style={styles.macro}>
      <View style={styles.macroHead}>
        <View style={[styles.macroDot, { backgroundColor: color, shadowColor: color }]} />
        <Text variant="caption" tone="muted" numberOfLines={1} style={styles.macroLabel}>
          {label}
        </Text>
      </View>
      <Text variant="metricSmall" style={styles.macroNumber} numberOfLines={1}>
        {Math.round(value)}
        <Text variant="caption" tone="muted" style={styles.macroMax}>
          {' '}
          / {max} g
        </Text>
      </Text>
      <FillBar progress={max > 0 ? value / max : 0} color={color} height={5} delay={delay} />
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
  onRemoved,
  removing,
  onRowOpen,
}: {
  meal: Meal;
  label: string;
  entries: FoodEntry[];
  onAdd: () => void;
  onEdit: (e: FoodEntry) => void;
  onDelete: (e: FoodEntry) => void;
  onRemoved: (e: FoodEntry) => void;
  removing: ReadonlySet<string>;
  onRowOpen: (row: SwipeableMethods) => void;
}) {
  // Summe ohne Einträge, die gerade zuklappen – so stimmen Kopfzeile und Liste schon während der Animation.
  const visible = entries.filter((e) => !removing.has(e.id));
  const sum = sumNutrients(visible);
  // Keine Layout-Animation auf der Karte: die Höhe folgt der zuklappenden Zeile direkt,
  // damit alle Karten darunter (auch Supplements) im selben Takt mitrücken.
  return (
    <View style={styles.meal}>
      <CardSurface />
      <View style={styles.mealHeader}>
        {/* Leere Mahlzeit: Symbol grau – so sieht man auf einen Blick, wo schon etwas steht. */}
        <View style={[styles.mealIcon, !visible.length && styles.mealIconEmpty]}>
          <Icon name={meal} size={19} color={visible.length ? FOOD.color : colors.textMuted} />
        </View>
        <View style={styles.mealText}>
          {/* Einzeilig: auf schmalen iPhones wird der Titel etwas kleiner statt mitten im Wort umzubrechen. */}
          <Text variant="headline" style={styles.mealTitle} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>
            {label}
          </Text>
          {/* Eine ruhige Zeile in einer Schrift: kcal, dann die Makros mit Kürzeln in den Ringfarben. */}
          {visible.length ? (
            <Text
              variant="caption"
              style={styles.mealSum}
              numberOfLines={1}
              accessibilityLabel={`${formatKcal(sum.kcal)} kcal, ${formatGram(Math.round(sum.proteinG))} Gramm Protein, ${formatGram(Math.round(sum.carbsG))} Gramm Kohlenhydrate, ${formatGram(Math.round(sum.fatG))} Gramm Fett`}>
              <Text variant="caption" style={styles.mealKcal}>
                {formatKcal(sum.kcal)} kcal
              </Text>
              <Text variant="caption" tone="faint">
                {'  ·'}
              </Text>
              <MealMacro value={sum.proteinG} label="P" />
              <MealMacro value={sum.carbsG} label="KH" />
              <MealMacro value={sum.fatG} label="F" />
            </Text>
          ) : (
            <Text variant="caption" tone="muted" style={styles.mealEmpty}>
              Noch nichts eingetragen
            </Text>
          )}
        </View>
        <AddButton label={label} onPress={onAdd} />
      </View>

      {/* Leichte Trennung zwischen Mahlzeit und Gerichten – klappt mit der letzten Zeile zu. */}
      {entries.length > 0 ? (
        <Collapse collapsed={visible.length === 0}>
          <View style={styles.mealDivider} />
        </Collapse>
      ) : null}

      {entries.map((e, i) => (
        <Collapse key={e.id} collapsed={removing.has(e.id)} onCollapsed={() => onRemoved(e)}>
          <Animated.View entering={FadeIn.duration(motion.normal)}>
            {i > 0 ? <View style={styles.entryDivider} /> : null}
            <EntryRow entry={e} onEdit={() => onEdit(e)} onDelete={() => onDelete(e)} onOpen={onRowOpen} />
          </Animated.View>
        </Collapse>
      ))}
    </View>
  );
}

const COLLAPSE_MS = 280;

/**
 * Klappt seinen Inhalt auf Höhe 0 zu (und blendet ihn dabei aus). Die echte Höhe ändert sich Bild für Bild,
 * deshalb rücken alle Elemente darunter ohne eigene Animation sauber nach. Danach `onCollapsed`.
 */
function Collapse({ collapsed, onCollapsed, children }: { collapsed: boolean; onCollapsed?: () => void; children: ReactNode }) {
  const reduced = useReducedMotion();
  const height = useSharedValue(-1);
  const p = useSharedValue(1);
  const done = useRef(false);

  useEffect(() => {
    if (!collapsed) {
      done.current = false;
      p.set(1);
      return;
    }
    const finish = () => {
      if (done.current) return;
      done.current = true;
      onCollapsed?.();
    };
    if (reduced || height.get() <= 0) {
      p.set(0);
      finish();
      return;
    }
    p.set(
      withTiming(0, { duration: COLLAPSE_MS, easing: Easing.out(Easing.cubic) }, (finished) => {
        if (finished) scheduleOnRN(finish);
      }),
    );
    // onCollapsed bewusst nicht als Abhängigkeit: ein neu gerenderter Callback soll nichts neu starten.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [collapsed, reduced]);

  const style = useAnimatedStyle(() => {
    if (p.value >= 1 || height.value < 0) return {};
    return { height: height.value * p.value, opacity: p.value, overflow: 'hidden' };
  });

  return (
    <Animated.View
      style={style}
      onLayout={(ev) => {
        if (!collapsed) height.set(ev.nativeEvent.layout.height);
      }}>
      {children}
    </Animated.View>
  );
}

/** Eine Makro-Angabe in der Summenzeile – ganz in der Ringfarbe, ohne Kästchen (P = Protein, KH, F = Fett). */
/** Ruhig statt bunt: Zahl gedämpft, Kürzel noch etwas leiser. */
function MealMacro({ value, label }: { value: number; label: string }) {
  return (
    <Text variant="caption" style={styles.macroValue}>
      {` ${formatGram(Math.round(value))}`}
      <Text variant="caption" style={styles.macroUnit}>
        {` ${label}`}
      </Text>
    </Text>
  );
}

/** Rundes Plus: dreht sich beim Antippen um 90° und federt zurück. */
function AddButton({ label, onPress }: { label: string; onPress: () => void }) {
  const k = useSharedValue(0);
  const style = useAnimatedStyle(() => ({ transform: [{ rotate: `${k.value * 90}deg` }, { scale: 1 - 0.1 * k.value }] }));
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${label} hinzufügen`}
      hitSlop={6}
      onPressIn={() => k.set(withTiming(1, { duration: 250, easing: SPRINGY }))}
      onPressOut={() => k.set(withTiming(0, { duration: 250, easing: SPRINGY }))}
      onPress={() => {
        haptic.select();
        onPress();
      }}>
      <Animated.View style={[styles.add, style]}>
        <Icon name="plus" size={17} color={FOOD.color} />
      </Animated.View>
    </Pressable>
  );
}

const DELETE_WIDTH = 84;
const MEAL_ICON = 38;
/** Höhe von Suchfeld und Scanner – gleich hoch, damit sie als eine Zeile wirken. */
const ACTION_HEIGHT = 46;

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
            // Nicht zurückschieben – die Zeile klappt so, wie sie ist (rot sichtbar), zu.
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

  const amountText = amount?.id === entry.id ? amount.value : entry.amountG !== null ? formatGramInput(entry.amountG) : '';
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
            maxLength={6}
            maxFontSizeMultiplier={1}
            accessibilityLabel={entry.unit === 'ml' ? 'Menge in Millilitern' : 'Menge in Gramm'}
            style={[styles.amountInput, { fontSize: fitFontSize(amountText, 32, 150) }]}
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
  headValue: { fontSize: 12.5 },
  headStrong: { fontSize: 12.5, fontWeight: '600', color: colors.text },
  big: { flexDirection: 'row', alignItems: 'baseline', gap: 7, marginTop: 6, marginBottom: 8 },
  bigNumber: { fontSize: 46, lineHeight: 50, letterSpacing: -1.8 },
  bigUnit: { fontSize: 15, fontWeight: '500' },
  macros: { flexDirection: 'row', gap: 14, marginTop: 12 },
  macro: { flex: 1, gap: 6 },
  macroHead: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  macroDot: { width: 6, height: 6, borderRadius: 3, shadowOpacity: 0.8, shadowRadius: 3, shadowOffset: { width: 0, height: 0 } },
  macroLabel: { fontSize: 12.5 },
  macroNumber: { fontSize: 18, lineHeight: 22 },
  macroMax: { fontSize: 12 },
  fiber: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginTop: 10,
    paddingTop: 14,
    borderTopWidth: 1,
    borderTopColor: colors.separator,
  },
  fiberLabel: { fontSize: 13 },
  fiberValue: { fontSize: 14, fontWeight: '700', fontVariant: ['tabular-nums'] },
  // Etwas mehr Luft bis zu den Mahlzeiten, damit Erfassen als eigener Block steht.
  actions: { flexDirection: 'row', gap: space.sm, marginBottom: space.xs },
  // Suche und Scanner in derselben Glas-Form wie die Kacheln darüber und darunter – wirkt wie ein Teil der Seite.
  search: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    height: ACTION_HEIGHT,
    paddingHorizontal: space.lg,
    borderRadius: ACTION_HEIGHT / 2,
    backgroundColor: colors.cardBottom,
  },
  scan: {
    width: ACTION_HEIGHT,
    height: ACTION_HEIGHT,
    borderRadius: ACTION_HEIGHT / 2,
    backgroundColor: colors.cardBottom,
    alignItems: 'center',
    justifyContent: 'center',
  },
  meal: {
    backgroundColor: colors.cardBottom,
    borderRadius: radius.card,
    borderCurve: 'continuous',
    overflow: 'hidden',
  },
  mealHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: space.lg,
    paddingVertical: 14,
  },
  mealText: { flex: 1, gap: 2 },
  mealSum: { fontSize: 12.5, fontVariant: ['tabular-nums'] },
  mealEmpty: { fontSize: 13 },
  macroValue: { fontSize: 12.5, fontWeight: '500', color: colors.textMuted, fontVariant: ['tabular-nums'] },
  macroUnit: { fontSize: 12.5, fontWeight: '500', color: colors.textFaint },
  mealIcon: {
    width: MEAL_ICON,
    height: MEAL_ICON,
    borderRadius: 12,
    borderCurve: 'continuous',
    backgroundColor: FOOD.soft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  mealIconEmpty: { backgroundColor: colors.surface2 },
  mealTitle: { fontSize: 17, letterSpacing: -0.2 },
  mealKcal: { fontSize: 12.5, color: colors.text, fontWeight: '600', fontVariant: ['tabular-nums'] },
  // Feine Linien mit Abstand zum Kachelrand – wie in der Referenz.
  mealDivider: { height: 1, marginHorizontal: space.lg, backgroundColor: colors.separator },
  entryDivider: { height: 1, marginHorizontal: space.lg, backgroundColor: colors.separator },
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
    paddingHorizontal: space.lg,
    // Optisch ausgeglichen: Unterlängen der Unterzeile wirken wie zusätzlicher Raum unten.
    paddingTop: space.sm + 2,
    paddingBottom: space.sm - 1,
  },
  entryKcal: { fontWeight: '600', fontVariant: ['tabular-nums'], minWidth: 40, textAlign: 'right' },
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
    width: 150,
    height: 56,
    color: colors.text,
    fontSize: 32,
    fontFamily: fontFamily('display', '700'), fontWeight: 'normal',
    textAlign: 'center',
    fontVariant: ['tabular-nums'],
  },
});
