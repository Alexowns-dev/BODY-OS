/**
 * Reine Trainingslogik ohne App- oder Datenbankabhängigkeiten (in Node getestet).
 */

export type SetType = 'work' | 'warmup' | 'cooldown';

export type LoggedSet = {
  weightKg: number | null;
  reps: number | null;
  setType: SetType;
  completed: boolean;
};

// ---------- Zahlen ----------

/** Akzeptiert deutsche und englische Schreibweise: „62,5“ und „62.5“. Leer/ungültig → null. */
export function parseDecimal(input: string): number | null {
  const cleaned = input.trim().replace(/\s/g, '').replace(',', '.');
  if (cleaned === '' || !/^\d*\.?\d+$|^\d+\.$/.test(cleaned)) return null;
  const value = Number.parseFloat(cleaned);
  return Number.isFinite(value) ? value : null;
}

export function parseIntSafe(input: string): number | null {
  const cleaned = input.trim();
  if (!/^\d+$/.test(cleaned)) return null;
  return Number.parseInt(cleaned, 10);
}

/** 62.5 → „62,5“, 60 → „60“, 7.25 → „7,25“ */
export function formatKg(value: number): string {
  const rounded = Math.round(value * 100) / 100;
  return rounded.toLocaleString('de-DE', { maximumFractionDigits: 2 });
}

/** Für Eingabefelder: ohne Tausenderpunkt, damit parseDecimal den Wert wieder richtig liest. */
export function formatKgInput(value: number): string {
  const rounded = Math.round(value * 100) / 100;
  return rounded.toLocaleString('de-DE', { maximumFractionDigits: 2, useGrouping: false });
}

/** Distanz fürs Eingabefeld: auf den Meter genau (1,234 km), ohne Tausenderpunkt. */
export function formatKmInput(km: number): string {
  const rounded = Math.round(km * 1000) / 1000;
  return rounded.toLocaleString('de-DE', { maximumFractionDigits: 3, useGrouping: false });
}

