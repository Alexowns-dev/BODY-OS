import type Anthropic from '@anthropic-ai/sdk';

import { e1rm, type SetType } from './training.ts';
import { formatGram, formatKcal, MEALS, type Meal } from './nutrition.ts';
import { formatSigned, formatWeight } from './weight.ts';

/**
 * Werkzeuge, mit denen der Coach bei Bedarf selbst in deinen Verlauf schaut – statt dass jede Frage
 * die ganze Historie mitschickt. Die App führt sie lokal aus und gibt nur das Ergebnis als kurzen Text zurück.
 * Reine Logik: Definitionen, Eingaben prüfen, Ergebnisse formatieren.
 */

const range = (what: string): Anthropic.Tool['input_schema'] => ({
  type: 'object',
  additionalProperties: false,
  properties: {
    von: { type: 'string', format: 'date', description: `Erster Tag (JJJJ-MM-TT) für ${what}.` },
    bis: { type: 'string', format: 'date', description: 'Letzter Tag (JJJJ-MM-TT), höchstens heute.' },
  },
  required: ['von', 'bis'],
});

export const TOOL_TRAINING = 'training_verlauf';
export const TOOL_EXERCISE = 'uebung_verlauf';
export const TOOL_FOOD_LOG = 'essen_verlauf';
export const TOOL_WEIGHT = 'gewicht_verlauf';
export const TOOL_WEEKS = 'wochen_verlauf';
export const TOOL_HEALTH = 'gesundheit_verlauf';

export const LOOKUP_TOOLS: Record<'weeks' | 'training' | 'exercise' | 'food' | 'weight' | 'health', Anthropic.Tool> = {
  weeks: {
    name: TOOL_WEEKS,
    description:
      'Liefert Wochenbilanzen der letzten Wochen: erfasste Tage, Ø Kalorien und Protein, Trainings, Gewichtstrend, Schlaf, ' +
      'Check-in-Werte. Nutze es zuerst für Fragen zu Entwicklung, Mustern oder „wie lief der letzte Monat“ – es ist kompakt. ' +
      'Für Details einzelner Tage oder Einheiten danach die anderen Werkzeuge.',
    strict: true,
    input_schema: {
      type: 'object',
      additionalProperties: false,
      properties: { wochen: { type: 'integer', description: 'Wie viele Wochen zurück (1–52), inklusive der laufenden.' } },
      required: ['wochen'],
    },
  },
  training: {
    name: TOOL_TRAINING,
    description:
      'Liefert die Trainingseinheiten eines Zeitraums mit Übungen und Sätzen. Nutze es, wenn eine Frage frühere Einheiten ' +
      'betrifft (z. B. „was habe ich vor drei Wochen trainiert?“, „wie war mein letztes Beintraining?“). Höchstens 92 Tage auf einmal.',
    strict: true,
    input_schema: range('die Trainingseinheiten'),
  },
  exercise: {
    name: TOOL_EXERCISE,
    description:
      'Liefert den Verlauf einer Übung über die letzten Einheiten (Sätze und geschätzter 1RM). Nutze es für Fragen zu Fortschritt, ' +
      'Stagnation oder Gewichtswahl bei einer bestimmten Übung.',
    strict: true,
    input_schema: {
      type: 'object',
      additionalProperties: false,
      properties: { uebung: { type: 'string', description: 'Name der Übung, z. B. „Bankdrücken“.' } },
      required: ['uebung'],
    },
  },
  food: {
    name: TOOL_FOOD_LOG,
    description:
      'Liefert das Ernährungstagebuch eines Zeitraums: Tagessummen, bei bis zu 7 Tagen auch die einzelnen Einträge. ' +
      'Nutze es für Fragen zu früheren Tagen oder Mustern. Höchstens 92 Tage auf einmal.',
    strict: true,
    input_schema: range('das Ernährungstagebuch'),
  },
  weight: {
    name: TOOL_WEIGHT,
    description: 'Liefert die Gewichtsmessungen eines Zeitraums mit geglättetem Trend. Höchstens 730 Tage auf einmal.',
    strict: true,
    input_schema: range('die Gewichtsmessungen'),
  },
  health: {
    name: TOOL_HEALTH,
    description:
      'Liefert Tageswerte aus Apple Health bzw. selbst eingetragen: Schlaf (mit Tief-/REM-Phasen und Uhrzeiten), Schritte, ' +
      'aktive Kalorien, Ruhepuls, HRV. Nutze es für Fragen zu Schlaf, Erholung, Alltagsbewegung oder deren Zusammenhang mit ' +
      'Training und Gewicht. Höchstens 366 Tage auf einmal; bei mehr als 31 Tagen kommen Wochenmittel statt Einzeltage.',
    strict: true,
    input_schema: range('die Gesundheitswerte'),
  },
};

