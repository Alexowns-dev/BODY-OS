import { useState, type ReactNode } from 'react';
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

type Props = {
  targets: Targets;
  values: GoalValues;
  onChange: (patch: Partial<GoalValues>) => void;
  /** Während ein Regler gezogen wird (Scrollen anhalten). */
  onDragChange?: (dragging: boolean) => void;
};

const r5 = (n: number) => Math.round(n / 5) * 5;
const r50 = (n: number) => Math.round(n / 50) * 50;

/**
 * Kalorien + Makros selbst festlegen. Aufbau in drei Gruppen:
 * 1. Kalorien – das Ziel. 2. Makros – wie sich das Ziel verteilt, darunter die Summe als Leiste
 * mit Haken (passt) oder Hinweis (passt nicht, mit Vorschlag zum Angleichen). 3. Ballaststoffe.
 * Eigene Werte haben Vorrang; die App ändert nichts heimlich.
 */
export function GoalEditor({ targets: t, values, onChange, onDragChange }: Props) {
  const s = t.suggested;
  // Bezugsgewicht steckt im Protein-Vorschlag (2 g pro kg).
  const ref = s.proteinG / 2;
  // KH-/Fett-/Ballaststoff-Vorschläge passen sich an die gewählten Kalorien und das Protein an.
  const fit = suggestMacros(t.kcal, ref, t.proteinG);
  const fiberMark = suggestFiber(t.kcal);
  const manual = (Object.keys(values) as GoalField[]).some((k) => values[k].trim() !== '');
  const row = { onChange, onDragChange };

  return (
    <View style={styles.root}>
      <Group title="Kalorien">
        <GoalRow
          {...row}
          field="kcal"
          label="Tagesziel"
          unit="kcal"
          value={t.kcal}
          text={values.kcal}
          mark={s.kcal}
          min={Math.max(1200, r50(s.kcal * 0.7))}
          max={r50(s.kcal * 1.35)}
          step={50}
          hint={t.manualKcal ? `Vorschlag ${formatKcal(s.kcal)} kcal` : 'Aus Bedarf und Tempo'}
          manual={t.manualKcal}
        />
      </Group>

      <Group title="Makros">
        <GoalRow
          {...row}
          field="protein"
          label="Protein"
          dot={RING_COLOR.protein}
          share={kcalShare(t.proteinG, 4, t.kcal)}
          unit="g"
          value={t.proteinG}
          text={values.protein}
          mark={s.proteinG}
          min={r5(ref * 0.8)}
          max={r5(ref * 3)}
          step={5}
          hint={t.manualProtein ? `Vorschlag ${s.proteinG} g` : '2 g pro kg'}
          manual={t.manualProtein}
        />
        <Divider />
        <GoalRow
          {...row}
          field="carbs"
          label="Kohlenhydrate"
          dot={RING_COLOR.carbs}
          share={kcalShare(t.carbsG, 4, t.kcal)}
          unit="g"
          value={t.carbsG}
          text={values.carbs}
          mark={fit.carbsG}
          min={0}
          max={r5(Math.max((t.kcal * 0.65) / 4, fit.carbsG * 1.5))}
          step={5}
          hint={t.manualCarbs ? `Vorschlag ${fit.carbsG} g` : 'Füllt den Rest auf'}
          manual={t.manualCarbs}
        />
        <Divider />
        <GoalRow
          {...row}
          field="fat"
          label="Fett"
          dot={RING_COLOR.fat}
          share={kcalShare(t.fatG, 9, t.kcal)}
          unit="g"
          value={t.fatG}
          text={values.fat}
          mark={fit.fatG}
          min={r5(ref * 0.4)}
          max={r5(Math.max((t.kcal * 0.45) / 9, fit.fatG * 1.5))}
          step={5}
          hint={t.manualFat ? `Vorschlag ${fit.fatG} g` : 'Etwa ein Viertel'}
          manual={t.manualFat}
        />
        <Divider />
        <Balance t={t} onChange={onChange} />
      </Group>

      <Group title="Zusätzlich">
        <GoalRow
          {...row}
          field="fiber"
          label="Ballaststoffe"
          dot={RING_COLOR.fiber}
          unit="g"
          value={t.fiberG}
          text={values.fiber}
          mark={fiberMark}
          min={10}
          max={60}
          step={1}
          hint={t.manualFiber ? `Vorschlag ${fiberMark} g` : 'Ca. 14 g je 1.000 kcal'}
          manual={t.manualFiber}
        />
      </Group>

      {manual ? (
        <Pressable
          accessibilityRole="button"
          hitSlop={8}
          style={styles.resetAll}
          onPress={() => {
            haptic.select();
            onChange({ kcal: '', protein: '', carbs: '', fat: '', fiber: '' });
          }}>
          <Icon name="restore" size={13} color={colors.textMuted} />
          <Text variant="callout" tone="muted">
            Alle Werte auf Vorschlag
          </Text>
        </Pressable>
      ) : null}
    </View>
  );
}

/**
 * Summe der Makros gegen das Kalorienziel: Die Leiste ist das Ziel, die Abschnitte zeigen,
 * womit es gefüllt ist. Darunter Haken (passt) oder Hinweis mit Angleichen-Vorschlag.
 */
