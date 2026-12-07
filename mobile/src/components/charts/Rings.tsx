import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useId } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import Animated, {
  Easing,
  ZoomIn,
  useAnimatedProps,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import Svg, { Circle, Defs, LinearGradient, Stop } from 'react-native-svg';

import { Icon } from '@/components/ui/Icon';
import { withAlpha } from '@/theme/tokens';
import { useResolveColor } from '@/theme/use-color';

const AnimatedCircle = Animated.createAnimatedComponent(Circle);

// Im Browser (Vorschau) laufen animierte SVG-Eigenschaften nicht zuverlässig → dort statisch.
const ANIMATE = Platform.OS !== 'web';

/** Funken beim Erreichen: so viele, so weit (in Strichbreiten). */
const SPARKS = 8;
const SPARK_REACH = 1.9;

export type Ring = {
  progress: number;
  color: string;
  /** Unausgefüllter Teil – ohne Angabe ein Hauch der Ringfarbe. */
  track?: string;
  /** Ziel heute erreicht – der Ring leuchtet einmal kurz auf, ein Lichtstreif läuft herum, Funken sprühen. */
  celebrate?: boolean;
  /** Ziel erreicht (nicht „drüber“): der Ring trägt einen ruhig atmenden Schein, solange er voll ist. */
  done?: boolean;
};

/** Hellt eine Hex-Farbe Richtung Weiß auf – für den Verlauf im Ring. Andere Formate bleiben, wie sie sind. */
function lighten(color: string, amount: number): string {
  const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(color);
  if (!m) return color;
  const mix = (h: string) => Math.round(parseInt(h, 16) + (255 - parseInt(h, 16)) * amount);
  return `#${[m[1], m[2], m[3]].map((h) => mix(h).toString(16).padStart(2, '0')).join('')}`;
}

/**
 * Konzentrische Fortschrittsringe (außen → innen). Zeichnen sich beim Öffnen
 * des Tabs weich auf – auf dem UI-Thread, ohne Ruckeln. Volle Ringe glühen leise,
 * sind alle voll, erscheint in der Mitte ein Haken.
 */
export function Rings({
  rings,
  size = 132,
  stroke = 13,
  gap = 4,
  boost = 0,
}: {
  rings: Ring[];
  size?: number;
  stroke?: number;
  gap?: number;
  /** Erhöhen = kleines Easter Egg: alle Ringe fahren kurz auf voll und wieder zurück. */
  boost?: number;
}) {
  const id = useId().replace(/[^a-zA-Z0-9]/g, '');
  const reduced = useReducedMotion();
  const still = reduced || !ANIMATE;
  const t = useSharedValue(still ? 1 : 0);
  const max = useSharedValue(0);
  const glow = useSharedValue(0);
  const burst = useSharedValue(0);
  const sweep = useSharedValue(0);
  const breathe = useSharedValue(0);

  useEffect(() => {
    if (boost === 0 || still) return;
    max.set(
      withSequence(
        withTiming(1, { duration: 420, easing: Easing.out(Easing.cubic) }),
        withDelay(220, withTiming(0, { duration: 650, easing: Easing.inOut(Easing.cubic) })),
      ),
    );
  }, [boost, still, max]);

  // Erreicht: kurz aufleuchten, Lichtstreif einmal herum, Funken sprühen – erst, wenn der Ring fertig gezeichnet ist.
  const celebrating = rings.some((r) => r.celebrate);
  useEffect(() => {
    if (!celebrating || still) return;
    glow.set(withDelay(1000, withSequence(withTiming(1, { duration: 360 }), withTiming(0, { duration: 900 }))));
    burst.set(0);
    burst.set(withDelay(1000, withTiming(1, { duration: 900, easing: Easing.out(Easing.cubic) })));
  }, [celebrating, still, glow, burst]);

  // Voll: Schein atmet ruhig (ca. 5 s pro Atemzug) – lebendig, aber nicht zappelig.
  const anyDone = rings.some((r) => r.done);
  useEffect(() => {
    if (!anyDone || still) {
      breathe.set(0);
      return;
    }
    breathe.set(withRepeat(withTiming(1, { duration: 2600, easing: Easing.inOut(Easing.sin) }), -1, true));
  }, [anyDone, still, breathe]);

  useFocusEffect(
    useCallback(() => {
      if (still) return;
      t.set(0);
      t.set(withDelay(120, withTiming(1, { duration: 900, easing: Easing.out(Easing.cubic) })));
      // Nach dem Aufzeichnen gleitet über volle Ringe ein Lichtstreif.
      sweep.set(0);
      sweep.set(withDelay(1050, withTiming(1, { duration: 1100, easing: Easing.inOut(Easing.cubic) })));
    }, [still, t, sweep]),
  );

  const allDone = rings.length > 0 && rings.every((r) => r.done);
  const hole = size - 2 * rings.length * (stroke + gap);
  const check = Math.round(Math.min(hole * 0.62, 44));

  return (
    <View style={{ width: size, height: size }}>
      <Svg width={size} height={size} style={{ transform: [{ rotate: '-90deg' }] }}>
        <Defs>
          {rings.map((r, i) => (
            <LinearGradient key={i} id={`ring-${id}-${i}`} x1="0" y1="0" x2="1" y2="1">
              <Stop offset="0" stopColor={lighten(r.color, 0.28)} />
              <Stop offset="1" stopColor={r.color} />
            </LinearGradient>
          ))}
        </Defs>
        {/* Schein voller Ringe zuerst – liegt hinter allen Ringen und trübt die Nachbarn nicht ein. */}
        {rings.map((r, i) =>
          r.done ? <RingHalo key={`h${i}`} cx={size / 2} radius={size / 2 - stroke / 2 - i * (stroke + gap)} stroke={stroke} color={r.color} t={t} breathe={breathe} /> : null,
        )}
        {rings.map((r, i) => {
          const radius = size / 2 - stroke / 2 - i * (stroke + gap);
          return (
            <RingArc
              key={i}
              cx={size / 2}
              radius={radius}
              stroke={stroke}
              ring={r}
              gradient={`url(#ring-${id}-${i})`}
              t={t}
              max={max}
              glow={glow}
              burst={burst}
              sweep={sweep}
            />
          );
        })}
      </Svg>
      {allDone && check >= 18 ? (
        <View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.center]}>
          <Animated.View
            entering={still ? undefined : ZoomIn.delay(1100).springify().damping(14)}
            style={[
              styles.check,
              { width: check, height: check, borderRadius: check / 2, backgroundColor: withAlpha(rings[0].color, 0.18) },
            ]}>
            <Icon name="check" size={Math.round(check * 0.5)} color={rings[0].color} />
          </Animated.View>
        </View>
      ) : null}
    </View>
  );
}

