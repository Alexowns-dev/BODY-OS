import { StyleSheet, View } from 'react-native';

import { HeartChart } from '@/components/charts/HeartChart';
import { Icon, Text } from '@/components/ui';
import type { WatchData } from '@/db/watch';
import { formatDuration } from '@/domain/training';
import { colors, radius, space } from '@/theme/tokens';

const RED = colors.danger;

/** Puls und Kalorien aus dem passenden Watch-Training – nur da, wenn eine Watch lief. */
export function WatchCard({ w }: { w: WatchData }) {
  const metrics = [
    w.hrAvg !== null ? { label: 'Ø Puls', value: String(Math.round(w.hrAvg)), unit: 'bpm' } : null,
    w.hrMax !== null ? { label: 'Max', value: String(Math.round(w.hrMax)), unit: 'bpm' } : null,
    w.kcal !== null ? { label: 'Aktiv', value: String(Math.round(w.kcal)), unit: 'kcal' } : null,
  ].filter((m): m is { label: string; value: string; unit: string } => m !== null);

  return (
    <View style={styles.card}>
      <View style={styles.head}>
        <View style={styles.badge}>
          <Icon name="heart" size={12} color={RED} />
        </View>
        <Text variant="overline" style={{ color: RED, flex: 1 }}>
          Apple Watch
        </Text>
        <Text variant="caption" tone="muted" numberOfLines={1}>
          {w.activity ?? 'Training'}
        </Text>
      </View>

      {metrics.length ? (
        <View style={styles.metrics}>
          {metrics.map((m) => (
            <View key={m.label} style={styles.metric}>
              <View style={styles.valueRow}>
                <Text variant="metricSmall">{m.value}</Text>
                <Text variant="caption" tone="muted">
                  {m.unit}
                </Text>
              </View>
              <Text variant="caption" tone="muted">
                {m.label}
              </Text>
            </View>
          ))}
        </View>
      ) : (
        <Text variant="callout" tone="muted">
          Die Watch hat für diese Zeit keinen Puls gespeichert.
        </Text>
      )}

      {w.series ? <HeartChart series={w.series} avg={w.hrAvg} /> : null}

      <Text variant="caption" tone="faint">
        {formatDuration(w.durationS)} auf der Watch · aus Apple Health
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.glass,
    borderRadius: radius.card,
    borderCurve: 'continuous',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.glassBorder,
    borderTopColor: colors.glassEdge,
    paddingHorizontal: space.lg,
    paddingVertical: 14,
    gap: space.md,
  },
  head: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  badge: {
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: 'rgba(240, 82, 79, 0.16)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  metrics: { flexDirection: 'row' },
  metric: { flex: 1, gap: 2 },
  valueRow: { flexDirection: 'row', alignItems: 'baseline', gap: 4 },
});
