import { router } from 'expo-router';
import { useId, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Animated, { FadeIn, FadeOut, LinearTransition } from 'react-native-reanimated';
import Svg, { Defs, RadialGradient, Rect, Stop } from 'react-native-svg';

import { LineChart } from '@/components/charts/LineChart';
import { Sparkline } from '@/components/charts/Sparkline';
import {
  Card,
  EmptyState,
  Group,
  Icon,
  PressableScale,
  Row,
  Screen,
  Segmented,
  SkeletonList,
  Text,
  useCountUp,
} from '@/components/ui';
import { useDb } from '@/db';
import { healthDays } from '@/db/health';
import { getProfile } from '@/db/profile';
import { listWeights, toDaily } from '@/db/weights';
import { strengthOverview, workSetsByExercise, type StrengthSummary } from '@/db/workouts';
import { formatSleep, healthAverages, type HealthAverages, type HealthDayValues } from '@/domain/health';
import { formatSets, SET_RANGE, setsPerGroup, untrained, type GroupSets } from '@/domain/muscle-volume';
import { formatKg } from '@/domain/training';
import { addDays } from '@/domain/weight';
import { useHealthSettings } from '@/features/health-settings';
import {
  bmi,
  dayToTime,
  formatSigned,
  formatWeight,
  GAP_DAYS,
  goalEtaRange,
  RANGES,
  rangeStart,
  ratePace,
  smoothTrend,
  weightStats,
  type Range,
} from '@/domain/weight';
import { formatDayCompact, formatMonthRange, fromDayKey, toDayKey } from '@/lib/date';
import { haptic } from '@/lib/haptics';
import { kv } from '@/lib/kv';
import { useLoad } from '@/lib/use-load';
import { useToday } from '@/lib/use-today';
import { areas, colors, radius, space } from '@/theme/tokens';

const BLUE = areas.progress.color;
const DAY_MS = 86_400_000;
/** So viele Übungen zeigt „Kraft“ zuerst – der Rest auf Wunsch. */
const STRENGTH_SHOWN = 4;
/** Die kleine Linie oben zeigt den Trend der letzten Wochen – so viele Messtage höchstens. */
const SPARK_DAYS = 30;
const CHART_KEY = 'bodyos-progress-chart-open';
const dayLabel = (t: number) => formatDayCompact(fromDayKey(new Date(t).toISOString().slice(0, 10)));

type Daily = ReturnType<typeof toDaily>;
type Stats = NonNullable<ReturnType<typeof weightStats>>;

/**
 * Fortschritt in drei klaren Teilen: Gewicht (oben, mit Eintragen-Knopf in der Mitte),
 * Kraft je Übung, Erholung. Jede Zahl sagt dazu, was sie ist.
 */
export default function ProgressScreen() {
  const db = useDb();
  const [range, setRange] = useState<Range>('3M');

  const { lastSyncAt } = useHealthSettings();
  const { data } = useLoad(async () => {
    const day = toDayKey(new Date());
    const [entries, profile, strength, health, workSets] = await Promise.all([
      listWeights(db),
      getProfile(db),
      strengthOverview(db),
      healthDays(db, addDays(day, -34), day),
      workSetsByExercise(db, fromDayKey(addDays(day, -6)).toISOString()),
    ]);
    return { entries, profile, strength, health, volume: setsPerGroup(workSets) };
  }, lastSyncAt ?? '');

  // Über den Tages-Hook: wechselt um Mitternacht, auch wenn der Tab offen bleibt.
  const today = useToday();
  const daily = data ? toDaily(data.entries) : [];
  const stats = weightStats(daily);
  const goal = data?.profile.goalWeightKg ?? null;
  const height = data?.profile.heightCm ?? null;

  return (
    <Screen title="Fortschritt" area="progress">
      {!data ? <SkeletonList heights={[150, 330, 150]} /> : null}

      {data ? <WeightHero stats={stats} daily={daily} /> : null}

      {stats ? (
        <TrendCard daily={daily} stats={stats} goal={goal} height={height} range={range} onRange={setRange} today={today} />
      ) : null}

      {data && data.entries.length > 0 ? (
        <Group>
          <Row
            icon="list"
            area="progress"
            label="Alle Messungen"
            value={`${data.entries.length}`}
            onPress={() => router.push('/gewicht-verlauf')}
          />
        </Group>
      ) : null}

      {data ? <StrengthGroup items={data.strength} /> : null}

      {data && data.strength.length > 0 ? <MuscleGroup list={data.volume} /> : null}

      {data ? <HealthGroup days={data.health} today={today} /> : null}
    </Screen>
  );
}

/** Oben mittig: Trendgewicht, Verlaufslinie und der Knopf zum Eintragen – ohne Rahmen, wie die Ringe auf „Heute“. */
function WeightHero({ stats, daily }: { stats: Stats | null; daily: Daily }) {
  if (!stats) {
    return (
      <View style={styles.hero}>
        <View style={[styles.heroBadge, { backgroundColor: areas.progress.soft }]}>
          <Icon name="scale" size={22} color={BLUE} />
        </View>
        <Text variant="title" align="center">
          Noch kein Gewicht
        </Text>
        <Text variant="callout" tone="muted" align="center" style={styles.heroText}>
          Wieg dich am besten morgens nach dem Aufstehen. Aus deinen Messungen rechnet BODY OS einen ruhigen Trend – ohne
          die täglichen Schwankungen.
        </Text>
        <AddWeightButton />
      </View>
    );
  }
  return <WeightHeroValue stats={stats} daily={daily} />;
}

function WeightHeroValue({ stats, daily }: { stats: Stats; daily: Daily }) {
  const shown = useCountUp(stats.trendKg);
  const pace = ratePace(stats.perWeekPct);
  const spark = smoothTrend(daily).slice(-SPARK_DAYS);
  // Ein Hinweis zum Tempo nur, wenn er etwas Wichtiges sagt – sonst steht hier ruhig das Datum.
  const note =
    pace?.tone === 'warn' ? pace.label : `Zuletzt gewogen ${formatDayCompact(fromDayKey(stats.latest.day))}`;
  return (
    <View style={styles.hero}>
      <HeroGlow />
      <Text variant="overline" style={{ color: BLUE }}>
        Trendgewicht
      </Text>
      <View style={styles.heroValue} accessible accessibilityLabel={`Trendgewicht ${formatWeight(stats.trendKg)} Kilogramm`}>
        <Text variant="metric" style={styles.heroNumber}>
          {formatWeight(shown)}
        </Text>
        <Text variant="title" tone="muted" style={styles.heroUnit}>
          kg
        </Text>
      </View>
      {stats.perWeekKg !== null ? (
        <View style={[styles.pacePill, { backgroundColor: areas.progress.soft }]}>
          <Text variant="caption" style={{ color: BLUE, fontWeight: '600' }}>
            {formatSigned(stats.perWeekKg)} kg pro Woche
          </Text>
        </View>
      ) : null}
      {spark.length >= 2 ? (
        <View style={styles.heroSpark}>
          <Sparkline values={spark} color={BLUE} height={54} minSpan={2} />
        </View>
      ) : null}
      <Text variant="caption" tone="muted" align="center" numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.85} style={styles.heroText}>
        {note}
      </Text>
      <AddWeightButton />
    </View>
  );
}

