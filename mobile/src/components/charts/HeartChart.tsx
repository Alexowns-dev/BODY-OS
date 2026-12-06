import { useId, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { Defs, Line, LinearGradient, Path, Stop } from 'react-native-svg';

import { Text } from '@/components/ui';
import type { HeartSeries } from '@/domain/watch';
import { formatTime } from '@/lib/date';
import { colors, space } from '@/theme/tokens';

const HEIGHT = 92;
const PAD_Y = 6;

/**
 * Pulskurve einer Einheit: ruhige Linie mit Verlauf darunter, gestrichelt der Durchschnitt.
 * Lücken (Watch hatte keinen Kontakt) bleiben Lücken statt gerader Verbindungen.
 */
export function HeartChart({ series, avg, color = colors.danger }: { series: HeartSeries; avg: number | null; color?: string }) {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, '');
  const [width, setWidth] = useState(0);
  const values = series.bpm.filter((b): b is number => b !== null);
  const lo = Math.min(...values) - 4;
  const hi = Math.max(...values) + 4;
  const n = series.bpm.length;
  const x = (i: number) => (n <= 1 ? 0 : (i / (n - 1)) * width);
  const y = (v: number) => PAD_Y + (1 - (v - lo) / Math.max(1, hi - lo)) * (HEIGHT - PAD_Y * 2);

  // Zusammenhängende Stücke, jeweils als Linie und Fläche.
  const pieces: { i: number; v: number }[][] = [];
  let cur: { i: number; v: number }[] = [];
  series.bpm.forEach((v, i) => {
    if (v === null) {
      if (cur.length) pieces.push(cur);
      cur = [];
    } else cur.push({ i, v });
  });
  if (cur.length) pieces.push(cur);

  const line = (p: { i: number; v: number }[]) =>
    p.length === 1
      ? `M${x(p[0].i) - 1.5},${y(p[0].v)} L${x(p[0].i) + 1.5},${y(p[0].v)}`
      : p.map((q, k) => `${k ? 'L' : 'M'}${x(q.i).toFixed(1)},${y(q.v).toFixed(1)}`).join(' ');
  const area = (p: { i: number; v: number }[]) =>
    p.length < 2 ? '' : `${line(p)} L${x(p[p.length - 1].i).toFixed(1)},${HEIGHT} L${x(p[0].i).toFixed(1)},${HEIGHT} Z`;

  const start = new Date(series.start);
  const end = new Date(series.start + (n - 1) * series.stepS * 1000);

  return (
    <View
      onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
      accessible
      accessibilityLabel={`Pulskurve von ${formatTime(start)} bis ${formatTime(end)}, ${Math.round(Math.min(...values))} bis ${Math.round(Math.max(...values))} Schläge pro Minute`}>
      {width > 0 ? (
        <Svg width={width} height={HEIGHT}>
          <Defs>
            <LinearGradient id={`hf${uid}`} x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0" stopColor={color} stopOpacity={0.28} />
              <Stop offset="1" stopColor={color} stopOpacity={0} />
            </LinearGradient>
          </Defs>
          {pieces.map((p, k) => (
            <Path key={`a${k}`} d={area(p)} fill={`url(#hf${uid})`} />
          ))}
          {avg !== null && avg > lo && avg < hi ? (
            <Line x1={0} x2={width} y1={y(avg)} y2={y(avg)} stroke={colors.textFaint} strokeWidth={1} strokeDasharray="3 5" />
          ) : null}
          {pieces.map((p, k) => (
            <Path key={`l${k}`} d={line(p)} stroke={color} strokeWidth={2} fill="none" strokeLinejoin="round" strokeLinecap="round" />
          ))}
        </Svg>
      ) : (
        <View style={{ height: HEIGHT }} />
      )}
      <View style={styles.axis}>
        <Text variant="caption" tone="faint">
          {formatTime(start)}
        </Text>
        <Text variant="caption" tone="faint">
          {formatTime(end)}
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  axis: { flexDirection: 'row', justifyContent: 'space-between', marginTop: space.xs },
});
