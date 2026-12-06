import type { Db } from '@/db';
import { listEntries, nutritionByDay } from '@/db/food';
import { getSleep, getSteps } from '@/db/health';
import { getPlan, type PlanSessionInfo } from '@/db/plan';
import { listWeights, toDaily } from '@/db/weights';
import { getActiveWorkoutId, workoutDays } from '@/db/workouts';
import { greeting } from '@/domain/brief';
import { weeklyInsight, type Insight } from '@/domain/insight';
import { comebackProgress, weekStart, type Comeback } from '@/domain/comeback';
import { sumNutrients, type Nutrients, type Targets } from '@/domain/nutrition';
import { addDays, goalEtaRange, smoothTrend, weightNote, weightStats } from '@/domain/weight';
import { toDayKey } from '@/lib/date';

import { loadTargets } from './targets';

export type TodayData = {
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
};

/** Alles, was „Heute“ braucht – in einem Rutsch, damit der Screen nicht stückweise aufploppt. */
export async function loadToday(db: Db, now = new Date()): Promise<TodayData> {
  const today = toDayKey(now);
  const [weights, entries, workouts, activeWorkoutId, t, sleepMinutes, week, steps] = await Promise.all([
    listWeights(db),
    listEntries(db, today),
    workoutDays(db, 400),
    getActiveWorkoutId(db),
    loadTargets(db),
    getSleep(db, today),
    nutritionByDay(db, addDays(today, -7), today),
    getSteps(db, today),
  ]);
  const plan = await getPlan(db);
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

  const insight = weeklyInsight({
    days: week,
    targets: targets ? { kcal: targets.kcal, proteinG: targets.proteinG } : null,
    weightPerWeekKg: weight?.perWeekKg ?? null,
    targetRateKg: t.profile.weeklyRateKg,
  });

  return {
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
    trainingDays: t.profile.trainingDays,
    comeback: comebackProgress(trainingDayKeys, today),
    nextSession: plan?.next ?? null,
    sleepMinutes,
    sleepGoalMinutes: t.profile.sleepGoalMin ?? 480,
    steps,
    stepsGoal: t.profile.stepsGoal ?? 8000,
  };
}
