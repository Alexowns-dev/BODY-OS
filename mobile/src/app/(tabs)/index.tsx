import { router } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { Card, EmptyState, Screen, Text } from '@/components/ui';
import { formatDayLong } from '@/lib/date';
import { colors, radius, space } from '@/theme/tokens';

const COMEBACK_WEEKS = 12;

export default function TodayScreen() {
  return (
    <Screen title="Heute" eyebrow={formatDayLong(new Date())} showSettings>
      <Card label="Comeback" icon="flag">
        <Text variant="title">12 Wochen. Ein Ziel.</Text>
        <Text variant="callout" tone="muted">
          Dein Comeback startet mit deinem ersten Training in BODY OS.
        </Text>
        <WeekBar done={0} total={COMEBACK_WEEKS} />
      </Card>

      <View style={styles.row}>
        <Card label="Essen" icon="flame" style={styles.half} onPress={() => router.push('/essen')}>
          <Text variant="metric" tone="faint">
            –
          </Text>
          <Text variant="caption" tone="muted">
            kcal übrig · Ziel nach Einrichtung
          </Text>
        </Card>
        <Card label="Gewicht" icon="scale" style={styles.half} onPress={() => router.push('/fortschritt')}>
          <Text variant="metric" tone="faint">
            –
          </Text>
          <Text variant="caption" tone="muted">
            kg Trend · noch kein Eintrag
          </Text>
        </Card>
      </View>

      <Card label="Training" icon="training" onPress={() => router.push('/training')}>
        <EmptyState
          icon="training"
          title="Noch kein Training geplant"
          message="Dein Startplan baut auf deinen Übungen von 2023/24 auf und entsteht nach der Einrichtung."
        />
      </Card>
    </Screen>
  );
}

function WeekBar({ done, total }: { done: number; total: number }) {
  return (
    <View
      style={styles.weeks}
      accessible
      accessibilityLabel={`Woche ${done} von ${total}`}>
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
    backgroundColor: colors.accent,
  },
});
