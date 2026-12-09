import { useState } from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';

import { Icon, Text } from '@/components/ui';
import type { Tracking } from '@/domain/exercise-catalog';
import { formatKg, formatKgInput, formatKmInput, parseDecimal, parseIntSafe, type Suggestion } from '@/domain/training';
import type { SetPatch, WorkoutSet } from '@/db/workouts';
import { haptic } from '@/lib/haptics';
import { fontFamily } from '@/theme/fonts';
import { colors, radius, space } from '@/theme/tokens';

type Props = {
  set: WorkoutSet;
  /** Laufende Nummer der Arbeitssätze (1, 2, 3 …). */
  number: number;
  tracking: Tracking;
  previous: WorkoutSet | undefined;
  suggestion: Suggestion | undefined;
  readOnly?: boolean;
  /** „Vorher“-Spalte nur, wenn es für die Übung überhaupt Vorwerte gibt. */
  showPrevious?: boolean;
  onChange: (patch: SetPatch) => void;
  onToggle: (values: SetPatch) => void;
  onOptions: () => void;
};

type Fields = { a: string; b: string };

/** Was in den beiden Feldern steht, je nach Erfassungsart. */
function fieldsFor(set: Pick<WorkoutSet, 'weightKg' | 'reps' | 'durationS' | 'distanceM'>, tracking: Tracking): Fields {
  switch (tracking) {
    case 'weight_reps':
      return { a: set.weightKg !== null ? formatKgInput(set.weightKg) : '', b: set.reps !== null ? String(set.reps) : '' };
    case 'reps':
      return { a: '', b: set.reps !== null ? String(set.reps) : '' };
    case 'time':
      return { a: '', b: set.durationS !== null ? String(set.durationS) : '' };
    case 'distance_time':
      return {
        a: set.distanceM !== null ? formatKmInput(set.distanceM / 1000) : '',
        b: set.durationS !== null ? formatKgInput(set.durationS / 60) : '',
      };
  }
}

function toPatch(f: Fields, tracking: Tracking): SetPatch {
  switch (tracking) {
    case 'weight_reps':
      return { weightKg: parseDecimal(f.a), reps: parseIntSafe(f.b) };
    case 'reps':
      return { reps: parseIntSafe(f.b) };
    case 'time':
      return { durationS: parseIntSafe(f.b) };
    case 'distance_time': {
      const km = parseDecimal(f.a);
      const min = parseDecimal(f.b);
      return { distanceM: km === null ? null : Math.round(km * 1000), durationS: min === null ? null : Math.round(min * 60) };
    }
  }
}

export const COLUMN_LABELS: Record<Tracking, [string | null, string]> = {
  weight_reps: ['kg', 'Wdh.'],
  reps: [null, 'Wdh.'],
  time: [null, 'Sek.'],
  distance_time: ['km', 'Min.'],
};

export function previousLabel(set: WorkoutSet | undefined, tracking: Tracking): string {
  if (!set) return '–';
  switch (tracking) {
    case 'weight_reps':
      return set.reps === null ? '–' : `${set.weightKg ? formatKg(set.weightKg) : '0'} × ${set.reps}`;
    case 'reps':
      return set.reps === null ? '–' : `${set.reps}×`;
    case 'time':
      return set.durationS === null ? '–' : `${set.durationS} s`;
    case 'distance_time':
      return set.distanceM === null ? '–' : `${formatKg(set.distanceM / 1000)} km`;
  }
}