/** Weicher blauer Schein hinter der großen Zahl. */
function HeroGlow() {
  const id = `glow-${useId().replace(/[^a-zA-Z0-9]/g, '')}`;
  return (
    <View style={styles.glow} pointerEvents="none">
      <Svg width="100%" height="100%">
        <Defs>
          <RadialGradient id={id} cx="50%" cy="50%" rx="50%" ry="50%">
            <Stop offset="0" stopColor={BLUE} stopOpacity={0.2} />
            <Stop offset="1" stopColor={BLUE} stopOpacity={0} />
          </RadialGradient>
        </Defs>
        <Rect width="100%" height="100%" fill={`url(#${id})`} />
      </Svg>
    </View>
  );
}

/** Der eine Knopf der Seite: mittig, dezent, immer an derselben Stelle. */
function AddWeightButton() {
  return (
    <PressableScale
      accessibilityRole="button"
      accessibilityLabel="Gewicht eintragen"
      onPress={() => {
        haptic.select();
        router.push('/gewicht');
      }}
      style={styles.addButton}
      pressedStyle={styles.addButtonPressed}>
      <Icon name="plus" size={15} color={colors.accent} />
      <Text variant="callout" style={styles.addLabel}>
        Gewicht eintragen
      </Text>
    </PressableScale>
  );
}

