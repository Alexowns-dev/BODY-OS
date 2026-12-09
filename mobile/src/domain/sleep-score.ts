/**
 * Eigener Schlafwert 0–100, aufgebaut wie Apples Schlafwert: Dauer (50), Einschlafzeit (30), Unterbrechungen (20).
 * Apple gibt seinen Wert nicht an andere Apps weiter und veröffentlicht die Feinheiten nicht – das hier ist eine
 * Annäherung aus denselben Zutaten, die von der Watch um ein paar Punkte abweichen kann.
 */

export type ScoreNight = {
  day: string;
  sleepMinutes: number | null;
  awakeMin?: number | null;
  /** Einschlafen (ISO). Fehlt bei selbst eingetragenem Schlaf. */
  sleepStart?: string | null;
};

export type SleepRating = 'Sehr niedrig' | 'Niedrig' | 'OK' | 'Hoch' | 'Sehr hoch';

export type SleepScore = {
  total: number;
  /** Punkte je Teil; null = dafür fehlen Daten (zählt dann nicht mit, der Rest wird hochgerechnet). */
  duration: number;
  bedtime: number | null;
  interruptions: number | null;
  rating: SleepRating;
};

export const SCORE_MAX = { duration: 50, bedtime: 30, interruptions: 20 } as const;

/** Ab hier volle Punkte für die Dauer (wie bei Apple knapp unter 8 h). */
const FULL_SLEEP_MIN = 470;
/** Darunter keine Punkte für die Dauer. */
const NO_SLEEP_MIN = 150;
/** Ohne genug eigene Nächte: übliche Einschlafzeit 23:30. */
const DEFAULT_BEDTIME = 11 * 60 + 30;
/** So viele frühere Nächte zählen für „üblich“ (wie bei Apple). */
export const BEDTIME_NIGHTS = 13;

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

/** Uhrzeit als Minuten ab 12 Uhr mittags (Ortszeit) – so liegt die Nacht am Stück: 23:00 = 660, 01:00 = 780. */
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

export function sleepRating(total: number): SleepRating {
  if (total >= 96) return 'Sehr hoch';
  if (total >= 81) return 'Hoch';
  if (total >= 61) return 'OK';
  if (total >= 41) return 'Niedrig';
  return 'Sehr niedrig';
}

/** Übliche Einschlafzeit aus früheren Nächten (Median) – erst ab drei Nächten, sonst null. */
export function usualBedtime(previous: ScoreNight[]): number | null {
  const times = previous
    .slice(-BEDTIME_NIGHTS)
    .map((n) => (n.sleepStart ? bedtimeMinutes(n.sleepStart) : null))
    .filter((v): v is number => v !== null);
  return times.length >= 3 ? median(times) : null;
}

/**
 * Schlafwert einer Nacht. `previous` = frühere Nächte (älteste zuerst) für die übliche Einschlafzeit.
 * null, wenn es keinen Schlaf gibt.
 */
export function sleepScore(night: ScoreNight, previous: ScoreNight[] = []): SleepScore | null {
  const min = night.sleepMinutes;
  if (min == null || !Number.isFinite(min) || min <= 0) return null;

  const duration = SCORE_MAX.duration * clamp((min - NO_SLEEP_MIN) / (FULL_SLEEP_MIN - NO_SLEEP_MIN), 0, 1);

  let bedtime: number | null = null;
  const bed = night.sleepStart ? bedtimeMinutes(night.sleepStart) : null;
  if (bed !== null) {
    const dev = bed - (usualBedtime(previous) ?? DEFAULT_BEDTIME);
    // Später als üblich kostet ab 15 min etwa 1 Punkt je 5 min; früher ist milder.
    const penalty = Math.max(0, dev - 15) / 5 + Math.max(0, -dev - 30) / 10;
    bedtime = clamp(SCORE_MAX.bedtime - penalty, 0, SCORE_MAX.bedtime);
  }

  let interruptions: number | null = null;
  if (night.awakeMin != null && Number.isFinite(night.awakeMin)) {
    // Bis 11 min wach ist normal, danach etwa 1 Punkt je 4 min.
    interruptions = clamp(SCORE_MAX.interruptions - Math.max(0, night.awakeMin - 11) / 4, 0, SCORE_MAX.interruptions);
  }

  const got = duration + (bedtime ?? 0) + (interruptions ?? 0);
  const max = SCORE_MAX.duration + (bedtime !== null ? SCORE_MAX.bedtime : 0) + (interruptions !== null ? SCORE_MAX.interruptions : 0);
  const total = Math.round((got / max) * 100);
  return {
    total,
    duration: Math.round(duration),
    bedtime: bedtime === null ? null : Math.round(bedtime),
    interruptions: interruptions === null ? null : Math.round(interruptions),
    rating: sleepRating(total),
  };
}

/** Schlafwert je Nacht einer aufsteigenden Liste – jede Nacht mit den Nächten davor als „üblich“. */
export function scoreNights<T extends ScoreNight>(nights: T[]): (SleepScore | null)[] {
  return nights.map((n, i) => sleepScore(n, nights.slice(Math.max(0, i - BEDTIME_NIGHTS), i)));
}