export function SetRow({
  set,
  number,
  tracking,
  previous,
  suggestion,
  readOnly,
  showPrevious = true,
  onChange,
  onToggle,
  onOptions,
}: Props) {
  const [fields, setFields] = useState<Fields>(() => fieldsFor(set, tracking));
  const [invalid, setInvalid] = useState(false);
  const [labelA, labelB] = COLUMN_LABELS[tracking];

  const placeholder = fieldsFor(
    {
      weightKg: suggestion?.weightKg ?? previous?.weightKg ?? null,
      reps: suggestion?.reps ?? previous?.reps ?? null,
      durationS: previous?.durationS ?? null,
      distanceM: previous?.distanceM ?? null,
    },
    tracking,
  );

  const commit = (next: Fields) => {
    setInvalid(false);
    const patch = toPatch(next, tracking);
    const current = toPatch(fieldsFor(set, tracking), tracking);
    if (JSON.stringify(patch) !== JSON.stringify(current)) onChange(patch);
  };

  const toggle = () => {
    if (set.completed) {
      onToggle({});
      return;
    }
    // Leere Felder übernehmen den Vorschlag (grau angezeigt) – ein Tap genügt.
    const filled: Fields = { a: fields.a || placeholder.a, b: fields.b || placeholder.b };
    const patch = toPatch(filled, tracking);
    const missing =
      tracking === 'distance_time'
        ? patch.distanceM == null && patch.durationS == null
        : tracking === 'weight_reps' || tracking === 'reps'
          ? patch.reps == null
          : patch.durationS == null;
    if (missing) {
      setInvalid(true);
      haptic.error();
      return;
    }
    setFields(filled);
    haptic.success();
    onToggle(patch);
  };

  const badge = set.setType === 'warmup' ? 'A' : set.setType === 'cooldown' ? 'K' : String(number);
  const done = set.completed;

  return (
    <View style={[styles.row, done && styles.rowDone, set.skipped && styles.rowSkipped]}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Satz ${badge}, Optionen`}
        disabled={readOnly}
        onPress={onOptions}
        hitSlop={6}
        style={({ pressed }) => [styles.badge, pressed && { backgroundColor: colors.surface2 }]}>
        <Text
          variant="headline"
          tone={set.setType === 'warmup' ? 'warn' : set.setType === 'cooldown' ? 'muted' : done ? 'default' : 'muted'}>
          {badge}
        </Text>
      </Pressable>

      {readOnly || !showPrevious ? null : (
        <Text variant="caption" tone="muted" style={styles.prev} numberOfLines={1}>
          {previousLabel(previous, tracking)}
        </Text>
      )}

      {labelA ? (
        <Field
          value={fields.a}
          placeholder={placeholder.a || labelA}
          label={labelA}
          decimal
          editable={!readOnly}
          done={done}
          onChangeText={(a) => setFields((f) => ({ ...f, a }))}
          onEndEditing={() => commit(fields)}
        />
      ) : (
        <View style={styles.field} />
      )}
      <Field
        value={fields.b}
        placeholder={placeholder.b || labelB}
        label={labelB}
        decimal={tracking === 'distance_time'}
        editable={!readOnly}
        done={done}
        invalid={invalid}
        onChangeText={(b) => setFields((f) => ({ ...f, b }))}
        onEndEditing={() => commit(fields)}
      />

      <Pressable
        accessibilityRole="checkbox"
        accessibilityState={{ checked: done }}
        accessibilityLabel={done ? 'Satz erledigt – rückgängig' : 'Satz abhaken'}
        disabled={readOnly}
        hitSlop={6}
        onPress={toggle}
        style={({ pressed }) => [styles.check, done && styles.checkDone, pressed && { opacity: 0.7 }]}>
        <Icon name="check" size={17} color={done ? colors.onAccent : colors.textMuted} />
      </Pressable>
    </View>
  );
}

function Field(props: {
  value: string;
  placeholder: string;
  label: string;
  decimal?: boolean;
  editable: boolean;
  done: boolean;
  invalid?: boolean;
  onChangeText: (v: string) => void;
  onEndEditing: () => void;
}) {
  return (
    <TextInput
      value={props.value}
      placeholder={props.placeholder}
      placeholderTextColor={colors.textFaint}
      onChangeText={props.onChangeText}
      onBlur={props.onEndEditing}
      keyboardType={props.decimal ? 'decimal-pad' : 'number-pad'}
      selectTextOnFocus
      editable={props.editable}
      accessibilityLabel={props.label}
      style={[
        styles.field,
        styles.input,
        props.done && styles.inputDone,
        props.invalid && styles.inputInvalid,
      ]}
    />
  );
}

export const SET_ROW_COLUMNS = { badge: 30, prev: 58, check: 40 };

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    paddingVertical: 3,
    paddingHorizontal: space.xs,
    borderRadius: radius.field,
  },
  rowDone: { backgroundColor: 'rgba(63, 214, 138, 0.08)' },
  rowSkipped: { opacity: 0.45 },
  badge: {
    width: SET_ROW_COLUMNS.badge,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 8,
  },
  prev: { width: SET_ROW_COLUMNS.prev, textAlign: 'center' },
  // minWidth 0: Eingabefelder haben (v. a. im Web) sonst eine Mindestbreite und drücken ✓ aus dem Bild.
  field: { flex: 1, minWidth: 0 },
  input: {
    height: 40,
    borderRadius: 10,
    backgroundColor: colors.surface2,
    color: colors.text,
    fontSize: 18,
    fontFamily: fontFamily('display', '600'), fontWeight: 'normal',
    textAlign: 'center',
    fontVariant: ['tabular-nums'],
    borderWidth: 1,
    borderColor: 'transparent',
    paddingVertical: 0,
  },
  inputDone: { backgroundColor: 'transparent' },
  inputInvalid: { borderColor: colors.danger },
  check: {
    width: SET_ROW_COLUMNS.check,
    height: 36,
    borderRadius: 10,
    borderWidth: 1.5,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkDone: { backgroundColor: colors.accent, borderColor: colors.accent },
});
