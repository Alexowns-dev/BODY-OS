import { useState } from 'react';
import { StyleSheet, View, type GestureResponderEvent, type LayoutChangeEvent } from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';
import Svg, { Circle, Defs, Line, LinearGradient, Path, Stop } from 'react-native-svg';

import { Text } from '@/components/ui';
import { haptic } from '@/lib/haptics';
import { useResolveColor } from '@/theme/use-color';
import { colors, motion, space } from '@/theme/tokens';

export type ChartPoint = { t: number; y: number };

type Props = {
  /** Einzelwerte (Punkte), z. B. tägliche Messungen. */
  points: readonly ChartPoint[];
  /** Geglättete Linie (z. B. Trend). Ohne Angabe werden die Punkte verbunden. */
  line?: readonly ChartPoint[];
  color: string;
  /** Gestrichelte Ziellinie. Liegt sie weit außerhalb, steht sie nur als Hinweis unten. */
  goal?: number | null;
  height?: number;
  formatY: (y: number) => string;
  formatT: (t: number) => string;
  /** Ändert sich der Schlüssel (z. B. Zeitraum), blendet das Diagramm neu ein. */
  animationKey?: string;
  /**
   * Ab diesem Abstand (ms) zwischen zwei Werten wird die Linie unterbrochen und nur gestrichelt verbunden –
   * eine durchgezogene Linie über Wochen ohne Messung würde einen Verlauf zeigen, den es nicht gab.
   */
  gapMs?: number;
  /** Kleine Legende unter der Kurve: Namen für Punkte und Linie. „Ziel“ erscheint nur, wenn die Ziellinie im Bild ist. */
  legend?: { points: string; line: string };
};

const tickLabel = new Intl.NumberFormat('de-DE', { maximumFractionDigits: 1 });

const PAD = { top: 16, right: 44, bottom: 8, left: 4 };

function niceStep(range: number, ticks: number): number {
  const raw = range / ticks;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const norm = raw / mag;
  return (norm < 1.5 ? 1 : norm < 3 ? 2 : norm < 7 ? 5 : 10) * mag;
}

