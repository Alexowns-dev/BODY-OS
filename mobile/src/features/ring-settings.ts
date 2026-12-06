import { useSyncExternalStore } from 'react';

import { normalizeRings, type RingMetric } from '@/domain/rings';
import { kv } from '@/lib/kv';
import { areas, metricColors } from '@/theme/tokens';

/** Eine Farbe je Kennzahl – gleich in Ring, Legende und Einstellungen. */
export const RING_COLOR: Record<RingMetric, string> = {
  kcal: areas.food.color,
  protein: areas.today.color,
  training: areas.training.color,
  carbs: metricColors.carbs,
  fat: metricColors.fat,
  fiber: metricColors.fiber,
  sleep: metricColors.sleep,
  steps: metricColors.steps,
};

const KEY = 'bodyos-rings';
const listeners = new Set<() => void>();
let current: RingMetric[] | null = null;

export function getRings(): RingMetric[] {
  if (!current) {
    try {
      const raw = kv.get(KEY);
      current = normalizeRings(raw ? JSON.parse(raw) : undefined);
    } catch {
      current = normalizeRings(undefined);
    }
  }
  return current;
}

export function setRings(list: RingMetric[]): void {
  current = normalizeRings(list);
  kv.set(KEY, JSON.stringify(current));
  listeners.forEach((l) => l());
}

/** Ring-Auswahl als Hook – „Heute“ aktualisiert sich sofort, wenn du sie im Profil änderst. */
export function useRingSettings(): RingMetric[] {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    getRings,
  );
}
