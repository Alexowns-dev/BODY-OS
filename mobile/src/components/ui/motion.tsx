import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { Platform, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import Animated, {
  cancelAnimation,
  Easing,
  ReduceMotion,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withTiming,
  type EntryAnimationsValues,
  type LayoutAnimation,
} from 'react-native-reanimated';
import Svg, { Circle, Defs, LinearGradient, Rect, Stop } from 'react-native-svg';

/**
 * Gemeinsame Bewegungen der Seiten: Einblenden, Hochzählen, Leisten füllen, dezente Dauer-Effekte.
 * Alles läuft beim Öffnen einmal ab; bei „Bewegung reduzieren“ steht sofort der Endzustand.
 */

/** Schneller Start, weiches Auslaufen – die Grundkurve aller Bewegungen. */
export const EASE_OUT = Easing.bezier(0.2, 0.8, 0.2, 1);
/** Mit leichtem Überschwingen (Balken, Knöpfe). */
export const SPRINGY = Easing.bezier(0.3, 1.5, 0.5, 1);

/** Kacheln einblenden: von 16 pt unten und 98,5 % Größe, je Element 50 ms später (höchstens 450 ms). */
export function rise(i: number) {
  const delay = Math.min(Math.max(i, 0) * 50, 450);
  return (_v: EntryAnimationsValues): LayoutAnimation => {
    'worklet';
    const t = { duration: 700, easing: EASE_OUT, reduceMotion: ReduceMotion.System };
    return {
      initialValues: { opacity: 0, transform: [{ translateY: 16 }, { scale: 0.985 }] },
      animations: {
        opacity: withDelay(delay, withTiming(1, t), ReduceMotion.System),
        transform: [
          { translateY: withDelay(delay, withTiming(0, t), ReduceMotion.System) },
          { scale: withDelay(delay, withTiming(1, t), ReduceMotion.System) },
        ],
      },
    };
  };
}

/** Einblendende Hülle für Kacheln einer Seite. */
export function Rise({ i, children, style }: { i: number; children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return (
    <Animated.View entering={rise(i)} style={style}>
      {children}
    </Animated.View>
  );
}

/**
 * Zahl, die beim ersten Anzeigen von 0 hochzählt (1,2 s, „ease-out cubic“) und bei späteren
 * Änderungen vom alten zum neuen Wert gleitet.
 */
export function useCountUp(target: number, duration = 1200): number {
  const reduced = useReducedMotion();
  const from = useRef(0);
  const [shown, setShown] = useState(0);
  useEffect(() => {
    if (reduced) return;
    const start = from.current;
    let frame = 0;
    const t0 = Date.now();
    const step = () => {
      const k = Math.min(1, (Date.now() - t0) / duration);
      const v = start + (target - start) * (1 - Math.pow(1 - k, 3));
      from.current = v;
      setShown(v);
      if (k < 1) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [target, duration, reduced]);
  return reduced ? target : shown;
}

/**
 * Fortschrittsleiste: füllt sich beim Öffnen von 0 auf den Wert (1,3 s), Verlauf in der Farbe mit leichtem Glanz.
 * `progress` 0…1 – mehr als voll bleibt voll.
 */
export function FillBar({
  progress,
  color,
  height = 8,
  delay = 0,
  track = 0.14,
  style,
}: {
  progress: number;
  color: string;
  height?: number;
  /** Verzögerung in Millisekunden (gestaffelte Leisten). */
  delay?: number;
  /** Deckkraft der Spur in der Farbe. */
  track?: number;
  style?: StyleProp<ViewStyle>;
}) {
  const id = `bar-${useId().replace(/[^a-zA-Z0-9]/g, '')}`;
  const p = Math.max(0, Math.min(1, progress || 0));
  // Feste Breite in Punkten statt Prozent: Auf dem iPhone wuchs die Füllung mit Prozentwerten nicht mit.
  const [full, setFull] = useState(0);
  const w = useSharedValue(0);
  useEffect(() => {
    w.set(withDelay(delay, withTiming(p, { duration: 1300, easing: EASE_OUT, reduceMotion: ReduceMotion.System }), ReduceMotion.System));
  }, [p, delay, w]);
  const min = p > 0 ? height : 0;
  const fill = useAnimatedStyle(() => ({ width: Math.max(min, w.value * full) }));
  const r = height / 2;
  return (
    <View
      style={[{ height, borderRadius: r, backgroundColor: withAlphaRgb(color, track) }, style]}
      onLayout={(e) => setFull(e.nativeEvent.layout.width)}>
      {full > 0 ? (
        <Animated.View style={[styles.fill, { borderRadius: r, shadowColor: color }, fill]}>
          {/* Der Verlauf liegt über der ganzen Spur und wird von der Füllung zugeschnitten. */}
          <View style={[styles.clip, { borderRadius: r }]}>
            <Svg width={full} height={height}>
              <Defs>
                <LinearGradient id={id} x1="0" y1="0" x2="1" y2="0">
                  <Stop offset="0" stopColor={color} stopOpacity={0.75} />
                  <Stop offset="1" stopColor={color} stopOpacity={1} />
                </LinearGradient>
              </Defs>
              <Rect width={full} height={height} fill={`url(#${id})`} />
            </Svg>
          </View>
        </Animated.View>
      ) : null}
    </View>
  );
}

/** Hex-Farbe mit Deckkraft (auch für Farben, die schon als rgba kommen, bleibt die Farbe unverändert). */
function withAlphaRgb(color: string, alpha: number): string {
  const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(color);
  if (!m) return color;
  return `rgba(${parseInt(m[1], 16)}, ${parseInt(m[2], 16)}, ${parseInt(m[3], 16)}, ${alpha})`;
}

/** Endlose, ruhige Drehung (Leer-Zustände: 26 s pro Umdrehung). Steht bei „Bewegung reduzieren“. */
export function useSpin(periodMs: number) {
  const reduced = useReducedMotion();
  const a = useSharedValue(0);
  useEffect(() => {
    if (reduced) return;
    a.set(withRepeat(withTiming(360, { duration: periodMs, easing: Easing.linear }), -1, false));
    return () => cancelAnimation(a);
  }, [a, periodMs, reduced]);
  return useAnimatedStyle(() => ({ transform: [{ rotate: `${a.value}deg` }] }));
}

/** Weiches Pulsieren 1 → `to` → 1 (Endpunkte von Linien, heutiger Tag). */
export function usePulse(periodMs: number, delayMs = 0) {
  const reduced = useReducedMotion();
  const k = useSharedValue(0);
  useEffect(() => {
    if (reduced) return;
    const half = { duration: periodMs / 2, easing: Easing.inOut(Easing.sin) };
    k.set(withDelay(delayMs, withRepeat(withSequence(withTiming(1, half), withTiming(0, half)), -1, false)));
    return () => cancelAnimation(k);
  }, [k, periodMs, delayMs, reduced]);
  return k;
}

/** Gestrichelter, langsam drehender Kreis mit Symbol – für leere Bereiche. */
export function EmptyMark({ color, size = 48, children }: { color: string; size?: number; children: ReactNode }) {
  const spin = useSpin(26_000);
  const r = size / 2 - 1;
  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      <Animated.View style={[StyleSheet.absoluteFill, spin]}>
        <Svg width={size} height={size}>
          <Circle cx={size / 2} cy={size / 2} r={r} stroke={color} strokeOpacity={0.55} strokeWidth={1.5} strokeDasharray={[4, 5]} fill="none" />
        </Svg>
      </Animated.View>
      {children}
    </View>
  );
}

/** Animierte SVG-Eigenschaften laufen im Browser nicht zuverlässig – dort gleich der Endzustand. */
export const SVG_MOTION = Platform.OS !== 'web';

const styles = StyleSheet.create({
  fill: {
    position: 'absolute',
    left: 0,
    top: 0,
    bottom: 0,
    shadowOpacity: 0.45,
    shadowRadius: 5,
    shadowOffset: { width: 0, height: 0 },
  },
  clip: { flex: 1, overflow: 'hidden', backgroundColor: 'transparent' },
});
