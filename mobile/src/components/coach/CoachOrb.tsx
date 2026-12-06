import { useEffect, useId } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, {
  Easing,
  cancelAnimation,
  useAnimatedStyle,
  useFrameCallback,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import Svg, { Circle, Defs, LinearGradient, RadialGradient, Stop } from 'react-native-svg';

import { areas } from '@/theme/tokens';

const COACH = areas.coach;

/** Farbschlieren im Inneren – drehen gegeneinander, wie Licht in Flüssigkeit. */
const BLOBS = [
  { id: 'a', color: '#B79CFF', x: 0.3, y: 0.32, r: 0.55, speed: 34, wobble: 0 },
  { id: 'b', color: '#4FA8FF', x: 0.72, y: 0.6, r: 0.5, speed: -47, wobble: 2.1 },
  { id: 'c', color: '#FF6FD8', x: 0.42, y: 0.78, r: 0.42, speed: 62, wobble: 4.2 },
] as const;

/**
 * Das Gesicht des Coaches: eine leuchtende Kugel mit wirbelnden Farben, Glanzlicht und weichem Schein.
 * Denkt der Coach nach, dreht und pulsiert sie schneller. Bei „Bewegung reduzieren“ steht sie still.
 * `size` ist der Durchmesser der Kugel; mit `halo` kommt der Schein drumherum dazu (braucht Platz).
 */
export function CoachOrb({ size = 84, active = false, halo = true }: { size?: number; active?: boolean; halo?: boolean }) {
  const reduced = useReducedMotion();
  // Eigene Kennungen je Kugel – im Web teilen sich alle SVGs einen Namensraum.
  const uid = useId().replace(/[^a-zA-Z0-9]/g, '');
  const clock = useSharedValue(0);
  const speed = useSharedValue(1);

  useFrameCallback((f) => {
    clock.set(clock.get() + ((f.timeSincePreviousFrame ?? 16) / 1000) * speed.get());
  }, !reduced);

  useEffect(() => {
    speed.set(withTiming(active ? 3.2 : 1, { duration: 700, easing: Easing.inOut(Easing.quad) }));
  }, [active, speed]);

  const box = halo ? size * 2 : size;
  const inner = size * 1.5; // Schlieren größer als die Kugel, damit beim Drehen keine Kante sichtbar wird

  const glow = useAnimatedStyle(() => {
    const b = (Math.sin(clock.get() * 1.4) + 1) / 2;
    return { opacity: 0.55 + b * 0.45, transform: [{ scale: 0.88 + b * 0.16 }] };
  });
  const body = useAnimatedStyle(() => ({ transform: [{ scale: 1 + Math.sin(clock.get() * 1.4) * 0.025 }] }));
  const ring = useAnimatedStyle(() => ({ transform: [{ rotate: `${clock.get() * 50}deg` }] }));

  return (
    <View style={{ width: box, height: box, alignItems: 'center', justifyContent: 'center' }} accessible={false}>
      {halo ? (
        <Animated.View style={[StyleSheet.absoluteFill, glow]}>
          <Svg width={box} height={box}>
            <Defs>
              <RadialGradient id={`orbHalo${uid}`} cx="50%" cy="50%" r="50%">
                <Stop offset="0.3" stopColor={COACH.color} stopOpacity={0.42} />
                <Stop offset="0.55" stopColor="#6E7BFF" stopOpacity={0.14} />
                <Stop offset="1" stopColor={COACH.color} stopOpacity={0} />
              </RadialGradient>
            </Defs>
            <Circle cx={box / 2} cy={box / 2} r={box / 2} fill={`url(#orbHalo${uid})`} />
          </Svg>
        </Animated.View>
      ) : null}

      <Animated.View
        style={[
          styles.body,
          { width: size, height: size, borderRadius: size / 2, shadowRadius: size * 0.3 },
          body,
        ]}>
        {/* Grund: tiefes Violett */}
        <Svg width={size} height={size} style={StyleSheet.absoluteFill}>
          <Defs>
            <RadialGradient id={`orbBase${uid}`} cx="50%" cy="55%" r="60%">
              <Stop offset="0" stopColor="#6A4FE0" />
              <Stop offset="1" stopColor="#1E1450" />
            </RadialGradient>
          </Defs>
          <Circle cx={size / 2} cy={size / 2} r={size / 2} fill={`url(#orbBase${uid})`} />
        </Svg>

        {BLOBS.map((b) => (
          <Blob key={b.id} blob={b} clock={clock} inner={inner} size={size} uid={uid} />
        ))}

        {/* Glanzlicht oben links und feiner Lichtrand – macht aus der Fläche eine Kugel */}
        <Svg width={size} height={size} style={StyleSheet.absoluteFill}>
          <Defs>
            <RadialGradient id={`orbShine${uid}`} cx="34%" cy="24%" r="38%">
              <Stop offset="0" stopColor="#FFFFFF" stopOpacity={0.75} />
              <Stop offset="1" stopColor="#FFFFFF" stopOpacity={0} />
            </RadialGradient>
            <RadialGradient id={`orbShade${uid}`} cx="50%" cy="50%" r="50%">
              <Stop offset="0.7" stopColor="#000000" stopOpacity={0} />
              <Stop offset="1" stopColor="#0B0620" stopOpacity={0.55} />
            </RadialGradient>
            <LinearGradient id={`orbRim${uid}`} x1="0.2" y1="0" x2="0.8" y2="1">
              <Stop offset="0" stopColor="#FFFFFF" stopOpacity={0.7} />
              <Stop offset="0.5" stopColor="#FFFFFF" stopOpacity={0.05} />
              <Stop offset="1" stopColor="#9FD0FF" stopOpacity={0.45} />
            </LinearGradient>
          </Defs>
          <Circle cx={size / 2} cy={size / 2} r={size / 2} fill={`url(#orbShade${uid})`} />
          <Circle cx={size / 2} cy={size / 2} r={size / 2} fill={`url(#orbShine${uid})`} />
          <Circle cx={size / 2} cy={size / 2} r={size / 2 - 0.75} stroke={`url(#orbRim${uid})`} strokeWidth={1.5} fill="none" />
        </Svg>
      </Animated.View>

      {halo ? (
        <Animated.View style={[styles.ring, { width: size * 1.32, height: size * 1.32 }, ring]} pointerEvents="none">
          <Svg width={size * 1.32} height={size * 1.32}>
            <Defs>
              <LinearGradient id={`orbArc${uid}`} x1="0" y1="0" x2="1" y2="1">
                <Stop offset="0" stopColor="#FFFFFF" stopOpacity={0.85} />
                <Stop offset="0.45" stopColor={COACH.color} stopOpacity={0.5} />
                <Stop offset="1" stopColor={COACH.color} stopOpacity={0} />
              </LinearGradient>
            </Defs>
            <Circle
              cx={size * 0.66}
              cy={size * 0.66}
              r={size * 0.66 - 1}
              stroke={`url(#orbArc${uid})`}
              strokeWidth={1.5}
              strokeLinecap="round"
              strokeDasharray={`${2 * Math.PI * (size * 0.66 - 1) * 0.28} ${2 * Math.PI * size}`}
              fill="none"
            />
          </Svg>
        </Animated.View>
      ) : null}
    </View>
  );
}

function Blob({
  blob,
  clock,
  inner,
  size,
  uid,
}: {
  blob: (typeof BLOBS)[number];
  uid: string;
  clock: SharedValue<number>;
  inner: number;
  size: number;
}) {
  const style = useAnimatedStyle(() => {
    const t = clock.get();
    return {
      transform: [{ rotate: `${t * blob.speed}deg` }, { scale: 1 + Math.sin(t * 1.1 + blob.wobble) * 0.12 }],
    };
  });
  const id = `orbBlob${blob.id}${uid}`;
  return (
    <Animated.View
      style={[{ position: 'absolute', width: inner, height: inner, left: (size - inner) / 2, top: (size - inner) / 2 }, style]}>
      <Svg width={inner} height={inner}>
        <Defs>
          <RadialGradient id={id} cx="50%" cy="50%" r="50%">
            <Stop offset="0" stopColor={blob.color} stopOpacity={0.95} />
            <Stop offset="1" stopColor={blob.color} stopOpacity={0} />
          </RadialGradient>
        </Defs>
        <Circle cx={inner * blob.x} cy={inner * blob.y} r={inner * blob.r * 0.5} fill={`url(#${id})`} />
      </Svg>
    </Animated.View>
  );
}

/** Drei Punkte, die nacheinander aufleuchten – „Coach denkt nach“. */
export function ThinkingDots() {
  return (
    <View style={styles.dots} accessibilityLabel="Coach denkt nach">
      {[0, 1, 2].map((i) => (
        <Dot key={i} delay={i * 160} />
      ))}
    </View>
  );
}

function Dot({ delay }: { delay: number }) {
  const reduced = useReducedMotion();
  const t = useSharedValue(reduced ? 1 : 0);
  useEffect(() => {
    if (reduced) return;
    const id = setTimeout(() => {
      t.set(withRepeat(withTiming(1, { duration: 520, easing: Easing.inOut(Easing.quad) }), -1, true));
    }, delay);
    return () => {
      clearTimeout(id);
      cancelAnimation(t);
    };
  }, [delay, reduced, t]);
  const style = useAnimatedStyle(() => ({
    opacity: 0.3 + t.get() * 0.7,
    transform: [{ translateY: -t.get() * 3 }],
  }));
  return <Animated.View style={[styles.dot, style]} />;
}

const styles = StyleSheet.create({
  body: {
    overflow: 'hidden',
    shadowColor: COACH.color,
    shadowOpacity: 0.7,
    shadowOffset: { width: 0, height: 0 },
  },
  ring: { position: 'absolute' },
  dots: { flexDirection: 'row', alignItems: 'center', gap: 5, height: 24 },
  dot: { width: 7, height: 7, borderRadius: 4, backgroundColor: areas.coach.color },
});
