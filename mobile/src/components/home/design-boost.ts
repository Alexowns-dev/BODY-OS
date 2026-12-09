import { useEffect, useState } from 'react';
import { useReducedMotion } from 'react-native-reanimated';

import { haptic } from '@/lib/haptics';

/** Volllaufen, kurz halten, zurück zum echten Stand (ms) – derselbe Takt wie bei den Ringen. */
const IN_MS = 420;
const HOLD_MS = 220;
const OUT_MS = 650;

const easeOut = (x: number) => 1 - (1 - x) ** 3;
const easeInOut = (x: number) => (x < 0.5 ? 4 * x ** 3 : 1 - (-2 * x + 2) ** 3 / 2);

/**
 * Antippen der Grafik: `boost` erhöhen → `lift` läuft 0 → 1 → 0. Damit wird jeder Fortschritt einmal bis voll
 * gezogen (sichtbar laufend, wie bei den Ringen), es vibriert, wenn alles voll ist, dann geht es zurück.
 * Die Designs rechnen ihre Form aus dem Fortschritt, deshalb läuft das hier Bild für Bild.
 * Mit „Bewegung reduzieren“ nur die Vibration.
 */
export function useBoostLift(boost: number): number {
  const reduced = useReducedMotion();
  const [lift, setLift] = useState(0);
  useEffect(() => {
    if (boost === 0) return;
    const timer = setTimeout(() => haptic.success(), reduced ? 0 : IN_MS - 20);
    if (reduced) return () => clearTimeout(timer);
    const start = performance.now();
    let frame = 0;
    const step = (now: number) => {
      const t = now - start;
      let v: number;
      if (t < IN_MS) v = easeOut(t / IN_MS);
      else if (t < IN_MS + HOLD_MS) v = 1;
      else v = 1 - easeInOut(Math.min(1, (t - IN_MS - HOLD_MS) / OUT_MS));
      setLift(v);
      if (t < IN_MS + HOLD_MS + OUT_MS) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => {
      clearTimeout(timer);
      cancelAnimationFrame(frame);
      setLift(0);
    };
  }, [boost, reduced]);
  return lift;
}

/** Fortschritt während des Antippens: vom echten Stand Richtung voll (ab 1 bleibt er, wie er ist). */
export function lifted(progress: number, lift: number): number {
  const p = Number.isFinite(progress) ? progress : 0;
  return p >= 1 ? p : p + (1 - p) * lift;
}
