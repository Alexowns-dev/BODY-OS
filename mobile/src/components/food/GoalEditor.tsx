import { useState } from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';

import { Icon, Text } from '@/components/ui';
import { Slider } from '@/components/ui/Slider';
import { formatKcal, kcalShare, suggestFiber, suggestMacros, type Targets } from '@/domain/nutrition';
import { RING_COLOR } from '@/features/ring-settings';
import { haptic } from '@/lib/haptics';
import { colors, radius, space } from '@/theme/tokens';

export type GoalField = 'kcal' | 'protein' | 'carbs' | 'fat' | 'fiber';
/** Leerer Text = automatisch (Vorschlag gilt). */
export type GoalValues = Record<GoalField, string>;

type Props = { targets: Targets; values: GoalValues; onChange: (patch: Partial<GoalValues>) => void };

const r5 = (n: number) => Math.round(n / 5) * 5;
const r50 = (n: number) => Math.round(n / 50) * 50;

/**
 * Kalorien + Makros selbst festlegen: Regler mit Markierung beim Vorschlag, Zahl direkt eintippbar.
 * Eigene Werte haben Vorrang. Passt die Summe nicht zum Kalorienziel, sagt die App das –
 * und ändert nichts heimlich.
 */
export function GoalEditor({ targets: t, values, onChange }: Props) {
  const s = t.suggested;
  // Bezugsgewicht steckt im Protein-Vorschlag (2 g pro kg).
  const ref = s.proteinG / 2;
  // Vorschläge für KH/Fett/Ballaststoffe passen sich an die gewählten Kalorien und das Protein an.
  const fit = suggestMacros(t.kcal, ref, t.proteinG);
  const fiberMark = suggestFiber(t.kcal);
  const manual = (Object.keys(values) as GoalField[]).some((k) => values[k].trim() !== '');

  const macroKcal = t.proteinG * 4 + t.carbsG * 4 + t.fatG * 9;
  const off = Math.abs(t.macroDiff) >= 50;
  const carbsFix = r5((t.kcal - t.proteinG * 4 - t.fatG * 9) / 4);

  return (
    <View style={styles.root}>
      <View style={styles.head}>
        <Text variant="overline" tone="muted" style={{ flex: 1 }}>
          Tagesziele
        </Text>
        {manual ? (
          <Pressable
            accessibilityRole="button"
            hitSlop={8}
            onPress={() => {
              haptic.select();
              onChange({ kcal: '', protein: '', carbs: '', fat: '', fiber: '' });
            }}>
            <Text variant="caption" tone="accent">
              Alles auf Vorschlag
            </Text>
          </Pressable>
        ) : null}
      </View>

      <GoalRow
        field="kcal"
        label="Kalorien"
        unit="kcal"
        value={t.kcal}
        text={values.kcal}
        mark={s.kcal}
        min={Math.max(1200, r50(s.kcal * 0.7))}
        max={r50(s.kcal * 1.35)}
        step={50}
        color={RING_COLOR.kcal}
        hint={t.manualKcal ? `Vorschlag ${formatKcal(s.kcal)} kcal` : 'Aus Bedarf und Tempo berechnet'}
        manual={t.manualKcal}
        onChange={onChange}
      />
      <GoalRow
        field="protein"
        label="Protein"
        unit="g"
        value={t.proteinG}
        text={values.protein}
        mark={s.proteinG}
        min={r5(ref * 0.8)}
        max={r5(ref * 3)}
        step={5}
        color={RING_COLOR.protein}
        hint={share(t.proteinG, 4, t.kcal, t.manualProtein ? `Vorschlag ${s.proteinG} g` : '2 g pro kg')}
        manual={t.manualProtein}
        onChange={onChange}
      />
      <GoalRow
        field="carbs"
        label="Kohlenhydrate"
        unit="g"
        value={t.carbsG}
        text={values.carbs}
        mark={fit.carbsG}
        min={0}
        max={r5(Math.max((t.kcal * 0.65) / 4, fit.carbsG * 1.5))}
        step={5}
        color={RING_COLOR.carbs}
        hint={share(t.carbsG, 4, t.kcal, t.manualCarbs ? `Vorschlag ${fit.carbsG} g` : 'füllt den Rest auf')}
        manual={t.manualCarbs}
        onChange={onChange}
      />
      <GoalRow
        field="fat"
        label="Fett"
        unit="g"
        value={t.fatG}
        text={values.fat}
        mark={fit.fatG}
        min={r5(ref * 0.4)}
        max={r5(Math.max((t.kcal * 0.45) / 9, fit.fatG * 1.5))}
        step={5}
        color={RING_COLOR.fat}
        hint={share(t.fatG, 9, t.kcal, t.manualFat ? `Vorschlag ${fit.fatG} g` : 'Basis für Hormone')}
        manual={t.manualFat}
        onChange={onChange}
      />

      <View style={styles.balance}>
        <View style={styles.bar} accessible accessibilityLabel={`Makros ergeben ${formatKcal(macroKcal)} kcal`}>
          <View style={{ flex: t.proteinG * 4, backgroundColor: RING_COLOR.protein }} />
          <View style={{ flex: t.carbsG * 4, backgroundColor: RING_COLOR.carbs }} />
          <View style={{ flex: t.fatG * 9, backgroundColor: RING_COLOR.fat }} />
          <View style={{ flex: Math.max(0, -t.macroDiff), backgroundColor: colors.track }} />
        </View>
        {off ? (
          <>
            <Text variant="caption" tone="warn">
              Deine Makros ergeben {formatKcal(macroKcal)} kcal – {formatKcal(Math.abs(t.macroDiff))} kcal{' '}
              {t.macroDiff > 0 ? 'mehr als' : 'weniger als'} dein Kalorienziel.
            </Text>
            <View style={styles.fixes}>
              {carbsFix >= 0 ? (
                <Fix label={`KH auf ${carbsFix} g`} onPress={() => onChange({ carbs: String(carbsFix) })} />
              ) : null}
              <Fix label={`Ziel auf ${formatKcal(r50(macroKcal))} kcal`} onPress={() => onChange({ kcal: String(r50(macroKcal)) })} />
            </View>
          </>
        ) : (
          <View style={styles.ok}>
            <Icon name="check" size={12} color={colors.accent} />
            <Text variant="caption" tone="muted">
              Makros und Kalorienziel passen zusammen.
            </Text>
          </View>
        )}
      </View>

      <GoalRow
        field="fiber"
        label="Ballaststoffe"
        unit="g"
        value={t.fiberG}
        text={values.fiber}
        mark={fiberMark}
        min={10}
        max={60}
        step={1}
        color={RING_COLOR.fiber}
        hint={t.manualFiber ? `Vorschlag ${fiberMark} g` : 'Ca. 14 g je 1.000 kcal'}
        manual={t.manualFiber}
        onChange={onChange}
      />
    </View>
  );
}

