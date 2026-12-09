/**
 * Einschlaf- und Aufwachzeiten: als Minuten ab Mittag, damit eine Nacht am Stück liegt (23:00 = 660, 01:00 = 780).
 * Ohne Bewertung – nur Uhrzeiten und was bei dir üblich ist.
 */

export type TimedNight = { sleepStart?: string | null };

/** So viele frühere Nächte zählen für „üblich“. */
export const USUAL_NIGHTS = 13;

/** Uhrzeit als Minuten ab 12 Uhr mittags (Ortszeit). */
export function bedtimeMinutes(iso: string): number | null {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return (d.getHours() * 60 + d.getMinutes() + 720) % 1440;
}

/** Minuten ab Mittag → „23:40“. */
export function formatBedtime(min: number): string {
  const m = Math.round(min + 720) % 1440;
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
}

function median(values: number[]): number {
  const s = [...values].sort((a, b) => a - b);
  const mid = s.length >> 1;
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}

/** Übliche Einschlafzeit aus früheren Nächten (Median) – erst ab drei Nächten, sonst null. */
export function usualBedtime(previous: TimedNight[]): number | null {
  const times = previous
    .slice(-USUAL_NIGHTS)
    .map((n) => (n.sleepStart ? bedtimeMinutes(n.sleepStart) : null))
    .filter((v): v is number => v !== null);
  return times.length >= 3 ? median(times) : null;
}