/** Sekunden → „1:30“ (unter 1 h) oder „1:05:09“. */
export function formatClock(totalSeconds: number): string {
  const s = Math.max(0, Math.round(totalSeconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = String(s % 60).padStart(2, '0');
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${sec}` : `${m}:${sec}`;
}

/** Sekunden → „52 min“ oder „1 h 05 min“. */
export function formatDuration(totalSeconds: number): string {
  const minutes = Math.max(0, Math.round(totalSeconds / 60));
  if (minutes < 60) return `${minutes} min`;
  return `${Math.floor(minutes / 60)} h ${String(minutes % 60).padStart(2, '0')} min`;
}

/** Kurz für enge Kacheln: „45 min“ oder „1:10 h“. */
export function formatDurationShort(totalSeconds: number): string {
  const minutes = Math.max(0, Math.round(totalSeconds / 60));
  if (minutes < 60) return `${minutes} min`;
  return `${Math.floor(minutes / 60)}:${String(minutes % 60).padStart(2, '0')} h`;
}

// ---------- Kennzahlen ----------

/** Geschätztes 1-Wiederholungs-Maximum nach Epley. */
export function e1rm(weightKg: number, reps: number): number | null {
  if (!(weightKg > 0) || !(reps > 0)) return null;
  if (reps === 1) return weightKg;
  return weightKg * (1 + reps / 30);
}

const counts = (s: LoggedSet) => s.completed && s.setType === 'work';

/** Volumen = Summe Gewicht × Wdh. aller erledigten Arbeitssätze. */
export function volumeKg(sets: LoggedSet[]): number {
  return sets.filter(counts).reduce((sum, s) => sum + (s.weightKg ?? 0) * (s.reps ?? 0), 0);
}

export function bestE1rm(sets: LoggedSet[]): number | null {
  let best: number | null = null;
  for (const s of sets.filter(counts)) {
    const v = e1rm(s.weightKg ?? 0, s.reps ?? 0);
    if (v !== null && (best === null || v > best)) best = v;
  }
  return best;
}

// ---------- Bestleistungen ----------

export type PersonalBests = {
  maxE1rm: number | null;
  maxWeightKg: number | null;
  /** Gewicht (als Text-Schlüssel) → meiste Wdh. */
  maxRepsAtWeight: Record<string, number>;
};

export const emptyBests = (): PersonalBests => ({ maxE1rm: null, maxWeightKg: null, maxRepsAtWeight: {} });

export function bestsFrom(sets: LoggedSet[], start: PersonalBests = emptyBests()): PersonalBests {
  const result: PersonalBests = { ...start, maxRepsAtWeight: { ...start.maxRepsAtWeight } };
  for (const s of sets.filter(counts)) {
    const w = s.weightKg ?? 0;
    const r = s.reps ?? 0;
    if (r <= 0) continue;
    const est = e1rm(w, r);
    if (est !== null && (result.maxE1rm === null || est > result.maxE1rm)) result.maxE1rm = est;
    if (w > 0 && (result.maxWeightKg === null || w > result.maxWeightKg)) result.maxWeightKg = w;
    const key = String(w);
    if ((result.maxRepsAtWeight[key] ?? 0) < r) result.maxRepsAtWeight[key] = r;
  }
  return result;
}

export type PrKind = 'e1rm' | 'weight' | 'reps';
export type PersonalRecord = { kind: PrKind; weightKg: number; reps: number; previous: number | null };

/**
 * Bestleistungen eines Satzes gegenüber der bisherigen Historie.
 * Ohne Historie gibt es keine PRs – das erste Training ist der Ausgangswert, kein Rekord.
 */
export function prsForSet(set: LoggedSet, before: PersonalBests, hasHistory: boolean): PersonalRecord[] {
  if (!hasHistory || !counts(set)) return [];
  const w = set.weightKg ?? 0;
  const r = set.reps ?? 0;
  if (r <= 0) return [];
  const records: PersonalRecord[] = [];
  const est = e1rm(w, r);
  if (w > 0 && before.maxWeightKg !== null && w > before.maxWeightKg) {
    records.push({ kind: 'weight', weightKg: w, reps: r, previous: before.maxWeightKg });
  }
  if (est !== null && before.maxE1rm !== null && est > before.maxE1rm + 1e-9) {
    records.push({ kind: 'e1rm', weightKg: w, reps: r, previous: before.maxE1rm });
  }
  const prevReps = before.maxRepsAtWeight[String(w)];
  if (prevReps !== undefined && r > prevReps) {
    records.push({ kind: 'reps', weightKg: w, reps: r, previous: prevReps });
  }
  return records;
}

// ---------- Progression ----------

/**
 * Aufwärmsätze vor dem ersten Arbeitssatz – nur bei spürbarem Gewicht.
 * Unter 30 kg: keine. Bis 80 kg: 50 % × 8, 75 % × 4. Ab 80 kg: 40 % × 8, 60 % × 5, 80 % × 3.
 * Gewichte auf die Stufe der Übung abgerundet; zählen nicht ins Volumen.
 */
export function warmupPlan(workKg: number, stepKg = 2.5): { weightKg: number; reps: number }[] {
  if (!(workKg >= 30)) return [];
  const step = stepKg > 0 ? stepKg : 2.5;
  const scheme: [number, number][] = workKg >= 80 ? [[0.4, 8], [0.6, 5], [0.8, 3]] : [[0.5, 8], [0.75, 4]];
  const out: { weightKg: number; reps: number }[] = [];
  for (const [pct, reps] of scheme) {
    const w = Math.max(step, Math.floor((workKg * pct) / step) * step);
    if (w < workKg && !out.some((x) => x.weightKg === w)) out.push({ weightKg: Math.round(w * 100) / 100, reps });
  }
  return out;
}

export type Suggestion = { weightKg: number | null; reps: number | null };
export type Progression = { sets: Suggestion[]; reason: string | null };

/**
 * Vorschlag für die nächste Einheit aus den Arbeitssätzen der letzten Einheit.
 * Ohne Wiederholungsbereich: letzte Werte übernehmen (wie GymBook).
 * Mit Bereich (doppelte Progression): Haben ALLE Arbeitssätze das obere Ende erreicht,
 * steigt das Gewicht um eine Stufe und die Wdh. beginnen unten. Sonst gleiches Gewicht,
 * eine Wiederholung mehr (bis zum oberen Ende).
 */
export function suggestNext(
  last: LoggedSet[],
  range?: { repMin: number; repMax: number; stepKg: number },
): Progression {
  const work = last.filter((s) => s.setType === 'work' && s.completed);
  if (work.length === 0) return { sets: [], reason: null };

  if (!range) {
    return { sets: work.map((s) => ({ weightKg: s.weightKg, reps: s.reps })), reason: null };
  }

  const allTop = work.every((s) => (s.reps ?? 0) >= range.repMax);
  if (allTop && work.every((s) => s.weightKg !== null)) {
    return {
      sets: work.map((s) => ({ weightKg: (s.weightKg ?? 0) + range.stepKg, reps: range.repMin })),
      reason: `Alle Sätze mit ${range.repMax}+ Wdh. geschafft → +${formatKg(range.stepKg)} kg`,
    };
  }
  return {
    sets: work.map((s) => ({
      weightKg: s.weightKg,
      reps: Math.min(Math.max((s.reps ?? range.repMin) + 1, range.repMin), range.repMax),
    })),
    reason: `Gleiches Gewicht, Ziel ${range.repMax} Wdh. in allen Sätzen`,
  };
}

// ---------- Pause und Stillstand ----------

/** Lage einer Übung aus den letzten Einheiten (neueste zuerst). */
export type ExerciseContext = {
  /** Tage seit der letzten Einheit mit dieser Übung; null ohne Verlauf. */
  daysSince: number | null;
  /** Drei Einheiten in Folge mit gleichem Gewicht und ohne Fortschritt. */
  stalled: boolean;
};

const dayMs = (day: string) => Date.UTC(Number(day.slice(0, 4)), Number(day.slice(5, 7)) - 1, Number(day.slice(8, 10)));

/** Ab so vielen Tagen Pause startet die Übung leichter. */
export const PAUSE_DAYS = 10;
export const LONG_PAUSE_DAYS = 21;

export function exerciseContext(sessions: readonly { day: string; sets: readonly LoggedSet[] }[], today: string): ExerciseContext {
  const withWork = sessions
    .map((s) => ({ day: s.day, work: s.sets.filter((x) => x.setType === 'work' && x.completed && (x.weightKg ?? 0) > 0) }))
    .filter((s) => s.work.length > 0);
  if (!withWork.length) return { daysSince: null, stalled: false };
  const daysSince = Math.round((dayMs(today) - dayMs(withWork[0].day)) / 86_400_000);
  let stalled = false;
  if (withWork.length >= 3) {
    const [a, , c] = withWork;
    const top = (s: { work: LoggedSet[] }) => Math.max(...s.work.map((x) => x.weightKg ?? 0));
    const sameWeight = withWork.slice(0, 3).every((s) => top(s) === top(a));
    const best = (s: { work: LoggedSet[] }) => bestE1rm(s.work) ?? 0;
    stalled = sameWeight && best(a) <= best(c) + 0.01;
  }
  return { daysSince, stalled };
}

/**
 * Passt den Vorschlag an die Lage an – fürs Comeback wichtig:
 * Nach 10+ Tagen Pause 10 % leichter (nach 3+ Wochen 20 %), bei Stillstand einmal 10 % leichter
 * und dann neu steigern (Deload). Gewichte auf die nächste Stufe der Übung gerundet.
 */
export function adjustProgression(
  p: Progression,
  ctx: ExerciseContext,
  opts: { stepKg: number; repMin?: number | null },
): Progression {
  if (!p.sets.length || ctx.daysSince === null) return p;
  const step = opts.stepKg > 0 ? opts.stepKg : 2.5;
  const lower = (factor: number) =>
    p.sets.map((s) => ({
      weightKg: s.weightKg === null ? null : Math.max(step, Math.round((s.weightKg * factor) / step) * step),
      reps: opts.repMin ?? s.reps,
    }));
  if (ctx.daysSince >= PAUSE_DAYS) {
    const long = ctx.daysSince >= LONG_PAUSE_DAYS;
    return {
      sets: lower(long ? 0.8 : 0.9),
      reason: `Letztes Mal vor ${ctx.daysSince} Tagen → ${long ? 20 : 10} % leichter einsteigen`,
    };
  }
  // Steigt das Gewicht ohnehin, ist es kein Stillstand.
  const rising = p.reason?.includes('→ +') ?? false;
  if (ctx.stalled && !rising) {
    return { sets: lower(0.9), reason: '3× gleiches Gewicht ohne Fortschritt → einmal 10 % leichter, dann neu steigern' };
  }
  return p;
}
