import { router, type Href } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';

import { TodayTrainingCard } from '@/components/TodayTrainingCard';
import { Card, Icon, Screen, Text } from '@/components/ui';
import { useDb } from '@/db';
import { COMEBACK_WEEKS } from '@/domain/comeback';
import { formatKcal } from '@/domain/nutrition';
import { formatSigned, formatWeight } from '@/domain/weight';
import { loadToday, type TodayData } from '@/features/today';
import { formatDayLong } from '@/lib/date';
import { haptic } from '@/lib/haptics';
import { useLoad } from '@/lib/use-load';
import { areas, colors, radius, space } from '@/theme/tokens';

export default function TodayScreen() {
  const db = useDb();
  const { data } = useLoad(() => loadToday(db));

  return (
    <Screen title="Heute" area="today" eyebrow={formatDayLong(new Date())} showSettings>
      {data ? <Checklist d={data} /> : <View style={{ height: 220 }} />}

      <View style={styles.row}>
        <Card label="Essen" icon="flame" area="food" style={styles.half} onPress={() => router.push('/essen')}>
          <Text variant="metric" tone={data?.targets ? 'default' : 'faint'} numberOfLines={1} adjustsFontSizeToFit>
            {data?.targets ? formatKcal(Math.abs(data.targets.kcal - data.food.kcal)) : data?.food.kcal ? formatKcal(data.food.kcal) : '–'}
          </Text>
          <Text variant="caption" tone="muted">
            {data?.targets
              ? data.food.kcal > data.targets.kcal
                ? 'kcal über Ziel'
                : 'kcal übrig'
              : data?.food.kcal
                ? 'kcal gegessen'
                : 'Ziele im Profil'}
          </Text>
        </Card>
        <Card
          label="Gewicht"
          icon="scale"
          area="progress"
          style={styles.half}
          onPress={() => router.push(data?.weight ? '/fortschritt' : '/gewicht')}>
          <Text variant="metric" tone={data?.weight ? 'default' : 'faint'} numberOfLines={1} adjustsFontSizeToFit>
            {data?.weight ? formatWeight(data.weight.trendKg) : '–'}
          </Text>
          <Text variant="caption" tone="muted">
            {data?.weight
              ? data.weight.perWeekKg !== null
                ? `kg · ${formatSigned(data.weight.perWeekKg)}/Woche`
                : 'kg Trend'
              : 'Tippen zum Eintragen'}
          </Text>
        </Card>
      </View>

      <TodayTrainingCard />

      {data ? <ComebackCard d={data} /> : null}
    </Screen>
  );
}

type Item = { key: string; done: boolean; label: string; hint: string; href: Href };

function checklist(d: TodayData): Item[] {
  const items: Item[] = [
    {
      key: 'weight',
      done: d.weighedToday !== null,
      label: 'Wiegen',
      hint: d.weighedToday !== null ? `${formatWeight(d.weighedToday)} kg` : 'Morgens, nach dem Aufstehen',
      href: '/gewicht',
    },
  ];

  const goal = d.trainingDays;
  const weekDone = goal !== null && d.workoutsThisWeek >= goal;
  items.push({
    key: 'training',
    done: d.trainedToday || weekDone,
    label: d.trainedToday ? 'Training' : weekDone ? 'Ruhetag' : 'Training',
    hint: d.trainedToday
      ? 'Erledigt – stark.'
      : weekDone
        ? `Wochenziel erreicht (${d.workoutsThisWeek}/${goal}). Erholung zählt mit.`
        : goal !== null
          ? `${d.workoutsThisWeek} von ${goal} diese Woche`
          : `${d.workoutsThisWeek} diese Woche`,
    href: '/training',
  });

  items.push({
    key: 'food',
    done: d.foodEntries > 0,
    label: 'Essen eintragen',
    hint: d.foodEntries > 0 ? `${d.foodEntries} ${d.foodEntries === 1 ? 'Eintrag' : 'Einträge'} · ${formatKcal(d.food.kcal)} kcal` : 'Am besten direkt nach dem Essen',
    href: '/essen',
  });

  if (d.targets) {
    const p = Math.round(d.food.proteinG);
    items.push({
      key: 'protein',
      done: p >= d.targets.proteinG,
      label: 'Protein-Ziel',
      hint: `${p} von ${d.targets.proteinG} g`,
      href: '/essen',
    });
  }
  return items;
}

function Checklist({ d }: { d: TodayData }) {
  const items = checklist(d);
  const done = items.filter((i) => i.done).length;
  return (
    <Card label="Dein Tag" icon="checkCircle" area="today">
      <View style={styles.listHeader}>
        <Text variant="title">{done === items.length ? 'Alles erledigt.' : `${done} von ${items.length} erledigt`}</Text>
        <View style={styles.dots}>
          {items.map((i) => (
            <View key={i.key} style={[styles.dot, i.done && styles.dotDone]} />
          ))}
        </View>
      </View>
      <View style={styles.items}>
        {items.map((i) => (
          <Pressable
            key={i.key}
            accessibilityRole="button"
            accessibilityState={{ checked: i.done }}
            onPress={() => {
              haptic.select();
              router.push(i.href);
            }}
            style={({ pressed }) => [styles.item, pressed && { opacity: 0.6 }]}>
            <Icon name={i.done ? 'checkCircle' : 'circle'} size={22} color={i.done ? colors.accent : colors.textFaint} />
            <View style={{ flex: 1 }}>
              <Text variant="headline" tone={i.done ? 'muted' : 'default'}>
                {i.label}
              </Text>
              <Text variant="caption" tone="muted" numberOfLines={1}>
                {i.hint}
              </Text>
            </View>
            {!i.done ? <Icon name="chevron" size={13} color={colors.textFaint} /> : null}
          </Pressable>
        ))}
      </View>
    </Card>
  );
}

function ComebackCard({ d }: { d: TodayData }) {
  const c = d.comeback;
  return (
    <Card label="Comeback" icon="flag" area="today">
      <Text variant="title">{c ? `Woche ${c.week} von ${COMEBACK_WEEKS}` : '12 Wochen. Ein Ziel.'}</Text>
      <Text variant="callout" tone="muted">
        {c
          ? c.week >= COMEBACK_WEEKS
            ? 'Die ersten 12 Wochen stehen. Ab jetzt baust du auf.'
            : 'Jede Woche mit Training füllt einen Balken. Dranbleiben schlägt Perfektion.'
          : 'Dein Comeback startet mit dem ersten Training in BODY OS.'}
      </Text>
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
  row: { flexDirection: 'row', gap: space.md },
  half: { flex: 1 },
  listHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  dots: { flexDirection: 'row', gap: 4 },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: colors.border },
  dotDone: { backgroundColor: areas.today.color },
  items: { gap: 2, marginTop: space.xs },
  item: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: space.sm },
  weeks: { flexDirection: 'row', gap: 4, marginTop: space.sm },
  week: { flex: 1, height: 6, borderRadius: radius.pill, backgroundColor: colors.border },
  weekDone: { backgroundColor: areas.today.color },
  weekNow: { backgroundColor: areas.today.soft, borderWidth: 1, borderColor: areas.today.color },
});