/** „27 % · 2 g pro kg“ – Anteil an den Kalorien plus kurzer Zusatz. */
const share = (g: number, perG: 4 | 9, kcal: number, extra: string) => `${kcalShare(g, perG, kcal)} % der kcal · ${extra}`;

function GoalRow(props: {
  field: GoalField;
  label: string;
  unit: string;
  value: number;
  text: string;
  mark: number;
  min: number;
  max: number;
  step: number;
  color: string;
  hint: string;
  manual: boolean;
  onChange: (patch: Partial<GoalValues>) => void;
}) {
  const [focused, setFocused] = useState(false);
  const shown = props.manual || focused ? props.text : String(props.value);
  const unitText = props.unit === 'kcal' ? 'kcal' : 'g';
  return (
    <View style={styles.row}>
      <View style={styles.rowHead}>
        <View style={[styles.dot, { backgroundColor: props.color }]} />
        <View style={{ flex: 1 }}>
          <Text variant="headline">{props.label}</Text>
          <View style={styles.hintRow}>
            <Text variant="caption" tone="muted" style={{ flexShrink: 1 }}>
              {props.hint}
            </Text>
            {props.manual ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`${props.label} auf Vorschlag zurücksetzen`}
                hitSlop={8}
                onPress={() => {
                  haptic.select();
                  props.onChange({ [props.field]: '' });
                }}>
                <Icon name="restore" size={13} color={colors.textMuted} />
              </Pressable>
            ) : null}
          </View>
        </View>
        <View style={[styles.inputBox, props.manual && { borderColor: props.color }]}>
          <TextInput
            value={shown}
            placeholder={String(props.value)}
            placeholderTextColor={colors.textFaint}
            onFocus={() => setFocused(true)}
            onBlur={() => setFocused(false)}
            onChangeText={(text) => props.onChange({ [props.field]: text })}
            keyboardType="number-pad"
            selectTextOnFocus
            maxLength={5}
            accessibilityLabel={`${props.label} in ${unitText}`}
            style={styles.input}
          />
          <Text variant="caption" tone="muted">
            {unitText}
          </Text>
        </View>
      </View>
      <Slider
        value={props.value}
        min={props.min}
        max={props.max}
        step={props.step}
        mark={props.mark}
        color={props.color}
        accessibilityLabel={props.label}
        format={(v) => `${v} ${unitText}`}
        onChange={(v) => props.onChange({ [props.field]: String(v) })}
      />
    </View>
  );
}

function Fix({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      onPress={() => {
        haptic.select();
        onPress();
      }}
      style={({ pressed }) => [styles.fix, pressed && { opacity: 0.7 }]}>
      <Text variant="caption" style={{ color: colors.text }}>
        {label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  root: { gap: space.lg },
  head: { flexDirection: 'row', alignItems: 'center' },
  row: { gap: 2 },
  rowHead: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  dot: { width: 8, height: 8, borderRadius: 4 },
  hintRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  inputBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: colors.surface2,
    borderRadius: radius.field,
    borderWidth: 1,
    borderColor: 'transparent',
    paddingHorizontal: space.sm,
    height: 40,
  },
  input: {
    width: 56,
    textAlign: 'right',
    color: colors.text,
    fontSize: 17,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
  balance: { gap: space.sm, marginTop: -space.xs },
  bar: { flexDirection: 'row', height: 6, borderRadius: radius.pill, overflow: 'hidden', gap: 2 },
  ok: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  fixes: { flexDirection: 'row', gap: space.sm, flexWrap: 'wrap' },
  fix: {
    paddingHorizontal: space.md,
    paddingVertical: 6,
    borderRadius: radius.pill,
    backgroundColor: colors.surface2,
  },
});
