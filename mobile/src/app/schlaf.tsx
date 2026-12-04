import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { Button, Icon, ModalHeader, Text } from '@/components/ui';
import { useDb } from '@/db';
import { getSleep, setSleep } from '@/db/health';
import { toDayKey } from '@/lib/date';
import { haptic } from '@/lib/haptics';
import { closeModal } from '@/lib/navigation';
import { useLoad } from '@/lib/use-load';
import { colors, metricColors, radius, space } from '@/theme/tokens';

const QUICK = [360, 390, 420, 450, 480, 510];
const STEP = 15;

const fmt = (min: number) => `${Math.floor(min / 60)}:${String(min % 60).padStart(2, '0')}`;

/** Schlaf der letzten Nacht – zwei Taps. Später kommt der Wert automatisch aus Apple Health. */
export default function SleepEntry() {
  const db = useDb();
  const day = toDayKey(new Date());
  const [minutes, setMinutes] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const { data: saved } = useLoad(async () => {
    const m = await getSleep(db, day);
    setMinutes((cur) => cur ?? m ?? 450);
    return m;
  });

  const value = minutes ?? 450;
  const change = (delta: number) => {
    haptic.select();
    setMinutes(Math.max(0, Math.min(16 * 60, value + delta)));
  };

  const save = async (m: number | null) => {
    try {
      await setSleep(db, day, m);
      haptic.success();
      closeModal();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  };

  return (
    <ScrollView style={styles.root} contentContainerStyle={styles.content}>
      <ModalHeader title="Schlaf" />
      <Text variant="callout" tone="muted" align="center">
        Wie lange hast du letzte Nacht geschlafen?
      </Text>

      <View style={styles.stepper}>
        <Round icon="minus" label="15 Minuten weniger" onPress={() => change(-STEP)} />
        <Text style={styles.big} accessibilityLabel={`${fmt(value)} Stunden`}>
          {fmt(value)}
          <Text variant="title" tone="muted">
            {' '}
            h
          </Text>
        </Text>
        <Round icon="plus" label="15 Minuten mehr" onPress={() => change(STEP)} />
      </View>

      <View style={styles.chips}>
        {QUICK.map((q) => (
          <Pressable
            key={q}
            accessibilityRole="button"
            onPress={() => {
              haptic.select();
              setMinutes(q);
            }}
            style={[styles.chip, q === value && styles.chipOn]}>
            <Text variant="callout" style={{ color: q === value ? metricColors.sleep : colors.textMuted }}>
              {fmt(q)}
            </Text>
          </Pressable>
        ))}
      </View>

      {error ? (
        <Text variant="callout" tone="danger" align="center">
          {error}
        </Text>
      ) : null}
      <Button title="Speichern" onPress={() => save(value)} />
      {saved !== null && saved !== undefined ? (
        <Button title="Eintrag löschen" variant="secondary" onPress={() => save(null)} />
      ) : null}
      <Text variant="caption" tone="faint" align="center">
        Mit Apple Health kommt der Wert später automatisch.
      </Text>
    </ScrollView>
  );
}

function Round({ icon, label, onPress }: { icon: 'plus' | 'minus'; label: string; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} hitSlop={8} style={({ pressed }) => [styles.round, pressed && { opacity: 0.6 }]}>
      <Icon name={icon} size={20} color={colors.text} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  content: { padding: space.lg, gap: space.lg },
  stepper: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: space.xl, paddingVertical: space.md },
  big: { fontSize: 56, fontWeight: '700', color: colors.text, fontVariant: ['tabular-nums'], minWidth: 150, textAlign: 'center' },
  round: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: colors.surface2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, justifyContent: 'center' },
  chip: { paddingHorizontal: space.md, paddingVertical: space.sm, borderRadius: radius.pill, backgroundColor: colors.surface },
  chipOn: { backgroundColor: 'rgba(125, 122, 255, 0.18)' },
});
