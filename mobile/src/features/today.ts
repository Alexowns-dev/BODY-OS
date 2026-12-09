import type { Db } from '@/db';
import { listEntries, nutritionByDay } from '@/db/food';
import { getSleep, getSteps, healthDays } from '@/db/health';
import { getPlan, type PlanSessionInfo } from '@/db/plan';
import { listSupplements, type Supplement } from '@/db/supplements';
import { watchDataFor } from '@/db/watch';
import { listWeights, toDaily } from '@/db/weights';
import { getActiveWorkoutId, listWorkouts, workoutDays, type WorkoutSummary } from '@/db/workouts';
import { greeting } from '@/domain/brief';
import { weeklyInsight, type Insight } from '@/domain/insight';
import { comebackProgress, weekStart, type Comeback } from '@/domain/comeback';
import { completeDayFilter } from '@/domain/day-completeness';
import { healthAverages } from '@/domain/health';
import { bedtimeMinutes, scoreNights, type SleepScore } from '@/domain/sleep-score';
import { MEALS, sumNutrients, type Meal, type Nutrients, type Targets } from '@/domain/nutrition';
import { addDays, goalEtaRange, smoothTrend, weightNote, weightStats } from '@/domain/weight';
import { toDayKey } from '@/lib/date';

import { loadTargets } from './targets';

export type TodayData = {
  /** Tag, für den geladen wurde – Abhaken gilt genau diesem Tag, auch kurz nach Mitternacht. */
  day: string;
  greeting: string;
  /** Wochenmuster für die Coach-Kachel – bewusst keine Tageszahlen, die zeigen die Ringe. */
  insight: Insight;
  activeWorkoutId: string | null;
  weight: ReturnType<typeof weightStats>;
  /** Geglätteter Trend der letzten 6 Wochen (für die Mini-Kurve). */
  weightSeries: number[];
  goalWeightKg: number | null;
  goalEtaDay: string | null;
  /** Spätestes Zieldatum (Tempo lässt zum Ziel hin meist nach). */
  goalEtaLateDay: string | null;
  /** Einordnung, wenn die heutige Messung deutlich vom Trend abweicht (fast immer Wasser). */
  weightNote: string | null;
  food: Nutrients;
  targets: Targets | null;
  trainedToday: boolean;
  workoutsThisWeek: number;
  /** Trainiert an Mo … So dieser Woche (Wochenleiste). */
  weekTrained: boolean[];
  trainingDays: number | null;
  comeback: Comeback | null;
  /** Nächste Einheit aus dem Plan (Rotation). */
  nextSession: PlanSessionInfo | null;
  /** Schlaf letzte Nacht in Minuten (null = nicht eingetragen). */
  sleepMinutes: number | null;
  sleepGoalMinutes: number;
  /** Schritte heute (null = keine Daten aus Apple Health). */
  steps: number | null;
  stepsGoal: number;
  /** Kalorien und Anzahl Einträge je Mahlzeit heute (Karte „Mahlzeiten“). */
  meals: Record<Meal, { kcal: number; count: number }>;
  /** Supplements mit Einnahme heute (Karte „Supplements“). */
  supplements: Supplement[];
  /** Letztes abgeschlossenes Training, mit Ø Puls, wenn eine Watch lief. */
  lastWorkout: (WorkoutSummary & { hrAvg: number | null }) | null;
  /** Eigener Schlafwert der letzten Nacht (null = kein Schlaf). */
  sleepScore: SleepScore | null;
  /** Schlaf je Nacht der letzten 7 Tage in Minuten, älteste zuerst (null = kein Wert) – für die kleinen Balken. */
  sleepWeek: (number | null)[];
  /** Einschlaf- und Aufwachzeit je Nacht der letzten 7 Tage (Minuten ab Mittag), älteste zuerst. */
  bedtimeWeek: (number | null)[];
  wakeWeek: (number | null)[];
  /** Ruhepuls und HRV als Schnitt der letzten 7 Tage (null = keine Daten). */
  restingHr7: number | null;
  hrv7: number | null;
  /** HRV je Tag der letzten 7 Tage, ältester zuerst (null = kein Wert) – für die kleinen Balken. */
  hrvDays: (number | null)[];
};

