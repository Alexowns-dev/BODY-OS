/**
 * Erinnerungen planen – ohne Spam: höchstens eine pro Art und Tag, und heute keine,
 * wenn es schon erledigt ist. Geplant werden die nächsten Tage als Einzeltermine;
 * bei jedem Öffnen/Schließen der App wird neu geplant.
 */

export type ReminderKind = 'weigh' | 'food';
export type ReminderSetting = { on: boolean; time: string };
export type ReminderSettings = Record<ReminderKind, ReminderSetting>;

export const DEFAULT_REMINDERS: ReminderSettings = {
  weigh: { on: false, time: '07:30' },
  food: { on: false, time: '20:00' },
};

export const REMINDER_TIMES: Record<ReminderKind, string[]> = {
  weigh: ['06:30', '07:00', '07:30', '08:00', '09:00'],
  food: ['19:00', '20:00', '21:00', '22:00'],
};

export type ReminderDone = { weighedToday: boolean; foodLoggedEnough: boolean };

export type PlannedReminder = { id: string; kind: ReminderKind; at: Date; title: string; body: string; url: string };

const TEXTS: Record<ReminderKind, { title: string; body: string }[]> = {
  weigh: [
    { title: 'Kurz auf die Waage', body: 'Nach dem Aufstehen, vor dem Frühstück – 10 Sekunden für einen ehrlichen Trend.' },
    { title: 'Guten Morgen', body: 'Einmal wiegen. Einzelwerte schwanken, der Trend zählt.' },
    { title: 'Waage wartet', body: 'Ein Wert pro Morgen reicht, damit dein Trend stimmt.' },
  ],
  food: [
    { title: 'Essen eintragen', body: 'Was gab’s heute? Schätzen reicht – Hauptsache, der Tag ist nicht leer.' },
    { title: 'Kurzer Tagesabschluss', body: 'Trag noch ein, was fehlt. Zwei Minuten, dann stimmt die Bilanz.' },
    { title: 'Protein im Blick?', body: 'Ein Blick ins Tagebuch zeigt, was heute noch fehlt.' },
  ],
};

const URL: Record<ReminderKind, string> = { weigh: '/gewicht', food: '/essen' };

/** Parst „07:30“; ungültig → null. */
export function parseTime(t: string): { h: number; m: number } | null {
  const m = t.match(/^(\d{1,2}):(\d{2})$/);
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  return h < 24 && min < 60 ? { h, m: min } : null;
}

export function planReminders(settings: ReminderSettings, now: Date, done: ReminderDone, days = 7): PlannedReminder[] {
  const out: PlannedReminder[] = [];
  for (const kind of ['weigh', 'food'] as const) {
    const s = settings[kind];
    const t = parseTime(s.time);
    if (!s.on || !t) continue;
    for (let d = 0; d < days; d++) {
      const at = new Date(now.getFullYear(), now.getMonth(), now.getDate() + d, t.h, t.m, 0, 0);
      if (at.getTime() <= now.getTime()) continue;
      if (d === 0 && (kind === 'weigh' ? done.weighedToday : done.foodLoggedEnough)) continue;
      // Text wechselt mit dem Kalendertag, damit es nicht wie eine Maschine klingt.
      const dayNo = Math.floor(at.getTime() / 86_400_000);
      const text = TEXTS[kind][dayNo % TEXTS[kind].length];
      const key = `${at.getFullYear()}${String(at.getMonth() + 1).padStart(2, '0')}${String(at.getDate()).padStart(2, '0')}`;
      out.push({ id: `bodyos-${kind}-${key}`, kind, at, ...text, url: URL[kind] });
    }
  }
  return out.sort((a, b) => a.at.getTime() - b.at.getTime());
}

/** Essen gilt als „genug eingetragen“, wenn ≥ 70 % der Kalorien da sind oder (ohne Ziel) ≥ 3 Einträge. */
export function foodLoggedEnough(entries: number, kcal: number, targetKcal: number | null): boolean {
  if (targetKcal) return kcal >= targetKcal * 0.7;
  return entries >= 3;
}
