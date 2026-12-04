import { router, type Href } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';

import { Card, Icon, PressableScale, Screen, Text, type IconName } from '@/components/ui';
import { useDb } from '@/db';
import { COMEBACK_WEEKS } from '@/domain/comeback';
import { formatKcal } from '@/domain/nutrition';
import { formatSigned, formatWeight } from '@/domain/weight';
import { loadToday, type TodayData } from '@/features/today';
import { formatDayLong } from '@/lib/date';
import { haptic } from '@/lib/haptics';
import { useLoad } from '@/lib/use-load';
import { areas, colors, motion, radius, space, type Area } from '@/theme/tokens';

/** Heute: kurze Ansage vom Coach, dann die drei Zahlen, die zählen. Details liegen in den Tabs. */
export default function TodayScreen() {
  const db = useDb();
  const { data } = useLoad(() => loadToday(db));

  return (
    <Screen title="Heute" area="today" eyebrow={formatDayLong(new Date())} showSettings>
      {data ? (
        <Animated.View entering={FadeIn.duration(motion.normal)} style={styles.stack}>
          <BriefCard d={data} />
          {data.activeWorkoutId ? <ActiveWorkout id={data.activeWorkoutId} /> : null}
          <Overview d={data} />
          <ComebackCard d={data} />
        </Animated.View>
      ) : (
        <View style={{ height: 400 }} />
      )}
    </Screen>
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
      pressedStyle={{ backgroundColor: colors.surfacePressed }}>
      <View style={styles.briefHead}>
        <View style={[styles.badge, { backgroundColor: areas.coach.soft }]}>
          <Icon name="coach" size={13} color={areas.coach.color} />
        </View>
        <Text variant="overline" style={{ color: areas.coach.color }}>
          Coach
        </Text>
      </View>
      <Text variant="title">{d.brief.greeting}</Text>
      <View style={{ gap: space.sm }}>
        {d.brief.lines.map((l) => (
          <Text key={l} variant="callout" style={{ color: colors.text, opacity: 0.86 }}>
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

function Overview({ d }: { d: TodayData }) {
  const left = d.targets ? d.targets.kcal - d.food.kcal : null;
  const goal = d.trainingDays;
  return (
    <View style={styles.overview}>
      <Tile
        area="food"
        icon="flame"
        label="Essen"
        href="/essen"
        value={left !== null ? formatKcal(Math.abs(left)) : formatKcal(d.food.kcal)}
        caption={left === null ? 'kcal gegessen' : left < 0 ? 'kcal drüber' : 'kcal übrig'}
        progress={d.targets ? d.food.kcal / d.targets.kcal : null}
      />
      <View style={styles.divider} />
      <Tile
        area="progress"
        icon="scale"
        label="Gewicht"
        href={d.weight ? '/fortschritt' : '/gewicht'}
        value={d.weight ? formatWeight(d.weight.trendKg) : '–'}
        caption={d.weight ? (d.weight.perWeekKg !== null ? `kg · ${formatSigned(d.weight.perWeekKg)}/Wo.` : 'kg Trend') : 'eintragen'}
      />
      <View style={styles.divider} />
      <Tile
        area="training"
        icon="training"
        label="Training"
        href="/training"
        value={goal !== null ? `${d.workoutsThisWeek}/${goal}` : String(d.workoutsThisWeek)}
        caption={d.trainedToday ? 'heute ✓' : 'diese Woche'}
        progress={goal ? d.workoutsThisWeek / goal : null}
      />
    </View>
  );
}

function Tile(props: {
  area: Area;
  icon: IconName;
  label: string;
  href: Href;
  value: string;
  caption: string;
  progress?: number | null;
}) {
  const tint = areas[props.area];
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${props.label}: ${props.value} ${props.caption}`}
      onPress={() => {
        haptic.select();
        router.push(props.href);
      }}
      style={({ pressed }) => [styles.tile, pressed && { opacity: 0.6 }]}>
      <View style={styles.tileHead}>
        <Icon name={props.icon} size={13} color={tint.color} />
        <Text variant="caption" style={{ color: tint.color }} numberOfLines={1}>
          {props.label}
        </Text>
      </View>
      <Text variant="metricSmall" numberOfLines={1} adjustsFontSizeToFit>
        {props.value}
      </Text>
      <Text variant="caption" tone="muted" numberOfLines={1}>
        {props.caption}
      </Text>
      {props.progress != null ? (
        <View style={styles.track}>
          <View style={[styles.fill, { width: `${Math.min(100, props.progress * 100)}%`, backgroundColor: tint.color }]} />
        </View>
      ) : null}
    </Pressable>
  );
}

function ComebackCard({ d }: { d: TodayData }) {
  const c = d.comeback;
  return (
    <Card label="Comeback" icon="flag" area="today">
      <View style={styles.comebackHead}>
        <Text variant="headline">{c ? `Woche ${c.week} von ${COMEBACK_WEEKS}` : 'Startet mit dem ersten Training'}</Text>
        {c ? (
          <Text variant="caption" tone="muted">
            {c.perWeek.filter((n) => n > 0).length} Wochen aktiv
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
  stack: { gap: space.md },
  brief: {
    backgroundColor: colors.surface,
    borderRadius: radius.card,
    borderCurve: 'continuous',
    padding: space.lg,
    gap: space.sm,
    borderWidth: 1,
    borderColor: areas.coach.soft,
  },
  briefHead: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  badge: { width: 24, height: 24, borderRadius: 7, alignItems: 'center', justifyContent: 'center' },
  overview: {
    flexDirection: 'row',
    backgroundColor: colors.surface,
    borderRadius: radius.card,
    borderCurve: 'continuous',
    paddingVertical: space.md,
  },
  divider: { width: StyleSheet.hairlineWidth, backgroundColor: colors.border, marginVertical: space.xs },
  tile: { flex: 1, paddingHorizontal: space.md, gap: 2 },
  tileHead: { flexDirection: 'row', alignItems: 'center', gap: 5, marginBottom: 2 },
  track: { height: 3, borderRadius: 2, backgroundColor: colors.surface2, marginTop: 6, overflow: 'hidden' },
  fill: { height: 3, borderRadius: 2 },
  comebackHead: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: space.sm },
  weeks: { flexDirection: 'row', gap: 4, marginTop: space.xs },
  week: { flex: 1, height: 6, borderRadius: radius.pill, backgroundColor: colors.border },
  weekDone: { backgroundColor: areas.today.color },
  weekNow: { backgroundColor: areas.today.soft, borderWidth: 1, borderColor: areas.today.color },
});
