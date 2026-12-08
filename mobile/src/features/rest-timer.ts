import { useEffect, useState, useSyncExternalStore } from 'react';
import { Platform } from 'react-native';

import { haptic } from '@/lib/haptics';

import { restActivity } from './rest-activity';

/**
 * Pausentimer. Läuft über einen Endzeitpunkt, damit er auch stimmt, wenn die App
 * im Hintergrund war. Auf dem iPhone kommt am Ende eine lokale Mitteilung, und solange er läuft,
 * steht er auf dem Sperrbildschirm und in der Dynamic Island (Live Activity).
 */
type State = { endsAt: number | null; total: number; label: string | null };

let state: State = { endsAt: null, total: 0, label: null };
const listeners = new Set<() => void>();
let notificationId: string | null = null;
let permissionAsked = false;
/** Zählt hoch bei jedem Abbrechen – verhindert, dass eine verspätet geplante Mitteilung übrig bleibt. */
let generation = 0;

const native = Platform.OS === 'ios' || Platform.OS === 'android';

type NotificationsModule = typeof import('expo-notifications');
let notificationsModule: Promise<NotificationsModule> | null = null;

/**
 * expo-notifications erst beim ersten Pausentimer laden: spart Startzeit und vermeidet
 * die Expo-Go-Warnung beim App-Start. Lokale Mitteilungen funktionieren auch in Expo Go.
 */
function notifications(): Promise<NotificationsModule> {
  notificationsModule ??= import('expo-notifications');
  return notificationsModule;
}

function emit(next: State) {
  state = next;
  listeners.forEach((l) => l());
}

async function cancelNotification() {
  generation += 1;
  if (!native || !notificationId) return;
  const id = notificationId;
  notificationId = null;
  const Notifications = await notifications();
  await Notifications.cancelScheduledNotificationAsync(id).catch(() => {});
}

async function scheduleNotification(seconds: number, label: string | null) {
  if (!native || seconds < 1) return;
  const myGeneration = generation;
  try {
    const Notifications = await notifications();
    if (!permissionAsked) {
      permissionAsked = true;
      const current = await Notifications.getPermissionsAsync();
      if (!current.granted && current.canAskAgain) await Notifications.requestPermissionsAsync();
    }
    const id = await Notifications.scheduleNotificationAsync({
      content: {
        title: 'Pause vorbei',
        body: label ? `Weiter mit ${label}.` : 'Nächster Satz.',
        sound: true,
      },
      trigger: { type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL, seconds: Math.round(seconds) },
    });
    if (myGeneration !== generation) {
      // Timer wurde inzwischen gestoppt oder geändert.
      await Notifications.cancelScheduledNotificationAsync(id).catch(() => {});
    } else {
      notificationId = id;
    }
  } catch {
    // Mitteilungen sind Komfort – der Timer in der App läuft trotzdem.
  }
}

export const restTimer = {
  start(seconds: number, label: string | null = null) {
    void cancelNotification();
    const endsAt = Date.now() + seconds * 1000;
    emit({ endsAt, total: seconds, label });
    restActivity.start(endsAt, seconds, label);
    void scheduleNotification(seconds, label);
  },
  adjust(deltaSeconds: number) {
    if (state.endsAt === null) return;
    const remaining = Math.max(0, (state.endsAt - Date.now()) / 1000 + deltaSeconds);
    void cancelNotification();
    const total = Math.max(state.total + deltaSeconds, remaining);
    const endsAt = Date.now() + remaining * 1000;
    emit({ ...state, endsAt, total });
    restActivity.update(endsAt, total, state.label);
    void scheduleNotification(remaining, state.label);
  },
  stop() {
    void cancelNotification();
    restActivity.end();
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
      restActivity.end();
      emit({ endsAt: null, total: 0, label: null });
    }
  }, [remaining, snapshot.endsAt]);

  return { remaining, total: snapshot.total, label: snapshot.label };
}
