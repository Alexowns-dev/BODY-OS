import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';
// ScrollView aus dem Gesture-Handler: Regler (waagerecht) und Scrollen (senkrecht) stören sich nicht.
import { ScrollView } from 'react-native-gesture-handler';

import { GoalEditor, type GoalValues } from '@/components/food/GoalEditor';
import { Button, ModalHeader, Segmented, Text } from '@/components/ui';
import { useDb } from '@/db';
import { updateProfile, type Profile } from '@/db/profile';
import { addWeight, validateKg } from '@/db/weights';
import {
  ACTIVITY_LEVELS,
  computeTargets,
  formatKcal,
  type ActivityLevel,
  type Sex,
} from '@/domain/nutrition';
import { parseDecimal } from '@/domain/training';
import { formatWeight } from '@/domain/weight';
import { resetMeasuredTdee } from '@/features/coach-ai';
import { saveWeightToHealth } from '@/features/health';
import { loadTargets } from '@/features/targets';
import { haptic } from '@/lib/haptics';
import { closeModal } from '@/lib/navigation';
import { useLoad } from '@/lib/use-load';
import { fontFamily } from '@/theme/fonts';
import { areas, colors, radius, space, touch } from '@/theme/tokens';

const RATES = [
  { value: '0', label: 'Halten' },
  { value: '-0.25', label: '−0,25' },
  { value: '-0.5', label: '−0,5' },
  { value: '-0.75', label: '−0,75' },
  { value: '-1', label: '−1,0' },
] as const;

const DAYS = ['2', '3', '4', '5', '6'] as const;
const RESTS = [
  { value: '60', label: '1:00' },
  { value: '90', label: '1:30' },
  { value: '120', label: '2:00' },
  { value: '180', label: '3:00' },
] as const;

type Form = {
  name: string;
  sex: Sex | null;
  birthYear: string;
  height: string;
  goal: string;
  activity: ActivityLevel | null;
  trainingDays: string | null;
  rate: string;
  kcal: string;
  protein: string;
  carbs: string;
  fat: string;
  fiber: string;
  rest: string;
  weight: string;
};

const str = (n: number | null, digits = 0) => (n === null ? '' : digits ? formatWeight(n) : String(Math.round(n)));

function toForm(p: Profile): Form {
  return {
    name: p.name ?? '',
    sex: p.sex,
    birthYear: str(p.birthYear),
    height: str(p.heightCm),
    goal: p.goalWeightKg === null ? '' : formatWeight(p.goalWeightKg),
    activity: p.activity,
    trainingDays: p.trainingDays === null ? null : String(p.trainingDays),
    rate: p.weeklyRateKg === null ? '-0.5' : String(p.weeklyRateKg),
    kcal: str(p.kcalTarget),
    protein: str(p.proteinTargetG),
    carbs: str(p.carbsTargetG),
    fat: str(p.fatTargetG),
    fiber: str(p.fiberTargetG),
    rest: String(p.restSeconds ?? 120),
    weight: '',
  };
}

export type Bereich = 'du' | 'ziel' | 'ernaehrung' | 'training';
const TITLES: Record<Bereich, string> = {
  du: 'Über dich',
  ziel: 'Gewichtsziel',
  ernaehrung: 'Ernährung',
  training: 'Training',
};
const isBereich = (v: unknown): v is Bereich => typeof v === 'string' && v in TITLES;

const opt = (s: string) => (s.trim() === '' ? null : parseDecimal(s));
/** Gewicht nur, wenn es plausibel ist – ein Tippfehler wie „10090“ soll keine 140.000-kcal-Vorschau ergeben. */
const plausibleKg = (s: string) => {
  const kg = opt(s);
  return kg !== null && kg >= 20 && kg <= 400 ? kg : null;
};

/** „2026-12-05“ → „, übernommen am 05.12.“ */
const measuredAt = (day: string | null) => (day ? `, übernommen am ${day.slice(8, 10)}.${day.slice(5, 7)}.` : '');

/** Was bei einer eingetragenen, aber unpassenden Angabe fehlt. */
const RANGE_HINT: Record<string, string> = {
  Gewicht: 'Gewicht zwischen 20 und 400 kg',
  Geburtsjahr: 'Geburtsjahr zwischen 1920 und 2015',
  Größe: 'Größe zwischen 100 und 250 cm',
};

/**
 * Profil-Bereiche: `?bereich=du|ziel|ernaehrung|training` zeigt genau einen Bereich.
 * Ohne Parameter: alles auf einer Seite (Einrichtung, z. B. „Ziele berechnen“).
 */
