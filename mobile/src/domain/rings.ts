/**
 * Tagesringe auf „Heute“ – frei wählbar (1–4, Reihenfolge außen → innen).
 * Standard bleibt: Kalorien · Protein · Training.
 */

export const RING_METRICS = ['kcal', 'protein', 'training', 'carbs', 'fat', 'fiber', 'sleep'] as const;
export type RingMetric = (typeof RING_METRICS)[number];

export const DEFAULT_RINGS: readonly RingMetric[] = ['kcal', 'protein', 'training'];
export const MAX_RINGS = 4;

export const RING_INFO: Record<RingMetric, { label: string; hint: string }> = {
  kcal: { label: 'Kalorien', hint: 'Was heute noch übrig ist' },
  protein: { label: 'Protein', hint: 'Wichtig für Muskeln beim Abnehmen' },
  training: { label: 'Training', hint: 'Einheiten diese Woche' },
  carbs: { label: 'Kohlenhydrate', hint: 'Energie fürs Training' },
  fat: { label: 'Fett', hint: 'Hormone und Sättigung' },
  fiber: { label: 'Ballaststoffe', hint: 'Sättigung und Verdauung' },
  sleep: { label: 'Schlaf', hint: 'Letzte Nacht – selbst eingetragen' },
};

/** Gespeicherte Auswahl prüfen: unbekannte/doppelte raus, 1–4 Einträge, sonst Standard. */
export function normalizeRings(value: unknown): RingMetric[] {
  if (!Array.isArray(value)) return [...DEFAULT_RINGS];
  const list = value.filter((v, i): v is RingMetric => RING_METRICS.includes(v as RingMetric) && value.indexOf(v) === i);
  return list.length ? list.slice(0, MAX_RINGS) : [...DEFAULT_RINGS];
}

export type RingInput = {
  food: { kcal: number; proteinG: number; carbsG: number; fatG: number; fiberG: number };
  targets: { kcal: number; proteinG: number; carbsG: number; fatG: number; fiberG: number } | null;
  workoutsThisWeek: number;
  trainingGoal: number | null;
  trainedToday: boolean;
  /** null = für letzte Nacht nichts eingetragen (wird nicht als 0 h gezeigt). */
  sleepMinutes: number | null;
  sleepGoalMinutes: number;
};

export type RingView = {
  metric: RingMetric;
  progress: number;
  /** Farb-Schlüssel; die Farbe selbst kommt aus dem Theme. */
  tone: RingMetric | 'over';
  value: string;
  suffix?: string;
  label: string;
  /** Keine Daten → Ring leer, Wert „–“. */
  missing: boolean;
};

const de = (n: number) => Math.round(n).toLocaleString('de-DE');

function hours(min: number): string {
  const h = Math.floor(min / 60);
  const m = Math.round(min % 60);
  return m ? `${h}:${String(m).padStart(2, '0')}` : `${h}`;
}

export function ringView(metric: RingMetric, i: RingInput): RingView {
  const t = i.targets;
  const macro = (have: number, goal: number | undefined, label: string): RingView => ({
    metric,
    progress: goal ? have / goal : 0,
    tone: metric,
    value: de(have),
    suffix: goal ? `/ ${de(goal)} g` : 'g',
    label,
    missing: false,
  });
  switch (metric) {
    case 'kcal': {
      if (!t) return { metric, progress: 0, tone: 'kcal', value: de(i.food.kcal), label: 'kcal gegessen', missing: false };
      const left = t.kcal - i.food.kcal;
      return {
        metric,
        progress: i.food.kcal / t.kcal,
        tone: left < 0 ? 'over' : 'kcal',
        value: de(Math.abs(left)),
        label: left < 0 ? 'kcal drüber' : 'kcal übrig',
        missing: false,
      };
    }
    case 'protein':
      return macro(i.food.proteinG, t?.proteinG, 'Protein');
    case 'carbs':
      return macro(i.food.carbsG, t?.carbsG, 'Kohlenhydrate');
    case 'fat':
      return macro(i.food.fatG, t?.fatG, 'Fett');
    case 'fiber':
      return macro(i.food.fiberG, t?.fiberG, 'Ballaststoffe');
    case 'training': {
      const g = i.trainingGoal;
      return {
        metric,
        progress: g ? i.workoutsThisWeek / g : i.trainedToday ? 1 : 0,
        tone: 'training',
        value: String(i.workoutsThisWeek),
        suffix: g ? `/ ${g}` : undefined,
        label: i.trainedToday ? 'Training · heute ✓' : 'Training diese Woche',
        missing: false,
      };
    }
    case 'sleep':
      if (i.sleepMinutes === null) {
        return { metric, progress: 0, tone: 'sleep', value: '–', label: 'Schlaf eintragen', missing: true };
      }
      return {
        metric,
        progress: i.sleepMinutes / i.sleepGoalMinutes,
        tone: 'sleep',
        value: hours(i.sleepMinutes),
        suffix: `/ ${hours(i.sleepGoalMinutes)} h`,
        label: 'Schlaf letzte Nacht',
        missing: false,
      };
  }
}
