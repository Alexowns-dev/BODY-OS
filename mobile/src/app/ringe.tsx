import { Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { Rings } from '@/components/charts/Rings';
import { Button, Icon, ModalHeader, Segmented, Text } from '@/components/ui';
import { useDb } from '@/db';
import { getProfile, updateProfile } from '@/db/profile';
import { DEFAULT_RINGS, MAX_RINGS, RING_INFO, RING_METRICS, type RingMetric } from '@/domain/rings';
import { RING_COLOR, setRings, useRingSettings } from '@/features/ring-settings';
import { haptic } from '@/lib/haptics';
import { useLoad } from '@/lib/use-load';
import { colors, metricColors, radius, space } from '@/theme/tokens';

const PREVIEW = [0.78, 0.62, 0.48, 0.34];
const SLEEP_GOALS = ['420', '450', '480', '510', '540'] as const;
const STEP_GOALS = ['6000', '8000', '10000', '12000'] as const;
const fmt = (m: number) => `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}`;

/** Ringe anpassen: welche Kennzahlen, wie viele (1–4), in welcher Reihenfolge (außen → innen). */
export default function RingSettings() {
  const db = useDb();
  const rings = useRingSettings();
  const { data: profile, reload } = useLoad(() => getProfile(db));
  const available = RING_METRICS.filter((m) => !rings.includes(m));
  const isDefault = rings.join() === DEFAULT_RINGS.join();

  const update = (next: RingMetric[]) => {
    haptic.select();
    setRings(next);
  };
  const move = (i: number, d: -1 | 1) => {
    const next = [...rings];
    [next[i], next[i + d]] = [next[i + d], next[i]];
    update(next);
  };

  return (
    <ScrollView style={styles.root} contentContainerStyle={styles.content}>
      <ModalHeader title="Ringe anpassen" />

      <View style={styles.preview}>
        <Rings
          size={132}
          stroke={rings.length >= 4 ? 10 : 12}
          gap={3}
          rings={rings.map((m, i) => ({ progress: PREVIEW[i], color: RING_COLOR[m] }))}
        />
        <Text variant="caption" tone="muted" align="center">
          Außen → innen. Höchstens {MAX_RINGS}, damit alles lesbar bleibt.
        </Text>
      </View>

      <Text variant="overline" tone="muted" style={styles.section}>
        Angezeigt
      </Text>
      <View style={styles.group}>
        {rings.map((m, i) => (
          <View key={m} style={[styles.row, i > 0 && styles.divider]}>
            <View style={[styles.dot, { backgroundColor: RING_COLOR[m] }]} />
            <View style={{ flex: 1 }}>
              <Text variant="body">{RING_INFO[m].label}</Text>
              <Text variant="caption" tone="muted">
                {RING_INFO[m].hint}
              </Text>
            </View>
            <Small icon="up" label={`${RING_INFO[m].label} nach außen`} disabled={i === 0} onPress={() => move(i, -1)} />
            <Small icon="down" label={`${RING_INFO[m].label} nach innen`} disabled={i === rings.length - 1} onPress={() => move(i, 1)} />
            <Small
              icon="minus"
              label={`${RING_INFO[m].label} entfernen`}
              disabled={rings.length <= 1}
              onPress={() => update(rings.filter((x) => x !== m))}
            />
          </View>
        ))}
      </View>

      {available.length ? (
        <>
          <Text variant="overline" tone="muted" style={styles.section}>
            {rings.length >= MAX_RINGS ? 'Zum Tauschen erst einen Ring entfernen' : 'Hinzufügen'}
          </Text>
          <View style={styles.group}>
            {available.map((m, i) => (
              <Pressable
                key={m}
                accessibilityRole="button"
                disabled={rings.length >= MAX_RINGS}
                onPress={() => update([...rings, m])}
                style={({ pressed }) => [
                  styles.row,
                  i > 0 && styles.divider,
                  rings.length >= MAX_RINGS && { opacity: 0.4 },
                  pressed && { backgroundColor: colors.surfacePressed },
                ]}>
                <View style={[styles.dot, { backgroundColor: RING_COLOR[m] }]} />
                <View style={{ flex: 1 }}>
                  <Text variant="body">{RING_INFO[m].label}</Text>
                  <Text variant="caption" tone="muted">
                    {RING_INFO[m].hint}
                  </Text>
                </View>
                <Icon name="plus" size={18} color={colors.accent} />
              </Pressable>
            ))}
          </View>
        </>
      ) : null}

      {rings.includes('sleep') && profile ? (
        <View style={{ gap: space.sm }}>
          <Text variant="overline" tone="muted" style={styles.section}>
            Schlafziel
          </Text>
          <Segmented
            options={SLEEP_GOALS.map((g) => ({ value: g, label: fmt(Number(g)) }))}
            value={String(profile.sleepGoalMin ?? 480)}
            onChange={async (v) => {
              await updateProfile(db, { sleepGoalMin: Number(v) });
              reload();
            }}
            color={metricColors.sleep}
          />
        </View>
      ) : null}

      {rings.includes('steps') && profile ? (
        <View style={{ gap: space.sm }}>
          <Text variant="overline" tone="muted" style={styles.section}>
            Schrittziel
          </Text>
          <Segmented
            options={STEP_GOALS.map((g) => ({ value: g, label: `${Number(g) / 1000}k` }))}
            value={String(profile.stepsGoal ?? 8000)}
            onChange={async (v) => {
              await updateProfile(db, { stepsGoal: Number(v) });
              reload();
            }}
            color={metricColors.steps}
          />
        </View>
      ) : null}

      {!isDefault ? <Button title="Standard wiederherstellen" variant="secondary" onPress={() => update([...DEFAULT_RINGS])} /> : null}
    </ScrollView>
  );
}

function Small({ icon, label, disabled, onPress }: { icon: 'up' | 'down' | 'minus'; label: string; disabled?: boolean; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      disabled={disabled}
      hitSlop={6}
      onPress={onPress}
      style={({ pressed }) => [styles.small, disabled && { opacity: 0.25 }, pressed && { opacity: 0.6 }]}>
      <Icon name={icon} size={14} color={icon === 'minus' ? colors.danger : colors.textMuted} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  content: { padding: space.lg, paddingBottom: 64, gap: space.md },
  preview: { alignItems: 'center', gap: space.md, paddingVertical: space.md },
  section: { marginLeft: space.md, marginTop: space.sm },
  group: {
    backgroundColor: colors.glass,
    borderRadius: radius.card - 4,
    borderCurve: 'continuous',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    overflow: 'hidden',
  },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: 10, paddingHorizontal: space.md, minHeight: 56 },
  divider: { borderTopWidth: StyleSheet.hairlineWidth * 2, borderTopColor: colors.separator },
  dot: { width: 10, height: 10, borderRadius: 5 },
  small: { width: 30, height: 30, borderRadius: 15, backgroundColor: colors.surface2, alignItems: 'center', justifyContent: 'center' },
});