function TrendCard({
  daily,
  stats,
  goal,
  height,
  range,
  onRange,
  today,
}: {
  daily: Daily;
  stats: Stats;
  goal: number | null;
  height: number | null;
  range: Range;
  onRange: (r: Range) => void;
  today: string;
}) {
  const trend = smoothTrend(daily);
  const from = rangeStart(range, today);
  const idx = daily.map((_, i) => i).filter((i) => from === null || daily[i].day >= from);
  const points = idx.map((i) => ({ t: dayToTime(daily[i].day), y: daily[i].kg }));
  const line = idx.map((i) => ({ t: dayToTime(daily[i].day), y: trend[i] }));
  // Eine einzelne Messung ergibt keine Kurve – dann lieber ein ruhiger Satz statt eines verlorenen Punkts.
  const enough = daily.length >= 2;
  // Die Kurve nur auf Wunsch – zu sehen sind erst einmal die drei Zahlen.
  const [open, setOpen] = useState(() => kv.get(CHART_KEY) === '1');
  const toggle = () => {
    haptic.select();
    kv.set(CHART_KEY, open ? '0' : '1');
    setOpen(!open);
  };

  return (
    <Card area="progress">
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={open ? 'Verlauf zuklappen' : 'Verlauf aufklappen'}
        accessibilityState={{ expanded: open }}
        onPress={toggle}
        hitSlop={8}
        style={styles.chartHeader}>
        <View style={[styles.chartBadge, { backgroundColor: areas.progress.soft }]}>
          <Icon name="progress" size={15} color={BLUE} />
        </View>
        <Text variant="overline" style={styles.chartLabel}>
          Verlauf
        </Text>
        <Icon name={open ? 'up' : 'down'} size={14} color={colors.textFaint} />
      </Pressable>
      {!open ? null : enough ? (
        <Animated.View entering={FadeIn.duration(220)} exiting={FadeOut.duration(150)}>
          <View style={{ marginTop: space.xs }}>
            <Segmented
              options={RANGES.map((r) => ({ value: r, label: r }))}
              value={range}
              onChange={onRange}
              color={BLUE}
              accessibilityLabel="Zeitraum"
            />
          </View>
          {points.length >= 2 ? (
            <>
              <LineChart
                points={points}
                line={line}
                color={BLUE}
                goal={goal}
                formatY={(v) => `${formatWeight(v)} kg`}
                formatT={dayLabel}
                animationKey={range}
                gapMs={GAP_DAYS * DAY_MS}
                legend={{ points: 'Messung', line: 'Trend' }}
              />
            </>
          ) : (
            <Text variant="callout" tone="muted" style={styles.chartEmpty} align="center">
              Zu wenige Messungen in diesem Zeitraum.
            </Text>
          )}
        </Animated.View>
      ) : (
        <Text variant="callout" tone="faint" style={styles.chartEmpty} align="center">
          Ab der zweiten Messung entsteht hier deine Kurve.
        </Text>
      )}

      <Animated.View layout={LinearTransition.duration(240)} style={[styles.stats, open && styles.statsOpen]}>
        <Stat
          label="Seit Start"
          value={enough ? `${formatSigned(stats.totalChangeKg)} kg` : '–'}
          hint={enough ? `ab ${formatDayCompact(fromDayKey(stats.first.day))}` : 'ab 2. Messung'}
        />
        <GoalTile trendKg={stats.trendKg} goal={goal} perWeekKg={stats.perWeekKg} today={today} />
        <Stat
          label="BMI"
          value={height ? formatWeight(bmi(stats.trendKg, height)) : '–'}
          hint={height ? 'vom Trend' : 'Größe fehlt'}
          onPress={height ? undefined : () => router.push({ pathname: '/profil', params: { bereich: 'du' } })}
        />
      </Animated.View>
    </Card>
  );
}

