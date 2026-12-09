import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState, type ReactNode } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, TextInput, View } from 'react-native';

import { FoodItem, MEAL_SHORT, isMeal } from '@/components/food/FoodItem';
import { Button, Icon, ModalHeader, PressableScale, Segmented, Text, type IconName } from '@/components/ui';
import { useDb } from '@/db';
import { addFoodEntry, favoriteFoods, foodsForMeal, saveBlsFood, saveFood, searchFoods, type Food } from '@/db/food';
import { BLS_SOURCE, blsFoodId, searchBls, type BlsFood } from '@/domain/bls';
import { aiErrorText } from '@/domain/coach-ai';
import { forAmount, formatGram, mealForHour, type FoodDraft, type Meal } from '@/domain/nutrition';
import { CoachAiError, coachReady, estimateFoodByName, useCoachAi } from '@/features/coach-ai';
import { searchOff } from '@/features/open-food-facts';
import { dayParam } from '@/lib/date';
import { haptic } from '@/lib/haptics';
import { useLoad } from '@/lib/use-load';
import { fontFamily } from '@/theme/fonts';
import { areas, colors, radius, space } from '@/theme/tokens';

const FOOD = areas.food;

type Off = { state: 'idle' } | { state: 'loading' } | { state: 'done'; items: FoodDraft[] } | { state: 'error'; message: string };

/**
 * Lebensmittel finden: zuletzt gegessen, Favoriten, deine Lebensmittel – dazu rund 7.100 Lebensmittel und Gerichte
 * aus dem Bundeslebensmittelschlüssel (offline) und Marken über Open Food Facts.
 */
