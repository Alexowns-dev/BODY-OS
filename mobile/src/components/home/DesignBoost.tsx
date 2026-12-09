import { useEffect, useState } from 'react';
import { StyleSheet } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withDelay, withSequence, withTiming } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import { ClockProvider, useStillClock } from '@/components/home/design-clock';
import { DesignGraphic, type DesignItem } from '@/components/home/DesignGraphic';
import type { HomeDesign } from '@/features/home-design';
import { haptic } from '@/lib/haptics';

/** Einblenden bis voll, kurz halten, zurück zum echten Stand (ms) – wie bei den Ringen. */
const IN_MS = 380;
const HOLD_MS = 260;
const OUT_MS = 620;

/**
 * Antippen der Grafik: Alles wird einmal voll (volle Grafik blendet über der echten ein), es vibriert, dann geht
 * es zurück zum jetzigen Stand. Die echte Grafik darunter bleibt, wie sie ist – nichts startet von vorn.
 * `boost` erhöhen = einmal abspielen. Mit „Bewegung reduzieren“ nur die Vibration.
 */
export function DesignBoost({
  boost,
  design,
  items,
  size,
}: {
  boost: number;
  design: Exclude<HomeDesign, 'original'>;
  items: DesignItem[];
  size: number;
}) {
  const reduced = useReducedMotion();
  const clock = useStillClock();
  const opacity = useSharedValue(0);
  // Nur während des Abspielens gezeichnet – kostet sonst nichts: sichtbar, bis dieser Durchgang fertig ist.
  const [finished, setFinished] = useState(0);
  const showing = !reduced && boost > finished;

  useEffect(() => {
    if (boost === 0) return;
    // Vibration, sobald alles voll ist.
    const timer = setTimeout(() => haptic.success(), reduced ? 0 : IN_MS);
    if (reduced) return () => clearTimeout(timer);
    opacity.set(0);
    opacity.set(
      withSequence(
        withTiming(1, { duration: IN_MS, easing: Easing.out(Easing.cubic) }),
        withDelay(
          HOLD_MS,
          withTiming(0, { duration: OUT_MS, easing: Easing.inOut(Easing.cubic) }, (done) => {
            if (done) scheduleOnRN(setFinished, boost);
          }),
        ),
      ),
    );
    return () => clearTimeout(timer);
  }, [boost, reduced, opacity]);

  const style = useAnimatedStyle(() => ({ opacity: opacity.value }));
  if (!showing) return null;
  const full = items.map((it) => ({ ...it, progress: Math.max(1, Number.isFinite(it.progress) ? it.progress : 0) }));
  return (
    <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, style]}>
      <ClockProvider clock={clock}>
        <DesignGraphic design={design} items={full} size={size} />
      </ClockProvider>
    </Animated.View>
  );
}
