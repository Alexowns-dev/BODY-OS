import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { LineChart } from '@/components/charts/LineChart';
import { Button, Card, EmptyState, Icon, Screen, Segmented, Text } from '@/components/ui';
import { useDb } from '@/db';
import { getProfile } from '@/db/profile';
import { listWeights, toDaily } from '@/db/weights';
import { strengthOverview } from '@/db/workouts';
import { formatKg } from '@/domain/training';
import {
  bmi,
  dayToTime,
  formatSigned,
  formatWeight,
  goalEta,
  RANGES,
  rangeStart,
  ratePace,
  smoothTrend,
  weightStats,
  type Range,
} from '@/domain/weight';
import { describeImport, pickAndImportWeights } from '@/features/import-weights';
import { formatDayCompact, formatDayShort, formatMonthYear, fromDayKey, toDayKey } from '@/lib/date';
import { haptic } from '@/lib/haptics';
import { useLoad } from '@/lib/use-load';
import { areas, colors, radius, space } from '@/theme/tokens';

const BLUE = areas.progress.color;
const dayLabel = (t: number) => formatDayCompact(fromDayKey(new Date(t).toISOString().slice(0, 10)));

export default function ProgressScreen() {
  const db = useDb();
  const [range, setRange] = useState<Range>('3M');
  const [message, setMessage] = useState<string | null>(null);

  const { data, reload } = useLoad(async () => {
    const [entries, profile, strength] = await Promise.all([listWeights(db), getProfile(db), strengthOverview(db)]);
    return { entries, profile, strength };
  });

  const importCsv = async () => {
    try {
      const result = await pickAndImportWeights(db);
      if (!result) return;
      haptic.success();
      setMessage(describeImport(result));
      setRange('Alle');
      reload();
    } catch (e) {
      haptic.impact();
      setMessage(e instanceof Error ? e.message : String(e));
    }
  };

  const today = toDayKey(new Date());
  const daily = data ? toDaily(data.entries) : [];
  const stats = weightStats(daily);
  const goal = data?.profile.goalWeightKg ?? null;
  const height = data?.profile.heightCm ?? null;

  return (
    <Screen title="Fortschritt" area="progress">
      {data && !stats ? (
        <Card label="Gewicht" icon="scale" area="progress">
          <EmptyState
            area="progress"
            icon="progress"
            title="Trend statt Tageswert"
            message="Trag dein Gewicht ein – am besten morgens. Der geglättete Trend wie in Happy Scale zeigt dir, wohin es wirklich geht."
          />
          <View style={styles.buttons}>
            <Button title="Gewicht eintragen" icon="plus" onPress={() => router.push('/gewicht')} />
            <Button title="Aus Happy Scale importieren" variant="secondary" icon="history" onPress={importCsv} />
          </View>
        </Card>
      ) : null}

      {stats ? (
        <WeightCard
          daily={daily}
          stats={stats}
          goal={goal}
          range={range}
          onRange={setRange}
          today={today}
        />
      ) : null}

      {stats ? (
        <View style={styles.tiles}>
          <Tile label="Seit Start" value={`${formatSigned(stats.totalChangeKg)} kg`} hint={`ab ${formatDayCompact(fromDayKey(stats.first.day))}`} />
          <GoalTile trendKg={stats.trendKg} goal={goal} perWeekKg={stats.perWeekKg} today={today} />
          <Tile
            label="BMI"
            value={height ? formatWeight(bmi(stats.trendKg, height)) : '–'}
            hint={height ? 'vom Trend' : 'Größe fehlt'}
            onPress={height ? undefined : () => router.push('/gewicht-ziel')}
          />
        </View>
      ) : null}

      {stats ? (
        <View style={styles.buttons}>
          <Button title="Gewicht eintragen" icon="plus" onPress={() => router.push('/gewicht')} />
        </View>
      ) : null}

      {message ? (
        <Text variant="callout" tone="muted" align="center">
          {message}
        </Text>
      ) : null}

      {data && data.entries.length > 0 ? (
        <Card label="Letzte Messungen" icon="history" area="progress" onPress={() => router.push('/gewicht-verlauf')}>
          {[...data.entries]
            .reverse()
            .slice(0, 4)
            .map((e, i, arr) => {
              const prev = arr[i + 1];
              return (
                <View key={e.id} style={styles.entry}>
                  <Text variant="callout" tone="muted" style={{ flex: 1 }}>
                    {formatDayShort(new Date(e.measuredAt))}
                  </Text>
                  {prev ? (
                    <Text variant="caption" tone="faint">
                      {formatSigned(e.kg - prev.kg)}
                    </Text>
                  ) : null}
                  <Text variant="headline" style={styles.entryKg}>
                    {formatWeight(e.kg)} kg
                  </Text>
                </View>
              );
            })}
        </Card>
      ) : null}

      <Card label="Kraft" icon="training" area="training">
        {data && data.strength.length === 0 ? (
          <EmptyState
            area="training"
            icon="trophy"
            title="Wiederaufbau und Neuland"
            message="Nach deinen ersten Trainings siehst du hier pro Übung: Startwert, aktueller Stand und Bestleistung."
          />
        ) : (
          data?.strength.slice(0, 6).map((s) => {
            const change = s.firstE1rm > 0 ? ((s.lastE1rm - s.firstE1rm) / s.firstE1rm) * 100 : 0;
            return (
              <Pressable
                key={s.exerciseId}
                accessibilityRole="link"
                onPress={() => router.push({ pathname: '/uebung/[id]', params: { id: s.exerciseId } })}
                style={({ pressed }) => [styles.strength, pressed && { opacity: 0.6 }]}>
                <View style={{ flex: 1, gap: 2 }}>
                  <Text variant="callout" numberOfLines={1}>
                    {s.name}
                  </Text>
                  <Text variant="caption" tone="muted">
                    Bestwert {formatKg(Math.round(s.bestE1rm))} kg · {s.sessions} {s.sessions === 1 ? 'Einheit' : 'Einheiten'}
                  </Text>
                </View>
                <View style={{ alignItems: 'flex-end' }}>
                  <Text variant="headline">{formatKg(Math.round(s.lastE1rm))} kg</Text>
                  {s.sessions > 1 ? (
                    <Text variant="caption" style={{ color: change >= 0 ? colors.accent : colors.textMuted }}>
                      {change >= 0 ? '+' : '−'}
                      {Math.abs(Math.round(change))} % seit Start
                    </Text>
                  ) : (
                    <Text variant="caption" tone="faint">
                      Startwert
                    </Text>
                  )}
                </View>
                <Icon name="chevron" size={13} color={colors.textFaint} />
              </Pressable>
            );
          })
        )}
        {data && data.strength.length > 0 ? (
          <Text variant="caption" tone="faint">
            Geschätztes 1-Wiederholungs-Maximum (e1RM) aus deinem besten Satz.
          </Text>
        ) : null}
      </Card>

      {stats ? (
        <Pressable accessibilityRole="button" onPress={importCsv} style={styles.importLink}>
          <Text variant="callout" style={{ color: BLUE }}>
            Happy-Scale-Daten importieren
          </Text>
        </Pressable>
      ) : null}
    </Screen>
  );
}