/** Schlankes Liniendiagramm mit Antippen/Ziehen zum Ablesen einzelner Werte. */
export function LineChart({ points, line, color: colorProp, goal, height = 200, formatY, formatT, animationKey, gapMs, legend }: Props) {
  // SVG braucht feste Farbwerte (Hell/Dunkel wird hier aufgelöst).
  const r = useResolveColor();
  const color = r(colorProp);
  const svg = { border: r(colors.border), text: r(colors.text), textMuted: r(colors.textMuted), bg: r(colors.bg) };
  const [width, setWidth] = useState(0);
  const [active, setActive] = useState<number | null>(null);
  const series = line ?? points;

  if (points.length === 0) return null;

  const ys = [...points.map((p) => p.y), ...series.map((p) => p.y)];
  let min = Math.min(...ys);
  let max = Math.max(...ys);
  const span0 = Math.max(max - min, 1);
  // Ziel nur einbeziehen, wenn es das Diagramm nicht plattdrückt.
  const goalInView = goal != null && goal >= min - span0 && goal <= max + span0;
  if (goalInView) {
    min = Math.min(min, goal);
    max = Math.max(max, goal);
  }
  const step = niceStep(Math.max(max - min, 1), 3);
  min = Math.floor((min - step * 0.25) / step) * step;
  max = Math.ceil((max + step * 0.25) / step) * step;

  const t0 = points[0].t;
  const t1 = points[points.length - 1].t;
  const innerW = Math.max(width - PAD.left - PAD.right, 1);
  const innerH = height - PAD.top - PAD.bottom;
  const x = (t: number) => PAD.left + (t1 === t0 ? innerW / 2 : ((t - t0) / (t1 - t0)) * innerW);
  const y = (v: number) => PAD.top + (1 - (v - min) / (max - min)) * innerH;

  // Abschnitte ohne große Lücke: jeder bekommt eine eigene Linie und Fläche.
  const parts: (typeof series)[number][][] = [];
  for (const p of series) {
    const cur = parts[parts.length - 1];
    if (cur && !(gapMs !== undefined && p.t - cur[cur.length - 1].t > gapMs)) cur.push(p);
    else parts.push([p]);
  }
  const pathOf = (seg: readonly ChartPoint[]) =>
    seg.map((p, i) => `${i === 0 ? 'M' : 'L'}${x(p.t).toFixed(1)},${y(p.y).toFixed(1)}`).join(' ');
  const path = parts.map(pathOf).join(' ');
  const area = parts
    .filter((seg) => seg.length > 1)
    .map(
      (seg) =>
        `${pathOf(seg)} L${x(seg[seg.length - 1].t).toFixed(1)},${PAD.top + innerH} L${x(seg[0].t).toFixed(1)},${PAD.top + innerH} Z`,
    )
    .join(' ');
  const bridges = parts.slice(1).map((seg, i) => ({ from: parts[i][parts[i].length - 1], to: seg[0] }));
  const ticks: number[] = [];
  for (let v = min; v <= max + 1e-9; v += step) ticks.push(v);

  const last = series[series.length - 1];
  const gradientId = `fill-${color.replace('#', '')}`;

  const pick = (e: GestureResponderEvent) => {
    const px = e.nativeEvent.locationX;
    let best = 0;
    for (let i = 1; i < series.length; i++) {
      if (Math.abs(x(series[i].t) - px) < Math.abs(x(series[best].t) - px)) best = i;
    }
    if (best !== active) haptic.tick();
    setActive(best);
  };

  const shown = active !== null ? series[active] : null;
  const shownRaw = shown ? points.find((p) => p.t === shown.t) : undefined;

  return (
    <View>
      <View style={styles.readout}>
        {shown ? (
          <>
            <Text variant="headline" style={{ color }}>
              {formatY(shown.y)}
            </Text>
            <Text variant="caption" tone="muted">
              {formatT(shown.t)}
              {line && shownRaw ? ` · gemessen ${formatY(shownRaw.y)}` : ''}
            </Text>
          </>
        ) : (
          <Text variant="caption" tone="faint">
            {/* Ruhiger Zeitraum statt Bedienhinweis – Ablesen per Antippen/Ziehen findet man von selbst. */}
            {formatT(t0)} – {formatT(t1)}
          </Text>
        )}
      </View>

      <Animated.View
        key={animationKey}
        entering={FadeIn.duration(motion.normal)}
        style={{ height }}
        onLayout={(e: LayoutChangeEvent) => setWidth(e.nativeEvent.layout.width)}
        onStartShouldSetResponder={() => true}
        onResponderGrant={pick}
        onResponderMove={pick}
        onResponderRelease={() => setActive(null)}
        onResponderTerminate={() => setActive(null)}
        onResponderTerminationRequest={() => true}>
        {width > 0 ? (
          <Svg width={width} height={height}>
            <Defs>
              <LinearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
                <Stop offset="0" stopColor={color} stopOpacity={0.28} />
                <Stop offset="1" stopColor={color} stopOpacity={0} />
              </LinearGradient>
            </Defs>

            {ticks.map((v) => (
              <Line
                key={v}
                x1={PAD.left}
                x2={PAD.left + innerW}
                y1={y(v)}
                y2={y(v)}
                stroke={svg.border}
                strokeWidth={1}
              />
            ))}

            {goalInView && goal != null ? (
              <Line
                x1={PAD.left}
                x2={PAD.left + innerW}
                y1={y(goal)}
                y2={y(goal)}
                stroke={svg.text}
                strokeOpacity={0.5}
                strokeDasharray="5 5"
                strokeWidth={1.25}
              />
            ) : null}

            {area ? <Path d={area} fill={`url(#${gradientId})`} /> : null}

            {line
              ? points.map((p) => (
                  <Circle key={p.t} cx={x(p.t)} cy={y(p.y)} r={2.2} fill={svg.textMuted} fillOpacity={0.55} />
                ))
              : null}

            {bridges.map((b) => (
              <Line
                key={b.to.t}
                x1={x(b.from.t)}
                y1={y(b.from.y)}
                x2={x(b.to.t)}
                y2={y(b.to.y)}
                stroke={color}
                strokeOpacity={0.45}
                strokeWidth={1.5}
                strokeDasharray="2 5"
                strokeLinecap="round"
              />
            ))}
            {parts
              .filter((seg) => seg.length === 1)
              .map((seg) => (
                <Circle key={`solo-${seg[0].t}`} cx={x(seg[0].t)} cy={y(seg[0].y)} r={3} fill={color} />
              ))}

            <Path d={path} stroke={color} strokeWidth={2.5} fill="none" strokeLinejoin="round" strokeLinecap="round" />

            {shown ? (
              <>
                <Line
                  x1={x(shown.t)}
                  x2={x(shown.t)}
                  y1={PAD.top}
                  y2={PAD.top + innerH}
                  stroke={svg.textMuted}
                  strokeWidth={1}
                />
                <Circle cx={x(shown.t)} cy={y(shown.y)} r={5} fill={color} stroke={svg.bg} strokeWidth={2} />
              </>
            ) : (
              <>
                <Circle cx={x(last.t)} cy={y(last.y)} r={9} fill={color} fillOpacity={0.2} />
                <Circle cx={x(last.t)} cy={y(last.y)} r={4.5} fill={color} stroke={svg.bg} strokeWidth={2} />
              </>
            )}
          </Svg>
        ) : null}

        {width > 0
          ? ticks.map((v) => (
              <Text key={v} variant="caption" tone="faint" style={[styles.tick, { top: y(v) - 9 }]}>
                {tickLabel.format(v)}
              </Text>
            ))
          : null}
      </Animated.View>

      <View style={styles.xAxis}>
        <Text variant="caption" tone="faint">
          {formatT(t0)}
        </Text>
        {goal != null && !goalInView ? (
          <Text variant="caption" tone="faint">
            Ziel {formatY(goal)} {goal < min ? '↓' : '↑'}
          </Text>
        ) : null}
        <Text variant="caption" tone="faint">
          {formatT(t1)}
        </Text>
      </View>

      {legend ? (
        <View
          style={styles.legend}
          accessible
          accessibilityLabel={`Punkte: ${legend.points}. Linie: ${legend.line}.${goalInView ? ' Gestrichelt: Ziel.' : ''}`}>
          <View style={styles.legendItem}>
            <View style={[styles.legendDot, { backgroundColor: svg.textMuted }]} />
            <Text variant="caption" tone="faint">
              {legend.points}
            </Text>
          </View>
          <View style={styles.legendItem}>
            <View style={[styles.legendLine, { backgroundColor: color }]} />
            <Text variant="caption" tone="faint">
              {legend.line}
            </Text>
          </View>
          {goalInView ? (
            <View style={styles.legendItem}>
              <View style={styles.legendDash}>
                <View style={[styles.legendDashPart, { backgroundColor: svg.textMuted }]} />
                <View style={[styles.legendDashPart, { backgroundColor: svg.textMuted }]} />
              </View>
              <Text variant="caption" tone="faint">
                Ziel
              </Text>
            </View>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  readout: { minHeight: 40, justifyContent: 'center', marginBottom: space.xs },
  tick: { position: 'absolute', right: 0, width: PAD.right - 6, textAlign: 'right', fontSize: 11 },
  xAxis: { flexDirection: 'row', justifyContent: 'space-between', marginTop: space.xs },
  legend: { flexDirection: 'row', justifyContent: 'center', gap: space.lg, marginTop: space.sm },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  legendDot: { width: 5, height: 5, borderRadius: 3, opacity: 0.7 },
  legendLine: { width: 14, height: 2.5, borderRadius: 2 },
  legendDash: { flexDirection: 'row', gap: 3 },
  legendDashPart: { width: 5, height: 1.5 },
});
