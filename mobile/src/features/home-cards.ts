import { useSyncExternalStore } from 'react';

import { normalizeHome, type HomeCard } from '@/domain/home-cards';
import { kv } from '@/lib/kv';

const KEY = 'bodyos-home-cards';
const listeners = new Set<() => void>();
let current: HomeCard[] | null = null;

export function getHomeCards(): HomeCard[] {
  if (!current) {
    try {
      const raw = kv.get(KEY);
      current = normalizeHome(raw ? JSON.parse(raw) : undefined);
    } catch {
      current = normalizeHome(undefined);
    }
  }
  return current;
}

export function setHomeCards(list: readonly HomeCard[]): void {
  current = normalizeHome(list);
  kv.set(KEY, JSON.stringify(current));
  listeners.forEach((l) => l());
}

/** Karten-Anordnung als Hook – „Heute“ ändert sich sofort beim Verschieben. */
export function useHomeCards(): HomeCard[] {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    getHomeCards,
  );
}
