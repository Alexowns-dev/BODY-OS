import { router, type Href } from 'expo-router';
import { Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';

import { Rings } from '@/components/charts/Rings';
import { Sparkline } from '@/components/charts/Sparkline';
import { Card, Icon, Screen, Text } from '@/components/ui';
import { useDb } from '@/db';
import type { PlanSessionInfo } from '@/db/plan';
import { startWorkout } from '@/db/workouts';
import { COMEBACK_WEEKS } from '@/domain/comeback';
import { formatKcal } from '@/domain/nutrition';
import { formatSigned, formatWeight } from '@/domain/weight';
import type { BriefLine } from '@/domain/brief';
import { loadToday, type TodayData } from '@/features/today';
import { formatDayLong, formatMonthYear, fromDayKey } from '@/lib/date';
import { haptic } from '@/lib/haptics';
import { useLoad } from '@/lib/use-load';
import { areas, colors, radius, space } from '@/theme/tokens';

/** Ring-Farben: Kalorien (Essen-Gelb), Protein (Grün), Training (Orange). */
const RING = { kcal: areas.food.color, protein: areas.today.color, training: areas.training.color } as const;

/** Heute: deine Tagesringe, die Ansage vom Coach, dein Gewichtstrend. Details liegen in den Tabs. */
export default function TodayScreen() {
  const db = useDb();
  const { data } = useLoad(() => loadToday(db));

  return (
    <Screen title="Heute" area="today" eyebrow={formatDayLong(new Date())} showSettings>
      {data ? (
        <>
          <DayRings d={data} />
          <BriefCard d={data} />
          {data.activeWorkoutId ? (
            <ActiveWorkout id={data.activeWorkoutId} />
          ) : data.nextSession && !data.trainedToday ? (
            <NextSession session={data.nextSession} />
          ) : null}
          <WeightCard d={data} />
          <ComebackCard d={data} />
        </>
      ) : (
        <View style={{ height: 480 }} />
      )}
    </Screen>
  );
}

/** Goldener Schnitt: Ring : Legende ≈ 1 : 1,618 der Kartenbreite. */
const PHI_MINOR = 0.382;

function DayRings({ d }: { d: TodayData }) {
  const { width } = useWindowDimensions();
  const inner = Math.min(width, 640) - space.lg * 4; // Bildschirmrand + Kartenpolster
  const ringSize = Math.round(Math.max(108, Math.min(150, inner * PHI_MINOR)));
  const t = d.targets;
  const goal = d.trainingDays;
  const kcalLeft = t ? t.kcal - d.food.kcal : null;
  const over = kcalLeft !== null && kcalLeft < 0;
  return (
    <View style={styles.hero}>
      <Rings
        size={ringSize}
        stroke={Math.round(ringSize * 0.095)}
        gap={3}
        rings={[
          { progress: t ? d.food.kcal / t.kcal : 0, color: over ? colors.warn : RING.kcal },
          { progress: t ? d.food.proteinG / t.proteinG : 0, color: RING.protein },
          { progress: goal ? d.workoutsThisWeek / goal : d.trainedToday ? 1 : 0, color: RING.training },
        ]}
      />
      <View style={styles.legend}>
        <Legend
          color={over ? colors.warn : RING.kcal}
          label={over ? 'kcal drüber' : t ? 'kcal übrig' : 'kcal gegessen'}
          value={kcalLeft !== null ? formatKcal(Math.abs(kcalLeft)) : formatKcal(d.food.kcal)}
          href="/essen"
        />
        <Legend
          color={RING.protein}
          label="Protein"
          value={t ? `${Math.round(d.food.proteinG)}` : `${Math.round(d.food.proteinG)} g`}
          suffix={t ? `/ ${t.proteinG} g` : undefined}
          href="/essen"
        />
        <Legend
          color={RING.training}
          label={d.trainedToday ? 'Training · heute ✓' : 'Training diese Woche'}
          value={String(d.workoutsThisWeek)}
          suffix={goal ? `/ ${goal}` : undefined}
          href="/training"
        />
      </View>
    </View>
  );
}

function Legend({
  color,
  label,
  value,
  suffix,
  href,
}: {
  color: string;
  label: string;
  value: string;
  suffix?: string;
  href: Href;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${label}: ${value} ${suffix ?? ''}`}
      onPress={() => {
        haptic.select();
        router.push(href);
      }}
      style={({ pressed }) => [styles.legendRow, pressed && { opacity: 0.6 }]}>
      <View style={[styles.legendBar, { backgroundColor: color }]} />
      <View style={{ flex: 1 }}>
        <Text variant="metricSmall" numberOfLines={1}>
          {value}
          {suffix ? (
            <Text variant="callout" tone="muted">
              {' '}
              {suffix}
            </Text>
          ) : null}
        </Text>
        <Text variant="caption" tone="muted" numberOfLines={1}>
          {label}
        </Text>
      </View>
    </Pressable>
  );
}

const LINE_COLOR: Record<BriefLine['kind'], string> = {
  training: RING.training,
  food: RING.protein,
  weight: areas.progress.color,
};

function BriefCard({ d }: { d: TodayData }) {
  return (
    <Card label="Coach" icon="coach" area="coach" onPress={() => router.push('/coach')}>
      <Text variant="title">{d.brief.greeting}</Text>
      <View style={styles.lines}>
        {d.brief.lines.map((l) => (
          <View key={l.kind} style={styles.line}>
            <View style={[styles.dot, { backgroundColor: LINE_COLOR[l.kind] }]} />
            <Text variant="callout" style={styles.lineText}>
              {l.text}
            </Text>
          </View>
        ))}
      </View>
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
      ? `Ziel ${formatWeight(d.goalWeightKg)} kg${d.goalEtaDay ? ` · ca. ${formatMonthYear(fromDayKey(d.goalEtaDay))}` : ''}`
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
      {goalText ? (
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
    padding: space.lg,
    backgroundColor: colors.surface,
    borderRadius: radius.card,
    borderCurve: 'continuous',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
  },
  legend: { flex: 1, gap: space.md },
  legendRow: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  legendBar: { width: 3, alignSelf: 'stretch', borderRadius: 2 },
  lines: { gap: space.sm, marginTop: space.xs },
  line: { flexDirection: 'row', gap: space.md },
  // Punkt sitzt mittig auf der ersten Textzeile (Zeilenhöhe 20 → 7 px Abstand bei 6 px Punkt).
  dot: { width: 6, height: 6, borderRadius: 3, marginTop: 7 },
  lineText: { flex: 1, color: colors.textMuted, lineHeight: 21 },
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
