import { useState, type ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';

import { Button, ModalHeader, Segmented, Text } from '@/components/ui';
import { useDb } from '@/db';
import { updateProfile, type Profile } from '@/db/profile';
import { ACTIVITY_LEVELS, computeTargets, formatKcal, type ActivityLevel, type Sex } from '@/domain/nutrition';
import { parseDecimal } from '@/domain/training';
import { formatWeight } from '@/domain/weight';
import { loadTargets } from '@/features/targets';
import { haptic } from '@/lib/haptics';
import { closeModal } from '@/lib/navigation';
import { useLoad } from '@/lib/use-load';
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
  sex: Sex | null;
  birthYear: string;
  height: string;
  goal: string;
  activity: ActivityLevel | null;
  trainingDays: string | null;
  rate: string;
  kcal: string;
  protein: string;
  rest: string;
};

const str = (n: number | null, digits = 0) =>
  n === null ? '' : digits ? formatWeight(n) : String(Math.round(n));

function toForm(p: Profile): Form {
  return {
    sex: p.sex,
    birthYear: str(p.birthYear),
    height: str(p.heightCm),
    goal: p.goalWeightKg === null ? '' : formatWeight(p.goalWeightKg),
    activity: p.activity,
    trainingDays: p.trainingDays === null ? null : String(p.trainingDays),
    rate: p.weeklyRateKg === null ? '-0.5' : String(p.weeklyRateKg),
    kcal: str(p.kcalTarget),
    protein: str(p.proteinTargetG),
    rest: String(p.restSeconds ?? 120),
  };
}

const opt = (s: string) => (s.trim() === '' ? null : parseDecimal(s));

/** Körper, Ziel, Ernährung, Training – alles, woraus die App deine Ziele berechnet. */
export default function ProfileScreen() {
  const db = useDb();
  const { data } = useLoad(() => loadTargets(db));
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
    weightKg: data.weightKg,
    goalWeightKg: opt(f.goal),
    activity: f.activity,
    weeklyRateKg: Number(f.rate),
    kcalOverride: opt(f.kcal),
    proteinOverride: opt(f.protein),
    year: new Date().getFullYear(),
  });

  const save = async () => {
    try {
      const numbers = { birthYear: f.birthYear, height: f.height, goal: f.goal, kcal: f.kcal, protein: f.protein };
      for (const [k, v] of Object.entries(numbers)) {
        if (v.trim() !== '' && opt(v) === null) throw new Error(`Ungültige Zahl bei „${k}“.`);
      }
      await updateProfile(db, {
        sex: f.sex,
        birthYear: opt(f.birthYear),
        heightCm: opt(f.height),
        goalWeightKg: opt(f.goal),
        activity: f.activity,
        trainingDays: f.trainingDays === null ? null : Number(f.trainingDays),
        weeklyRateKg: Number(f.rate),
        kcalTarget: opt(f.kcal),
        proteinTargetG: opt(f.protein),
        restSeconds: Number(f.rest),
      });
      haptic.success();
      closeModal();
    } catch (e) {
      haptic.impact();
      setError(e instanceof Error ? e.message : String(e));
    }
  };

  return (
    <ScrollView
      style={styles.root}
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled"
      automaticallyAdjustKeyboardInsets>
      <ModalHeader title="Körper & Ziele" />

      <Section title="Körper">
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
          <NumberField label="Geburtsjahr" value={f.birthYear} onChange={(birthYear) => set({ birthYear })} placeholder="1995" />
          <NumberField label="Größe" unit="cm" value={f.height} onChange={(height) => set({ height })} placeholder="185" />
        </View>
        <Text variant="caption" tone="muted">
          {data.weightKg ? `Gewicht: ${formatWeight(data.weightKg)} kg (aktueller Trend)` : 'Gewicht: trag es im Fortschritt-Tab ein.'}
        </Text>
      </Section>

      <Section title="Alltag & Training">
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
        <Text variant="overline" tone="muted" style={{ marginTop: space.sm }}>
          Trainingstage pro Woche
        </Text>
        <Segmented
          options={DAYS.map((d) => ({ value: d, label: d }))}
          value={f.trainingDays ?? ''}
          onChange={(trainingDays) => set({ trainingDays })}
          color={areas.training.color}
        />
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

      <Section title="Ziel">
        <NumberField label="Zielgewicht" unit="kg" value={f.goal} onChange={(goal) => set({ goal })} placeholder="z. B. 95" />
        <Text variant="overline" tone="muted" style={{ marginTop: space.sm }}>
          Tempo in kg pro Woche
        </Text>
        <Segmented options={RATES} value={f.rate} onChange={(rate) => set({ rate })} color={areas.progress.color} />
        <Text variant="caption" tone="muted">
          −0,5 kg/Woche ist für die meisten der beste Mix aus Tempo und Durchhalten.
        </Text>
      </Section>

      <Section title="Ernährungsziele">
        {preview.ok ? (
          <View style={styles.targets}>
            <Target label="Kalorien" value={`${formatKcal(preview.targets.kcal)} kcal`} color={areas.food.color} />
            <Target label="Protein" value={`${preview.targets.proteinG} g`} color={areas.food.color} />
            <Target label="KH / Fett" value={`${preview.targets.carbsG} / ${preview.targets.fatG} g`} />
          </View>
        ) : (
          <Text variant="callout" tone="muted">
            Für deine Ziele fehlt noch: {preview.missing.join(', ')}.
          </Text>
        )}
        {preview.ok ? (
          <Text variant="caption" tone="muted">
            Bedarf ca. {formatKcal(preview.targets.tdee)} kcal (Grundumsatz {formatKcal(preview.targets.bmr)} × Aktivität)
            {preview.targets.adjustment !== 0 ? `, ${preview.targets.adjustment > 0 ? '+' : '−'}${formatKcal(Math.abs(preview.targets.adjustment))} kcal fürs Tempo` : ''}
            {preview.targets.capped ? ' – begrenzt, damit du Muskeln und Energie behältst' : ''}. Protein: 2 g pro kg Zielgewicht.
          </Text>
        ) : null}
        <View style={styles.row2}>
          <NumberField label="Eigene kcal" value={f.kcal} onChange={(kcal) => set({ kcal })} placeholder="automatisch" />
          <NumberField label="Eigenes Protein" unit="g" value={f.protein} onChange={(protein) => set({ protein })} placeholder="automatisch" />
        </View>
      </Section>

      {error ? (
        <Text variant="callout" tone="danger">
          {error}
        </Text>
      ) : null}
      <Button title="Speichern" onPress={save} />
    </ScrollView>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <View style={styles.section}>
      <Text variant="overline" tone="muted">
        {title}
      </Text>
      {children}
    </View>
  );
}

function Target({ label, value, color }: { label: string; value: string; color?: string }) {
  return (
    <View style={styles.target}>
      <Text variant="headline" style={color ? { color } : undefined} numberOfLines={1} adjustsFontSizeToFit>
        {value}
      </Text>
      <Text variant="caption" tone="muted">
        {label}
      </Text>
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
  input: { flex: 1, minWidth: 0, height: touch.min + 4, color: colors.text, fontSize: 18, fontWeight: '600' },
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
  targets: { flexDirection: 'row', gap: space.sm },
  target: { flex: 1, backgroundColor: colors.surface, borderRadius: radius.field, padding: space.md, gap: 2 },
});
