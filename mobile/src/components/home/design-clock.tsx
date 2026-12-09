import { useFocusEffect } from 'expo-router';
import { createContext, useCallback, useContext, type ComponentType, type ReactNode } from 'react';
import { Platform } from 'react-native';
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedProps,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';

/**
 * Gemeinsamer Takt für die Designs des oberen Bereichs auf „Heute“.
 * `intro` zählt die Sekunden seit dem Öffnen bis END und bleibt dann stehen – alles, was nur einmal
 * einläuft (Zeichnen, Aufpoppen, Impulse), hängt daran und kostet danach nichts mehr.
 * `loop` läuft weiter (Atmen, Kometen, Strahl) – solange der Tab sichtbar ist.
 * Reduzierte Bewegung oder Web-Vorschau: kein Takt, direkt der Endzustand.
 */

// Im Browser (Vorschau) laufen animierte SVG-Eigenschaften nicht zuverlässig → dort statisch (wie bei den Ringen).
const ANIMATE = Platform.OS !== 'web';
export const END = 4.2;
/** Lang genug, dass der Neustart der Schleife (einmal pro Stunde) nicht auffällt. */
const LOOP = 3600;

export type Clock = { intro: SharedValue<number>; loop: SharedValue<number>; animate: boolean };

const ClockContext = createContext<Clock | null>(null);

export function useDesignClock(): Clock {
  const reduced = useReducedMotion();
  const animate = ANIMATE && !reduced;
  const intro = useSharedValue(animate ? 0 : END);
  const loop = useSharedValue(0);
  useFocusEffect(
    useCallback(() => {
      if (!animate) {
        intro.set(END);
        loop.set(0);
        return;
      }
      intro.set(0);
      intro.set(withTiming(END, { duration: END * 1000, easing: Easing.linear }));
      loop.set(0);
      loop.set(withRepeat(withTiming(LOOP, { duration: LOOP * 1000, easing: Easing.linear }), -1, false));
      return () => {
        cancelAnimation(loop);
        cancelAnimation(intro);
      };
    }, [animate, intro, loop]),
  );
  return { intro, loop, animate };
}

/** Stehender Takt (Endzustand, ohne Bewegung) – für die kurz eingeblendete volle Grafik beim Antippen. */
export function useStillClock(): Clock {
  const intro = useSharedValue(END);
  const loop = useSharedValue(0);
  return { intro, loop, animate: false };
}

export function ClockProvider({ clock, children }: { clock: Clock; children: ReactNode }) {
  return <ClockContext.Provider value={clock}>{children}</ClockContext.Provider>;
}

export function useClock(): Clock {
  const c = useContext(ClockContext);
  if (!c) throw new Error('ClockProvider fehlt');
  return c;
}

/** Kurven wie in der Referenz: weich auslaufend bzw. mit Überschwingen. */
export const EASE = Easing.bezierFn(0.2, 0.8, 0.2, 1);
export const POP = Easing.bezierFn(0.3, 1.6, 0.5, 1);

/** Anteil 0…1 eines Abschnitts, der bei `start` beginnt und `dur` Sekunden dauert. */
export function seg(t: number, start: number, dur: number): number {
  'worklet';
  return Math.max(0, Math.min(1, (t - start) / dur));
}

/** Ruhige Welle 0 → 1 → 0 pro Periode (wie Keyframes „50 %“), vor `delay` 0. */
export function wave(t: number, period: number, delay = 0): number {
  'worklet';
  if (t < delay) return 0;
  return 0.5 - 0.5 * Math.cos((2 * Math.PI * (t - delay)) / period);
}

/** Abklingender Impuls: k = 0…1 → Deckkraft. Außerhalb unsichtbar. */
export function fade(k: number, from = 0.95): number {
  'worklet';
  return k > 0 && k < 1 ? from * (1 - k) : 0;
}

type Fn = (intro: number, loop: number) => Record<string, number>;

/**
 * Macht ein SVG-Element zum Takt-Element: `f` rechnet aus Takt-Sekunden die bewegten Werte (nur Zahlen).
 * Ohne Bewegung wird einmal der Endzustand gezeichnet.
 */
export function timed<P extends object>(C: ComponentType<P>) {
  const A = Animated.createAnimatedComponent(C as ComponentType<any>);
  function Timed(props: P & { f: Fn }) {
    const { f, ...rest } = props;
    const clock = useClock();
    const animatedProps = useAnimatedProps(() => f(clock.intro.value, clock.loop.value));
    if (!clock.animate) return <C {...(rest as P)} {...(f(END, 0) as Partial<P>)} />;
    return <A {...rest} animatedProps={animatedProps} />;
  }
  return Timed;
}
