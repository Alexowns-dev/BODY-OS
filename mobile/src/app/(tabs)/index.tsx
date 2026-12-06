import { router, useFocusEffect, type Href } from 'expo-router';
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import Animated, { FadeInDown, LinearTransition } from 'react-native-reanimated';

import { Rings } from '@/components/charts/Rings';
import { Sparkline } from '@/components/charts/Sparkline';
import { Card, HeroDivider, Icon, Screen, SkeletonList, Text } from '@/components/ui';
import { useDb } from '@/db';
import type { PlanSessionInfo } from '@/db/plan';
import { startWorkout } from '@/db/workouts';
import { COMEBACK_WEEKS } from '@/domain/comeback';
import { ringDetail, ringView, type RingDetail, type RingInput, type RingView } from '@/domain/rings';
import { formatSigned, formatWeight } from '@/domain/weight';
import { RING_COLOR, useRingSettings } from '@/features/ring-settings';
import { needsWelcome } from '@/features/first-run';
import { useHealthSettings } from '@/features/health-settings';
import { loadToday, type TodayData } from '@/features/today';
import { formatDayLong, formatMonthRange, fromDayKey, toDayKey } from '@/lib/date';
import { haptic } from '@/lib/haptics';
import { kv } from '@/lib/kv';
import { useLoad } from '@/lib/use-load';
import { areas, colors, radius, space } from '@/theme/tokens';

/** Farbe je Kennzahl – gleiche Farbe in Ring, Legende und Essen-Tab. */
const TONE: Record<RingView['tone'], string> = { ...RING_COLOR, over: colors.warn };

const HREF: Record<RingView['metric'], Href> = {
  kcal: '/essen',
  protein: '/essen',
  carbs: '/essen',
  fat: '/essen',
  fiber: '/essen',
  training: '/training',
  sleep: '/schlaf',
  steps: '/einstellungen/apple-health',
};

/** Dezentes, gestaffeltes Einblenden der Karten beim ersten Öffnen. */
function Reveal({ i, children }: { i: number; children: ReactNode }) {
  // `layout`: klappen die Ringe auf, gleiten die Karten weich nach unten statt zu springen.
  return (
    <Animated.View entering={FadeInDown.duration(420).delay(80 + i * 60)} layout={LinearTransition.duration(420)}>
      {children}
    </Animated.View>
  );
}

export default function TodayScreen() {
  const db = useDb();
  // Nach jedem Abgleich mit Apple Health neu laden (Schritte, Schlaf).
  const { lastSyncAt } = useHealthSettings();
  const { data } = useLoad(() => loadToday(db), lastSyncAt ?? '');

  // Solange gar nichts eingetragen ist: erst das Willkommen-Fenster, damit Ziele und Coach etwas haben.
  // Bei jedem Zurückkommen auf „Heute“ geprüft – z. B. nach „Wiederherstellen“ ohne Sicherung.
  useFocusEffect(
    useCallback(() => {
      let active = true;
      void needsWelcome(db).then((need) => {
        if (need && active) router.push({ pathname: '/profil', params: { start: '1' } });
      });
      return () => {
        active = false;
      };
    }, [db]),
  );

  return (
    <Screen title="Heute" area="today" eyebrow={formatDayLong(new Date())} showSettings>
      {data ? (
        <>
          <DayRings d={data} />
          <HeroDivider area="today" afterOpen />
          <Reveal i={1}>
            <BriefCard d={data} />
          </Reveal>
          {data.activeWorkoutId ? (
            <Reveal i={2}>
              <ActiveWorkout id={data.activeWorkoutId} />
            </Reveal>
          ) : data.nextSession && !data.trainedToday ? (
            <Reveal i={2}>
              <NextSession session={data.nextSession} />
            </Reveal>
          ) : null}
          <Reveal i={3}>
            <WeightCard d={data} />
          </Reveal>
          <Reveal i={4}>
            <ComebackCard d={data} />
          </Reveal>
        </>
      ) : (
        <SkeletonList heights={[180, 130, 84]} />
      )}
    </Screen>
  );
}

/** Goldener Schnitt: Ring : Legende ≈ 1 : 1,618 der Breite. */
const PHI_MINOR = 0.382;

const CELEBRATED_KEY = 'rings.celebrated';

/** Feine Linie zwischen Ringen und Kacheln, die zu den Rändern hin ausblendet – trennt, ohne zu rahmen. */
/**
 * Die Ringe liegen direkt auf dem Hintergrund – das Erste, was du siehst. Auswahl im Profil.
 * Kleines Easter Egg: Antippen lässt alle Ringe kurz auf voll fahren (mit Vibration) und wieder zurück.
 */
