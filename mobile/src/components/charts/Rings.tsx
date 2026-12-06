import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect } from 'react';
import { Platform, View } from 'react-native';
import Animated, {
  Easing,
  useAnimatedProps,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withSequence,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import Svg, { Circle } from 'react-native-svg';

import { withAlpha } from '@/theme/tokens';
import { useResolveColor } from '@/theme/use-color';

const AnimatedCircle = Animated.createAnimatedComponent(Circle);

// Im Browser (Vorschau) laufen animierte SVG-Eigenschaften nicht zuverlässig → dort statisch.
const ANIMATE = Platform.OS !== 'web';

export type Ring = {
  progress: number;
  color: string;
  /** Unausgefüllter Teil – ohne Angabe ein Hauch der Ringfarbe. */
  track?: string;
  /** Ziel heute erreicht – der Ring leuchtet einmal kurz auf. */
  celebrate?: boolean;
};

/**
 * Konzentrische Fortschrittsringe (außen → innen). Zeichnen sich beim Öffnen
 * des Tabs weich auf – auf dem UI-Thread, ohne Ruckeln.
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
  const reduced = useReducedMotion();
  const still = reduced || !ANIMATE;
  const t = useSharedValue(still ? 1 : 0);
  const max = useSharedValue(0);
  const glow = useSharedValue(0);

  useEffect(() => {
    if (boost === 0 || still) return;
    max.set(
      withSequence(
        withTiming(1, { duration: 420, easing: Easing.out(Easing.cubic) }),
        withDelay(220, withTiming(0, { duration: 650, easing: Easing.inOut(Easing.cubic) })),
      ),
    );
  }, [boost, still, max]);

  const celebrating = rings.some((r) => r.celebrate);
  useEffect(() => {
    if (!celebrating || still) return;
    glow.set(withDelay(1000, withSequence(withTiming(1, { duration: 360 }), withTiming(0, { duration: 900 }))));
  }, [celebrating, still, glow]);

  useFocusEffect(
    useCallback(() => {
      if (still) return;
      t.set(0);
      t.set(withDelay(120, withTiming(1, { duration: 900, easing: Easing.out(Easing.cubic) })));
    }, [still, t]),
  );

  return (
    <View style={{ width: size, height: size }}>
      <Svg width={size} height={size} style={{ transform: [{ rotate: '-90deg' }] }}>
        {rings.map((r, i) => {
          const radius = size / 2 - stroke / 2 - i * (stroke + gap);
          return <RingArc key={i} cx={size / 2} radius={radius} stroke={stroke} ring={r} t={t} max={max} glow={glow} />;
        })}
      </Svg>
    </View>
  );
}

function RingArc({
  cx,
  radius,
  stroke,
  ring: raw,
  t,
  max,
  glow,
}: {
  cx: number;
  radius: number;
  stroke: number;
  ring: Ring;
  t: SharedValue<number>;
  max: SharedValue<number>;
  glow: SharedValue<number>;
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
          stroke={ring.color}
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
          stroke={ring.color}
          strokeWidth={stroke}
          fill="none"
          strokeLinecap="round"
          strokeDasharray={`${circumference} ${circumference}`}
          strokeDashoffset={circumference * (1 - target)}
          opacity={target > 0 ? 1 : 0}
        />
      )}
    </>
  );
}
