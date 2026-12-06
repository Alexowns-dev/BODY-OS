/**
 * Apple Watch ↔ BODY OS: ordnet Watch-Trainings (aus Apple Health) deinen Einheiten zu und fasst Puls und
 * Kalorien zusammen. Reine Rechnungen ohne HealthKit – getestet in watch.test.ts.
 *
 * Regel: Jedes Watch-Training gehört zu der Einheit, mit der es sich zeitlich am meisten überschneidet –
 * aber nur, wenn die Überschneidung echt ist (mind. 5 Minuten und mind. die Hälfte des Watch-Trainings
 * oder der Einheit). Der Fußweg zum Gym mit „Gehen“ auf der Watch zählt so nicht mit.
 * Ohne passendes Watch-Training bleibt die Einheit einfach ohne Watch-Werte.
 */

export type Span = { start: number; end: number };
export type SessionSpan = Span & { id: string };
export type WatchWorkout = Span & { uuid: string; activityType: number };

/** Mindestens so viel gemeinsame Zeit. */
export const MIN_OVERLAP_MS = 5 * 60_000;
/** … und mindestens dieser Anteil des Watch-Trainings oder der Einheit. */
export const MIN_SHARE = 0.5;
/** Puls und Kalorien zählen nur bis so weit vor Beginn / nach Ende der Einheit (falls die Watch länger lief). */
export const EDGE_MS = 15 * 60_000;

export function overlapMs(a: Span, b: Span): number {
  return Math.max(0, Math.min(a.end, b.end) - Math.max(a.start, b.start));
}

/**
 * Ordnet Watch-Trainings den Einheiten zu. Ergebnis: Einheit-ID → zugehörige Watch-Trainings (zeitlich sortiert).
 * Eine Einheit kann mehrere haben (z. B. Krafttraining und danach Rudern auf der Watch); ein Watch-Training
 * gehört immer nur zu einer Einheit.
 */
export function assignWatchWorkouts(sessions: readonly SessionSpan[], workouts: readonly WatchWorkout[]): Map<string, WatchWorkout[]> {
  const out = new Map<string, WatchWorkout[]>();
  for (const w of workouts) {
    if (!(w.end > w.start)) continue;
    let best: SessionSpan | null = null;
    let bestOverlap = 0;
    for (const s of sessions) {
      if (!(s.end > s.start)) continue;
      const o = overlapMs(s, w);
      if (o < MIN_OVERLAP_MS) continue;
      const share = Math.max(o / (w.end - w.start), o / (s.end - s.start));
      if (share < MIN_SHARE) continue;
      if (o > bestOverlap) {
        best = s;
        bestOverlap = o;
      }
    }
    if (!best) continue;
    const list = out.get(best.id) ?? [];
    list.push(w);
    out.set(best.id, list);
  }
  for (const list of out.values()) list.sort((a, b) => a.start - b.start);
  return out;
}

/** Zeitraum, in dem Puls und Kalorien eines Watch-Trainings für die Einheit zählen (lief die Watch weiter, wird gekappt). */
export function watchWindow(session: Span, workout: Span): Span {
  return { start: Math.max(workout.start, session.start - EDGE_MS), end: Math.min(workout.end, session.end + EDGE_MS) };
}

/** Schlüssel, ob sich an der Zuordnung etwas geändert hat (dann neu rechnen, sonst nichts tun). */
export function watchKey(session: Span, workouts: readonly WatchWorkout[]): string {
  return [session.start, session.end, ...workouts.map((w) => `${w.uuid}@${w.start}-${w.end}`)].join('|');
}

export type WatchPart = {
  start: number;
  end: number;
  hrAvg: number | null;
  hrMax: number | null;
  hrMin: number | null;
  kcal: number | null;
};

export type WatchSummary = {
  start: number;
  end: number;
  durationS: number;
  hrAvg: number | null;
  hrMax: number | null;
  hrMin: number | null;
  kcal: number | null;
};

/** Fasst die Teile (ein oder mehrere Watch-Trainings) zusammen; Durchschnittspuls nach Dauer gewichtet. */
export function combineWatch(parts: readonly WatchPart[]): WatchSummary | null {
  const valid = parts.filter((p) => p.end > p.start);
  if (!valid.length) return null;
  let weighted = 0;
  let weight = 0;
  let kcal: number | null = null;
  let hrMax: number | null = null;
  let hrMin: number | null = null;
  let durationMs = 0;
  for (const p of valid) {
    const d = p.end - p.start;
    durationMs += d;
    if (isBpm(p.hrAvg)) {
      weighted += p.hrAvg * d;
      weight += d;
    }
    if (isBpm(p.hrMax)) hrMax = Math.max(hrMax ?? 0, p.hrMax);
    if (isBpm(p.hrMin)) hrMin = Math.min(hrMin ?? Infinity, p.hrMin);
    if (p.kcal !== null && Number.isFinite(p.kcal) && p.kcal >= 0) kcal = (kcal ?? 0) + p.kcal;
  }
  return {
    start: Math.min(...valid.map((p) => p.start)),
    end: Math.max(...valid.map((p) => p.end)),
    durationS: Math.round(durationMs / 1000),
    hrAvg: weight ? weighted / weight : null,
    hrMax,
    hrMin,
    kcal,
  };
}