function DayRings({ d }: { d: TodayData }) {
  const { width } = useWindowDimensions();
  const metrics = useRingSettings();
  const [boost, setBoost] = useState(0);
  const inner = Math.min(width, 640) - space.lg * 2;
  const ringSize = Math.round(Math.max(112, Math.min(156, inner * PHI_MINOR)));
  const input: RingInput = {
    food: d.food,
    targets: d.targets,
    workoutsThisWeek: d.workoutsThisWeek,
    trainingGoal: d.trainingDays,
    trainedToday: d.trainedToday,
    sleepMinutes: d.sleepMinutes,
    sleepGoalMinutes: d.sleepGoalMinutes,
    steps: d.steps,
    stepsGoal: d.stepsGoal,
  };
  const views = metrics.map((m) => ringView(m, input));
  const celebrate = useCelebration(metrics.map((m) => ringDetail(m, input)));
  const stroke = Math.round(ringSize * (views.length >= 4 ? 0.075 : views.length === 3 ? 0.095 : 0.11));
  return (
    <View style={styles.hero}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Tagesringe"
        onPress={() => {
          haptic.select();
          setBoost((b) => b + 1);
          // Vibration genau dann, wenn die Ringe voll sind.
          setTimeout(() => haptic.success(), 400);
        }}>
        <Rings
          size={ringSize}
          stroke={stroke}
          gap={3}
          boost={boost}
          rings={views.map((v) => ({ progress: v.progress, color: TONE[v.tone], celebrate: celebrate.includes(v.metric) }))}
        />
      </Pressable>
      <View style={[styles.legend, views.length >= 4 && { gap: space.sm }]}>
        {views.map((v) => (
          <Legend key={v.metric} view={v} />
        ))}
      </View>
    </View>
  );
}

/**
 * Welche Ringe heute zum ersten Mal voll sind: genau einmal pro Tag und Ring
 * kurz aufleuchten lassen und spürbar einrasten.
 */
function useCelebration(details: RingDetail[]): string[] {
  const key = details
    .filter((x) => x.achieved)
    .map((x) => x.metric)
    .join(',');
  // Bei neuen Erfolgen einmal nachsehen, was heute schon gefeiert wurde (Muster „State bei Prop-Änderung anpassen“).
  const [seen, setSeen] = useState<{ key: string; fresh: string[] }>({ key: '', fresh: [] });
  if (seen.key !== key) {
    const today = toDayKey(new Date());
    const [day, list] = (kv.get(CELEBRATED_KEY) ?? '').split('|');
    const done = day === today && list ? list.split(',') : [];
    setSeen({ key, fresh: key ? key.split(',').filter((m) => !done.includes(m)) : [] });
  }
  useEffect(() => {
    if (seen.fresh.length === 0) return;
    const today = toDayKey(new Date());
    const [day, list] = (kv.get(CELEBRATED_KEY) ?? '').split('|');
    const done = day === today && list ? list.split(',') : [];
    kv.set(CELEBRATED_KEY, `${today}|${[...new Set([...done, ...seen.fresh])].join(',')}`);
    const timer = setTimeout(() => haptic.snap(), 950);
    return () => clearTimeout(timer);
  }, [seen]);
  return seen.fresh;
}

function Legend({ view }: { view: RingView }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${view.label}: ${view.value} ${view.suffix ?? ''}`}
      onPress={() => {
        haptic.select();
        router.push(HREF[view.metric]);
      }}
      style={({ pressed }) => [styles.legendRow, pressed && { opacity: 0.6 }]}>
      <View style={[styles.legendBar, { backgroundColor: TONE[view.tone] }, view.missing && { opacity: 0.35 }]} />
      <View style={{ flex: 1 }}>
        <Text variant="metricSmall" numberOfLines={1} tone={view.missing ? 'faint' : 'default'}>
          {view.value}
          {view.suffix ? (
            <Text variant="callout" tone="muted">
              {' '}
              {view.suffix}
            </Text>
          ) : null}
        </Text>
        <Text variant="caption" tone="muted" numberOfLines={1}>
          {view.label}
        </Text>
      </View>
    </Pressable>
  );
}

/** Begrüßung plus ein Wochenmuster – die Tageszahlen stehen schon in den Ringen darüber. */
function BriefCard({ d }: { d: TodayData }) {
  return (
    <Card label="Coach" icon="coach" area="coach" onPress={() => router.push('/coach')}>
      <Text variant="headline">{d.greeting}</Text>
      <Text variant="callout" style={styles.insight}>
        {d.insight.text}
      </Text>
    </Card>
  );
}

function ActiveWorkout({ id }: { id: string }) {
  return (
    <Card
      label="Training läuft"
      icon="timer"
      area="training"
      onPress={() => router.push({ pathname: '/einheit/[id]', params: { id } })}>
      <Text variant="headline">Weiter zu deinen Sätzen</Text>
    </Card>
  );
}

/** Nächste Einheit aus dem Plan – ein Tap startet sie. Kein „verpasst“: die Rotation wartet einfach. */
function NextSession({ session }: { session: PlanSessionInfo }) {
  const db = useDb();
  const start = async () => {
    haptic.impact();
    const id = await startWorkout(db, { templateId: session.templateId });
    router.push({ pathname: '/einheit/[id]', params: { id } });
  };
  return (
    <Card label="Nächste Einheit" icon="training" area="training">
      <View style={styles.sessionRow}>
        <View style={{ flex: 1, gap: 2 }}>
          <Text variant="headline">{session.name}</Text>
          <Text variant="caption" tone="muted" numberOfLines={1}>
            {session.exerciseNames.length} Übungen · ca. {session.minutes} Min
          </Text>
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${session.name} starten`}
          hitSlop={8}
          onPress={start}
          style={({ pressed }) => [styles.play, pressed && { opacity: 0.7, transform: [{ scale: 0.96 }] }]}>
          <Icon name="play" size={18} color={colors.onAccent} />
        </Pressable>
      </View>
    </Card>
  );
}

