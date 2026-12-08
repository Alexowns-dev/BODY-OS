import { useEffect, useId, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Animated, { useAnimatedStyle } from 'react-native-reanimated';
import Svg, { Circle, Defs, Line, LinearGradient, Rect, Stop } from 'react-native-svg';

import { Icon, Text } from '@/components/ui';
import type { RingView } from '@/domain/rings';
import type { HomeDesign } from '@/features/home-design';
import { space, withAlpha } from '@/theme/tokens';

import { EASE, fade, POP, seg, timed, useClock, wave } from './design-clock';
import { lap } from './DesignGraphic';

/**
 * Rechte Spalte des oberen Bereichs (bei den neuen Designs): Zahl zählt hoch, daneben bei Bedarf
 * „✓ Ziel“ oder „+X %“, darunter die Leiste in der Art des Designs. Die Leiste hat wie die Grafik
 * eine erste Runde und eine hellere zweite, wenn es drüber geht.
 */

export type BarKind = 'dash' | 'line' | 'glow' | 'seg' | 'ruler' | 'dots';

export const BAR_KIND: Record<Exclude<HomeDesign, 'original'>, BarKind> = {
  skala: 'dash',
  atom: 'line',
  bluete: 'glow',
  equalizer: 'seg',
  tacho: 'ruler',
  acht: 'dots',
  radar: 'line',
};

const TLine = timed(Line);
const TRect = timed(Rect);
const TCircle = timed(Circle);

const BAR_H = 10;
const Y = BAR_H / 2;

type Pattern = { width: number; dash?: number[]; cap: 'round' | 'butt'; track: number; y: number; inset: number };

const PATTERN: Record<BarKind, Pattern> = {
  dash: { width: 10, dash: [2, 3], cap: 'butt', track: 0.25, y: Y, inset: 0 },
  dots: { width: 3.2, dash: [0.001, 6.999], cap: 'round', track: 0.25, y: Y, inset: 3.5 },
  seg: { width: 7, dash: [8, 2], cap: 'butt', track: 0.25, y: Y, inset: 0 },
  ruler: { width: 6, dash: [1, 5], cap: 'butt', track: 0.44, y: 7, inset: 1 },
  line: { width: 5, cap: 'round', track: 0.23, y: Y, inset: 2.5 },
  glow: { width: 5, cap: 'round', track: 0.23, y: Y, inset: 2.5 },
};

/** Ganze Zahl im deutschen Format („1.840“) – die zählt beim Öffnen hoch. Anderes (z. B. „7:30“) bleibt stehen. */
function parseCount(value: string): number | null {
  return /^\d{1,3}(\.\d{3})*$/.test(value) ? Number(value.replace(/\./g, '')) : null;
}

function useCountUp(value: string, animate: boolean): string {
  const target = parseCount(value);
  const [shown, setShown] = useState<number | null>(animate && target !== null ? 0 : null);
  useEffect(() => {
    if (!animate || target === null) return;
    let frame = 0;
    const t0 = Date.now();
    const step = () => {
      const k = Math.min(1, (Date.now() - t0) / 1200);
      setShown(Math.round(target * (1 - Math.pow(1 - k, 3))));
      if (k < 1) frame = requestAnimationFrame(step);
      else setShown(null);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [animate, target]);
  return shown === null ? value : shown.toLocaleString('de-DE');
}

export function DesignLegendRow({
  view,
  kind,
  color,
  light,
  goal,
  onPress,
}: {
  view: RingView;
  kind: BarKind;
  color: string;
  light: string;
  goal: boolean;
  onPress: () => void;
}) {
  const clock = useClock();
  const value = useCountUp(view.value, clock.animate);
  const q = lap(view.progress);
  const plus = view.metric === 'kcal' && view.tone === 'over' ? '+' : '';
  const badge = q.over ? `+${Math.round((view.progress - 1) * 100)} %` : q.full && goal ? 'Ziel' : null;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${view.label}: ${plus}${view.value} ${view.suffix ?? ''}${badge ? `, ${badge}` : ''}`}
      onPress={onPress}
      style={({ pressed }) => [styles.row, pressed && { opacity: 0.6 }]}>
      <View style={styles.top}>
        <Text variant="metricSmall" numberOfLines={1} tone={view.missing ? 'faint' : 'default'} style={styles.number}>
          {plus}
          {value}
          {view.suffix ? (
            <Text variant="callout" tone="muted">
              {' '}
              {view.suffix}
            </Text>
          ) : null}
        </Text>
        {badge ? <Badge text={badge} check={!q.over} color={color} /> : null}
      </View>
      <Text variant="caption" tone="muted" numberOfLines={1}>
        {view.label}
      </Text>
      <Bar kind={kind} color={color} light={light} progress={view.progress} goal={goal} />
    </Pressable>
  );
}

/** Kleine Pille neben der Zahl – poppt auf, wenn die Leiste angekommen ist. */
function Badge({ text, check, color }: { text: string; check: boolean; color: string }) {
  const clock = useClock();
  const style = useAnimatedStyle(() => {
    const k = seg(clock.intro.value, 1.6, 0.5);
    return { opacity: Math.min(1, k * 3), transform: [{ scale: 0.4 + 0.6 * POP(k) }] };
  });
  return (
    <Animated.View style={[styles.badge, { backgroundColor: withAlpha(color, 0.2) }, clock.animate ? style : null]}>
      {check ? <Icon name="check" size={11} color={color} /> : null}
      <Text style={[styles.badgeText, { color }]}>{text}</Text>
    </Animated.View>
  );
}

function Bar({ kind, color, light, progress, goal }: { kind: BarKind; color: string; light: string; progress: number; goal: boolean }) {
  const clock = useClock();
  const id = `bar-${useId().replace(/[^a-zA-Z0-9]/g, '')}`;
  const [w, setW] = useState(0);
  const q = lap(progress);
  const P = PATTERN[kind];
  const usable = Math.max(0, w - 2 * P.inset);
  const x0 = P.inset;
  const fx = q.full && goal;
  const hw = q.over ? q.o : q.b;
  const fillEnd = (intro: number) => {
    'worklet';
    return x0 + usable * q.b * EASE(seg(intro, 0, 1.6));
  };
  const overEnd = (intro: number) => {
    'worklet';
    return x0 + usable * q.o * EASE(seg(intro, 1.6, 1.1));
  };
  const stroke = (c: string, opacity = 1) => ({
    stroke: c,
    strokeOpacity: opacity,
    strokeWidth: P.width,
    strokeLinecap: P.cap,
    strokeDasharray: P.dash,
    y1: P.y,
    y2: P.y,
  });
  const shine = kind === 'dash' || kind === 'dots' || kind === 'seg' || kind === 'glow';
  const gradient = kind === 'line' || kind === 'glow';
  const fill = gradient ? `url(#${id})` : color;

  // Ring, der bei „voll“ am Leistenende aufspringt (als View – darf über die Leiste hinausragen).
  const popStyle = useAnimatedStyle(() => {
    const k = seg(clock.intro.value, 1.6, 0.9);
    return { opacity: fade(k), transform: [{ scale: 0.4 + 3 * k }] };
  });

  return (
    <View style={styles.bar} onLayout={(e) => setW(Math.round(e.nativeEvent.layout.width))}>
      {w > 0 ? (
        <Svg width={w} height={BAR_H}>
          {gradient ? (
            <Defs>
              {/* In Bildpunkten – bei einer waagerechten Linie (Höhe 0) greift der Verlauf sonst nicht. */}
              <LinearGradient id={id} gradientUnits="userSpaceOnUse" x1={x0} y1={0} x2={x0 + usable} y2={0}>
                <Stop offset="0" stopColor={color} stopOpacity={kind === 'glow' ? 0.35 : 0.45} />
                <Stop offset="1" stopColor={color} stopOpacity={1} />
              </LinearGradient>
            </Defs>
          ) : null}
          <Line x1={x0} x2={x0 + usable} {...stroke(color, P.track)} />
          {kind === 'glow' && q.b > 0 ? (
            <TLine x1={x0} {...stroke(color, 0.3)} strokeWidth={14} f={(intro) => {
              'worklet';
              const x2 = fillEnd(intro);
              return { x2, opacity: x2 > x0 + 0.5 ? 1 : 0 };
            }} />
          ) : null}
          {fx ? (
            // Voll: leiser, pulsierender Schein unter der Leiste.
            <TLine x1={x0} x2={x0 + usable} {...stroke(color, 0.45)} strokeWidth={P.width + 6} f={(_, loop) => {
              'worklet';
              return { opacity: wave(loop, 2.8, 2.8) };
            }} />
          ) : null}
          {q.b > 0 ? (
            <TLine x1={x0} {...stroke(color)} stroke={fill} f={(intro) => {
              'worklet';
              const x2 = fillEnd(intro);
              return { x2, opacity: x2 > x0 + 0.5 ? 1 : 0 };
            }} />
          ) : null}
          {shine && q.b > 0 ? (
            <TLine {...stroke('#FFFFFF', 0.55)} f={(intro, loop) => {
              'worklet';
              const end = fillEnd(intro);
              if (loop < 1.8) return { x1: x0, x2: x0, opacity: 0, strokeDashoffset: 0 };
              const k = ((loop - 1.8) % 3.2) / 3.2;
              const e = k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2;
              const half = usable * 0.12;
              const center = x0 - half + (end - x0 + 2 * half) * e;
              const x1 = Math.max(x0, center - half);
              const x2 = Math.min(end, center + half);
              return { x1, x2, opacity: x2 > x1 + 0.5 ? 1 : 0, strokeDashoffset: x1 - x0 };
            }} />
          ) : null}
          {fx ? (
            // Voll: einmal kurz aufblitzen.
            <TLine x1={x0} x2={x0 + usable * q.b} {...stroke('#FFFFFF')} f={(intro) => {
              'worklet';
              return { opacity: 0.55 * Math.sin(Math.PI * seg(intro, 1.6, 1)) };
            }} />
          ) : null}
          {q.over ? (
            <>
              <TLine x1={x0} {...stroke(color, 0.55)} strokeWidth={P.width + 5} f={(intro) => {
                'worklet';
                const x2 = overEnd(intro);
                return { x2, opacity: x2 > x0 + 0.5 ? 1 : 0 };
              }} />
              <TLine x1={x0} {...stroke(light)} f={(intro) => {
                'worklet';
                const x2 = overEnd(intro);
                return { x2, opacity: x2 > x0 + 0.5 ? 1 : 0 };
              }} />
            </>
          ) : null}
          {kind === 'ruler' ? (
            <>
              <TRect y={0} width={6} height={BAR_H} rx={2} fill={color} opacity={0.4} f={(intro) => {
                'worklet';
                return { x: Math.max(0, x0 + usable * hw * EASE(seg(intro, 0, 1.6)) - 3) };
              }} />
              <TRect y={0} width={2} height={BAR_H} rx={1} fill="#FFFFFF" f={(intro) => {
                'worklet';
                return { x: Math.max(0, x0 + usable * hw * EASE(seg(intro, 0, 1.6)) - 1) };
              }} />
            </>
          ) : null}
          {kind === 'line' ? <LineHead x0={x0} usable={usable} at={hw} color={color} /> : null}
        </Svg>
      ) : null}
      {fx ? (
        <Animated.View
          pointerEvents="none"
          style={[styles.pop, { borderColor: color }, clock.animate ? popStyle : { opacity: 0 }]}
        />
      ) : null}
    </View>
  );
}

function LineHead({ x0, usable, at, color }: { x0: number; usable: number; at: number; color: string }) {
  const x = (intro: number) => {
    'worklet';
    return Math.max(3.5, x0 + usable * at * EASE(seg(intro, 0, 1.6)));
  };
  return (
    <>
      <HeadDot r={6.5} color={color} x={x} halo />
      <HeadDot r={3.5} color="#FFFFFF" x={x} />
    </>
  );
}

function HeadDot({ r, color, x, halo = false }: { r: number; color: string; x: (intro: number) => number; halo?: boolean }) {
  return (
    <TCircle
      cy={Y}
      fill={color}
      f={(intro, loop) => {
        'worklet';
        const k = wave(loop, 2.2, 1.6);
        return { cx: x(intro), r: halo ? r * (1 + 0.4 * k) : r, opacity: halo ? 0.45 * (1 - 0.6 * k) : 1 };
      }}
    />
  );
}

const styles = StyleSheet.create({
  row: { flex: 1 },
  top: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  number: { flexShrink: 1 },
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    height: 18,
    paddingHorizontal: 7,
    borderRadius: 9,
  },
  badgeText: { fontSize: 11, lineHeight: 13, fontWeight: '700' },
  bar: { height: BAR_H, marginTop: 5, marginRight: space.lg, justifyContent: 'center' },
  pop: {
    position: 'absolute',
    right: -3,
    top: BAR_H / 2 - 6,
    width: 12,
    height: 12,
    borderRadius: 6,
    borderWidth: 2,
  },
});
