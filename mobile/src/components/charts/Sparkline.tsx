import { useEffect, useId, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, {
  Easing,
  ReduceMotion,
  useAnimatedProps,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withTiming,
} from 'react-native-reanimated';
import Svg, { Defs, LinearGradient, Path, Stop } from 'react-native-svg';

import { usePulse } from '@/components/ui/motion';
import { useResolveColor } from '@/theme/use-color';

const AnimatedPath = Animated.createAnimatedComponent(Path);
const EASE = Easing.bezier(0.2, 0.8, 0.2, 1);
// Im Browser laufen animierte SVG-Eigenschaften nicht zuverlässig – dort steht die Linie gleich.
const DRAW = process.env.EXPO_OS !== 'web';

type Pt = { x: number; y: number };

/** Weiche Kurve durch alle Punkte (Catmull-Rom als Bézier) – ohne Überschwingen über die Werte hinaus. */
function smoothPath(pts: Pt[]): string {
  let d = `M${pts[0].x.toFixed(1)},${pts[0].y.toFixed(1)}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[Math.max(0, i - 1)];
    const p1 = pts[i];
    const p2 = pts[i + 1];
    const p3 = pts[Math.min(pts.length - 1, i + 2)];
    const c1 = { x: p1.x + (p2.x - p0.x) / 6, y: p1.y + (p2.y - p0.y) / 6 };
    const c2 = { x: p2.x - (p3.x - p1.x) / 6, y: p2.y - (p3.y - p1.y) / 6 };
    // Kontrollpunkte auf die Höhe der Nachbarn begrenzen, damit die Kurve nicht ausbeult.
    const lo = Math.min(p1.y, p2.y);
    const hi = Math.max(p1.y, p2.y);
    c1.y = Math.max(lo, Math.min(hi, c1.y));
    c2.y = Math.max(lo, Math.min(hi, c2.y));
    d += ` C${c1.x.toFixed(1)},${c1.y.toFixed(1)} ${c2.x.toFixed(1)},${c2.y.toFixed(1)} ${p2.x.toFixed(1)},${p2.y.toFixed(1)}`;
  }
  return d;
}

/**
 * Kleine Verlaufslinie ohne Achsen – zeigt nur die Richtung. Zeichnet sich beim Öffnen von links nach rechts,
 * die Fläche darunter blendet ein, der Endpunkt leuchtet und pulsiert ruhig.
 * `minSpan`: so viel umfasst die Höhe mindestens (z. B. 3 kg), damit kleine Schwankungen nicht dramatisch wirken.
 */
export function Sparkline({
  values,
  color: colorProp,
  height = 52,
  minSpan = 0.5,
}: {
  values: number[];
  color: string;
  height?: number;
  minSpan?: number;
}) {
  const color = useResolveColor()(colorProp);
  const id = `spark-${useId().replace(/[^a-zA-Z0-9]/g, '')}`;
  const [width, setWidth] = useState(0);
  const pad = 5;
  let line = '';
  let area = '';
  let last: Pt | null = null;
  let length = 0;
  if (width > 0 && values.length >= 2) {
    const min = Math.min(...values);
    const max = Math.max(...values);
    const span = Math.max(max - min, minSpan);
    const mid = (min + max) / 2;
    const lo = mid - span / 2;
    const pts = values.map((v, i) => ({
      x: pad + (i / (values.length - 1)) * (width - pad * 2),
      y: pad + (1 - (v - lo) / span) * (height - pad * 2),
    }));
    line = smoothPath(pts);
    area = `${line} L${pts[pts.length - 1].x.toFixed(1)},${height} L${pts[0].x.toFixed(1)},${height} Z`;
    last = pts[pts.length - 1];
    for (let i = 1; i < pts.length; i++) length += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
    length = Math.ceil(length * 1.08) + 2;
  }
  return (
    <View style={{ height }} onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
      {line && last ? <Drawn key={`${width}-${values.length}`} {...{ id, line, area, last, length, color, width, height }} /> : null}
    </View>
  );
}

function Drawn({
  id,
  line,
  area,
  last,
  length,
  color,
  width,
  height,
}: {
  id: string;
  line: string;
  area: string;
  last: Pt;
  length: number;
  color: string;
  width: number;
  height: number;
}) {
  const reduced = useReducedMotion();
  const still = reduced || !DRAW;
  const draw = useSharedValue(still ? 1 : 0);
  const fill = useSharedValue(reduced ? 1 : 0);
  const dot = useSharedValue(reduced ? 1 : 0);
  const pulse = usePulse(2400, 2000);
  useEffect(() => {
    if (reduced) return;
    const rm = ReduceMotion.System;
    if (!still) draw.set(withDelay(150, withTiming(1, { duration: 1500, easing: EASE, reduceMotion: rm }), rm));
    fill.set(withDelay(700, withTiming(1, { duration: 900, reduceMotion: rm }), rm));
    dot.set(withDelay(1350, withTiming(1, { duration: 400, reduceMotion: rm }), rm));
  }, [reduced, still, draw, fill, dot]);

  const lineProps = useAnimatedProps(() => ({ strokeDashoffset: length * (1 - draw.value) }));
  const areaStyle = useAnimatedStyle(() => ({ opacity: fill.value }));
  const dotStyle = useAnimatedStyle(() => ({
    opacity: dot.value,
    transform: [{ scale: dot.value * (1 + 0.35 * pulse.value) }],
  }));

  return (
    <>
      <Animated.View style={[StyleSheet.absoluteFill, areaStyle]}>
        <Svg width={width} height={height}>
          <Defs>
            <LinearGradient id={`${id}-fill`} x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0" stopColor={color} stopOpacity={0.3} />
              <Stop offset="1" stopColor={color} stopOpacity={0} />
            </LinearGradient>
          </Defs>
          <Path d={area} fill={`url(#${id}-fill)`} />
        </Svg>
      </Animated.View>
      <Svg width={width} height={height} style={StyleSheet.absoluteFill}>
        {still ? (
          <Path d={line} stroke={color} strokeWidth={2.3} fill="none" strokeLinejoin="round" strokeLinecap="round" />
        ) : (
          <AnimatedPath
            d={line}
            stroke={color}
            strokeWidth={2.3}
            fill="none"
            strokeLinejoin="round"
            strokeLinecap="round"
            strokeDasharray={[length, length]}
            animatedProps={lineProps}
          />
        )}
      </Svg>
      {/* Endpunkt: weiß mit Schein in der Linienfarbe. */}
      <Animated.View
        pointerEvents="none"
        style={[styles.dot, { left: last.x - 4.5, top: last.y - 4.5, shadowColor: color }, dotStyle]}
      />
    </>
  );
}

const styles = StyleSheet.create({
  dot: {
    position: 'absolute',
    width: 9,
    height: 9,
    borderRadius: 4.5,
    backgroundColor: '#FFFFFF',
    shadowOpacity: 0.9,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 0 },
  },
});
