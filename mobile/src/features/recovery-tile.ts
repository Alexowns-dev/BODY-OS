import { useSyncExternalStore } from 'react';

import { normalizeRecovery, type RecoveryMetric } from '@/domain/recovery-metrics';
import { kv } from '@/lib/kv';

const KEY = 'bodyos-recovery-tile';
const listeners = new Set<() => void>();
let current: RecoveryMetric[] | null = null;

export function getRecoveryMetrics(): RecoveryMetric[] {
  if (!current) {
    try {
      const raw = kv.get(KEY);
      current = normalizeRecovery(raw ? JSON.parse(raw) : undefined);
    } catch {
      current = normalizeRecovery(undefined);
    }
  }
  return current;
}

export function setRecoveryMetrics(list: readonly RecoveryMetric[]): void {
  current = normalizeRecovery(list);
  kv.set(KEY, JSON.stringify(current));
  listeners.forEach((l) => l());
}

/** Auswahl der Kachel „Erholung“ als Hook – ändert sich sofort. */
export function useRecoveryMetrics(): RecoveryMetric[] {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    getRecoveryMetrics,
  );
}
