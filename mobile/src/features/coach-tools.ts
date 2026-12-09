import type Anthropic from '@anthropic-ai/sdk';

import type { Db } from '@/db';
import { healthBetween, listCheckins } from '@/db/coach';
import { healthDays } from '@/db/health';
import { searchExercises } from '@/db/exercises';
import { listEntries, nutritionByDay } from '@/db/food';
import { listWeights, toDaily } from '@/db/weights';
import { watchDataFor, type WatchData } from '@/db/watch';
import { exerciseHistory, getWorkout, workoutDays, workoutIdsBetween } from '@/db/workouts';
import type { CoachShare } from '@/domain/coach-ai';
import { formatWeek, shiftDay, weeklySummaries, weekStart, type FoodDay, type TrendPoint } from '@/domain/coach-insights';
import {
  formatExerciseHistory,
  formatFoodDays,
  formatWeights,
  formatWorkouts,
  LOOKUP_TOOLS,
  parseRange,
  TOOL_EXERCISE,
  TOOL_FOOD_LOG,
  TOOL_HEALTH,
  TOOL_TRAINING,
  TOOL_WEEKS,
  TOOL_WEIGHT,
  type CoachFoodDay,
  type CoachWorkout,
} from '@/domain/coach-tools';
import { formatSleep, healthAverages, healthDayLine } from '@/domain/health';
import { sumNutrients, type Meal } from '@/domain/nutrition';
import { watchLine } from '@/domain/watch';
import { addDays, forwardTrend } from '@/domain/weight';
import { toDayKey } from '@/lib/date';

import { loadTargets } from './targets';

// ---------- Rohdaten für Auswertungen (gemeinsam für Coach-Zentrale und Werkzeuge) ----------

/** Tagessummen von `from` bis einschließlich `to`. */
export async function loadFoodDays(db: Db, from: string, to: string): Promise<FoodDay[]> {
  const days = await nutritionByDay(db, from, addDays(to, 1));
  return days.map((d) => ({ day: d.day, kcal: d.kcal, proteinG: d.proteinG, meals: Object.keys(d.meals) as Meal[] }));
}

/** Gewicht je Tag samt Trend, älteste zuerst. */
export async function loadTrendPoints(db: Db): Promise<TrendPoint[]> {
  const daily = toDaily(await listWeights(db));
  const trend = forwardTrend(daily);
  return daily.map((p, i) => ({ day: p.day, kg: p.kg, trendKg: trend[i] }));
}

/** Trainingstage (lokales Datum, ein Eintrag pro Einheit), neueste zuerst. */
export async function loadWorkoutDayKeys(db: Db): Promise<string[]> {
  return (await workoutDays(db, 400)).map((d) => toDayKey(new Date(d)));
}

/** Nachschlage-Werkzeuge, die der Coach nutzen darf – nur für freigegebene Bereiche. */
export function lookupTools(share: CoachShare): Anthropic.Tool[] {
  return [
    ...(share.training || share.food || share.weight ? [LOOKUP_TOOLS.weeks] : []),
    ...(share.training ? [LOOKUP_TOOLS.training, LOOKUP_TOOLS.exercise] : []),
    ...(share.food ? [LOOKUP_TOOLS.food] : []),
    ...(share.weight ? [LOOKUP_TOOLS.weight] : []),
    ...(share.health ? [LOOKUP_TOOLS.health] : []),
  ];
}

export function isLookup(name: string): boolean {
  return [TOOL_WEEKS, TOOL_TRAINING, TOOL_EXERCISE, TOOL_FOOD_LOG, TOOL_WEIGHT, TOOL_HEALTH].includes(name);
}

/** Lokale Mitternacht eines Tages als ISO-Zeitpunkt (Trainings sind mit Uhrzeit gespeichert). */
const startOf = (day: string) => new Date(`${day}T00:00:00`).toISOString();

export type LookupResult = { text: string; isError: boolean; /** Kurz für die Anzeige: „Training 10.–17.11.“ */ label: string };

const short = (day: string) => `${Number(day.slice(8, 10))}.${Number(day.slice(5, 7))}.`;

