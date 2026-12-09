import { router } from 'expo-router';
import { useEffect, useState, type ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import Animated, {
  Easing,
  ReduceMotion,
  useAnimatedProps,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withTiming,
} from 'react-native-reanimated';
import Svg, { Circle } from 'react-native-svg';

import { Button, Icon, ModalHeader, Text, useCountUp, type IconName } from '@/components/ui';
import { useDb } from '@/db';
import { healthDays } from '@/db/health';
import { formatSleep, type HealthDayValues } from '@/domain/health';
import { bedtimeMinutes, formatBedtime, SCORE_MAX, scoreNights, usualBedtime, type SleepScore } from '@/domain/sleep-score';
import { RECOVERY_CLASSIC, RECOVERY_LABEL, RECOVERY_MAX, RECOVERY_METRICS, toggleRecovery } from '@/domain/recovery-metrics';
import { useHealthSettings } from '@/features/health-settings';
import { setRecoveryMetrics, useRecoveryMetrics } from '@/features/recovery-tile';
import { addDays } from '@/domain/weight';
import { fromDayKey } from '@/lib/date';
import { haptic } from '@/lib/haptics';
import { useLoad } from '@/lib/use-load';
import { useToday } from '@/lib/use-today';
import { areas, colors, radius, space, withAlpha } from '@/theme/tokens';

/**
 * Schlaf im Verlauf: Schlafwert der gewählten Nacht mit seinen drei Teilen, die letzten 14 Nächte als Balken
 * von Einschlafen bis Aufwachen (antippen wählt eine Nacht) und – mit Watch – die Phasen.
 */

const SKY = areas.progress.color;
const NIGHTS = 14;
// Im Browser laufen animierte SVG-Eigenschaften nicht zuverlässig – dort steht der Ring gleich.
const SVG_MOTION = process.env.EXPO_OS !== 'web';
const EASE = Easing.bezier(0.2, 0.8, 0.2, 1);
const AnimatedCircle = Animated.createAnimatedComponent(Circle);
const WEEKDAY = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'];

type Night = HealthDayValues & { score: SleepScore | null; bed: number | null; wake: number | null };

export default function SleepScoreScreen() {
  const db = useDb();
  const today = useToday();
  const health = useHealthSettings();
  const { data } = useLoad(async () => {
    // Davor bis zu 13 Nächte, damit auch die älteste gezeigte Nacht eine „übliche“ Einschlafzeit hat.
    const days = (await healthDays(db, addDays(today, -(NIGHTS + 13)), today)).filter((d) => (d.sleepMinutes ?? 0) > 0);
    const scores = scoreNights(days);
    const all: Night[] = days.map((d, i) => ({
      ...d,
      score: scores[i],
      bed: d.sleepStart ? bedtimeMinutes(d.sleepStart) : null,
      wake: d.sleepEnd ? bedtimeMinutes(d.sleepEnd) : null,
    }));
    const from = addDays(today, -(NIGHTS - 1));
    const shown = all.filter((n) => n.day >= from);
    return { nights: shown, usual: usualBedtime(all.filter((n) => n.day < today)) };
  }, `${today}|${health.lastSyncAt ?? ''}`);

  const nights = data?.nights ?? [];
  const [picked, setPicked] = useState<string | null>(null);
  const sel = nights.find((n) => n.day === picked) ?? nights[nights.length - 1] ?? null;

  return (
    <ScrollView style={styles.root} contentContainerStyle={styles.content}>
      <ModalHeader title="Schlaf" />
      {!data ? null : !sel ? (
        <Text variant="callout" tone="muted" align="center">
          Noch kein Schlaf da. Er kommt aus Apple Health und deiner Watch – oder du trägst ihn selbst ein.
        </Text>
      ) : (
        <>
          <Hero night={sel} isToday={sel.day === today} />
          <Parts score={sel.score} />
          <Chart nights={nights} sel={sel.day} usual={data.usual} today={today} onPick={(d) => setPicked(d)} />
          <Phases night={sel} />
          <Text variant="caption" tone="faint" align="center">
            Eigener Wert nach Apples Aufbau – kann von der Watch etwas abweichen.
          </Text>
        </>
      )}
      {data ? <TilePicker /> : null}
      <Button title="Schlaf selbst eintragen" variant="secondary" icon="edit" onPress={() => router.push('/schlaf')} />
    </ScrollView>
  );
}

function dayLabel(day: string, today: string): string {
  if (day === today) return 'Letzte Nacht';
  if (day === addDays(today, -1)) return 'Vorletzte Nacht';
  const d = fromDayKey(day);
  return `Nacht zum ${WEEKDAY[d.getDay()]}, ${d.getDate()}.${d.getMonth() + 1}.`;
}

// ---------- Kopf: großer Ring mit Wert ----------

function Hero({ night, isToday }: { night: Night; isToday: boolean }) {
  const today = useToday();
  const total = night.score?.total ?? 0;
  const shown = useCountUp(total, 1100);
  return (
    <View style={styles.hero}>
      <Ring progress={total / 100} size={168} stroke={12}>
        <Text style={styles.heroValue}>{night.score ? Math.round(shown) : '–'}</Text>
        <Text variant="callout" style={{ color: SKY }}>
          {night.score?.rating ?? 'kein Wert'}
        </Text>
      </Ring>
      <Text variant="headline">{isToday ? 'Letzte Nacht' : dayLabel(night.day, today)}</Text>
      {/* Uhrzeiten klar nebeneinander: eingeschlafen · Dauer · aufgewacht. */}
      <View style={styles.times}>
        <TimeStat icon="dinner" label="Eingeschlafen" value={night.bed !== null ? formatBedtime(night.bed) : '–'} />
        <View style={styles.timesLine}>
          <Text variant="caption" style={{ color: SKY, fontWeight: '600' }}>
            {formatSleep(night.sleepMinutes ?? 0)} h
          </Text>
          <View style={styles.timesTrack}>
            <View style={styles.timesDot} />
            <View style={styles.timesBar} />
            <View style={styles.timesDot} />
          </View>
        </View>
        <TimeStat icon="breakfast" label="Aufgewacht" value={night.wake !== null ? formatBedtime(night.wake) : '–'} />
      </View>
      {night.bed === null ? (
        <Text variant="caption" tone="faint">
          Selbst eingetragen – ohne Uhrzeiten.
        </Text>
      ) : null}
    </View>
  );
}

function TimeStat({ icon, label, value }: { icon: IconName; label: string; value: string }) {
  return (
    <View style={styles.timeStat}>
      <Icon name={icon} size={18} color={SKY} />
      <Text style={styles.timeValue}>{value}</Text>
      <Text variant="caption" tone="muted">
        {label}
      </Text>
    </View>
  );
}

function Ring({ progress, size, stroke, children }: { progress: number; size: number; stroke: number; children: ReactNode }) {
  const reduced = useReducedMotion();
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const p = Math.max(0, Math.min(1, progress));
  const still = reduced || !SVG_MOTION;
  const k = useSharedValue(still ? p : 0);
  useEffect(() => {
    if (still) return;
    k.set(withTiming(p, { duration: 1100, easing: EASE, reduceMotion: ReduceMotion.System }));
  }, [k, p, still]);
  const props = useAnimatedProps(() => ({ strokeDashoffset: c * (1 - k.value) }));
  const ring = { cx: size / 2, cy: size / 2, r, stroke: SKY, strokeWidth: stroke, fill: 'none', strokeLinecap: 'round' as const, strokeDasharray: [c, c] };
  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      <View style={[styles.glow, { width: size * 0.7, height: size * 0.7, borderRadius: size }]} />
      <Svg width={size} height={size} style={[StyleSheet.absoluteFill, { transform: [{ rotate: '-90deg' }] }]}>
        <Circle cx={size / 2} cy={size / 2} r={r} stroke={withAlpha(SKY, 0.15)} strokeWidth={stroke} fill="none" />
        {still ? <Circle {...ring} strokeDashoffset={c * (1 - p)} /> : <AnimatedCircle {...ring} animatedProps={props} />}
      </Svg>
      {children}
    </View>
  );
}