function GoalTile({
  trendKg,
  goal,
  perWeekKg,
  today,
}: {
  trendKg: number;
  goal: number | null;
  perWeekKg: number | null;
  today: string;
}) {
  if (goal === null) {
    return <Stat label="Ziel" value="Festlegen" hint="für Prognose" onPress={() => router.push({ pathname: '/profil', params: { bereich: 'ziel' } })} accent />;
  }
  const eta = goalEtaRange(trendKg, goal, perWeekKg, today);
  const left = Math.abs(trendKg - goal);
  return (
    <Stat
      label={eta?.weeks === 0 ? `Ziel ${formatWeight(goal)}` : `Noch bis ${formatWeight(goal)}`}
      value={eta?.weeks === 0 ? 'Erreicht' : `${formatWeight(left)} kg`}
      hint={eta ? (eta.weeks === 0 ? 'Stark.' : formatMonthRange(fromDayKey(eta.early), fromDayKey(eta.late))) : 'Prognose folgt'}
      onPress={() => router.push({ pathname: '/profil', params: { bereich: 'ziel' } })}
    />
  );
}

function Stat({
  label,
  value,
  hint,
  onPress,
  accent,
}: {
  label: string;
  value: string;
  hint: string;
  onPress?: () => void;
  accent?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole={onPress ? 'button' : undefined}
      disabled={!onPress}
      onPress={() => {
        haptic.select();
        onPress?.();
      }}
      style={({ pressed }) => [styles.stat, pressed && styles.statPressed]}>
      <Text variant="caption" tone="muted" numberOfLines={1}>
        {label}
      </Text>
      <Text variant="metricSmall" numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75} style={[styles.statValue, accent && { color: BLUE }]}>
        {value}
      </Text>
      <Text variant="caption" tone="faint" numberOfLines={1}>
        {hint}
      </Text>
    </Pressable>
  );
}

/** Kraft je Übung: aktuelles geschätztes Maximum und die Veränderung seit der ersten Einheit. */
function StrengthGroup({ items }: { items: StrengthSummary[] }) {
  const [all, setAll] = useState(false);
  if (items.length === 0) {
    return (
      <Group title="Kraft">
        <View style={styles.emptyBox}>
          <EmptyState
            icon="training"
            area="training"
            message="Nach deinen ersten Trainings steht hier je Übung, wie viel du etwa schaffst und wie es sich entwickelt."
          />
        </View>
      </Group>
    );
  }
  const shown = all ? items : items.slice(0, STRENGTH_SHOWN);
  const more = items.length - STRENGTH_SHOWN;
  return (
    <Group
      title="Kraft"
      footer="Rechts: geschätztes Maximum für eine Wiederholung aus dem besten Satz deiner letzten Einheit – und die Veränderung seit der ersten.">
      {shown.map((s) => (
        <StrengthRow key={s.exerciseId} s={s} />
      ))}
      {more > 0 ? (
        <Pressable
          accessibilityRole="button"
          onPress={() => {
            haptic.select();
            setAll((v) => !v);
          }}
          style={({ pressed }) => [styles.row, pressed && styles.pressed]}>
          <Text variant="body" tone="accent" style={{ flex: 1 }}>
            {all ? 'Weniger zeigen' : `Alle ${items.length} Übungen`}
          </Text>
          <Icon name={all ? 'up' : 'down'} size={13} color={colors.textFaint} />
        </Pressable>
      ) : null}
    </Group>
  );
}

function StrengthRow({ s }: { s: StrengthSummary }) {
  const change = s.firstE1rm > 0 ? ((s.lastE1rm - s.firstE1rm) / s.firstE1rm) * 100 : 0;
  const pct = Math.round(change);
  // Den Bestwert nur nennen, wenn er wirklich höher liegt (z. B. nach einer Pause) – sonst steht dieselbe Zahl doppelt da.
  const best = s.bestE1rm - s.lastE1rm >= 1 ? `Bestwert ${formatKg(Math.round(s.bestE1rm))} kg · ` : '';
  return (
    <Pressable
      accessibilityRole="link"
      onPress={() => {
        haptic.select();
        router.push({ pathname: '/uebung/[id]', params: { id: s.exerciseId } });
      }}
      style={({ pressed }) => [styles.row, styles.rowTall, pressed && styles.pressed]}>
      <View style={{ flex: 1, gap: 2 }}>
        <Text variant="headline" numberOfLines={1}>
          {s.name}
        </Text>
        <Text variant="caption" tone="muted" numberOfLines={1}>
          {best}
          {s.sessions} {s.sessions === 1 ? 'Einheit' : 'Einheiten'}
        </Text>
      </View>
      <View style={{ alignItems: 'flex-end', gap: 2 }}>
        <Text variant="headline" style={styles.tabular}>
          {formatKg(Math.round(s.lastE1rm))} kg
        </Text>
        {s.sessions > 1 ? (
          <ChangePill pct={pct} />
        ) : (
          <Text variant="caption" tone="faint">
            Start
          </Text>
        )}
      </View>
      <Icon name="chevron" size={13} color={colors.textFaint} />
    </Pressable>
  );
}

