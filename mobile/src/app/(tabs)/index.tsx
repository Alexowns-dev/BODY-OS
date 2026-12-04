import { router } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { TodayTrainingCard } from '@/components/TodayTrainingCard';
import { Card, Screen, Text } from '@/components/ui';
import { useDb } from '@/db';
import { listWeights, toDaily } from '@/db/weights';
import { formatSigned, formatWeight, weightStats } from '@/domain/weight';
import { formatDayLong } from '@/lib/date';
import { useLoad } from '@/lib/use-load';
import { areas, colors, radius, space } from '@/theme/tokens';

const COMEBACK_WEEKS = 12;

export default function TodayScreen() {
  const db = useDb();
  const { data: weight } = useLoad(async () => weightStats(toDaily(await listWeights(db))));

  return (
    <Screen title="Heute" area="today" eyebrow={formatDayLong(new Date())} showSettings>
      <Card label="Comeback" icon="flag" area="today">
        <Text variant="title">12 Wochen. Ein Ziel.</Text>
        <Text variant="callout" tone="muted">
          Dein Comeback startet mit deinem ersten Training in BODY OS.
        </Text>
        <WeekBar done={0} total={COMEBACK_WEEKS} />
      </Card>

      <View style={styles.row}>
        <Card label="Essen" icon="flame" area="food" style={styles.half} onPress={() => router.push('/essen')}>
          <Text variant="metric" tone="faint">
            –
          </Text>
          <Text variant="caption" tone="muted">
            kcal übrig · kommt in Schritt 5
          </Text>
        </Card>
        <Card
          label="Gewicht"
          icon="scale"
          area="progress"
          style={styles.half}
          onPress={() => router.push(weight ? '/fortschritt' : '/gewicht')}>
          <Text variant="metric" tone={weight ? 'default' : 'faint'} numberOfLines={1} adjustsFontSizeToFit>
            {weight ? formatWeight(weight.trendKg) : '–'}
          </Text>
          <Text variant="caption" tone="muted">
            {weight
              ? weight.perWeekKg !== null
                ? `kg Trend · ${formatSigned(weight.perWeekKg)}/Woche`
                : 'kg Trend'
              : 'Tippen zum Eintragen'}
          </Text>
        </Card>
      </View>

      <TodayTrainingCard />
    </Screen>
  );
}

function WeekBar({ done, total }: { done: number; total: number }) {
  return (
    <View style={styles.weeks} accessible accessibilityLabel={`Woche ${done} von ${total}`}>
      {Array.from({ length: total }, (_, i) => (
        <View key={i} style={[styles.week, i < done && styles.weekDone]} />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    gap: space.md,
  },
  half: {
    flex: 1,
  },
  weeks: {
    flexDirection: 'row',
    gap: 4,
    marginTop: space.sm,
  },
  week: {
    flex: 1,
    height: 6,
    borderRadius: radius.pill,
    backgroundColor: colors.border,
  },
  weekDone: {
    backgroundColor: areas.today.color,
  },
});