// ---------- Die drei Teile ----------

const PARTS: { key: 'duration' | 'bedtime' | 'interruptions'; label: string; missing: string }[] = [
  { key: 'duration', label: 'Dauer', missing: '' },
  { key: 'bedtime', label: 'Einschlafzeit', missing: 'ohne Uhrzeit' },
  { key: 'interruptions', label: 'Unterbrechungen', missing: 'ohne Watch-Phasen' },
];

function Parts({ score }: { score: SleepScore | null }) {
  return (
    <View style={styles.card}>
      {PARTS.map((p, i) => {
        const v = score ? score[p.key] : null;
        const max = SCORE_MAX[p.key];
        return (
          <View key={p.key} style={styles.partRow}>
            <View style={styles.partHead}>
              <Text variant="callout">{p.label}</Text>
              <Text variant="callout" tone={v === null ? 'faint' : 'muted'} style={{ fontVariant: ['tabular-nums'] }}>
                {v === null ? p.missing || '–' : `${v} / ${max}`}
              </Text>
            </View>
            <View style={styles.track}>
              <Fill share={v === null ? 0 : v / max} i={i} />
            </View>
          </View>
        );
      })}
    </View>
  );
}

function Fill({ share, i }: { share: number; i: number }) {
  const reduced = useReducedMotion();
  const k = useSharedValue(reduced ? share : 0);
  useEffect(() => {
    if (reduced) {
      k.set(share);
      return;
    }
    k.set(withDelay(150 + i * 110, withTiming(share, { duration: 800, easing: EASE, reduceMotion: ReduceMotion.System }), ReduceMotion.System));
  }, [k, share, i, reduced]);
  const style = useAnimatedStyle(() => ({ transform: [{ scaleX: Math.max(0, Math.min(1, k.value)) }] }));
  return <Animated.View style={[styles.fill, style]} />;
}

