import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { LineChart } from '@/components/charts/LineChart';
import { Button, Card, EmptyState, Group, Icon, Screen, Segmented, SkeletonList, Text } from '@/components/ui';
import { useDb } from '@/db';
import { healthDays } from '@/db/health';
import { getProfile } from '@/db/profile';
import { listWeights, toDaily } from '@/db/weights';
import { strengthOverview } from '@/db/workouts';
import { formatSleep, healthAverages, type HealthAverages, type HealthDayValues } from '@/domain/health';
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
  weightNote,
  weightPauseNote,
  weightStats,
  type Range,
} from '@/domain/weight';
import { formatDayCompact, formatDayShort, formatMonthRange, fromDayKey, toDayKey } from '@/lib/date';
import { haptic } from '@/lib/haptics';
import { useLoad } from '@/lib/use-load';
import { areas, colors, radius, space } from '@/theme/tokens';

const BLUE = areas.progress.color;
const DAY_MS = 86_400_000;
/** Bis zu diesem Abstand zeigt die Messungsliste den Unterschied zur Messung davor. */
const DIFF_MAX_MS = 14 * DAY_MS;
const dayLabel = (t: number) => formatDayCompact(fromDayKey(new Date(t).toISOString().slice(0, 10)));

export default function ProgressScreen() {
  const db = useDb();
  const [range, setRange] = useState<Range>('3M');

  const { lastSyncAt } = useHealthSettings();
  const { data } = useLoad(async () => {
    const day = toDayKey(new Date());
    const [entries, profile, strength, health] = await Promise.all([
      listWeights(db),
      getProfile(db),
      strengthOverview(db),
      healthDays(db, addDays(day, -34), day),
    ]);
    return { entries, profile, strength, health };
  }, lastSyncAt ?? '');

  const today = toDayKey(new Date());
  const daily = data ? toDaily(data.entries) : [];
  const stats = weightStats(daily);
  const goal = data?.profile.goalWeightKg ?? null;
  const height = data?.profile.heightCm ?? null;

  return (
    <Screen title="Fortschritt" area="progress">
      {!data ? <SkeletonList heights={[330, 150]} /> : null}

      {data && !stats ? (
        <Card label="Gewicht" icon="scale" area="progress">
          <EmptyState
            area="progress"
            icon="progress"
            title="Trend statt Tageswert"
            message="Wieg dich am besten morgens nach dem Aufstehen. Ab einer Woche siehst du den geglätteten Trend, dein Tempo und wann du dein Ziel erreichst."
          />
          <View style={styles.buttons}>
            <Button title="Gewicht eintragen" icon="plus" onPress={() => router.push('/gewicht')} />
          </View>
        </Card>
      ) : null}

      {stats ? (
        <WeightCard daily={daily} stats={stats} goal={goal} height={height} range={range} onRange={setRange} today={today} />
      ) : null}

      {data && data.entries.length > 0 ? (
        <Group
          title="Messungen"
          action={{ label: 'Eintragen', onPress: () => router.push('/gewicht') }}>
          {[...data.entries]
            .reverse()
            .slice(0, 3)
            .map((e, i, arr) => {
              const prev = arr[i + 1];
              // Unterschied nur zu einer nahen Messung – nach Wochen Pause wäre „+4 kg“ ohne Zusammenhang irreführend.
              const close = prev && new Date(e.measuredAt).getTime() - new Date(prev.measuredAt).getTime() <= DIFF_MAX_MS;
              return (
                <View key={e.id} style={styles.row}>
                  <Text variant="body" style={{ flex: 1 }}>
                    {formatDayShort(new Date(e.measuredAt))}
                  </Text>
                  {close ? (
                    <Text variant="caption" tone="faint" style={styles.tabular}>
                      {formatSigned(e.kg - prev.kg)}
                    </Text>
                  ) : null}
                  <Text variant="headline" style={[styles.entryKg, styles.tabular]}>
                    {formatWeight(e.kg)} kg
                  </Text>
                </View>
              );
            })}
          <Pressable
            accessibilityRole="button"
            onPress={() => {
              haptic.select();
              router.push('/gewicht-verlauf');
            }}
            style={({ pressed }) => [styles.row, pressed && styles.pressed]}>
            <Text variant="body" tone="accent" style={{ flex: 1 }}>
              Alle Messungen
            </Text>
            <Icon name="chevron" size={13} color={colors.textFaint} />
          </Pressable>
        </Group>
      ) : null}

      {data && data.strength.length === 0 ? (
        <Card label="Kraft" icon="training" area="training">
          <EmptyState
            area="training"
            icon="trophy"
            title="Wiederaufbau und Neuland"
            message="Nach deinen ersten Trainings siehst du hier pro Übung: Startwert, aktueller Stand und Bestleistung."
          />
        </Card>
      ) : null}
      {data && data.strength.length > 0 ? (
        <Group title="Kraft" footer="Geschätztes Maximum für 1 Wiederholung (e1RM) aus deinem besten Satz.">
          {data.strength.slice(0, 6).map((s) => {
            const change = s.firstE1rm > 0 ? ((s.lastE1rm - s.firstE1rm) / s.firstE1rm) * 100 : 0;
            return (
              <Pressable
                key={s.exerciseId}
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
                    Bestwert {formatKg(Math.round(s.bestE1rm))} kg · {s.sessions} {s.sessions === 1 ? 'Einheit' : 'Einheiten'}
                  </Text>
                </View>
                <View style={{ alignItems: 'flex-end', gap: 2 }}>
                  <Text variant="headline" style={styles.tabular}>
                    {formatKg(Math.round(s.lastE1rm))} kg
                  </Text>
                  {s.sessions > 1 ? (
                    <Text variant="caption" style={{ color: change >= 0 ? colors.accent : colors.textMuted }}>
                      {change >= 0 ? '+' : '−'}
                      {Math.abs(Math.round(change))} %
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
          })}
        </Group>
      ) : null}

      {data ? <HealthGroup days={data.health} today={today} /> : null}
    </Screen>
  );
}

/** Erholung & Alltag: Schnitt der letzten 7 Tage, daneben die 4 Wochen davor – ohne Bewertung. */
function HealthGroup({ days, today }: { days: HealthDayValues[]; today: string }) {
  const weekFrom = addDays(today, -6);
  const w = healthAverages(days.filter((d) => d.day >= weekFrom));
  const b = healthAverages(days.filter((d) => d.day < weekFrom));
  const rows: { key: keyof HealthAverages; label: string; fmt: (n: number) => string }[] = [
    { key: 'sleepMin', label: 'Schlaf', fmt: (n) => `${formatSleep(n)} h` },
    { key: 'steps', label: 'Schritte', fmt: (n) => Math.round(n).toLocaleString('de-DE') },
    { key: 'restingHr', label: 'Ruhepuls', fmt: (n) => `${Math.round(n)} /min` },
    { key: 'hrvMs', label: 'HRV', fmt: (n) => `${Math.round(n)} ms` },
  ];
  const shown = rows.filter((r) => w[r.key] != null);
  if (!shown.length) return null;
  return (
    <Group title="Erholung & Alltag" footer="Schnitt der letzten 7 Tage; klein daneben die 4 Wochen davor. Aus Apple Health und deinen Einträgen.">
      {shown.map((r) => {
        const now = w[r.key] as number;
        const before = b[r.key];
        return (
          <View key={r.key} style={styles.row}>
            <Text variant="body" style={{ flex: 1 }}>
              {r.label}
            </Text>
            {before != null ? (
              <Text variant="caption" tone="faint" style={styles.tabular}>
                vorher {r.fmt(before)}
              </Text>
            ) : null}
            <Text variant="headline" style={[styles.entryKg, styles.tabular]}>
              {r.fmt(now)}
            </Text>
          </View>
        );
      })}
    </Group>
  );
}

function WeightCard({
  daily,
  stats,
  goal,
  height,
  range,
  onRange,
  today,
}: {
  daily: ReturnType<typeof toDaily>;
  stats: NonNullable<ReturnType<typeof weightStats>>;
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
  const pace = ratePace(stats.perWeekPct);
  const note = weightNote(daily, today) ?? weightPauseNote(daily);
  // Eine einzelne Messung ergibt keine Kurve – dann lieber ein ruhiger Satz statt eines verlorenen Punkts.
  const enough = daily.length >= 2;

  return (
    <Card label="Gewicht" icon="scale" area="progress">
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
        {pace ? pace.label : `Zuletzt gewogen am ${formatDayCompact(fromDayKey(stats.latest.day))}`}
      </Text>
      {note ? (
        <View style={[styles.note, { backgroundColor: areas.progress.soft }]}>
          <Icon name="scale" size={14} color={BLUE} />
          <Text variant="caption" tone="muted" style={{ flex: 1, lineHeight: 17 }}>
            {note}
          </Text>
        </View>
      ) : null}

      {enough ? (
        <>
          <View style={{ marginTop: space.sm }}>
            <Segmented
              options={RANGES.map((r) => ({ value: r, label: r }))}
              value={range}
              onChange={onRange}
              color={BLUE}
              accessibilityLabel="Zeitraum"
            />
          </View>
          {points.length >= 2 ? (
            <LineChart
              points={points}
              line={line}
              color={BLUE}
              goal={goal}
              formatY={(v) => `${formatWeight(v)} kg`}
              formatT={dayLabel}
              animationKey={range}
              gapMs={GAP_DAYS * DAY_MS}
            />
          ) : (
            <Text variant="callout" tone="muted" style={styles.chartEmpty} align="center">
              Zu wenige Messungen in diesem Zeitraum.
            </Text>
          )}
        </>
      ) : (
        <Text variant="callout" tone="faint" style={styles.chartEmpty} align="center">
          Ab der zweiten Messung entsteht hier deine Kurve.
        </Text>
      )}

      <View style={styles.stats}>
        <Stat
          label="Seit Start"
          value={enough ? `${formatSigned(stats.totalChangeKg)} kg` : '–'}
          hint={enough ? `ab ${formatDayCompact(fromDayKey(stats.first.day))}` : 'ab 2. Messung'}
        />
        <View style={styles.statDivider} />
        <GoalTile trendKg={stats.trendKg} goal={goal} perWeekKg={stats.perWeekKg} today={today} />
        <View style={styles.statDivider} />
        <Stat
          label="BMI"
          value={height ? formatWeight(bmi(stats.trendKg, height)) : '–'}
          hint={height ? 'vom Trend' : 'Größe fehlt'}
          onPress={height ? undefined : () => router.push({ pathname: '/profil', params: { bereich: 'du' } })}
        />
      </View>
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
      style={({ pressed }) => [styles.stat, pressed && { opacity: 0.6 }]}>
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
  note: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: space.sm,
    marginTop: space.xs,
    paddingHorizontal: space.md,
    paddingVertical: space.sm + 2,
    borderRadius: radius.field,
    borderCurve: 'continuous',
  },
  hero: { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', gap: space.sm },
  heroValue: { flexDirection: 'row', alignItems: 'baseline', gap: space.xs },
  pill: { borderRadius: radius.pill, paddingHorizontal: space.md, paddingVertical: 6, marginBottom: 6 },
  chartEmpty: { paddingVertical: space.xl },
  stats: {
    flexDirection: 'row',
    marginTop: space.sm,
    paddingTop: space.md,
    borderTopWidth: StyleSheet.hairlineWidth * 2,
    borderTopColor: colors.separator,
  },
  stat: { flex: 1, gap: 2, paddingHorizontal: space.xs },
  statDivider: { width: StyleSheet.hairlineWidth * 2, backgroundColor: colors.separator, marginHorizontal: space.xs },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: 50, paddingHorizontal: space.lg },
  rowTall: { minHeight: 58, paddingVertical: space.sm },
  pressed: { backgroundColor: colors.surfacePressed },
  entryKg: { minWidth: 84, textAlign: 'right' },
  tabular: { fontVariant: ['tabular-nums'] },
});
