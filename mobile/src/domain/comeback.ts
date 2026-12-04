import { addDays, daysBetween } from './weight.ts';

/** Ab dieser Pause gilt das nächste Training als neuer Comeback-Start. */
export const COMEBACK_GAP_DAYS = 28;
export const COMEBACK_WEEKS = 12;

export type Comeback = {
  /** Tag des ersten Trainings nach der letzten langen Pause. */
  startDay: string;
  /** Aktuelle Woche 1…12 (danach bleibt sie bei 12). */
  week: number;
  /** Pro Woche (Index 0 = Woche 1): Anzahl Trainings. */
  perWeek: number[];
};

/**
 * Comeback-Fortschritt aus den Trainingstagen (beliebige Reihenfolge, 'YYYY-MM-DD').
 * Startet beim ersten Training nach einer Pause von mindestens 4 Wochen.
 */
export function comebackProgress(trainingDays: readonly string[], today: string): Comeback | null {
  const days = [...new Set(trainingDays)].filter((d) => d <= today).sort();
  if (days.length === 0) return null;
  let start = days[days.length - 1];
  for (let i = days.length - 1; i > 0; i--) {
    if (daysBetween(days[i - 1], days[i]) >= COMEBACK_GAP_DAYS) break;
    start = days[i - 1];
  }
  if (daysBetween(days[days.length - 1], today) >= COMEBACK_GAP_DAYS) return null;
  const perWeek = Array.from({ length: COMEBACK_WEEKS }, () => 0);
  for (const d of days) {
    const w = Math.floor(daysBetween(start, d) / 7);
    if (d >= start && w < COMEBACK_WEEKS) perWeek[w] += 1;
  }
  const week = Math.min(COMEBACK_WEEKS, Math.floor(daysBetween(start, today) / 7) + 1);
  return { startDay: start, week, perWeek };
}

/** Montag der Woche, in der `day` liegt. */
export function weekStart(day: string): string {
  const [y, m, d] = day.split('-').map(Number);
  const weekday = (new Date(Date.UTC(y, m - 1, d)).getUTCDay() + 6) % 7; // Mo = 0
  return addDays(day, -weekday);
}