// ---------- Zeiträume ----------

const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;

function dayMs(day: string): number {
  const [y, m, d] = day.split('-').map(Number);
  return Date.UTC(y, m - 1, d);
}

function msDay(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10);
}

export type DayRange = { from: string; to: string; clamped: boolean };

/** Prüft „von/bis“: vertauscht notfalls, endet spätestens heute und ist höchstens `maxDays` lang (die jüngsten Tage). */
export function parseRange(input: unknown, today: string, maxDays: number): DayRange | null {
  const r = (input ?? {}) as Record<string, unknown>;
  if (typeof r.von !== 'string' || typeof r.bis !== 'string' || !DAY_RE.test(r.von) || !DAY_RE.test(r.bis)) return null;
  if (Number.isNaN(dayMs(r.von)) || Number.isNaN(dayMs(r.bis))) return null;
  let [from, to] = r.von <= r.bis ? [r.von, r.bis] : [r.bis, r.von];
  let clamped = false;
  if (to > today) {
    to = today;
    clamped = true;
  }
  if (from > to) return null;
  const earliest = msDay(dayMs(to) - (maxDays - 1) * 86_400_000);
  if (from < earliest) {
    from = earliest;
    clamped = true;
  }
  return { from, to, clamped };
}

const WD = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'];
const wd = (day: string) => WD[new Date(dayMs(day)).getUTCDay()];

// ---------- Training ----------

export type CoachSet = { setType: SetType; weightKg: number | null; reps: number | null; durationS: number | null; distanceM: number | null };
export type CoachWorkout = {
  day: string;
  title: string;
  minutes: number;
  exercises: { name: string; sets: CoachSet[] }[];
  /** Zeile mit Puls/Kalorien aus der Apple Watch – nur mit Freigabe „Gesundheit“. */
  watch?: string | null;
};

function setText(s: CoachSet): string {
  if (s.weightKg && s.reps) return `${formatGram(s.weightKg)}×${s.reps}`;
  if (s.reps) return `${s.reps} Wdh.`;
  if (s.distanceM && s.durationS) return `${formatGram(s.distanceM / 1000)} km in ${Math.round(s.durationS / 60)} Min`;
  if (s.durationS) return `${s.durationS} s`;
  return '–';
}

/** „80×8 ×3, 82,5×6“ – gleiche Sätze hintereinander zusammengefasst, Aufwärmsätze weggelassen. */
export function setsText(sets: readonly CoachSet[]): string {
  const parts: { t: string; n: number }[] = [];
  for (const s of sets) {
    if (s.setType === 'warmup') continue;
    const t = setText(s);
    const last = parts[parts.length - 1];
    if (last && last.t === t) last.n += 1;
    else parts.push({ t, n: 1 });
  }
  return parts.map((p) => (p.n > 1 ? `${p.t} ×${p.n}` : p.t)).join(', ');
}

export function formatWorkouts(list: readonly CoachWorkout[], r: DayRange, limited: boolean): string {
  const head = `Training ${r.from} bis ${r.to}${r.clamped ? ' (Zeitraum gekürzt)' : ''}: ${list.length} Einheiten. Format kg×Wdh., „×3“ = drei gleiche Sätze.`;
  if (!list.length) return `${head}\nKeine Einheiten in diesem Zeitraum.`;
  const lines = list.map((w) => {
    const ex = w.exercises
      .map((e) => ({ name: e.name, text: setsText(e.sets) }))
      .filter((e) => e.text)
      .map((e) => `  ${e.name}: ${e.text}`);
    return [`${wd(w.day)} ${w.day} · ${w.title} · ${w.minutes} Min`, ...(w.watch ? [`  ${w.watch}`] : []), ...ex].join('\n');
  });
  return [head, ...lines, ...(limited ? ['(Nur die neuesten Einheiten – für ältere einen früheren Zeitraum abfragen.)'] : [])].join('\n');
}

