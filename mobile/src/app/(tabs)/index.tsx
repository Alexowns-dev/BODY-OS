import { router, type Href } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';

import { Rings } from '@/components/charts/Rings';
import { Sparkline } from '@/components/charts/Sparkline';
import { Card, Icon, PressableScale, Screen, Text } from '@/components/ui';
import { useDb } from '@/db';
import { COMEBACK_WEEKS } from '@/domain/comeback';
import { formatKcal } from '@/domain/nutrition';
import { formatSigned, formatWeight } from '@/domain/weight';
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
          {data.activeWorkoutId ? <ActiveWorkout id={data.activeWorkoutId} /> : null}
          <WeightCard d={data} />
          <ComebackCard d={data} />
        </>
      ) : (
        <View style={{ height: 480 }} />
      )}
    </Screen>
  );
}

function DayRings({ d }: { d: TodayData }) {
  const t = d.targets;
  const goal = d.trainingDays;
  const kcalLeft = t ? t.kcal - d.food.kcal : null;
  const over = kcalLeft !== null && kcalLeft < 0;
  return (
    <View style={styles.hero}>
      <Rings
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

function Legend({ color, label, value, suffix, href }: { color: string; label: string; value: string; suffix?: string; href: Href }) {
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

function BriefCard({ d }: { d: TodayData }) {
  return (
    <PressableScale
      accessibilityRole="button"
      accessibilityHint="Öffnet den Coach"
      onPress={() => {
        haptic.select();
        router.push('/coach');
      }}
      style={styles.brief}
      pressedStyle={{ opacity: 0.9 }}>
      <Svg style={StyleSheet.absoluteFill} width="100%" height="100%" pointerEvents="none">
        <Defs>
          <LinearGradient id="brief-bg" x1="0" y1="0" x2="1" y2="1">
            <Stop offset="0" stopColor={areas.coach.color} stopOpacity={0.2} />
            <Stop offset="0.6" stopColor={areas.coach.color} stopOpacity={0.04} />
            <Stop offset="1" stopColor={areas.coach.color} stopOpacity={0} />
          </LinearGradient>
        </Defs>
        <Rect width="100%" height="100%" fill="url(#brief-bg)" />
      </Svg>
      <View style={styles.briefHead}>
        <Icon name="coach" size={14} color={areas.coach.color} />
        <Text variant="overline" style={{ color: areas.coach.color }}>
          Coach
        </Text>
      </View>
      <Text variant="title">{d.brief.greeting}</Text>
      <View style={{ gap: 6 }}>
        {d.brief.lines.map((l) => (
          <Text key={l} variant="callout" style={{ color: colors.text, opacity: 0.85 }}>
            {l}
          </Text>
        ))}
      </View>
    </PressableScale>
  );
}

function ActiveWorkout({ id }: { id: string }) {
  return (
    <Card label="Training läuft" icon="timer" area="training" onPress={() => router.push({ pathname: '/einheit/[id]', params: { id } })}>
      <Text variant="headline">Weiter zu deinen Sätzen</Text>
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
      <View style={styles.weeks} accessible accessibilityLabel={c ? `Woche ${c.week} von ${COMEBACK_WEEKS}` : 'Noch nicht gestartet'}>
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
    paddingVertical: space.sm,
    marginTop: -space.sm,
  },
  legend: { flex: 1, gap: space.md },
  legendRow: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  legendBar: { width: 4, height: 34, borderRadius: 2 },
  brief: {
    backgroundColor: colors.surface,
    borderRadius: radius.card,
    borderCurve: 'continuous',
    padding: space.lg,
    gap: space.sm,
    overflow: 'hidden',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(169, 145, 255, 0.35)',
  },
  briefHead: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  weightRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.sm },
  pill: { paddingHorizontal: space.sm, paddingVertical: 4, borderRadius: radius.pill },
  comebackHead: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: space.sm },
  weeks: { flexDirection: 'row', gap: 4, marginTop: space.xs },
  week: { flex: 1, height: 6, borderRadius: radius.pill, backgroundColor: colors.border },
  weekDone: { backgroundColor: areas.today.color },
  weekNow: { backgroundColor: areas.today.soft, borderWidth: 1, borderColor: areas.today.color },
});