// ---------- 14 Nächte: Balken von Einschlafen bis Aufwachen ----------

const CHART_H = 190;

function Chart({
  nights,
  sel,
  usual,
  today,
  onPick,
}: {
  nights: Night[];
  sel: string;
  usual: number | null;
  today: string;
  onPick: (day: string) => void;
}) {
  const [w, setW] = useState(0);
  const timed = nights.filter((n) => n.bed !== null && n.wake !== null);
  // Zeitachse eng um die Nächte, auf gerade Stunden gerundet (Beschriftung alle 2 h).
  const lo = timed.length ? Math.min(...timed.map((n) => n.bed as number)) - 30 : 10 * 60;
  const hi = timed.length ? Math.max(...timed.map((n) => n.wake as number)) + 15 : 20 * 60;
  const top = Math.floor(lo / 120) * 120;
  const bottom = Math.max(top + 360, Math.ceil(hi / 120) * 120);
  const y = (m: number) => ((m - top) / (bottom - top)) * CHART_H;
  const hours: number[] = [];
  for (let m = top; m <= bottom; m += 120) hours.push(m);
  const days = Array.from({ length: NIGHTS }, (_, i) => addDays(today, i - (NIGHTS - 1)));
  const byDay = new Map(nights.map((n) => [n.day, n]));
  const AXIS = 40;
  const slot = w > 0 ? (w - AXIS) / NIGHTS : 0;
  const barW = Math.max(6, Math.min(16, slot - 6));

  return (
    <View style={styles.card}>
      <View style={styles.chartHead}>
        <Text variant="overline" tone="muted">
          Letzte 14 Nächte
        </Text>
        {usual !== null ? (
          <Text variant="caption" tone="faint">
            üblich {formatBedtime(usual)}
          </Text>
        ) : null}
      </View>
      <View style={{ height: CHART_H + 22 }} onLayout={(e) => setW(e.nativeEvent.layout.width)}>
        {hours.map((m) => (
          <View key={m} style={[styles.gridRow, { top: y(m) }]}>
            <Text variant="caption" tone="faint" style={styles.hour}>
              {formatBedtime(m).slice(0, 2)}
            </Text>
            <View style={styles.gridLine} />
          </View>
        ))}
        {usual !== null ? <View style={[styles.usual, { top: y(usual), left: AXIS }]} /> : null}
        {w > 0
          ? days.map((day, i) => {
              const n = byDay.get(day);
              const x = AXIS + i * slot + (slot - barW) / 2;
              const on = day === sel;
              return (
                <Pressable
                  key={day}
                  accessibilityRole="button"
                  accessibilityLabel={dayLabel(day, today)}
                  disabled={!n}
                  onPress={() => {
                    haptic.select();
                    onPick(day);
                  }}
                  style={[styles.slot, { left: AXIS + i * slot, width: slot }]}>
                  {n && n.bed !== null && n.wake !== null ? (
                    <NightBar i={i} x={x - AXIS - i * slot} top={y(n.bed)} height={Math.max(4, y(n.wake) - y(n.bed))} width={barW} on={on} />
                  ) : null}
                  <Text variant="caption" style={[styles.wd, { color: on ? SKY : colors.textFaint }]}>
                    {WEEKDAY[fromDayKey(day).getDay()].charAt(0)}
                  </Text>
                </Pressable>
              );
            })
          : null}
      </View>
    </View>
  );
}

