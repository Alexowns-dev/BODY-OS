import * as Notifications from 'expo-notifications';
import { useEffect, useState, useSyncExternalStore } from 'react';
import { Platform } from 'react-native';

import { haptic } from '@/lib/haptics';

/**
 * Pausentimer. Läuft über einen Endzeitpunkt, damit er auch stimmt, wenn die App
 * im Hintergrund war. Auf dem iPhone kommt am Ende eine lokale Mitteilung.
 */
type State = { endsAt: number | null; total: number; label: string | null };

let state: State = { endsAt: null, total: 0, label: null };
const listeners = new Set<() => void>();
let notificationId: string | null = null;
let permissionAsked = false;

const native = Platform.OS === 'ios' || Platform.OS === 'android';

function emit(next: State) {
  state = next;
  listeners.forEach((l) => l());
}

async function cancelNotification() {
  if (!native || !notificationId) return;
  const id = notificationId;
  notificationId = null;
  await Notifications.cancelScheduledNotificationAsync(id).catch(() => {});
}

async function scheduleNotification(seconds: number, label: string | null) {
  if (!native || seconds < 1) return;
  try {
    if (!permissionAsked) {
      permissionAsked = true;
      const current = await Notifications.getPermissionsAsync();
      if (!current.granted && current.canAskAgain) await Notifications.requestPermissionsAsync();
    }
    notificationId = await Notifications.scheduleNotificationAsync({
      content: {
        title: 'Pause vorbei',
        body: label ? `Weiter mit ${label}.` : 'Nächster Satz.',
        sound: true,
      },
      trigger: { type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL, seconds: Math.round(seconds) },
    });
  } catch {
    // Mitteilungen sind Komfort – der Timer in der App läuft trotzdem.
  }
}

export const restTimer = {
  start(seconds: number, label: string | null = null) {
    void cancelNotification();
    emit({ endsAt: Date.now() + seconds * 1000, total: seconds, label });
    void scheduleNotification(seconds, label);
  },
  adjust(deltaSeconds: number) {
    if (state.endsAt === null) return;
    const remaining = Math.max(0, (state.endsAt - Date.now()) / 1000 + deltaSeconds);
    void cancelNotification();
    emit({ ...state, endsAt: Date.now() + remaining * 1000, total: Math.max(state.total + deltaSeconds, remaining) });
    void scheduleNotification(remaining, state.label);
  },
  stop() {
    void cancelNotification();
    emit({ endsAt: null, total: 0, label: null });
  },
};

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Restzeit in Sekunden (null = kein Timer). Tickt 4× pro Sekunde, solange ein Timer läuft. */
export function useRestTimer() {
  const snapshot = useSyncExternalStore(subscribe, () => state);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    if (snapshot.endsAt === null) return;
    const interval = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(interval);
  }, [snapshot.endsAt]);

  const remaining = snapshot.endsAt === null ? null : Math.max(0, Math.ceil((snapshot.endsAt - now) / 1000));

  useEffect(() => {
    if (remaining === 0 && snapshot.endsAt !== null) {
      haptic.success();
      void cancelNotification();
      emit({ endsAt: null, total: 0, label: null });
    }
  }, [remaining, snapshot.endsAt]);

  return { remaining, total: snapshot.total, label: snapshot.label };
}
