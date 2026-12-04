import { Platform } from 'react-native';

import type { Db } from '@/db';
import { listEntries } from '@/db/food';
import { listWeights } from '@/db/weights';
import { sumNutrients } from '@/domain/nutrition';
import { DEFAULT_REMINDERS, foodLoggedEnough, planReminders, type ReminderSettings } from '@/domain/reminders';
import { toDayKey } from '@/lib/date';
import { kv } from '@/lib/kv';

import { loadTargets } from './targets';

const KEY = 'bodyos-reminders';
export const remindersSupported = Platform.OS === 'ios' || Platform.OS === 'android';

export function getReminderSettings(): ReminderSettings {
  try {
    const raw = kv.get(KEY);
    const v = raw ? (JSON.parse(raw) as Partial<ReminderSettings>) : {};
    return {
      weigh: { ...DEFAULT_REMINDERS.weigh, ...v.weigh },
      food: { ...DEFAULT_REMINDERS.food, ...v.food },
    };
  } catch {
    return DEFAULT_REMINDERS;
  }
}

export function saveReminderSettings(s: ReminderSettings): void {
  kv.set(KEY, JSON.stringify(s));
}

const notifications = () => import('expo-notifications');

/** Fragt (nur beim Einschalten) nach der Erlaubnis. false = abgelehnt. */
export async function ensureReminderPermission(): Promise<boolean> {
  if (!remindersSupported) return false;
  const N = await notifications();
  const current = await N.getPermissionsAsync();
  if (current.granted) return true;
  if (!current.canAskAgain) return false;
  return (await N.requestPermissionsAsync()).granted;
}

let running: Promise<void> | null = null;

/**
 * Plant die Erinnerungen neu (nächste 7 Tage). Heute entfällt, was schon erledigt ist.
 * Läuft beim Öffnen/Verlassen der App und nach jeder Änderung der Einstellungen.
 */
export function syncReminders(db: Db, now = new Date()): Promise<void> {
  if (!remindersSupported) return Promise.resolve();
  running = (running ?? Promise.resolve()).then(() => doSync(db, now)).catch(() => {});
  return running;
}

async function doSync(db: Db, now: Date) {
  const settings = getReminderSettings();
  const N = await notifications();
  const scheduled = await N.getAllScheduledNotificationsAsync();
  await Promise.all(
    scheduled.filter((n) => n.identifier.startsWith('bodyos-')).map((n) => N.cancelScheduledNotificationAsync(n.identifier)),
  );
  if (!settings.weigh.on && !settings.food.on) return;
  if (!(await N.getPermissionsAsync()).granted) return;

  const today = toDayKey(now);
  const [weights, entries, t] = await Promise.all([listWeights(db), listEntries(db, today), loadTargets(db)]);
  const food = sumNutrients(entries);
  const plan = planReminders(settings, now, {
    weighedToday: weights.some((w) => w.day === today),
    foodLoggedEnough: foodLoggedEnough(entries.length, food.kcal, t.result.ok ? t.result.targets.kcal : null),
  });
  for (const r of plan) {
    await N.scheduleNotificationAsync({
      identifier: r.id,
      content: { title: r.title, body: r.body, data: { url: r.url } },
      trigger: { type: N.SchedulableTriggerInputTypes.DATE, date: r.at },
    });
  }
}