export default function ProfileScreen() {
  const db = useDb();
  const params = useLocalSearchParams<{ bereich?: string; start?: string }>();
  const only = isBereich(params.bereich) ? params.bereich : null;
  // Erster Start: Begrüßung und Hinweis auf eine vorhandene Sicherung.
  const welcome = params.start === '1' && only === null;
  const show = (b: Bereich) => only === null || only === b;
  const { data, reload } = useLoad(() => loadTargets(db));
  const [form, setForm] = useState<Form | null>(null);
  const [error, setError] = useState<string | null>(null);

  if (!data) return <View style={styles.root} />;
  const f = form ?? toForm(data.profile);
  const set = (patch: Partial<Form>) => {
    setError(null);
    setForm({ ...f, ...patch });
  };

  const preview = computeTargets({
    sex: f.sex,
    birthYear: opt(f.birthYear),
    heightCm: opt(f.height),
    weightKg: data.weightKg ?? plausibleKg(f.weight),
    goalWeightKg: opt(f.goal),
    activity: f.activity,
    tdeeOverride: data.profile.measuredTdee,
    // Tempo nur aus dem Formular, wenn es hier auch einstellbar ist – sonst gilt der gespeicherte Wert.
    weeklyRateKg: show('ziel') ? Number(f.rate) : data.profile.weeklyRateKg,
    kcalOverride: opt(f.kcal),
    proteinOverride: opt(f.protein),
    carbsOverride: opt(f.carbs),
    fatOverride: opt(f.fat),
    fiberOverride: opt(f.fiber),
    year: new Date().getFullYear(),
  });

  // Eingetragen, aber außerhalb des sinnvollen Bereichs – dann sagt der Hinweis, was passt.
  const filled = (m: string) =>
    (m === 'Gewicht' && opt(f.weight) !== null) || (m === 'Geburtsjahr' && opt(f.birthYear) !== null) || (m === 'Größe' && opt(f.height) !== null);

  const save = async () => {
    try {
      const numbers = {
        Geburtsjahr: f.birthYear,
        Größe: f.height,
        Gewicht: f.weight,
        Zielgewicht: f.goal,
        Kalorien: f.kcal,
        Protein: f.protein,
        Kohlenhydrate: f.carbs,
        Fett: f.fat,
        Ballaststoffe: f.fiber,
      };
      for (const [k, v] of Object.entries(numbers)) {
        if (v.trim() !== '' && opt(v) === null) throw new Error(`Ungültige Zahl bei „${k}“.`);
      }
      if (welcome) {
        const missing = [
          f.sex ? null : 'Geschlecht',
          opt(f.birthYear) ? null : 'Geburtsjahr',
          opt(f.height) ? null : 'Größe',
          data.weightKg || opt(f.weight) ? null : 'Gewicht',
        ].filter((m): m is string => m !== null);
        if (missing.length) throw new Error(`Für den Start fehlt noch: ${missing.join(', ')}.`);
      }
      // Erst prüfen, dann speichern – sonst wäre das Profil gespeichert und nur das Gewicht abgelehnt.
      const firstKg = show('du') && !data.weightKg ? opt(f.weight) : null;
      if (firstKg !== null) validateKg(firstKg);
      const patch: Partial<Profile> = {};
      if (show('du')) {
        Object.assign(patch, {
          name: f.name,
          sex: f.sex,
          birthYear: opt(f.birthYear),
          heightCm: opt(f.height),
          activity: f.activity,
        });
      }
      if (show('ziel')) Object.assign(patch, { goalWeightKg: opt(f.goal), weeklyRateKg: Number(f.rate) });
      if (show('ernaehrung')) {
        Object.assign(patch, {
          kcalTarget: opt(f.kcal),
          proteinTargetG: opt(f.protein),
          carbsTargetG: opt(f.carbs),
          fatTargetG: opt(f.fat),
          fiberTargetG: opt(f.fiber),
        });
      }
      if (show('training')) {
        Object.assign(patch, {
          trainingDays: f.trainingDays === null ? null : Number(f.trainingDays),
          restSeconds: Number(f.rest),
        });
      }
      await updateProfile(db, patch);
      // Erstes Gewicht direkt hier – sonst wäre der Weg über „Wiegen“ nötig.
      if (firstKg !== null) void saveWeightToHealth(db, await addWeight(db, firstKg));
      haptic.success();
      closeModal();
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
      {/* Willkommen lässt sich nicht wegwischen – erst speichern oder eine Sicherung zurückspielen. */}
      <Stack.Screen options={{ gestureEnabled: !welcome }} />
      <ModalHeader title={only ? TITLES[only] : welcome ? 'Willkommen' : 'Einrichtung'} closable={!welcome} />

      {welcome ? (
        <View style={styles.welcome}>
          <Text variant="callout" tone="muted">
            Trag kurz ein paar Daten ein – daraus berechnet BODY OS deine Kalorien- und Proteinziele, und der Coach weiß,
            mit wem er spricht. Für den Start reichen Geschlecht, Geburtsjahr, Größe und Gewicht; alles lässt sich später
            ändern.
          </Text>
          <Pressable
            accessibilityRole="button"
            hitSlop={8}
            onPress={() => {
              haptic.select();
              router.replace('/daten');
            }}>
            <Text variant="callout" style={{ color: areas.food.color }}>
              Du hast schon eine Sicherung? Wiederherstellen
            </Text>
          </Pressable>
        </View>
      ) : null}

      {show('du') ? (
        <Section title={only ? null : 'Über dich'}>
          <TextField
            label="Wie soll der Coach dich nennen?"
            value={f.name}
            onChange={(name) => set({ name })}
            placeholder="Vorname"
          />
          <Segmented
            options={[
              { value: 'male', label: 'Mann' },
              { value: 'female', label: 'Frau' },
            ]}
            value={f.sex ?? ('' as Sex)}
            onChange={(sex) => set({ sex })}
            accessibilityLabel="Geschlecht"
          />
          <View style={styles.row2}>
            <NumberField
              label="Geburtsjahr"
              value={f.birthYear}
              onChange={(birthYear) => set({ birthYear })}
              placeholder="1995"
            />
            <NumberField label="Größe" unit="cm" value={f.height} onChange={(height) => set({ height })} placeholder="185" />
          </View>
          {data.weightKg ? (
            <Text variant="caption" tone="muted">
              Gewicht: {formatWeight(data.weightKg)} kg (aktueller Trend, kommt automatisch)
            </Text>
          ) : (
            <View style={styles.row2}>
              <NumberField label="Gewicht heute" unit="kg" value={f.weight} onChange={(weight) => set({ weight })} placeholder="z. B. 85" />
              <View style={{ flex: 1 }} />
            </View>
          )}
          <Text variant="overline" tone="muted" style={{ marginTop: space.sm }}>
            Dein Alltag (ohne Training)
          </Text>
          {ACTIVITY_LEVELS.map((a) => {
            const selected = f.activity === a.value;
            return (
              <Pressable
                key={a.value}
                accessibilityRole="radio"
                accessibilityState={{ selected }}
                onPress={() => {
                  haptic.select();
                  set({ activity: a.value });
                }}
                style={[styles.choice, selected && styles.choiceSelected]}>
                <View style={{ flex: 1 }}>
                  <Text variant="headline">{a.label}</Text>
                  <Text variant="caption" tone="muted">
                    {a.hint}
                  </Text>
                </View>
                <View style={[styles.radio, selected && styles.radioOn]} />
              </Pressable>
            );
          })}
        </Section>
      ) : null}

      {show('ziel') ? (
        <Section title={only ? null : 'Gewichtsziel'}>
          <NumberField label="Zielgewicht" unit="kg" value={f.goal} onChange={(goal) => set({ goal })} placeholder="z. B. 95" />
          <Text variant="overline" tone="muted" style={{ marginTop: space.sm }}>
            Tempo in kg pro Woche
          </Text>
          <Segmented options={RATES} value={f.rate} onChange={(rate) => set({ rate })} color={areas.progress.color} />
          <Text variant="caption" tone="muted">
            −0,5 kg/Woche ist für die meisten der beste Mix aus Tempo und Durchhalten.
          </Text>
          {only === 'ziel' && preview.ok ? (
            <Text variant="callout" tone="muted">
              Daraus ergibt sich:{' '}
              <Text variant="callout" style={{ color: areas.food.color, fontWeight: '600' }}>
                {formatKcal(preview.targets.kcal)} kcal · {preview.targets.proteinG} g Protein
              </Text>{' '}
              pro Tag.
            </Text>
          ) : null}
        </Section>
      ) : null}

      {show('ernaehrung') ? (
        <Section title={only ? null : 'Ernährung'}>
          {preview.ok ? (
            <>
              <GoalEditor
                targets={preview.targets}
                values={{ kcal: f.kcal, protein: f.protein, carbs: f.carbs, fat: f.fat, fiber: f.fiber }}
                onChange={(patch: Partial<GoalValues>) => set(patch)}
              />
              <Text variant="caption" tone="muted" style={{ marginTop: space.sm }}>
                Bedarf ca. {formatKcal(preview.targets.tdee)} kcal{' '}
                {preview.targets.measuredTdee
                  ? `(gemessen aus deinem Essen und Gewicht${measuredAt(data.profile.measuredTdeeAt)})`
                  : `(Grundumsatz ${formatKcal(preview.targets.bmr)} × Alltag)`}
                {preview.targets.adjustment !== 0
                  ? `, ${preview.targets.adjustment > 0 ? '+' : '−'}${formatKcal(Math.abs(preview.targets.adjustment))} kcal fürs Tempo`
                  : ''}
                {preview.targets.capped
                  ? preview.targets.adjustment === 0
                    ? ' – ohne Abzug, weil dein Bedarf schon am Mindestwert liegt'
                    : ' – begrenzt, damit du Muskeln und Energie behältst'
                  : ''}
                . Ohne eigene Werte passt
                sich alles automatisch an, wenn sich dein Gewicht ändert.
              </Text>
              {preview.targets.measuredTdee ? (
                <Pressable
                  accessibilityRole="button"
                  hitSlop={8}
                  onPress={async () => {
                    haptic.select();
                    await resetMeasuredTdee(db);
                    reload();
                  }}>
                  <Text variant="caption" style={{ color: areas.food.color }}>
                    Wieder mit Formel rechnen
                  </Text>
                </Pressable>
              ) : null}
            </>
          ) : (
            <>
              <Text variant="callout" tone="muted">
                Für Vorschläge fehlt noch:{' '}
                {preview.missing.map((m) => (m in RANGE_HINT && filled(m) ? RANGE_HINT[m] : m)).join(', ')}. Du
                kannst Kalorien und Protein trotzdem selbst festlegen.
              </Text>
              <View style={styles.row2}>
                <NumberField label="Kalorien" value={f.kcal} onChange={(kcal) => set({ kcal })} placeholder="z. B. 2200" />
                <NumberField
                  label="Protein"
                  unit="g"
                  value={f.protein}
                  onChange={(protein) => set({ protein })}
                  placeholder="z. B. 180"
                />
              </View>
            </>
          )}
        </Section>
      ) : null}

      {show('training') ? (
        <Section title={only ? null : 'Training'}>
          <Text variant="overline" tone="muted">
            Trainingstage pro Woche
          </Text>
          <Segmented
            options={DAYS.map((d) => ({ value: d, label: d }))}
            value={f.trainingDays ?? ''}
            onChange={(trainingDays) => set({ trainingDays })}
            color={areas.training.color}
          />
          <Text variant="caption" tone="muted">
            Dein Wochenziel für den Trainingsring. Wählst du im Training-Tab einen Plan, passt es sich an.
          </Text>
          <Text variant="overline" tone="muted" style={{ marginTop: space.sm }}>
            Standard-Pause zwischen Sätzen
          </Text>
          <Segmented
            options={RESTS.map((r) => ({ value: r.value, label: r.label }))}
            value={f.rest}
            onChange={(rest) => set({ rest })}
            color={areas.training.color}
          />
        </Section>
      ) : null}

      {error ? (
        <Text variant="callout" tone="danger">
          {error}
        </Text>
      ) : null}
      <Button title="Speichern" onPress={save} />
    </ScrollView>
  );
}

function Section({ title, children }: { title: string | null; children: ReactNode }) {
  return (
    <View style={styles.section}>
      {title ? (
        <Text variant="overline" tone="muted">
          {title}
        </Text>
      ) : null}
      {children}
    </View>
  );
}

function TextField(props: { label: string; value: string; onChange: (v: string) => void; placeholder: string }) {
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
          autoCapitalize="words"
          autoCorrect={false}
          maxLength={30}
          accessibilityLabel={props.label}
          style={styles.input}
        />
      </View>
    </View>
  );
}

function NumberField(props: { label: string; unit?: string; value: string; onChange: (v: string) => void; placeholder: string }) {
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
          keyboardType="decimal-pad"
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
  content: { padding: space.lg, paddingBottom: 64, gap: space.xl },
  section: { gap: space.sm },
  welcome: { gap: space.sm, marginTop: -space.md },
  row2: { flexDirection: 'row', gap: space.sm },
  field: { flex: 1, gap: 4 },
  inputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.xs,
    backgroundColor: colors.surface2,
    borderRadius: radius.field,
    paddingHorizontal: space.md,
  },
  input: { flex: 1, minWidth: 0, height: touch.min + 4, color: colors.text, fontSize: 18, fontFamily: fontFamily('body', '600'), fontWeight: 'normal' },
  choice: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    padding: space.md,
    borderRadius: radius.field,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: 'transparent',
  },
  choiceSelected: { borderColor: colors.accent },
  radio: { width: 20, height: 20, borderRadius: 10, borderWidth: 2, borderColor: colors.border },
  radioOn: { borderColor: colors.accent, backgroundColor: colors.accent },
});