/** Veränderung in Prozent: grün, wenn mehr – sonst neutral grau, ohne Wertung. */
function ChangePill({ pct }: { pct: number }) {
  const up = pct > 0;
  return (
    <View style={[styles.changePill, { backgroundColor: up ? colors.accentSoft : colors.surface2 }]}>
      <Text variant="caption" style={[styles.tabular, { color: up ? colors.accent : colors.textMuted, fontWeight: '600' }]}>
        {pct === 0 ? '± 0 %' : `${up ? '+' : '−'}${Math.abs(pct)} %`}
      </Text>
    </View>
  );
}

/** Skala der Balken: 0 bis gut über dem Richtwert, damit „viel“ nicht am Rand klebt. */
const VOLUME_SCALE = SET_RANGE.max * 1.25;

/**
 * Sätze je Muskelgruppe der letzten 7 Tage – ruhig, ohne Ampel. Der helle Bereich im Balken zeigt
 * den üblichen Richtwert für Muskelaufbau; ob du darin liegen willst, hängt von deinem Ziel ab.
 */
function MuscleGroup({ list }: { list: GroupSets[] }) {
  const none = untrained(list);
  const from = (SET_RANGE.min / VOLUME_SCALE) * 100;
  const width = ((SET_RANGE.max - SET_RANGE.min) / VOLUME_SCALE) * 100;
  return (
    <Group
      title="Sätze je Muskel · 7 Tage"
      footer={`Abgeschlossene Arbeitssätze ohne Kardio und Dehnen: Hauptmuskel zählt voll, mitarbeitende Muskeln halb. Heller Bereich: etwa ${SET_RANGE.min}–${SET_RANGE.max} Sätze pro Woche, ein üblicher Richtwert für Muskelaufbau.`}>
      {list.length === 0 ? (
        <View style={styles.emptyRow}>
          <Text variant="callout" tone="muted">
            In den letzten 7 Tagen ist kein Training eingetragen.
          </Text>
        </View>
      ) : null}
      {list.map((g) => (
        <View key={g.group} style={[styles.row, styles.volumeRow]} accessible accessibilityLabel={`${g.group}: ${formatSets(g.sets)} Sätze`}>
          <Text variant="callout" numberOfLines={1} style={styles.muscleName}>
            {g.group}
          </Text>
          <View style={styles.volumeTrack}>
            <View style={[styles.volumeZone, { left: `${from}%`, width: `${width}%` }]} />
            <View style={[styles.volumeFill, { width: `${Math.min(100, (g.sets / VOLUME_SCALE) * 100)}%` }]} />
          </View>
          <Text variant="callout" style={[styles.tabular, styles.volumeValue]}>
            {formatSets(g.sets)}
          </Text>
        </View>
      ))}
      {list.length > 0 && none.length > 0 ? (
        <View style={styles.emptyRow}>
          <Text variant="caption" tone="faint">
            Ohne Satz: {none.join(', ')}
          </Text>
        </View>
      ) : null}
    </Group>
  );
}