/** Führt ein Nachschlage-Werkzeug lokal aus. Fehler gehen als Hinweis an den Coach zurück, nicht an dich. */
export async function runLookup(db: Db, name: string, input: unknown, share: CoachShare): Promise<LookupResult> {
  const today = toDayKey(new Date());
  const fail = (text: string, label: string): LookupResult => ({ text, isError: true, label });

  if (name === TOOL_TRAINING || name === TOOL_EXERCISE) {
    if (!share.training) return fail('Training ist nicht freigegeben.', 'Training');
  }
  if (name === TOOL_FOOD_LOG && !share.food) return fail('Essen ist nicht freigegeben.', 'Essen');
  if (name === TOOL_WEIGHT && !share.weight) return fail('Gewicht ist nicht freigegeben.', 'Gewicht');
  if (name === TOOL_HEALTH && !share.health) return fail('Gesundheit ist nicht freigegeben.', 'Gesundheit');

  if (name === TOOL_HEALTH) {
    const r = parseRange(input, today, 366);
    if (!r) return fail('Ungültiger Zeitraum – bitte „von“ und „bis“ als JJJJ-MM-TT.', 'Gesundheit');
    const days = await healthDays(db, r.from, r.to);
    const label = `Gesundheit ${short(r.from)}–${short(r.to)}`;
    if (!days.length) return { text: `Keine Gesundheitswerte von ${r.from} bis ${r.to}.`, isError: false, label };
    const head = `Gesundheitswerte ${r.from} bis ${r.to}${r.clamped ? ' (Zeitraum gekürzt)' : ''}:`;
    if (days.length <= 31) {
      const lines = days.map(healthDayLine).filter((l): l is string => !!l);
      return { text: [head, ...lines.map((l) => `• ${l}`)].join('\n'), isError: false, label };
    }
    const weeks = new Map<string, typeof days>();
    for (const d of days) {
      const w = weekStart(d.day);
      weeks.set(w, [...(weeks.get(w) ?? []), d]);
    }
    const lines = [...weeks].map(([w, list]) => {
      const a = healthAverages(list);
      const parts = [
        a.sleepMin != null ? `Schlaf Ø ${formatSleep(a.sleepMin)} h` : null,
        a.steps != null ? `Schritte Ø ${Math.round(a.steps).toLocaleString('de-DE')}` : null,
        a.restingHr != null ? `Ruhepuls Ø ${Math.round(a.restingHr)}` : null,
        a.hrvMs != null ? `HRV Ø ${Math.round(a.hrvMs)} ms` : null,
      ].filter(Boolean);
      return `• Woche ab ${short(w)}: ${parts.join(', ') || 'keine Werte'}`;
    });
    return { text: [head + ' (Wochenmittel)', ...lines].join('\n'), isError: false, label };
  }

  if (name === TOOL_WEEKS) {
    const raw = (input as { wochen?: unknown })?.wochen;
    const n = Math.min(52, Math.max(1, typeof raw === 'number' && Number.isFinite(raw) ? Math.round(raw) : 8));
    const from = shiftDay(weekStart(today), -7 * (n - 1));
    const [food, days, weights, health, checkins, t] = await Promise.all([
      share.food ? loadFoodDays(db, from, today) : Promise.resolve([]),
      share.training ? loadWorkoutDayKeys(db) : Promise.resolve([]),
      share.weight ? loadTrendPoints(db) : Promise.resolve([]),
      share.health ? healthBetween(db, from, today) : Promise.resolve([]),
      listCheckins(db, 60),
      loadTargets(db),
    ]);
    const proteinTargetG = share.food && t.result.ok ? t.result.targets.proteinG : null;
    const weeks = weeklySummaries({
      today,
      weeks: n,
      food,
      workoutDays: days.filter((d) => d >= from),
      weights: weights.filter((p) => p.day >= from),
      health,
      checkins,
      proteinTargetG,
    });
    const hidden = [!share.food && 'Essen', !share.training && 'Training', !share.weight && 'Gewicht', !share.health && 'Gesundheit'].filter(Boolean);
    if (!weeks.length) return { text: `Keine Daten in den letzten ${n} Wochen.`, isError: false, label: `${n} Wochen` };
    const lines = [
      `Wochenbilanzen der letzten ${n} Wochen (neueste zuerst; Wochen ohne Daten fehlen):`,
      ...weeks.map((w) => `• ${formatWeek(w, proteinTargetG)}`),
      ...(hidden.length ? [`Nicht freigegeben: ${hidden.join(', ')}.`] : []),
    ];
    const text = lines.join('\n');
    return { text, isError: false, label: n === 1 ? 'diese Woche' : `${n} Wochen` };
  }

  if (name === TOOL_TRAINING) {
    const r = parseRange(input, today, 92);
    if (!r) return fail('Ungültiger Zeitraum – bitte „von“ und „bis“ als JJJJ-MM-TT.', 'Training');
    const limit = 25;
    const ids = await workoutIdsBetween(db, startOf(r.from), startOf(addDays(r.to, 1)), limit);
    // Watch-Werte (Puls, Kalorien) gehören zu Gesundheit – nur mit dieser Freigabe.
    const watch = share.health ? await watchDataFor(db, ids) : new Map<string, WatchData>();
    const list: CoachWorkout[] = [];
    for (const id of ids) {
      const w = await getWorkout(db, id);
      if (!w) continue;
      const fromWatch = watch.get(id);
      list.push({
        day: toDayKey(new Date(w.startedAt)),
        title: w.title,
        minutes: w.endedAt ? Math.max(1, Math.round((Date.parse(w.endedAt) - Date.parse(w.startedAt)) / 60_000)) : 0,
        exercises: w.exercises.map((e) => ({ name: e.name, sets: e.sets.filter((s) => s.completed) })),
        watch: fromWatch ? watchLine(fromWatch) : null,
      });
    }
    return { text: formatWorkouts(list, r, ids.length === limit), isError: false, label: `Training ${short(r.from)}–${short(r.to)}` };
  }

  if (name === TOOL_EXERCISE) {
    const q = typeof (input as { uebung?: unknown })?.uebung === 'string' ? (input as { uebung: string }).uebung.trim() : '';
    if (!q) return fail('Bitte den Namen einer Übung angeben.', 'Übung');
    const [ex] = await searchExercises(db, { query: q });
    if (!ex) return fail(`Keine Übung „${q}“ gefunden.`, q);
    const sessions = await exerciseHistory(db, ex.id, 12);
    const text = formatExerciseHistory(
      ex.name,
      sessions.map((s) => ({ day: toDayKey(new Date(s.startedAt)), sets: s.sets.filter((x) => x.completed) })),
    );
    return { text, isError: false, label: ex.name };
  }

  if (name === TOOL_FOOD_LOG) {
    const r = parseRange(input, today, 92);
    if (!r) return fail('Ungültiger Zeitraum – bitte „von“ und „bis“ als JJJJ-MM-TT.', 'Essen');
    const days = await nutritionByDay(db, r.from, addDays(r.to, 1));
    const detailed = days.length <= 7;
    const out: CoachFoodDay[] = [];
    for (const d of days) {
      if (!detailed) {
        out.push({ day: d.day, kcal: d.kcal, proteinG: d.proteinG });
        continue;
      }
      const entries = await listEntries(db, d.day);
      const n = sumNutrients(entries);
      out.push({
        day: d.day,
        kcal: n.kcal,
        proteinG: n.proteinG,
        carbsG: n.carbsG,
        fatG: n.fatG,
        entries: entries.map((e) => ({ meal: e.meal, name: e.amountG ? `${e.name} ${Math.round(e.amountG)} g` : e.name, kcal: e.kcal })),
      });
    }
    return { text: formatFoodDays(out, r), isError: false, label: `Essen ${short(r.from)}–${short(r.to)}` };
  }

  if (name === TOOL_WEIGHT) {
    const r = parseRange(input, today, 730);
    if (!r) return fail('Ungültiger Zeitraum – bitte „von“ und „bis“ als JJJJ-MM-TT.', 'Gewicht');
    const points = (await loadTrendPoints(db)).filter((p) => p.day >= r.from && p.day <= r.to);
    return { text: formatWeights(points, r), isError: false, label: `Gewicht ${short(r.from)}–${short(r.to)}` };
  }

  return fail(`Unbekanntes Werkzeug ${name}.`, name);
}