/** Ein Balken: wächst von der Einschlafzeit nach unten, nacheinander von links. */
function NightBar({ i, x, top, height, width, on }: { i: number; x: number; top: number; height: number; width: number; on: boolean }) {
  const reduced = useReducedMotion();
  const k = useSharedValue(reduced ? 1 : 0);
  useEffect(() => {
    if (reduced) return;
    k.set(withDelay(200 + i * 45, withTiming(1, { duration: 700, easing: EASE, reduceMotion: ReduceMotion.System }), ReduceMotion.System));
  }, [k, i, reduced]);
  const style = useAnimatedStyle(() => ({ opacity: Math.min(1, k.value * 2), transform: [{ scaleY: 0.05 + 0.95 * k.value }] }));
  return (
    <Animated.View
      style={[
        styles.nightBar,
        { left: x, top, height, width, borderRadius: width / 2, backgroundColor: on ? SKY : withAlpha(SKY, 0.32) },
        on && { shadowColor: SKY, shadowOpacity: 0.9, shadowRadius: 6, shadowOffset: { width: 0, height: 0 } },
        style,
      ]}
    />
  );
}

// ---------- Was die Kachel „Erholung“ zeigt ----------

function TilePicker() {
  const metrics = useRecoveryMetrics();
  const classic = metrics.join() === RECOVERY_CLASSIC.join();
  return (
    <View style={styles.card}>
      <View style={styles.chartHead}>
        <Text variant="overline" tone="muted">
          Auf der Kachel
        </Text>
        <Text variant="caption" tone="faint">
          bis zu {RECOVERY_MAX}
        </Text>
      </View>
      <View style={styles.chips}>
        {RECOVERY_METRICS.map((m) => {
          const at = metrics.indexOf(m);
          const on = at >= 0;
          return (
            <Pressable
              key={m}
              accessibilityRole="button"
              accessibilityState={{ selected: on }}
              onPress={() => {
                haptic.tick();
                setRecoveryMetrics(toggleRecovery(metrics, m));
              }}
              style={({ pressed }) => [styles.chip, on && styles.chipOn, pressed && { opacity: 0.7 }]}>
              {on ? (
                <View style={styles.chipNo}>
                  <Text variant="caption" style={styles.chipNoText}>
                    {at + 1}
                  </Text>
                </View>
              ) : null}
              <Text variant="caption" style={[styles.chipText, on && { color: colors.text }]}>
                {RECOVERY_LABEL[m]}
              </Text>
            </Pressable>
          );
        })}
      </View>
      <Pressable
        accessibilityRole="button"
        disabled={classic}
        onPress={() => {
          haptic.select();
          setRecoveryMetrics(RECOVERY_CLASSIC);
        }}
        style={({ pressed }) => [styles.classic, pressed && { opacity: 0.7 }, classic && { opacity: 0.45 }]}>
        <Icon name="restore" size={14} color={colors.textMuted} />
        <Text variant="caption" tone="muted">
          Wie am Anfang: Schlaf · Ruhepuls · HRV
        </Text>
      </Pressable>
    </View>
  );
}

// ---------- Phasen der gewählten Nacht ----------

const PHASES: { key: 'deepMin' | 'coreMin' | 'remMin' | 'awakeMin'; label: string; color: string }[] = [
  { key: 'deepMin', label: 'Tief', color: '#4B47D6' },
  { key: 'coreMin', label: 'Kern', color: '#7D7AFF' },
  { key: 'remMin', label: 'REM', color: '#5AC8FA' },
  { key: 'awakeMin', label: 'Wach', color: '#FF9F7A' },
];