/** Alles, was „Heute“ braucht – in einem Rutsch, damit der Screen nicht stückweise aufploppt. */
export async function loadToday(db: Db, now = new Date()): Promise<TodayData> {
  const today = toDayKey(now);
  const [weights, entries, workouts, activeWorkoutId, t, sleepMinutes, foodHistory, steps, supplements, recent, health] = await Promise.all([
    listWeights(db),
    listEntries(db, today),
    workoutDays(db, 400),
    getActiveWorkoutId(db),
    loadTargets(db),
    getSleep(db, today),
    // 8 Wochen: daraus lernt die App dein übliches Essmuster und erkennt Tage mit vergessenen Mahlzeiten.
    nutritionByDay(db, addDays(today, -56), today),
    getSteps(db, today),
    listSupplements(db, today),
    listWorkouts(db, { limit: 1 }),
    // 3 Wochen: 7 Nächte für die Kachel, davor bis zu 13 Nächte für die übliche Einschlafzeit.
    healthDays(db, addDays(today, -20), today),
  ]);
  const plan = await getPlan(db);
  const last = recent[0] ?? null;
  const lastWatch = last ? (await watchDataFor(db, [last.id])).get(last.id) : undefined;
  const meals = Object.fromEntries(MEALS.map((m) => [m.value, { kcal: 0, count: 0 }])) as TodayData['meals'];
  for (const e of entries) {
    const m = meals[e.meal];
    if (!m) continue;
    m.kcal += e.kcal;
    m.count += 1;
  }
  const trainingDayKeys = workouts.map((startedAt) => toDayKey(new Date(startedAt)));
  const monday = weekStart(today);
  const daily = toDaily(weights);
  const weight = weightStats(daily);
  const trend = smoothTrend(daily);
  const from = addDays(today, -42);
  const weightSeries = trend.filter((_, i) => daily[i].day >= from);
  const goalWeightKg = t.profile.goalWeightKg;
  const eta = weight && goalWeightKg !== null ? goalEtaRange(weight.trendKg, goalWeightKg, weight.perWeekKg, today) : null;
  const food = sumNutrients(entries);
  const targets = t.result.ok ? t.result.targets : null;
  const trainedToday = trainingDayKeys.includes(today);
  const workoutsThisWeek = trainingDayKeys.filter((d) => d >= monday && d <= today).length;
  const weekTrained = Array.from({ length: 7 }, (_, i) => trainingDayKeys.includes(addDays(monday, i)));
  const nights = health.filter((h) => h.sleepMinutes !== null && h.sleepMinutes > 0);
  const scores = scoreNights(nights);
  const nightByDay = new Map(nights.map((n, i) => [n.day, { n, score: scores[i] }]));
  const week = Array.from({ length: 7 }, (_, i) => nightByDay.get(addDays(today, i - 6)));
  const sleepWeek = week.map((w) => w?.n.sleepMinutes ?? null);
  const bedtimeWeek = week.map((w) => (w?.n.sleepStart ? bedtimeMinutes(w.n.sleepStart) : null));
  const wakeWeek = week.map((w) => (w?.n.sleepEnd ? bedtimeMinutes(w.n.sleepEnd) : null));
  const last7 = health.filter((h) => h.day >= addDays(today, -6));
  const recovery = healthAverages(last7);
  const hrvByDay = new Map(last7.map((h) => [h.day, h.hrvMs]));
  const hrvDays = Array.from({ length: 7 }, (_, i) => hrvByDay.get(addDays(today, i - 6)) ?? null);

  // Wochenanalyse nur aus vollständig eingetragenen Tagen der letzten 7 Tage (ohne heute).
  const isComplete = completeDayFilter(foodHistory.map((d) => ({ day: d.day, kcal: d.kcal, meals: Object.keys(d.meals) as Meal[] })));
  const weekFrom = addDays(today, -7);
  const foodWeek = foodHistory.filter((d) => d.day >= weekFrom && isComplete(d));
  const insight = weeklyInsight({
    days: foodWeek,
    targets: targets ? { kcal: targets.kcal, proteinG: targets.proteinG } : null,
    weightPerWeekKg: weight?.perWeekKg ?? null,
    targetRateKg: t.profile.weeklyRateKg,
  });

  return {
    day: today,
    greeting: greeting(now.getHours(), t.profile.name),
    insight,
    activeWorkoutId,
    weight,
    weightSeries,
    goalWeightKg,
    goalEtaDay: eta && eta.weeks > 0 ? eta.early : null,
    goalEtaLateDay: eta && eta.weeks > 0 ? eta.late : null,
    weightNote: weightNote(daily, today),
    food,
    targets,
    trainedToday,
    workoutsThisWeek,
    weekTrained,
    trainingDays: t.profile.trainingDays,
    comeback: comebackProgress(trainingDayKeys, today),
    nextSession: plan?.next ?? null,
    sleepMinutes,
    sleepGoalMinutes: t.profile.sleepGoalMin ?? 480,
    steps,
    stepsGoal: t.profile.stepsGoal ?? 8000,
    meals,
    supplements,
    lastWorkout: last ? { ...last, hrAvg: lastWatch?.hrAvg ?? null } : null,
    sleepScore: nightByDay.get(today)?.score ?? null,
    sleepWeek,
    bedtimeWeek,
    wakeWeek,
    restingHr7: recovery.restingHr,
    hrv7: recovery.hrvMs,
    hrvDays,
  };
}