function RingArc({
  cx,
  radius,
  stroke,
  ring: raw,
  gradient,
  t,
  max,
  glow,
  burst,
  sweep,
}: {
  cx: number;
  radius: number;
  stroke: number;
  ring: Ring;
  gradient: string;
  t: SharedValue<number>;
  max: SharedValue<number>;
  glow: SharedValue<number>;
  burst: SharedValue<number>;
  sweep: SharedValue<number>;
}) {
  const r = useResolveColor();
  const ring = { ...raw, color: r(raw.color), track: r(raw.track ?? withAlpha(raw.color, 0.15)) };
  const circumference = 2 * Math.PI * radius;
  const target = Math.max(0, Math.min(1, ring.progress));
  const props = useAnimatedProps(() => {
    // Easter Egg: `max` schiebt den Stand kurz Richtung voll.
    const shown = target + (1 - target) * max.value;
    return { strokeDashoffset: circumference * (1 - shown * t.value), opacity: shown > 0 ? 1 : 0 };
  });
  const glowProps = useAnimatedProps(() => ({ opacity: glow.value * 0.4 }));
  // Lichtstreif: kurzes, helles Stück, das einmal im Kreis läuft und an den Enden ausblendet.
  const seg = circumference * 0.16;
  const sweepProps = useAnimatedProps(() => ({
    strokeDashoffset: seg - sweep.value * (circumference + seg),
    opacity: Math.sin(Math.PI * sweep.value) * 0.75,
  }));
  return (
    <>
      <Circle cx={cx} cy={cx} r={radius} stroke={ring.track} strokeWidth={stroke} fill="none" />
      {ANIMATE && raw.celebrate ? (
        <AnimatedCircle cx={cx} cy={cx} r={radius} stroke={ring.color} strokeWidth={stroke * 1.9} fill="none" animatedProps={glowProps} />
      ) : null}
      {ANIMATE ? (
        <AnimatedCircle
          cx={cx}
          cy={cx}
          r={radius}
          stroke={gradient}
          strokeWidth={stroke}
          fill="none"
          strokeLinecap="round"
          strokeDasharray={`${circumference} ${circumference}`}
          animatedProps={props}
        />
      ) : (
        <Circle
          cx={cx}
          cy={cx}
          r={radius}
          stroke={gradient}
          strokeWidth={stroke}
          fill="none"
          strokeLinecap="round"
          strokeDasharray={`${circumference} ${circumference}`}
          strokeDashoffset={circumference * (1 - target)}
          opacity={target > 0 ? 1 : 0}
        />
      )}
      {ANIMATE && raw.done ? (
        <AnimatedCircle
          cx={cx}
          cy={cx}
          r={radius}
          stroke="#FFFFFF"
          strokeWidth={stroke * 0.42}
          strokeLinecap="round"
          fill="none"
          strokeDasharray={`${seg} ${circumference + seg}`}
          animatedProps={sweepProps}
        />
      ) : null}
      {ANIMATE && raw.celebrate
        ? Array.from({ length: SPARKS }, (_, k) => (
            <Spark key={k} index={k} cx={cx} radius={radius} stroke={stroke} color={ring.color} burst={burst} />
          ))
        : null}
    </>
  );
}

