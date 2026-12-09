import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { Button, Icon, ModalHeader, Text } from '@/components/ui';
import { useDb } from '@/db';
import { getSleepDetail, setSleep, type SleepDetail } from '@/db/health';
import { useHealthSettings } from '@/features/health-settings';
import { formatTime } from '@/lib/date';
import { haptic } from '@/lib/haptics';
import { closeModal } from '@/lib/navigation';
import { useLoad } from '@/lib/use-load';
import { useToday } from '@/lib/use-today';
import { colors, metricColors, radius, space } from '@/theme/tokens';

const QUICK = [360, 390, 420, 450, 480, 510];
const STEP = 15;

const fmt = (min: number) => `${Math.floor(min / 60)}:${String(min % 60).padStart(2, '0')}`;

/** Schlaf der letzten Nacht: kommt aus Apple Health (mit Phasen) oder in zwei Taps selbst eingetragen. */
export default function SleepEntry() {
  const db = useDb();
  const day = useToday();
  const health = useHealthSettings();
  const [minutes, setMinutes] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const { data: detail } = useLoad(async () => {
    const d = await getSleepDetail(db, day);
    setMinutes((cur) => cur ?? d?.minutes ?? 450);
    return d;
  }, health.lastSyncAt ?? '');
  const saved = detail?.minutes ?? null;
  const fromHealth = !!detail && !detail.manual;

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
      {fromHealth && detail ? <HealthNight d={detail} /> : null}
      <Text variant="callout" tone="muted" align="center">
        {fromHealth ? 'Stimmt etwas nicht? Dann selbst korrigieren:' : 'Wie lange hast du letzte Nacht geschlafen?'}
      </Text>

      <View style={styles.stepper}>
        <Round icon="minus" label="15 Minuten weniger" onPress={() => change(-STEP)} />
        {/* Zahl und „h“ getrennt: steckt das kleine „h“ in der großen Zahl, übernimmt iOS dessen Zeilenhöhe
            und schneidet die Ziffern oben und unten ab. */}
        <View style={styles.valueRow} accessible accessibilityLabel={`${fmt(value)} Stunden`}>
          <Text style={styles.big}>{fmt(value)}</Text>
          <Text variant="title" tone="muted">
            h
          </Text>
        </View>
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
      {saved !== null && !fromHealth ? (
        <Button title="Eintrag löschen" variant="secondary" onPress={() => save(null)} />
      ) : null}
      <Text variant="caption" tone="faint" align="center">
        {!health.enabled
          ? 'Mit Apple Health (Profil → Apple Health & Watch) kommt der Wert automatisch – mit Tief- und REM-Schlaf.'
          : detail?.manual
            ? 'Selbst eingetragen – das hat Vorrang vor Apple Health. Löschen, um wieder den Wert aus Apple Health zu nehmen.'
            : 'Dein eigener Wert hat Vorrang vor Apple Health.'}
      </Text>
    </ScrollView>
  );
}

const PHASES: { key: 'deepMin' | 'coreMin' | 'remMin' | 'awakeMin'; label: string; color: string }[] = [
  { key: 'deepMin', label: 'Tief', color: '#4B47D6' },
  { key: 'coreMin', label: 'Kern', color: metricColors.sleep },
  { key: 'remMin', label: 'REM', color: '#5AC8FA' },
  { key: 'awakeMin', label: 'Wach', color: '#FF9F7A' },
];

/** Die Nacht aus Apple Health: Dauer, Uhrzeiten und – mit Watch – die Phasen als Balken. */
function HealthNight({ d }: { d: SleepDetail }) {
  const phases = PHASES.filter((p) => d[p.key] !== null && (d[p.key] ?? 0) > 0);
  const total = phases.reduce((s, p) => s + (d[p.key] ?? 0), 0);
  return (
    <View style={styles.night}>
      <Text variant="overline" tone="muted">
        Aus Apple Health
      </Text>
      <View style={styles.valueRow}>
        <Text style={styles.nightBig}>{fmt(d.minutes ?? 0)}</Text>
        <Text variant="title" tone="muted">
          h
        </Text>
      </View>
      {d.start && d.end ? (
        <Text variant="callout" tone="muted">
          {formatTime(new Date(d.start))} – {formatTime(new Date(d.end))}
        </Text>
      ) : null}
      {total > 0 ? (
        <>
          <View style={styles.bar}>
            {phases.map((p) => (
              <View key={p.key} style={{ flex: (d[p.key] ?? 0) / total, backgroundColor: p.color }} />
            ))}
          </View>
          <View style={styles.legend}>
            {phases.map((p) => (
              <View key={p.key} style={styles.legendItem}>
                <View style={[styles.dot, { backgroundColor: p.color }]} />
                <Text variant="caption" tone="muted">
                  {p.label} {fmt(d[p.key] ?? 0)}
                </Text>
              </View>
            ))}
          </View>
        </>
      ) : null}
    </View>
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
  valueRow: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'center', gap: 4, minWidth: 150 },
  big: { fontSize: 56, lineHeight: 64, fontWeight: '700', color: colors.text, fontVariant: ['tabular-nums'] },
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
  night: {
    alignItems: 'center',
    gap: space.sm,
    padding: space.lg,
    borderRadius: radius.card - 4,
    borderCurve: 'continuous',
    backgroundColor: colors.glass,
  },
  nightBig: { fontSize: 44, lineHeight: 52, fontWeight: '700', color: colors.text, fontVariant: ['tabular-nums'] },
  bar: { flexDirection: 'row', height: 10, borderRadius: 5, overflow: 'hidden', alignSelf: 'stretch', gap: 2, marginTop: space.xs },
  legend: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', columnGap: space.md, rowGap: space.xs },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  dot: { width: 8, height: 8, borderRadius: 4 },
});