export default function FoodSearch() {
  const db = useDb();
  const params = useLocalSearchParams<{ meal?: string; day?: string }>();
  const day = dayParam(params.day);
  const [meal, setMeal] = useState<Meal>(isMeal(params.meal) ? params.meal : mealForHour(new Date().getHours()));
  const [query, setQuery] = useState('');
  const [off, setOff] = useState<Off>({ state: 'idle' });
  const [error, setError] = useState<string | null>(null);
  /** Gerade per „+“ eingetragen (Lebensmittel-IDs) – zeigt ein Häkchen. */
  const [added, setAdded] = useState<string[]>([]);
  /** KI-Schätzung für Dinge, die in keiner Datenbank stehen („Weckmann“). */
  const [estimate, setEstimate] = useState<{ busy: boolean; error: string | null }>({ busy: false, error: null });
  const ai = useCoachAi();
  const q = query.trim();

  // Ohne Suchbegriff: Vorschläge passend zur Mahlzeit – morgens das übliche Frühstück, abends das Abendessen.
  const { data } = useLoad(async () => {
    if (q) return { local: await searchFoods(db, q, 20), suggested: [], favorites: [] };
    const [suggested, favorites, basics] = await Promise.all([
      foodsForMeal(db, meal, day, 10),
      favoriteFoods(db),
      searchFoods(db, '', 60),
    ]);
    const shown = new Set([...suggested, ...favorites].map((f) => f.id));
    return {
      // Solange es wenig Vorschläge gibt, bleiben die Grundnahrungsmittel darunter sichtbar.
      local: suggested.length + favorites.length < 6 ? basics.filter((f) => !shown.has(f.id)) : [],
      suggested,
      favorites: favorites.filter((f) => !suggested.some((x) => x.id === f.id)),
    };
  }, `${q}|${meal}`);

  // Bundeslebensmittelschlüssel: liegt in der App, also sofort beim Tippen – ohne was schon in deiner Liste steht.
  const bls = q.length >= 2 ? searchBls(q, 25).filter((b) => !data?.local.some((f) => f.id === blsFoodId(b.code))) : [];

  // Marken & Fertigprodukte: erst nach kurzer Tipp-Pause suchen, alte Anfragen abbrechen.
  useEffect(() => {
    if (q.length < 3) return;
    const ctrl = new AbortController();
    const timer = setTimeout(() => {
      setOff({ state: 'loading' });
      searchOff(q, ctrl.signal)
        .then((items) => setOff({ state: 'done', items }))
        .catch((e: unknown) => {
          if (!ctrl.signal.aborted) setOff({ state: 'error', message: e instanceof Error ? e.message : String(e) });
        });
    }, 450);
    return () => {
      clearTimeout(timer);
      ctrl.abort();
    };
  }, [q]);

  const open = (foodId: string) => router.push({ pathname: '/essen-menge', params: { foodId, meal, day } });
  const openOff = async (draft: FoodDraft) => {
    try {
      open(await saveFood(db, draft, 'off'));
    } catch (e) {
      haptic.error();
      setError(e instanceof Error ? e.message : String(e));
    }
  };

  const openBls = async (food: BlsFood) => {
    try {
      open(await saveBlsFood(db, food));
    } catch (e) {
      haptic.error();
      setError(e instanceof Error ? e.message : String(e));
    }
  };

  // Nur der Suchbegriff geht an Claude; die Werte füllen das Formular „Eigenes Lebensmittel“ vor – du prüfst und speicherst.
  const estimateWithAi = async () => {
    if (estimate.busy) return;
    setEstimate({ busy: true, error: null });
    try {
      const reading = await estimateFoodByName(q);
      if (!reading.ok) {
        haptic.error();
        setEstimate({ busy: false, error: reading.reason });
        return;
      }
      haptic.success();
      setEstimate({ busy: false, error: null });
      router.push({ pathname: '/essen-schnell', params: { meal, day, mode: 'custom', label: JSON.stringify(reading), estimate: '1' } });
    } catch (e) {
      haptic.error();
      setEstimate({ busy: false, error: e instanceof CoachAiError ? aiErrorText(e.kind, e.detail) : 'Die Schätzung hat nicht geklappt. Versuch es noch mal.' });
    }
  };

  const quickAdd = async (f: Food, grams: number, label: string | null) => {
    try {
      await addFoodEntry(db, { foodId: f.id, grams, meal, day, portionLabel: label });
      haptic.success();
      setAdded((a) => [...a, f.id]);
    } catch (e) {
      haptic.error();
      setError(e instanceof Error ? e.message : String(e));
    }
  };

  const row = (f: Food) => {
    // Gemerkte Menge (zu dieser Mahlzeit, sonst zuletzt) – dann zeigt die Zeile kcal für genau diese Portion.
    const usual = f.usual ?? (f.lastAmountG ? { grams: f.lastAmountG, label: null } : null);
    const amountText = usual ? usual.label ?? `${formatGram(usual.grams)} ${f.unit}` : null;
    return (
      <FoodItem
        key={f.id}
        name={f.name}
        sub={[f.brand, usual ? null : f.portions[0]?.label].filter(Boolean).join(' · ')}
        kcal={usual ? forAmount(f.per100, usual.grams).kcal : f.per100.kcal}
        kcalHint={amountText ? `kcal · ${amountText}` : `kcal/100 ${f.unit}`}
        favorite={f.favorite}
        onPress={() => open(f.id)}
        onQuickAdd={usual ? () => quickAdd(f, usual.grams, usual.label) : undefined}
        added={added.includes(f.id)}
      />
    );
  };
  const suggestTitle: Record<Meal, string> = {
    breakfast: 'Oft zum Frühstück',
    lunch: 'Oft zum Mittagessen',
    dinner: 'Oft zum Abendessen',
    snack: 'Oft als Snack',
  };

  const showOff = q.length >= 3;

  return (
    <View style={styles.root}>
      <View style={styles.top}>
        <ModalHeader title="Hinzufügen" />
        <Segmented options={MEAL_SHORT} value={meal} onChange={setMeal} color={FOOD.color} accessibilityLabel="Mahlzeit" />
        <View style={styles.searchBox}>
          <Icon name="search" size={17} color={colors.textMuted} />
          <TextInput
            value={query}
            onChangeText={(v) => {
              setQuery(v);
              setError(null);
              setEstimate((s) => (s.error ? { ...s, error: null } : s));
              if (v.trim().length < 3) setOff({ state: 'idle' });
            }}
            placeholder="z. B. Skyr, Haferflocken, Reis"
            placeholderTextColor={colors.textFaint}
            autoFocus
            autoCorrect={false}
            returnKeyType="search"
            clearButtonMode="while-editing"
            accessibilityLabel="Lebensmittel suchen"
            style={styles.input}
          />
        </View>
        <View style={styles.quick}>
          <Quick
            icon="barcode"
            label="Scannen"
            onPress={() => router.push({ pathname: '/essen-scan', params: { meal, day } })}
          />
          <Quick
            icon="bolt"
            label="Schnell"
            onPress={() => router.push({ pathname: '/essen-schnell', params: { meal, day, mode: 'quick' } })}
          />
          <Quick
            icon="edit"
            label="Eigenes"
            onPress={() => router.push({ pathname: '/essen-schnell', params: { meal, day, mode: 'custom', name: q } })}
          />
        </View>
      </View>

      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={styles.list}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        automaticallyAdjustKeyboardInsets>
        {error ? (
          <Text variant="callout" tone="danger">
            {error}
          </Text>
        ) : null}

        {data?.suggested.length ? <Section title={suggestTitle[meal]}>{data.suggested.map(row)}</Section> : null}
        {data?.favorites.length ? <Section title="Favoriten">{data.favorites.map(row)}</Section> : null}
        {data?.local.length ? (
          <Section title={q ? 'Deine Lebensmittel' : 'Grundnahrungsmittel'}>{data.local.map(row)}</Section>
        ) : null}

        {bls.length ? (
          <Section title="Lebensmittel & Gerichte">
            {bls.map((b) => {
              // „Hähnchen Brust, ohne Haut, gegrillt“: vorne der Name, darunter die Zubereitung – so wird nichts Wichtiges abgeschnitten.
              const [head, ...rest] = b.name.split(', ');
              return (
                <FoodItem
                  key={b.code}
                  name={head}
                  sub={rest.join(', ')}
                  kcal={b.per100.kcal}
                  kcalHint={`kcal/100 ${b.unit}`}
                  onPress={() => openBls(b)}
                />
              );
            })}
          </Section>
        ) : null}

        {showOff ? (
          <Section title="Marken & Produkte">
            {off.state === 'loading' || off.state === 'idle' ? (
              <ActivityIndicator color={FOOD.color} style={{ paddingVertical: space.lg }} />
            ) : off.state === 'error' ? (
              <Text variant="callout" tone="muted" style={styles.hint}>
                Keine Verbindung zur Produktdatenbank. Grundnahrungsmittel funktionieren trotzdem.
              </Text>
            ) : off.items.length === 0 ? (
              <Text variant="callout" tone="muted" style={styles.hint}>
                Nichts gefunden. Probier den Barcode oder leg es mit „Eigenes“ an.
              </Text>
            ) : (
              off.items.map((d, i) => (
                <FoodItem
                  key={`${d.barcode ?? d.name}-${i}`}
                  name={d.name}
                  sub={[d.brand, d.portions[0]?.label].filter(Boolean).join(' · ')}
                  kcal={d.per100.kcal}
                  onPress={() => openOff(d)}
                />
              ))
            )}
          </Section>
        ) : null}

        {showOff && off.state === 'done' && coachReady(ai) ? (
          <View style={styles.estimate}>
            <Button
              title={estimate.busy ? 'Schätze …' : `„${q.length > 22 ? `${q.slice(0, 21)}…` : q}“ per KI schätzen`}
              icon="coach"
              variant="secondary"
              onPress={estimateWithAi}
              disabled={estimate.busy}
            />
            {estimate.error ? (
              <Text variant="callout" tone="danger" style={styles.hint}>
                {estimate.error}
              </Text>
            ) : (
              <Text variant="caption" tone="faint" style={styles.hint}>
                Nicht dabei? Claude schätzt typische Werte, du prüfst sie vor dem Speichern. Dafür geht nur der Suchbegriff an
                Anthropic.
              </Text>
            )}
          </View>
        ) : null}

        {q && q.length < 3 && !data?.local.length && !bls.length ? (
          <Text variant="callout" tone="muted" style={styles.hint}>
            Weiter tippen für Marken und Produkte …
          </Text>
        ) : null}
        {bls.length || (showOff && off.state === 'done') ? (
          <Text variant="caption" tone="faint" style={styles.hint}>
            {[
              bls.length ? `Lebensmittel & Gerichte: ${BLS_SOURCE}, gerundet.` : null,
              showOff && off.state === 'done' ? 'Produktdaten: Open Food Facts (offene Datenbank, Werte ohne Gewähr).' : null,
            ]
              .filter(Boolean)
              .join(' ')}
          </Text>
        ) : null}
      </ScrollView>
    </View>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <View style={styles.section}>
      <Text variant="overline" tone="muted" style={styles.sectionTitle}>
        {title}
      </Text>
      <View style={styles.sectionBox}>{children}</View>
    </View>
  );
}