/** Erholung & Alltag: Schnitt der letzten 7 Tage, daneben die 4 Wochen davor – ohne Bewertung. */
function HealthGroup({ days, today }: { days: HealthDayValues[]; today: string }) {
  const weekFrom = addDays(today, -6);
  const w = healthAverages(days.filter((d) => d.day >= weekFrom));
  const b = healthAverages(days.filter((d) => d.day < weekFrom));
  const rows: { key: keyof HealthAverages; label: string; fmt: (n: number) => string; change?: boolean }[] = [
    { key: 'sleepMin', label: 'Schlaf', fmt: (n) => `${formatSleep(n)} h` },
    { key: 'steps', label: 'Schritte', fmt: (n) => Math.round(n).toLocaleString('de-DE'), change: true },
    { key: 'restingHr', label: 'Ruhepuls', fmt: (n) => `${Math.round(n)} /min` },
    { key: 'hrvMs', label: 'HRV', fmt: (n) => `${Math.round(n)} ms` },
  ];
  const shown = rows.filter((r) => w[r.key] != null);
  if (!shown.length) return null;
  return (
    <Group title="Erholung & Alltag" footer="Groß: Schnitt der letzten 7 Tage. Klein: die 4 Wochen davor. Aus Apple Health und deinen Einträgen.">
      {shown.map((r) => {
        const now = w[r.key] as number;
        const before = b[r.key];
        return (
          <View key={r.key} style={styles.row}>
            <Text variant="body" style={{ flex: 1 }}>
              {r.label}
            </Text>
            {r.change && before ? <ChangePill pct={Math.round(((now - before) / before) * 100)} /> : null}
            {before != null ? (
              <Text variant="caption" tone="faint" style={styles.tabular}>
                davor {r.fmt(before)}
              </Text>
            ) : null}
            <Text variant="headline" style={[styles.value, styles.tabular]}>
              {r.fmt(now)}
            </Text>
          </View>
        );
      })}
    </Group>
  );
}

const styles = StyleSheet.create({
  hero: { alignItems: 'center', gap: space.xs, paddingTop: space.sm, paddingBottom: space.sm },
  glow: { position: 'absolute', top: -30, alignSelf: 'center', width: 300, height: 190 },
  heroSpark: { width: '100%', maxWidth: 300, marginTop: space.sm },
  heroUnit: { fontSize: 22 },
  heroBadge: {
    width: 48,
    height: 48,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: space.xs,
  },
  heroValue: { flexDirection: 'row', alignItems: 'baseline', gap: space.xs },
  heroNumber: { fontSize: 60, lineHeight: 66, letterSpacing: -2 },
  heroText: { maxWidth: 320 },
  addButton: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'center',
    gap: 6,
    height: 42,
    paddingHorizontal: 20,
    marginTop: space.sm,
    borderRadius: radius.pill,
    borderCurve: 'continuous',
    backgroundColor: colors.accentSoft,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(94, 224, 160, 0.35)',
  },
  pacePill: { paddingHorizontal: 10, paddingVertical: 3, borderRadius: radius.pill },
  changePill: { paddingHorizontal: 8, paddingVertical: 2, borderRadius: radius.pill },
  addButtonPressed: { backgroundColor: 'rgba(94, 224, 160, 0.24)' },
  addLabel: { color: colors.accent, fontWeight: '600' },
  chartHeader: { flexDirection: 'row', alignItems: 'center', gap: 9 },
  chartBadge: { width: 24, height: 24, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  chartLabel: { color: BLUE, flex: 1, fontSize: 11, letterSpacing: 1.1 },
  chartEmpty: { paddingVertical: space.xl },
  stats: { flexDirection: 'row', gap: 8, marginTop: space.sm },
  statsOpen: { marginTop: space.md },
  // Drei kleine Flächen: Beschriftung, Wert, Hinweis – mittig.
  stat: {
    flex: 1,
    gap: 3,
    alignItems: 'center',
    paddingVertical: 12,
    paddingHorizontal: 6,
    borderRadius: 16,
    borderCurve: 'continuous',
    backgroundColor: 'rgba(255, 255, 255, 0.035)',
  },
  statPressed: { backgroundColor: 'rgba(255, 255, 255, 0.07)' },
  statValue: { fontSize: 18, lineHeight: 23 },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: 50, paddingHorizontal: space.lg },
  rowTall: { minHeight: 58, paddingVertical: space.sm },
  emptyRow: { paddingHorizontal: space.lg, paddingVertical: space.md },
  emptyBox: { padding: space.lg },
  pressed: { backgroundColor: colors.surfacePressed },
  value: { minWidth: 84, textAlign: 'right' },
  tabular: { fontVariant: ['tabular-nums'] },
  volumeRow: { minHeight: 42 },
  muscleName: { width: 96 },
  volumeTrack: { flex: 1, height: 6, borderRadius: 3, backgroundColor: colors.surface2, overflow: 'hidden' },
  volumeZone: { position: 'absolute', top: 0, bottom: 0, backgroundColor: 'rgba(255, 255, 255, 0.09)' },
  volumeFill: { height: '100%', borderRadius: 3, backgroundColor: BLUE },
  volumeValue: { minWidth: 32, textAlign: 'right' },
});