function Phases({ night }: { night: Night }) {
  const phases = PHASES.filter((p) => (night[p.key] ?? 0) > 0);
  const total = phases.reduce((s, p) => s + (night[p.key] ?? 0), 0);
  if (total <= 0) return null;
  return (
    <View style={styles.card}>
      <Text variant="overline" tone="muted">
        Phasen
      </Text>
      <View style={styles.phaseBar}>
        {phases.map((p) => (
          <View key={p.key} style={{ flex: (night[p.key] ?? 0) / total, backgroundColor: p.color }} />
        ))}
      </View>
      <View style={styles.legend}>
        {phases.map((p) => (
          <View key={p.key} style={styles.legendItem}>
            <View style={[styles.dot, { backgroundColor: p.color }]} />
            <Text variant="caption" tone="muted">
              {p.label} {formatSleep(night[p.key] ?? 0)}
            </Text>
          </View>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  content: { padding: space.lg, gap: space.lg, paddingBottom: space.xxl },
  hero: { alignItems: 'center', gap: space.md, paddingTop: space.sm },
  heroValue: { fontSize: 52, lineHeight: 58, fontWeight: '700', color: colors.text, fontVariant: ['tabular-nums'], letterSpacing: -1.5 },
  glow: { position: 'absolute', backgroundColor: withAlpha(SKY, 0.1) },
  card: {
    padding: space.lg,
    gap: space.md,
    borderRadius: radius.card - 4,
    borderCurve: 'continuous',
    backgroundColor: colors.glass,
  },
  partRow: { gap: 6 },
  partHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' },
  track: { height: 6, borderRadius: 3, backgroundColor: withAlpha(SKY, 0.14), overflow: 'hidden' },
  fill: { height: 6, width: '100%', borderRadius: 3, backgroundColor: SKY, transformOrigin: 'left' },
  chartHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' },
  gridRow: { position: 'absolute', left: 0, right: 0, flexDirection: 'row', alignItems: 'center', height: 1 },
  hour: { width: 34, fontSize: 11, fontVariant: ['tabular-nums'] },
  gridLine: { flex: 1, height: 1, backgroundColor: colors.separator },
  usual: { position: 'absolute', right: 0, height: 0, borderTopWidth: 1, borderStyle: 'dashed', borderColor: withAlpha(SKY, 0.55) },
  slot: { position: 'absolute', top: 0, bottom: 0 },
  nightBar: { position: 'absolute', transformOrigin: 'top' },
  wd: { position: 'absolute', bottom: 0, left: 0, right: 0, textAlign: 'center', fontSize: 11 },
  phaseBar: { flexDirection: 'row', height: 10, borderRadius: 5, overflow: 'hidden', gap: 2 },
  legend: { flexDirection: 'row', flexWrap: 'wrap', columnGap: space.md, rowGap: space.xs },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  dot: { width: 8, height: 8, borderRadius: 4 },
  times: { flexDirection: 'row', alignItems: 'center', alignSelf: 'stretch', marginTop: space.xs },
  timeStat: { alignItems: 'center', gap: 2, width: 104 },
  timeValue: { fontSize: 24, lineHeight: 29, fontWeight: '700', color: colors.text, fontVariant: ['tabular-nums'] },
  timesLine: { flex: 1, alignItems: 'center', gap: 6, marginTop: -14 },
  timesTrack: { flexDirection: 'row', alignItems: 'center', alignSelf: 'stretch' },
  timesDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: SKY },
  timesBar: { flex: 1, height: 2, backgroundColor: withAlpha(SKY, 0.4) },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    height: 34,
    paddingHorizontal: 13,
    borderRadius: 17,
    backgroundColor: colors.surface2,
  },
  chipOn: { backgroundColor: withAlpha(SKY, 0.22) },
  chipText: { fontSize: 13, fontWeight: '600', color: colors.textMuted },
  chipNo: { width: 17, height: 17, borderRadius: 9, backgroundColor: SKY, alignItems: 'center', justifyContent: 'center' },
  chipNoText: { fontSize: 11, lineHeight: 13, fontWeight: '700', color: colors.bg },
  classic: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start', paddingVertical: 4 },
});