function isBpm(v: number | null): v is number {
  return v !== null && Number.isFinite(v) && v >= 25 && v <= 250;
}

export type HeartSeries = { start: number; stepS: number; bpm: (number | null)[] };

/** Pulskurve in Minuten-Schritten (Durchschnitt je Minute, Lücken = null). Höchstens `maxPoints` Punkte. */
export function heartSeries(samples: readonly { t: number; bpm: number }[], span: Span, maxPoints = 240): HeartSeries | null {
  const usable = samples.filter((s) => isBpm(s.bpm) && s.t >= span.start && s.t <= span.end);
  if (usable.length < 2 || !(span.end > span.start)) return null;
  const minutes = Math.ceil((span.end - span.start) / 60_000);
  const stepMin = Math.max(1, Math.ceil(minutes / maxPoints));
  const stepMs = stepMin * 60_000;
  const n = Math.max(1, Math.ceil((span.end - span.start) / stepMs));
  const sum = new Array<number>(n).fill(0);
  const count = new Array<number>(n).fill(0);
  for (const s of usable) {
    const i = Math.min(n - 1, Math.floor((s.t - span.start) / stepMs));
    sum[i] += s.bpm;
    count[i]++;
  }
  return { start: span.start, stepS: stepMin * 60, bpm: sum.map((v, i) => (count[i] ? Math.round(v / count[i]) : null)) };
}

/** Liest eine gespeicherte Pulskurve; Kaputtes ergibt null. */
export function parseHeartSeries(raw: string | null): HeartSeries | null {
  if (!raw) return null;
  try {
    const v = JSON.parse(raw) as unknown;
    if (typeof v !== 'object' || v === null) return null;
    const { start, stepS, bpm } = v as Record<string, unknown>;
    if (typeof start !== 'number' || typeof stepS !== 'number' || stepS <= 0 || !Array.isArray(bpm)) return null;
    const clean = bpm.map((b) => (typeof b === 'number' && isBpm(b) ? b : null));
    return clean.filter((b) => b !== null).length >= 2 ? { start, stepS, bpm: clean } : null;
  } catch {
    return null;
  }
}

/** Deutsche Namen der üblichen Watch-Trainingsarten (Apple-Kennzahlen). */
const ACTIVITY: Record<number, string> = {
  8: 'Boxen',
  11: 'Cross-Training',
  13: 'Radfahren',
  14: 'Tanzen',
  16: 'Crosstrainer',
  20: 'Funktionelles Krafttraining',
  24: 'Wandern',
  28: 'Kampfsport',
  35: 'Rudern',
  37: 'Laufen',
  44: 'Treppensteigen',
  46: 'Schwimmen',
  50: 'Krafttraining',
  52: 'Gehen',
  57: 'Yoga',
  59: 'Core-Training',
  62: 'Beweglichkeit',
  63: 'HIIT',
  64: 'Seilspringen',
  65: 'Kickboxen',
  66: 'Pilates',
  69: 'Step-Training',
  73: 'Gemischtes Cardio',
  80: 'Abwärmen',
};

export function activityLabel(type: number): string {
  return ACTIVITY[type] ?? 'Training';
}

/** „Krafttraining“ oder „Krafttraining + Rudern“ (doppelte Arten nur einmal). */
export function activitiesLabel(types: readonly number[]): string {
  return [...new Set(types.map(activityLabel))].join(' + ') || 'Training';
}

/** Kurzzeile für den Coach: „Watch: Krafttraining, 68 Min., Ø 124 / max 162 bpm, 410 kcal aktiv“. */
export function watchLine(w: { activity: string | null; durationS: number; hrAvg: number | null; hrMax: number | null; kcal: number | null }): string {
  const parts = [`${w.activity ?? 'Training'}, ${Math.round(w.durationS / 60)} Min.`];
  if (w.hrAvg !== null) parts.push(`Ø ${Math.round(w.hrAvg)}${w.hrMax !== null ? ` / max ${Math.round(w.hrMax)}` : ''} bpm`);
  if (w.kcal !== null) parts.push(`${Math.round(w.kcal)} kcal aktiv`);
  return `Watch: ${parts.join(', ')}`;
}
