import { router } from 'expo-router';
import { Fragment, useEffect, useId, useState, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, {
  cancelAnimation,
  Easing,
  ReduceMotion,
  useAnimatedProps,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';
import Svg, { Circle, Defs, LinearGradient, Path, Rect, Stop } from 'react-native-svg';

import { Sparkline } from '@/components/charts/Sparkline';
import { Card, Icon, Text, useCountUp, usePulse } from '@/components/ui';
import { SPRINGY } from '@/components/ui/motion';
import { COMEBACK_WEEKS } from '@/domain/comeback';
import { formatSleep } from '@/domain/health';
import type { RecoveryMetric } from '@/domain/recovery-metrics';
import { formatBedtime } from '@/domain/sleep-score';
import { useRecoveryMetrics } from '@/features/recovery-tile';
import { formatSigned, formatWeight } from '@/domain/weight';
import type { TodayData } from '@/features/today';
import { formatMonthRange, fromDayKey } from '@/lib/date';
import { useToday } from '@/lib/use-today';
import { areas, colors, radius, space, withAlpha } from '@/theme/tokens';

/**
 * Kacheln auf „Heute“ im Kachel-Stil der Referenz: Coach mit Lichtrand, Gewicht und Comeback als halbe Kacheln,
 * Erholung mit frei wählbaren Werten (Schlafwert-Ring, Schlaf-Balken, Uhrzeiten, Pulslinie, HRV-Balken). Alle Werte kommen aus deinen Daten.
 */

// Im Browser laufen animierte SVG-Eigenschaften nicht zuverlässig – dort stehen Linien und Ringe gleich.
const SVG_MOTION = process.env.EXPO_OS !== 'web';
const EASE = Easing.bezier(0.2, 0.8, 0.2, 1);
const AnimatedRect = Animated.createAnimatedComponent(Rect);
const AnimatedPath = Animated.createAnimatedComponent(Path);
const AnimatedCircle = Animated.createAnimatedComponent(Circle);

const COACH = areas.coach;
const SKY = areas.progress.color;
const CORAL = areas.training.color;

// ---------- Coach ----------

/** Begrüßung, dein Wochenmuster und zwei Schnellaktionen, die den Coach mit der passenden Frage öffnen. */
export function CoachTile({ d, onEdit }: { d: TodayData; onEdit: () => void }) {
  return (
    <Card
      label="Coach"
      icon="coach"
      area="coach"
      surface={{ from: '#1A1828', to: '#14161B', angle: 155 }}
      decor={<LightBorder />}
      onPress={() => router.push('/coach')}
      onLongPress={onEdit}>
      <Text variant="headline" style={styles.coachTitle}>
        {d.greeting}
      </Text>
      <Text variant="callout" style={styles.coachText}>
        {d.insight.text}
      </Text>
    </Card>
  );
}

/**
 * Lichtrand: ein Lichtstück läuft in 10 s einmal um die Kachel (dauerhaft, dezent).
 * Bei „Bewegung reduzieren“ und in der Browser-Vorschau steht es still.
 */
function LightBorder() {
  const [size, setSize] = useState<{ w: number; h: number } | null>(null);
  return (
    <View
      pointerEvents="none"
      style={StyleSheet.absoluteFill}
      onLayout={(e) => setSize({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })}>
      {size ? <LightRun key={`${size.w}x${size.h}`} w={size.w} h={size.h} /> : null}
    </View>
  );
}

function LightRun({ w, h }: { w: number; h: number }) {
  const id = `light-${useId().replace(/[^a-zA-Z0-9]/g, '')}`;
  const reduced = useReducedMotion();
  const r = radius.card - 0.5;
  // Umfang des abgerundeten Rechtecks.
  const p = 2 * (w - 1 + h - 1) - (8 - 2 * Math.PI) * r;
  const head = useSharedValue(p * 0.3);
  useEffect(() => {
    if (reduced || !SVG_MOTION) return;
    head.set(withRepeat(withTiming(p * 1.3, { duration: 10_000, easing: Easing.linear }), -1, false));
    return () => cancelAnimation(head);
  }, [head, p, reduced]);
  // Zwei Stücke mit gemeinsamer Spitze: ein langes violettes und ein kurzes helles blaues vorne.
  const tail = p * 0.26;
  const tip = p * 0.1;
  const tailProps = useAnimatedProps(() => ({ strokeDashoffset: tail - head.value }));
  const tipProps = useAnimatedProps(() => ({ strokeDashoffset: tip - head.value }));
  const common = { x: 0.5, y: 0.5, width: w - 1, height: h - 1, rx: r, ry: r, fill: 'none', strokeWidth: 1, strokeLinecap: 'round' as const };
  return (
    <Svg width={w} height={h} style={{ opacity: 0.4 }}>
      <Defs>
        <LinearGradient id={id} x1="0" y1="0" x2="1" y2="1">
          <Stop offset="0" stopColor={COACH.color} />
          <Stop offset="1" stopColor={SKY} />
        </LinearGradient>
      </Defs>
      {/* Muster genau so lang wie der Umfang – sonst springt das Licht, wenn die Runde neu beginnt. */}
      <AnimatedRect {...common} stroke={COACH.color} strokeOpacity={0.9} strokeDasharray={[tail, p - tail]} animatedProps={tailProps} />
      <AnimatedRect {...common} stroke={`url(#${id})`} strokeDasharray={[tip, p - tip]} animatedProps={tipProps} />
    </Svg>
  );
}

// ---------- Gewicht ----------

/** Gewichtstrend groß, darunter Ziel (oder die Einordnung nach dem Wiegen), unten die Kurve der letzten Wochen. */
export function WeightTile({ d, half, onEdit }: { d: TodayData; half?: boolean; onEdit: () => void }) {
  const w = d.weight;
  const shown = useCountUp(w?.trendKg ?? 0);
  if (!w) {
    return (
      <Card label="Gewicht" icon="scale" area="progress" half={half} onPress={() => router.push('/gewicht')} onLongPress={onEdit}>
        <Text variant="headline" style={styles.tileTitle}>
          Erste Messung eintragen
        </Text>
        <Text variant="caption" tone="muted" style={styles.tileSub}>
          Morgens nach dem Aufstehen – daraus entsteht dein Trend.
        </Text>
      </Card>
    );
  }
  const goalText =
    d.goalWeightKg !== null
      ? `Ziel ${formatWeight(d.goalWeightKg)} kg${
          !half && d.goalEtaDay ? ` · ca. ${formatMonthRange(fromDayKey(d.goalEtaDay), fromDayKey(d.goalEtaLateDay ?? d.goalEtaDay))}` : ''
        }`
      : null;
  return (
    <Card label="Gewicht" icon="scale" area="progress" half={half} onPress={() => router.push('/fortschritt')} onLongPress={onEdit}>
      <View style={styles.weightRow}>
        <Text variant="metric" style={styles.tileValue} numberOfLines={1}>
          {formatWeight(shown)}
          <Text variant="caption" tone="muted" style={styles.unit}>
            {' '}
            kg
          </Text>
        </Text>
        {!half && w.perWeekKg !== null ? (
          <View style={[styles.badge, { backgroundColor: areas.progress.soft }]}>
            <Text variant="caption" style={{ color: SKY }}>
              {formatSigned(w.perWeekKg)} kg/Woche
            </Text>
          </View>
        ) : null}
      </View>
      {/* Nach dem Wiegen: Ausreißer gleich einordnen – sonst das Ziel. */}
      {d.weightNote ? (
        <Text variant="caption" tone="muted" style={styles.tileSub} numberOfLines={half ? 4 : undefined}>
          {d.weightNote}
        </Text>
      ) : goalText ? (
        <Text variant="caption" tone="muted" style={styles.tileSub}>
          {goalText}
        </Text>
      ) : null}
      {d.weightSeries.length >= 2 ? (
        <View style={styles.bottom}>
          <Sparkline values={d.weightSeries} color={SKY} height={half ? 84 : 52} minSpan={3} />
        </View>
      ) : null}
    </Card>
  );
}

// ---------- Comeback ----------

const WEEKDAYS = ['M', 'D', 'M', 'D', 'F', 'S', 'S'];

/** Deine 12 Wochen im Titel, darunter diese Woche Tag für Tag. */
export function ComebackTile({ d, half, onEdit }: { d: TodayData; half?: boolean; onEdit: () => void }) {
  const c = d.comeback;
  const active = c ? c.perWeek.filter((n) => n > 0).length : 0;
  const n = d.workoutsThisWeek;
  const g = d.trainingDays;
  const unit = (x: number) => (x === 1 ? 'Einheit' : 'Einheiten');
  return (
    <Card label="Comeback" icon="flag" area="training" half={half} onPress={() => router.push('/training')} onLongPress={onEdit}>
      <Text variant="headline" style={styles.tileTitle}>
        {c ? `Woche ${c.week} von ${COMEBACK_WEEKS}` : 'Noch nicht gestartet'}
      </Text>
      <Text variant="caption" tone="muted" style={styles.tileSub}>
        {c ? `${active} ${active === 1 ? 'Woche' : 'Wochen'} aktiv` : 'Startet mit dem ersten Training'}
      </Text>
      <View style={styles.bottom}>
        <WeekStrip trained={d.weekTrained} />
        <Text variant="caption" tone="muted" style={[styles.tileSub, { marginTop: space.sm }]}>
          {g ? `${n} von ${g} ${unit(g)}` : `${n} ${unit(n)} diese Woche`}
        </Text>
      </View>
    </Card>
  );
}

/** Mo … So dieser Woche: trainierte Tage gefüllt, heute mit Ring und ruhigem Puls. */
function WeekStrip({ trained }: { trained: boolean[] }) {
  const today = (fromDayKey(useToday()).getDay() + 6) % 7;
  return (
    <View style={styles.week} accessible accessibilityLabel={`Diese Woche an ${trained.filter(Boolean).length} Tagen trainiert`}>
      {WEEKDAYS.map((label, i) => (
        <View key={i} style={styles.weekDay}>
          <View style={styles.dotBox}>
            {i === today ? <TodayHalo /> : null}
            <View
              style={[
                styles.dot,
                trained[i] && { backgroundColor: CORAL, borderColor: CORAL },
                i === today && !trained[i] && { borderColor: CORAL, borderWidth: 2 },
              ]}
            />
          </View>
          <Text style={styles.weekLabel}>{label}</Text>
        </View>
      ))}
    </View>
  );
}

function TodayHalo() {
  const k = usePulse(2000);
  const style = useAnimatedStyle(() => ({ opacity: k.value }));
  return <Animated.View style={[styles.halo, style]} />;
}

// ---------- Erholung ----------

type Col = { key: string; visual: ReactNode; value: string | null; unit: string; label: string; hint: string };

/** Mittel der bekannten Uhrzeiten (Minuten ab Mittag) – erst ab zwei Nächten. */
function avgOf(list: (number | null)[]): number | null {
  const v = list.filter((x): x is number => x !== null);
  return v.length >= 2 ? v.reduce((a, b) => a + b, 0) / v.length : null;
}

/** Eine Spalte der Kachel je gewähltem Wert. Schlaf ohne Schlafwert daneben zeigt den Ring wie am Anfang. */
function recoveryCol(m: RecoveryMetric, d: TodayData, withScore: boolean): Col {
  const sleep = d.sleepMinutes;
  switch (m) {
    case 'score':
      return {
        key: m,
        visual: <SleepRing progress={d.sleepScore ? d.sleepScore.total / 100 : 0} />,
        value: d.sleepScore ? String(d.sleepScore.total) : null,
        unit: '',
        label: 'Schlafwert',
        hint: d.sleepScore?.rating ?? 'letzte Nacht',
      };
    case 'sleep':
      return {
        key: m,
        visual: withScore ? <WeekBars days={d.sleepWeek} /> : <SleepRing progress={sleep !== null ? sleep / d.sleepGoalMinutes : 0} />,
        value: sleep !== null ? formatSleep(sleep) : null,
        unit: 'h',
        label: 'Schlaf',
        hint: 'letzte Nacht',
      };
    case 'bedtime':
    case 'wake': {
      const week = m === 'bedtime' ? d.bedtimeWeek : d.wakeWeek;
      const last = week[6];
      const avg = avgOf(week);
      return {
        key: m,
        visual: <TimeDots days={week} />,
        value: last !== null ? formatBedtime(last) : null,
        unit: '',
        label: m === 'bedtime' ? 'Eingeschlafen' : 'Aufgewacht',
        hint: avg !== null ? `Ø ${formatBedtime(avg)}` : 'letzte Nacht',
      };
    }
    case 'restingHr':
      return {
        key: m,
        visual: <PulseLine on={d.restingHr7 !== null} />,
        value: d.restingHr7 !== null ? String(Math.round(d.restingHr7)) : null,
        unit: '/min',
        label: 'Ruhepuls',
        hint: 'Ø 7 Tage',
      };
    case 'hrv':
      return {
        key: m,
        visual: <WeekBars days={d.hrvDays} />,
        value: d.hrv7 !== null ? String(Math.round(d.hrv7)) : null,
        unit: 'ms',
        label: 'HRV',
        hint: 'Ø 7 Tage',
      };
  }
}

/** Erholung: bis zu drei frei gewählte Werte (Schlafwert, Schlaf, Uhrzeiten, Ruhepuls, HRV) – je mit kleiner Grafik. */
export function RecoveryTile({ d, onEdit }: { d: TodayData; onEdit: () => void }) {
  const metrics = useRecoveryMetrics();
  const none = d.sleepMinutes === null && d.sleepWeek.every((v) => v === null) && d.restingHr7 === null && d.hrv7 === null;
  if (none) {
    return (
      <Card label="Erholung" icon="heart" area="progress" onPress={() => router.push('/einstellungen/apple-health')} onLongPress={onEdit}>
        <Text variant="callout" tone="muted">
          Kommt aus Apple Health und deiner Watch – noch keine Werte da.
        </Text>
      </Card>
    );
  }
  const cols = metrics.map((m) => recoveryCol(m, d, metrics.includes('score')));
  return (
    <Card label="Erholung" icon="heart" area="progress" onPress={() => router.push('/schlafwert')} onLongPress={onEdit}>
      <View style={styles.triple}>
        {cols.map((c, i) => (
          <Fragment key={c.key}>
            {i > 0 ? <View style={styles.divider} /> : null}
            <View style={styles.col}>
              <View style={styles.visual}>{c.visual}</View>
              <Text variant="metricSmall" tone={c.value ? 'default' : 'faint'} style={styles.recValue}>
                {c.value ?? '–'}
                {c.value && c.unit ? (
                  <Text variant="caption" tone="muted" style={styles.unit}>
                    {' '}
                    {c.unit}
                  </Text>
                ) : null}
              </Text>
              <Text variant="caption" tone="muted" style={styles.recLabel}>
                {c.label}
              </Text>
              <Text variant="caption" tone="faint" style={styles.recHint}>
                {c.hint}
              </Text>
            </View>
          </Fragment>
        ))}
      </View>
    </Card>
  );
}

/** Schlafwert-Ring (40 pt, Strich 4) mit Mond – gefüllt nach Schlafwert ÷ 100, zeichnet sich beim Öffnen. */
function SleepRing({ progress }: { progress: number }) {
  const reduced = useReducedMotion();
  const size = 40;
  const sw = 4;
  const r = (size - sw) / 2;
  const c = 2 * Math.PI * r;
  const p = Math.max(0, Math.min(1, progress));
  const still = reduced || !SVG_MOTION;
  const k = useSharedValue(still ? p : 0);
  useEffect(() => {
    if (still) return;
    k.set(withTiming(p, { duration: 1900, easing: EASE, reduceMotion: ReduceMotion.System }));
  }, [k, p, still]);
  const props = useAnimatedProps(() => ({ strokeDashoffset: c * (1 - k.value) }));
  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      <Svg width={size} height={size} style={[StyleSheet.absoluteFill, { transform: [{ rotate: '-90deg' }] }]}>
        <Circle cx={size / 2} cy={size / 2} r={r} stroke={withAlpha(SKY, 0.18)} strokeWidth={sw} fill="none" />
        {still ? (
          <Circle
            cx={size / 2}
            cy={size / 2}
            r={r}
            stroke={SKY}
            strokeWidth={sw}
            fill="none"
            strokeLinecap="round"
            strokeDasharray={[c, c]}
            strokeDashoffset={c * (1 - p)}
          />
        ) : (
          <AnimatedCircle
            cx={size / 2}
            cy={size / 2}
            r={r}
            stroke={SKY}
            strokeWidth={sw}
            fill="none"
            strokeLinecap="round"
            strokeDasharray={[c, c]}
            animatedProps={props}
          />
        )}
      </Svg>
      <Icon name="moon" size={14} color={SKY} />
    </View>
  );
}

const ECG = 'M2 17 H19 L23 17 L26 8 L30 25 L33 12 L36 17 H62';
const ECG_LEN = 82;

/** Kleine Pulslinie (64 × 30), über die ein Lichtstück läuft (2,6 s). */
function PulseLine({ on }: { on: boolean }) {
  const reduced = useReducedMotion();
  const k = useSharedValue(0);
  const run = on && !reduced && SVG_MOTION;
  useEffect(() => {
    if (!run) return;
    k.set(withRepeat(withTiming(1, { duration: 2600, easing: Easing.linear }), -1, false));
    return () => cancelAnimation(k);
  }, [k, run]);
  const props = useAnimatedProps(() => ({ strokeDashoffset: ECG_LEN + 14 - k.value * (ECG_LEN + 28) }));
  return (
    <Svg width={64} height={30}>
      <Path d={ECG} stroke={SKY} strokeOpacity={on ? 0.35 : 0.15} strokeWidth={2} fill="none" strokeLinecap="round" strokeLinejoin="round" />
      {run ? (
        <AnimatedPath
          d={ECG}
          stroke={SKY}
          strokeWidth={2}
          fill="none"
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeDasharray={[14, ECG_LEN + 28]}
          animatedProps={props}
        />
      ) : on ? (
        <Path d="M23 17 L26 8 L30 25 L33 12 L36 17" stroke={SKY} strokeWidth={2} fill="none" strokeLinecap="round" strokeLinejoin="round" />
      ) : null}
    </Svg>
  );
}

/** Werte der letzten 7 Tage (Schlaf oder HRV) als kleine Balken; der letzte leuchtet. Wachsen beim Öffnen gestaffelt von unten. */
function WeekBars({ days }: { days: (number | null)[] }) {
  const max = Math.max(1, ...days.map((v) => v ?? 0));
  return (
    <View style={styles.bars}>
      {days.map((v, i) => (
        <Bar key={i} i={i} h={v ? Math.max(0.2, v / max) : 0.12} last={i === days.length - 1 && v !== null} />
      ))}
    </View>
  );
}

/**
 * Uhrzeiten (Einschlafen bzw. Aufwachen) der letzten 7 Nächte als Punkte um die Linie „üblich“ (Schnitt):
 * später liegt tiefer. Der letzte leuchtet; die Punkte ploppen beim Öffnen nacheinander auf.
 */
function TimeDots({ days }: { days: (number | null)[] }) {
  const known = days.filter((v): v is number => v !== null);
  const avg = known.length ? known.reduce((a, b) => a + b, 0) / known.length : 0;
  const W = 64;
  const H = 30;
  return (
    <View style={{ width: W, height: H }}>
      <View style={[styles.bedLine, { top: H / 2 }]} />
      {days.map((v, i) => {
        const x = 4 + (i * (W - 8)) / (days.length - 1);
        const y = v === null ? H / 2 : H / 2 + Math.max(-11, Math.min(11, ((v - avg) / 90) * 11));
        return <Dot key={i} i={i} x={x} y={y} on={v !== null} last={i === days.length - 1 && v !== null} />;
      })}
    </View>
  );
}

function Dot({ i, x, y, on, last }: { i: number; x: number; y: number; on: boolean; last: boolean }) {
  const reduced = useReducedMotion();
  const k = useSharedValue(reduced ? 1 : 0);
  useEffect(() => {
    if (reduced) return;
    k.set(withDelay(i * 70, withTiming(1, { duration: 600, easing: SPRINGY, reduceMotion: ReduceMotion.System }), ReduceMotion.System));
  }, [k, i, reduced]);
  const style = useAnimatedStyle(() => ({ opacity: Math.min(1, k.value * 1.5), transform: [{ scale: k.value }] }));
  const size = last ? 8 : on ? 6 : 4;
  return (
    <Animated.View
      style={[
        {
          position: 'absolute',
          left: x - size / 2,
          top: y - size / 2,
          width: size,
          height: size,
          borderRadius: size / 2,
          backgroundColor: last ? SKY : withAlpha(SKY, on ? 0.45 : 0.18),
        },
        last && { shadowColor: SKY, shadowOpacity: 0.8, shadowRadius: 3, shadowOffset: { width: 0, height: 0 } },
        style,
      ]}
    />
  );
}

function Bar({ i, h, last }: { i: number; h: number; last: boolean }) {
  const reduced = useReducedMotion();
  const k = useSharedValue(reduced ? 1 : 0);
  useEffect(() => {
    if (reduced) return;
    k.set(withDelay(i * 70, withTiming(1, { duration: 600, easing: SPRINGY, reduceMotion: ReduceMotion.System }), ReduceMotion.System));
  }, [k, i, reduced]);
  const style = useAnimatedStyle(() => ({
    opacity: Math.min(1, k.value * 1.5),
    transform: [{ scaleY: 0.1 + 0.9 * k.value }],
  }));
  return (
    <Animated.View
      style={[
        styles.bar,
        { height: Math.round(26 * h), backgroundColor: last ? SKY : withAlpha(SKY, 0.3) },
        last && { shadowColor: SKY, shadowOpacity: 0.8, shadowRadius: 3, shadowOffset: { width: 0, height: 0 } },
        style,
      ]}
    />
  );
}

const styles = StyleSheet.create({
  coachTitle: { fontSize: 18, lineHeight: 23, letterSpacing: -0.3, marginTop: 4 },
  coachText: { fontSize: 14, lineHeight: 20, color: colors.textMuted },
  tileTitle: { fontSize: 17, lineHeight: 21 },
  tileSub: { fontSize: 12.5, lineHeight: 17 },
  tileValue: { fontSize: 31, lineHeight: 35, letterSpacing: -0.9 },
  unit: { fontSize: 13 },
  weightRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.sm },
  badge: { paddingHorizontal: space.sm, paddingVertical: 4, borderRadius: radius.pill },
  // Grafik bzw. Wochenleiste sitzt unten – beide Halb-Kacheln enden auf gleicher Linie.
  bottom: { marginTop: 'auto', paddingTop: 10 },
  week: { flexDirection: 'row', justifyContent: 'space-between' },
  weekDay: { alignItems: 'center', gap: 5 },
  dotBox: { width: 22, height: 22, alignItems: 'center', justifyContent: 'center' },
  dot: { width: 14, height: 14, borderRadius: 7, borderWidth: 1.5, borderColor: 'rgba(255, 255, 255, 0.16)' },
  halo: { position: 'absolute', width: 22, height: 22, borderRadius: 11, backgroundColor: withAlpha(CORAL, 0.22) },
  weekLabel: { fontSize: 10.5, lineHeight: 13, color: colors.textFaint },
  triple: { flexDirection: 'row', marginTop: 10 },
  col: { flex: 1, alignItems: 'center', gap: 2 },
  divider: { width: 1, backgroundColor: colors.separator },
  visual: { height: 40, alignItems: 'center', justifyContent: 'center', marginBottom: 6 },
  recValue: { fontSize: 21, lineHeight: 25 },
  recLabel: { fontSize: 13 },
  recHint: { fontSize: 12 },
  bars: { flexDirection: 'row', alignItems: 'flex-end', gap: 3.5, height: 28 },
  bar: { width: 6, borderRadius: 3, transformOrigin: 'bottom' },
  bedLine: { position: 'absolute', left: 0, right: 0, height: 1, backgroundColor: withAlpha(SKY, 0.15) },
});