/** Atmender Schein um einen vollen Ring: breiter, sehr zarter Strich. */
function RingHalo({
  cx,
  radius,
  stroke,
  color,
  t,
  breathe,
}: {
  cx: number;
  radius: number;
  stroke: number;
  color: string;
  t: SharedValue<number>;
  breathe: SharedValue<number>;
}) {
  const c = useResolveColor()(color);
  const props = useAnimatedProps(() => ({ opacity: (0.1 + breathe.value * 0.14) * t.value }));
  return ANIMATE ? (
    <AnimatedCircle cx={cx} cy={cx} r={radius} stroke={c} strokeWidth={stroke * 1.7} fill="none" animatedProps={props} />
  ) : (
    <Circle cx={cx} cy={cx} r={radius} stroke={c} strokeWidth={stroke * 1.7} fill="none" opacity={0.16} />
  );
}

/** Ein Funke: startet am Ringanfang (oben), fliegt nach außen und verglimmt. */
function Spark({
  index,
  cx,
  radius,
  stroke,
  color,
  burst,
}: {
  index: number;
  cx: number;
  radius: number;
  stroke: number;
  color: string;
  burst: SharedValue<number>;
}) {
  // Das SVG ist um −90° gedreht: Winkel 0 liegt oben, wo der Ring beginnt und endet.
  const angle = (index / SPARKS) * 2 * Math.PI;
  const reach = stroke * SPARK_REACH;
  const props = useAnimatedProps(() => {
    const p = burst.value;
    return {
      cx: cx + radius + Math.cos(angle) * reach * p,
      cy: cx + Math.sin(angle) * reach * p,
      r: (stroke * 0.16) * (1 - p * 0.6),
      opacity: p > 0 && p < 1 ? 1 - p : 0,
    };
  });
  return <AnimatedCircle fill={index % 2 ? '#FFFFFF' : color} animatedProps={props} />;
}

const styles = StyleSheet.create({
  center: { alignItems: 'center', justifyContent: 'center' },
  check: { alignItems: 'center', justifyContent: 'center' },
});