function Quick({ icon, label, onPress }: { icon: IconName; label: string; onPress: () => void }) {
  return (
    <PressableScale
      accessibilityRole="button"
      scaleTo={0.95}
      onPress={() => {
        haptic.select();
        onPress();
      }}
      style={styles.quickItem}
      pressedStyle={{ backgroundColor: colors.surfacePressed }}>
      <Icon name={icon} size={16} color={FOOD.color} />
      <Text variant="callout" style={{ fontWeight: '600' }}>
        {label}
      </Text>
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  top: { padding: space.lg, paddingBottom: space.sm, gap: space.md },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    height: 48,
    paddingHorizontal: space.md,
    borderRadius: radius.field,
    backgroundColor: colors.surface2,
  },
  input: { fontFamily: fontFamily('body'), flex: 1, height: 48, color: colors.text, fontSize: 17 },
  quick: { flexDirection: 'row', gap: space.sm },
  quickItem: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    height: 40,
    borderRadius: radius.pill,
    backgroundColor: colors.surface,
  },
  list: { paddingHorizontal: space.lg, paddingBottom: 48, gap: space.lg },
  section: { gap: space.xs },
  sectionTitle: { marginLeft: space.xs },
  sectionBox: { backgroundColor: colors.surface, borderRadius: radius.card - 4, borderCurve: 'continuous', paddingVertical: 4 },
  hint: { paddingHorizontal: space.md, paddingVertical: space.sm },
  estimate: { gap: space.xs },
});