function WeightCard({
  daily,
  stats,
  goal,
  range,
  onRange,
  today,
}: {
  daily: ReturnType<typeof toDaily>;
  stats: NonNullable<ReturnType<typeof weightStats>>;
  goal: number | null;
  range: Range;
  onRange: (r: Range) => void;
  today: string;
}) {
  const trend = smoothTrend(daily);
  const from = rangeStart(range, today);
  const idx = daily.map((_, i) => i).filter((i) => from === null || daily[i].day >= from);
  const points = idx.map((i) => ({ t: dayToTime(daily[i].day), y: daily[i].kg }));
  const line = idx.map((i) => ({ t: dayToTime(daily[i].day), y: trend[i] }));
  const pace = ratePace(stats.perWeekPct);

  return (
    <Card label="Gewicht · Trend" icon="scale" area="progress">
      <View style={styles.hero}>
        <View style={styles.heroValue}>
          <Text variant="metric">{formatWeight(stats.trendKg)}</Text>
          <Text variant="headline" tone="muted">
            kg
          </Text>
        </View>
        {stats.perWeekKg !== null ? (
          <View style={[styles.pill, { backgroundColor: areas.progress.soft }]}>
            <Text variant="callout" style={{ color: BLUE, fontWeight: '600' }}>
              {formatSigned(stats.perWeekKg)} kg/Woche
            </Text>
          </View>
        ) : null}
      </View>
      <Text variant="callout" tone="muted">
        {pace
          ? pace.label
          : `Zuletzt ${formatWeight(stats.latest.kg)} kg (${formatDayCompact(fromDayKey(stats.latest.day))}) · Tempo ab 1 Woche Daten`}
      </Text>

      <View style={{ marginTop: space.sm }}>
        <Segmented
          options={RANGES.map((r) => ({ value: r, label: r }))}
          value={range}
          onChange={onRange}
          color={BLUE}
          accessibilityLabel="Zeitraum"
        />
      </View>

      {points.length > 0 ? (
        <LineChart
          points={points}
          line={line}
          color={BLUE}
          goal={goal}
          formatY={(v) => `${formatWeight(v)} kg`}
          formatT={dayLabel}
          animationKey={range}
        />
      ) : (
        <Text variant="callout" tone="muted" style={{ paddingVertical: space.xl }} align="center">
          Keine Messung in diesem Zeitraum.
        </Text>
      )}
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
    return <Tile label="Ziel" value="Festlegen" hint="für Prognose" onPress={() => router.push('/gewicht-ziel')} accent />;
  }
  const eta = goalEta(trendKg, goal, perWeekKg, today);
  const left = Math.abs(trendKg - goal);
  return (
    <Tile
      label={`Ziel ${formatWeight(goal)}`}
      value={eta?.weeks === 0 ? 'Erreicht' : `${formatWeight(left)} kg`}
      hint={eta ? (eta.weeks === 0 ? 'Stark.' : `≈ ${formatMonthYear(fromDayKey(eta.day))}`) : 'Tempo fehlt'}
      onPress={() => router.push('/gewicht-ziel')}
    />
  );
}

function Tile({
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
      onPress={onPress}
      style={({ pressed }) => [styles.tile, pressed && { backgroundColor: colors.surfacePressed }]}>
      <Text variant="caption" tone="muted" numberOfLines={1}>
        {label}
      </Text>
      <Text variant="headline" numberOfLines={1} style={accent ? { color: BLUE } : undefined}>
        {value}
      </Text>
      <Text variant="caption" tone="faint" numberOfLines={1}>
        {hint}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  buttons: { gap: space.sm, marginTop: space.xs },
  hero: { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', gap: space.sm },
  heroValue: { flexDirection: 'row', alignItems: 'baseline', gap: space.xs },
  pill: { borderRadius: radius.pill, paddingHorizontal: space.md, paddingVertical: 6, marginBottom: 6 },
  tiles: { flexDirection: 'row', gap: space.sm },
  tile: {
    flex: 1,
    backgroundColor: colors.surface,
    borderRadius: 16,
    borderCurve: 'continuous',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    padding: space.md,
    gap: 2,
  },
  entry: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: 2 },
  entryKg: { minWidth: 84, textAlign: 'right', fontVariant: ['tabular-nums'] },
  strength: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: space.xs },
  importLink: { alignSelf: 'center', padding: space.md },
});
