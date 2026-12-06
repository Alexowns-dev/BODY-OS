import { useSyncExternalStore } from 'react';

import { kv } from '@/lib/kv';

/** Apple-Health-Verbindung: an/aus und wann zuletzt abgeglichen. Die Daten selbst liegen in SQLite. */
export type HealthSettings = {
  enabled: boolean;
  /** ISO-Zeitpunkt des letzten erfolgreichen Abgleichs. */
  lastSyncAt: string | null;
};

const KEY = 'bodyos-health';
const DEFAULTS: HealthSettings = { enabled: false, lastSyncAt: null };
const listeners = new Set<() => void>();
let current: HealthSettings | null = null;

export function getHealthSettings(): HealthSettings {
  if (!current) {
    try {
      const raw = kv.get(KEY);
      const v = raw ? (JSON.parse(raw) as Partial<HealthSettings>) : {};
      current = {
        enabled: typeof v.enabled === 'boolean' ? v.enabled : DEFAULTS.enabled,
        lastSyncAt: typeof v.lastSyncAt === 'string' ? v.lastSyncAt : null,
      };
    } catch {
      current = { ...DEFAULTS };
    }
  }
  return current;
}

export function setHealthSettings(patch: Partial<HealthSettings>): void {
  current = { ...getHealthSettings(), ...patch };
  kv.set(KEY, JSON.stringify(current));
  listeners.forEach((l) => l());
}

export function useHealthSettings(): HealthSettings {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    getHealthSettings,
  );
}
