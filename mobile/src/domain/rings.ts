/**
 * Tagesringe auf „Heute“ – frei wählbar (1–4, Reihenfolge außen → innen).
 * Standard bleibt: Kalorien · Protein · Training.
 */

export const RING_METRICS = ['kcal', 'protein', 'training', 'carbs', 'fat', 'fiber', 'sleep', 'steps'] as const;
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
  sleep: { label: 'Schlaf', hint: 'Letzte Nacht – aus Apple Health oder selbst eingetragen' },
  steps: { label: 'Schritte', hint: 'Alltagsbewegung – aus Apple Health' },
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
  /** null = keine Daten (Apple Health nicht verbunden oder noch nichts gezählt). */
  steps: number | null;
  stepsGoal: number;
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
  // Mit ganzen Gramm rechnen – so passen Ring, Zahl und „Noch … g“ immer zusammen (159,6 g zeigt „160“ und ist voll).
  const macro = (raw: number, goal: number | undefined, label: string): RingView => {
    const have = Math.round(raw);
    return {
      metric,
      progress: goal ? have / goal : 0,
      tone: metric,
      value: de(have),
      suffix: goal ? `/ ${de(goal)} g` : 'g',
      label,
      missing: false,
    };
  };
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
    case 'steps':
      if (i.steps === null) return { metric, progress: 0, tone: 'steps', value: '–', label: 'Schritte', missing: true };
      return {
        metric,
        progress: i.steps / i.stepsGoal,
        tone: 'steps',
        value: de(i.steps),
        suffix: `/ ${de(i.stepsGoal)}`,
        label: 'Schritte heute',
        missing: false,
      };
  }
}

/** Ringe, bei denen „voll“ ein Erfolg ist. Kalorien, KH und Fett sind Obergrenzen – dort wird nicht gefeiert. */
const CELEBRATE: readonly RingMetric[] = ['protein', 'fiber', 'training', 'sleep', 'steps'];

/** Ist „voll“ bei diesem Ring ein Erfolg (Leuchten, Haken)? Bei Obergrenzen wie Kalorien, KH, Fett nicht. */
export function isGoalRing(metric: RingMetric): boolean {
  return CELEBRATE.includes(metric);
}

export type RingDetail = {
  metric: RingMetric;
  title: string;
  /** Stand in einem Satz, z. B. „120 von 180 g“. */
  amount: string;
  /** Was noch fehlt oder was geschafft ist. */
  status: string;
  /** 0–100 (gerundet), null ohne Ziel/Daten. */
  percent: number | null;
  /** Ziel erreicht und es ist ein Erfolgs-Ring (für das kurze Aufleuchten). */
  achieved: boolean;
};

/** Ausführliche Zeile für die aufgeklappten Ringe auf „Heute“. */
export function ringDetail(metric: RingMetric, i: RingInput): RingDetail {
  const view = ringView(metric, i);
  const title = RING_INFO[metric].label;
  const pct = (p: number) => Math.round(Math.max(0, p) * 100);
  const achieved = CELEBRATE.includes(metric) && !view.missing && view.progress >= 1;
  const t = i.targets;
  const macro = (raw: number, goal: number | undefined): RingDetail => {
    const have = Math.round(raw);
    return goal
      ? {
          metric,
          title,
          amount: `${de(have)} von ${de(goal)} g`,
          status: have >= goal ? 'Ziel erreicht' : `Noch ${de(goal - have)} g`,
          percent: pct(have / goal),
          achieved,
        }
      : { metric, title, amount: `${de(have)} g`, status: 'Kein Ziel festgelegt', percent: null, achieved: false };
  };

  switch (metric) {
    case 'kcal': {
      if (!t) return { metric, title, amount: `${de(i.food.kcal)} kcal gegessen`, status: 'Kein Ziel festgelegt', percent: null, achieved: false };
      const left = t.kcal - i.food.kcal;
      return {
        metric,
        title,
        amount: `${de(i.food.kcal)} von ${de(t.kcal)} kcal`,
        status: left >= 0 ? `Noch ${de(left)} kcal frei` : `${de(-left)} kcal über dem Ziel`,
        percent: pct(i.food.kcal / t.kcal),
        achieved: false,
      };
    }
    case 'protein':
      return macro(i.food.proteinG, t?.proteinG);
    case 'carbs':
      return macro(i.food.carbsG, t?.carbsG);
    case 'fat':
      return macro(i.food.fatG, t?.fatG);
    case 'fiber':
      return macro(i.food.fiberG, t?.fiberG);
    case 'training': {
      const g = i.trainingGoal;
      const n = i.workoutsThisWeek;
      const unit = (x: number) => (x === 1 ? 'Einheit' : 'Einheiten');
      return {
        metric,
        title,
        amount: g ? `${n} von ${g} ${unit(g)} diese Woche` : `${n} ${unit(n)} diese Woche`,
        status: i.trainedToday ? 'Heute erledigt' : g && n >= g ? 'Wochenziel erreicht' : g ? `Noch ${g - n} diese Woche` : 'Kein Wochenziel',
        percent: g ? pct(n / g) : null,
        achieved,
      };
    }
    case 'sleep':
      if (i.sleepMinutes === null) {
        return { metric, title, amount: 'Letzte Nacht nicht eingetragen', status: 'Antippen zum Eintragen', percent: null, achieved: false };
      }
      return {
        metric,
        title,
        amount: `${hours(i.sleepMinutes)} von ${hours(i.sleepGoalMinutes)} h`,
        status:
          i.sleepMinutes >= i.sleepGoalMinutes ? 'Ziel erreicht' : `${hours(i.sleepGoalMinutes - i.sleepMinutes)} h unter dem Ziel`,
        percent: pct(i.sleepMinutes / i.sleepGoalMinutes),
        achieved,
      };
    case 'steps':
      if (i.steps === null) {
        return { metric, title, amount: 'Noch keine Schritte', status: 'Apple Health verbinden', percent: null, achieved: false };
      }
      return {
        metric,
        title,
        amount: `${de(i.steps)} von ${de(i.stepsGoal)}`,
        status: i.steps >= i.stepsGoal ? 'Ziel erreicht' : `Noch ${de(i.stepsGoal - i.steps)}`,
        percent: pct(i.steps / i.stepsGoal),
        achieved,
      };
  }
}