function WeightCard({ d }: { d: TodayData }) {
  const w = d.weight;
  const blue = areas.progress.color;
  if (!w) {
    return (
      <Card label="Gewicht" icon="scale" area="progress" onPress={() => router.push('/gewicht')}>
        <Text variant="headline">Erste Messung eintragen</Text>
        <Text variant="callout" tone="muted">
          Morgens nach dem Aufstehen – daraus entsteht dein Trend.
        </Text>
      </Card>
    );
  }
  const goalText =
    d.goalWeightKg !== null
      ? `Ziel ${formatWeight(d.goalWeightKg)} kg${
          d.goalEtaDay ? ` · ca. ${formatMonthRange(fromDayKey(d.goalEtaDay), fromDayKey(d.goalEtaLateDay ?? d.goalEtaDay))}` : ''
        }`
      : null;
  return (
    <Card label="Gewicht" icon="scale" area="progress" onPress={() => router.push('/fortschritt')}>
      <View style={styles.weightRow}>
        <Text variant="metricSmall">
          {formatWeight(w.trendKg)}
          <Text variant="callout" tone="muted">
            {' '}
            kg
          </Text>
        </Text>
        {w.perWeekKg !== null ? (
          <View style={[styles.pill, { backgroundColor: areas.progress.soft }]}>
            <Text variant="caption" style={{ color: blue }}>
              {formatSigned(w.perWeekKg)} kg/Woche
            </Text>
          </View>
        ) : null}
      </View>
      {d.weightSeries.length >= 2 ? <Sparkline values={d.weightSeries} color={blue} /> : null}
      {/* Nach dem Wiegen: Ausreißer gleich einordnen – sonst das Ziel. */}
      {d.weightNote ? (
        <Text variant="caption" tone="muted" style={{ lineHeight: 17 }}>
          {d.weightNote}
        </Text>
      ) : goalText ? (
        <Text variant="caption" tone="muted">
          {goalText}
        </Text>
      ) : null}
    </Card>
  );
}

function ComebackCard({ d }: { d: TodayData }) {
  const c = d.comeback;
  const active = c ? c.perWeek.filter((n) => n > 0).length : 0;
  return (
    <Card label="Comeback" icon="flag" area="today">
      <View style={styles.comebackHead}>
        <Text variant="headline">{c ? `Woche ${c.week} von ${COMEBACK_WEEKS}` : 'Startet mit dem ersten Training'}</Text>
        {c ? (
          <Text variant="caption" tone="muted">
            {active} {active === 1 ? 'Woche' : 'Wochen'} aktiv
          </Text>
        ) : null}
      </View>
      <View
        style={styles.weeks}
        accessible
        accessibilityLabel={c ? `Woche ${c.week} von ${COMEBACK_WEEKS}` : 'Noch nicht gestartet'}>
        {Array.from({ length: COMEBACK_WEEKS }, (_, i) => {
          const trained = (c?.perWeek[i] ?? 0) > 0;
          const current = c ? i === c.week - 1 : false;
          return <View key={i} style={[styles.week, trained && styles.weekDone, current && !trained && styles.weekNow]} />;
        })}
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  hero: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.xl,
    paddingTop: space.xs,
    paddingBottom: space.md,
  },
  legend: { flex: 1, gap: space.md },
  legendRow: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  legendBar: { width: 3, height: 32, borderRadius: 2 },
  // Punkt sitzt mittig auf der ersten Textzeile (Zeilenhöhe 20 → 7 px Abstand bei 6 px Punkt).
  insight: { color: colors.textMuted, lineHeight: 21 },
  sessionRow: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  play: {
    width: 44,
    height: 44,
    borderRadius: radius.pill,
    backgroundColor: colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  weightRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.sm },
  pill: { paddingHorizontal: space.sm, paddingVertical: 4, borderRadius: radius.pill },
  comebackHead: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: space.sm },
  weeks: { flexDirection: 'row', gap: 4, marginTop: space.xs },
  week: { flex: 1, height: 6, borderRadius: radius.pill, backgroundColor: colors.border },
  weekDone: { backgroundColor: areas.today.color },
  weekNow: { backgroundColor: areas.today.soft, borderWidth: 1, borderColor: areas.today.color },
});
