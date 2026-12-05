import { useSyncExternalStore } from 'react';
import { AppState, type NativeEventSubscription } from 'react-native';

import { toDayKey } from './date';

/**
 * Der aktuelle Kalendertag als 'YYYY-MM-DD' – wechselt um Mitternacht und beim Zurückholen der App.
 * Ohne das bliebe eine über Nacht offene App beim gestrigen Tag hängen (Einträge landeten im falschen Tag).
 */
let current = toDayKey(new Date());
const listeners = new Set<() => void>();
let timer: ReturnType<typeof setTimeout> | null = null;
let appState: NativeEventSubscription | null = null;

function refresh() {
  const now = toDayKey(new Date());
  if (now !== current) {
    current = now;
    for (const l of listeners) l();
  }
}

function scheduleMidnight() {
  if (timer) clearTimeout(timer);
  const now = new Date();
  const next = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 0, 0, 1);
  timer = setTimeout(() => {
    refresh();
    scheduleMidnight();
  }, next.getTime() - now.getTime());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  if (listeners.size === 1) {
    refresh();
    scheduleMidnight();
    // Im Hintergrund schlafen Timer – beim Zurückkommen deshalb immer nachsehen.
    appState = AppState.addEventListener('change', (s) => {
      if (s !== 'active') return;
      refresh();
      scheduleMidnight();
    });
  }
  return () => {
    listeners.delete(listener);
    if (listeners.size > 0) return;
    if (timer) clearTimeout(timer);
    timer = null;
    appState?.remove();
    appState = null;
  };
}

const snapshot = () => current;

export function useToday(): string {
  return useSyncExternalStore(subscribe, snapshot, snapshot);
}