function Balance({ t, onChange }: { t: Targets; onChange: Props['onChange'] }) {
  const p = t.proteinG * 4;
  const c = t.carbsG * 4;
  const f = t.fatG * 9;
  const total = p + c + f;
  const off = Math.abs(t.macroDiff) >= 50;
  const scale = Math.max(t.kcal, total);
  const carbsFix = r5((t.kcal - p - f) / 4);

  return (
    <View style={styles.balance}>
      <View style={styles.balanceHead}>
        <Text variant="callout">Summe</Text>
        <Text variant="callout" tone={off ? 'warn' : 'muted'} style={styles.num}>
          {formatKcal(total)} / {formatKcal(t.kcal)} kcal
        </Text>
      </View>
      <View style={styles.bar} accessible accessibilityLabel={`Makros ergeben ${formatKcal(total)} von ${formatKcal(t.kcal)} kcal`}>
        <View style={{ flex: p / scale, backgroundColor: RING_COLOR.protein }} />
        <View style={{ flex: c / scale, backgroundColor: RING_COLOR.carbs }} />
        <View style={{ flex: f / scale, backgroundColor: RING_COLOR.fat }} />
        {scale > total ? <View style={{ flex: (scale - total) / scale }} /> : null}
      </View>
      {off ? (
        <>
          <View style={styles.status}>
            <Icon name="alert" size={13} color={colors.warn} />
            <Text variant="caption" tone="warn" style={{ flex: 1 }}>
              {formatKcal(Math.abs(t.macroDiff))} kcal {t.macroDiff > 0 ? 'über' : 'unter'} deinem Ziel
            </Text>
          </View>
          <View style={styles.fixes}>
            {carbsFix >= 0 && carbsFix !== t.carbsG ? (
              <Fix label={`KH auf ${carbsFix} g`} onPress={() => onChange({ carbs: String(carbsFix) })} />
            ) : null}
            <Fix label={`Ziel auf ${formatKcal(r50(total))} kcal`} onPress={() => onChange({ kcal: String(r50(total)) })} />
          </View>
        </>
      ) : (
        <View style={styles.status}>
          <Icon name="check" size={13} color={colors.accent} />
          <Text variant="caption" tone="muted">
            Passt zu deinem Kalorienziel
          </Text>
        </View>
      )}
    </View>
  );
}

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <View style={styles.group}>
      <Text variant="overline" tone="muted" style={styles.groupTitle}>
        {title}
      </Text>
      <View style={styles.card}>{children}</View>
    </View>
  );
}

function Divider() {
  return <View style={styles.divider} />;
}

function GoalRow(props: {
  field: GoalField;
  label: string;
  dot?: string;
  share?: number;
  unit: 'kcal' | 'g';
  value: number;
  text: string;
  mark: number;
  min: number;
  max: number;
  step: number;
  hint: string;
  manual: boolean;
  onChange: Props['onChange'];
  onDragChange?: Props['onDragChange'];
}) {
  const [focused, setFocused] = useState(false);
  const shown = props.manual || focused ? props.text : String(props.value);
  return (
    <View style={styles.row}>
      <View style={styles.rowHead}>
        <View style={{ flex: 1, gap: 1 }}>
          <View style={styles.labelRow}>
            {props.dot ? <View style={[styles.dot, { backgroundColor: props.dot }]} /> : null}
            <Text variant="headline">{props.label}</Text>
            {props.share !== undefined ? (
              <Text variant="caption" tone="faint" style={styles.num}>
                {props.share} %
              </Text>
            ) : null}
          </View>
          <View style={styles.hintRow}>
            <Text variant="caption" tone="muted" numberOfLines={1} style={{ flexShrink: 1 }}>
              {props.hint}
            </Text>
            {props.manual ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`${props.label} auf Vorschlag zurücksetzen`}
                hitSlop={10}
                onPress={() => {
                  haptic.select();
                  props.onChange({ [props.field]: '' });
                }}>
                <Icon name="restore" size={12} color={colors.textMuted} />
              </Pressable>
            ) : null}
          </View>
        </View>
        <View style={[styles.inputBox, props.manual && styles.inputManual]}>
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
            accessibilityLabel={`${props.label} in ${props.unit}`}
            style={styles.input}
          />
          <Text variant="caption" tone="faint">
            {props.unit}
          </Text>
        </View>
      </View>
      <Slider
        value={props.value}
        min={props.min}
        max={props.max}
        step={props.step}
        mark={props.mark}
        accessibilityLabel={props.label}
        format={(v) => `${v} ${props.unit}`}
        onChange={(v) => props.onChange({ [props.field]: String(v) })}
        onDragChange={props.onDragChange}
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
  root: { gap: space.xl },
  group: { gap: space.sm },
  groupTitle: { marginLeft: space.xs },
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.card,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    paddingHorizontal: space.lg,
    paddingVertical: space.md,
  },
  divider: { height: StyleSheet.hairlineWidth, backgroundColor: colors.border, marginVertical: space.sm },
  row: { gap: 2 },
  rowHead: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  labelRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  dot: { width: 6, height: 6, borderRadius: 3 },
  hintRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  num: { fontVariant: ['tabular-nums'] },
  inputBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: colors.surface2,
    borderRadius: radius.field,
    borderWidth: 1,
    borderColor: 'transparent',
    paddingHorizontal: space.sm,
    height: 38,
  },
  inputManual: { borderColor: 'rgba(255, 255, 255, 0.16)' },
  input: {
    width: 52,
    textAlign: 'right',
    color: colors.text,
    fontSize: 17,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
  balance: { gap: space.sm, paddingVertical: space.xs },
  balanceHead: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between' },
  bar: {
    flexDirection: 'row',
    height: 6,
    borderRadius: radius.pill,
    overflow: 'hidden',
    gap: 2,
    backgroundColor: colors.track,
    opacity: 0.85,
  },
  status: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  fixes: { flexDirection: 'row', gap: space.sm, flexWrap: 'wrap' },
  fix: {
    paddingHorizontal: space.md,
    paddingVertical: 6,
    borderRadius: radius.pill,
    backgroundColor: colors.surface2,
  },
  resetAll: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingVertical: space.xs },
});