export type CoachExerciseSession = { day: string; sets: CoachSet[] };

export function formatExerciseHistory(name: string, sessions: readonly CoachExerciseSession[]): string {
  if (!sessions.length) return `${name}: noch keine abgeschlossenen Sätze.`;
  const lines = sessions.map((s) => {
    const best = Math.max(0, ...s.sets.filter((x) => x.setType !== 'warmup').map((x) => e1rm(x.weightKg ?? 0, x.reps ?? 0) ?? 0));
    return `${s.day}: ${setsText(s.sets)}${best ? ` (e1RM ${Math.round(best)} kg)` : ''}`;
  });
  return [`${name}, letzte ${sessions.length} Einheiten (neueste zuerst):`, ...lines].join('\n');
}

// ---------- Essen ----------

export type CoachFoodDay = {
  day: string;
  kcal: number;
  proteinG: number;
  carbsG?: number;
  fatG?: number;
  entries?: { meal: Meal; name: string; kcal: number }[];
};

/** Einträge nach Mahlzeit gruppiert: „Frühstück: Haferflocken 60 g (222 kcal), …“. */
export function entriesText(entries: readonly { meal: Meal; name: string; kcal: number }[]): string {
  return MEALS.map((m) => {
    const list = entries.filter((e) => e.meal === m.value);
    return list.length ? `${m.label}: ${list.map((e) => `${e.name} (${formatKcal(e.kcal)} kcal)`).join(', ')}` : null;
  })
    .filter(Boolean)
    .join('; ');
}

export function formatFoodDays(days: readonly CoachFoodDay[], r: DayRange): string {
  const head = `Ernährung ${r.from} bis ${r.to}${r.clamped ? ' (Zeitraum gekürzt)' : ''}: ${days.length} Tage mit Einträgen.`;
  if (!days.length) return `${head}\nKeine Einträge in diesem Zeitraum.`;
  const lines = days.map((d) => {
    const macros = d.carbsG !== undefined && d.fatG !== undefined ? `, ${Math.round(d.carbsG)} g KH, ${Math.round(d.fatG)} g F` : '';
    const sum = `${wd(d.day)} ${d.day}: ${formatKcal(d.kcal)} kcal, ${Math.round(d.proteinG)} g P${macros}`;
    return d.entries?.length ? `${sum}\n  ${entriesText(d.entries)}` : sum;
  });
  const avgKcal = days.reduce((n, d) => n + d.kcal, 0) / days.length;
  const avgP = days.reduce((n, d) => n + d.proteinG, 0) / days.length;
  return [head, ...lines, `Schnitt: ${formatKcal(avgKcal)} kcal, ${Math.round(avgP)} g Protein pro eingetragenem Tag.`].join('\n');
}

// ---------- Gewicht ----------

/** Höchstens `max` Punkte, gleichmäßig verteilt – erster und letzter bleiben immer. */
export function samplePoints<T>(points: readonly T[], max: number): T[] {
  if (points.length <= max) return [...points];
  const out: T[] = [];
  for (let i = 0; i < max; i++) out.push(points[Math.round((i * (points.length - 1)) / (max - 1))]);
  return out;
}

export function formatWeights(points: readonly { day: string; kg: number; trendKg: number }[], r: DayRange): string {
  const head = `Gewicht ${r.from} bis ${r.to}${r.clamped ? ' (Zeitraum gekürzt)' : ''}: ${points.length} Messtage.`;
  if (!points.length) return `${head}\nKeine Messungen in diesem Zeitraum.`;
  const shown = samplePoints(points, 40);
  const lines = shown.map((p) => `${p.day}: ${formatWeight(p.kg)} kg (Trend ${formatWeight(p.trendKg)})`);
  const first = points[0];
  const last = points[points.length - 1];
  const diff = last.trendKg - first.trendKg;
  return [
    head + (shown.length < points.length ? ` Gezeigt: ${shown.length} gleichmäßig verteilte.` : ''),
    ...lines,
    `Trend-Veränderung im Zeitraum: ${formatSigned(diff)} kg.`,
  ].join('\n');
}
