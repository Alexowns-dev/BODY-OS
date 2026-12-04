import type { Db } from '@/db';
import { listEntries } from '@/db/food';
import { getSleep } from '@/db/health';
import { getPlan, type PlanSessionInfo } from '@/db/plan';
import { listWeights, toDaily } from '@/db/weights';
import { getActiveWorkoutId, listWorkouts, type WorkoutSummary } from '@/db/workouts';
import { dailyBrief, type Brief } from '@/domain/brief';
import { comebackProgress, weekStart, type Comeback } from '@/domain/comeback';
import { sumNutrients, type Nutrients, type Targets } from '@/domain/nutrition';
import { addDays, daysBetween, goalEta, smoothTrend, weightStats } from '@/domain/weight';
import { toDayKey } from '@/lib/date';

import { loadTargets } from './targets';

export type TodayData = {
  brief: Brief;
  activeWorkoutId: string | null;
  weight: ReturnType<typeof weightStats>;
  /** Geglätteter Trend der letzten 6 Wochen (für die Mini-Kurve). */
  weightSeries: number[];
  goalWeightKg: number | null;
  goalEtaDay: string | null;
  food: Nutrients;
  targets: Targets | null;
  lastWorkout: WorkoutSummary | null;
  trainedToday: boolean;
  workoutsThisWeek: number;
  trainingDays: number | null;
  comeback: Comeback | null;
  /** Nächste Einheit aus dem Plan (Rotation). */
  nextSession: PlanSessionInfo | null;
  /** Schlaf letzte Nacht in Minuten (null = nicht eingetragen). */
  sleepMinutes: number | null;
  sleepGoalMinutes: number;
};

/** Alles, was „Heute“ braucht – in einem Rutsch, damit der Screen nicht stückweise aufploppt. */
export async function loadToday(db: Db, now = new Date()): Promise<TodayData> {
  const today = toDayKey(now);
  const [weights, entries, workouts, activeWorkoutId, t, sleepMinutes] = await Promise.all([
    listWeights(db),
    listEntries(db, today),
    listWorkouts(db, { limit: 400 }),
    getActiveWorkoutId(db),
    loadTargets(db),
    getSleep(db, today),
  ]);
  const plan = await getPlan(db);
  const trainingDayKeys = workouts.map((w) => toDayKey(new Date(w.startedAt)));
  const monday = weekStart(today);
  const daily = toDaily(weights);
  const weight = weightStats(daily);
  const trend = smoothTrend(daily);
  const from = addDays(today, -42);
  const weightSeries = trend.filter((_, i) => daily[i].day >= from);
  const goalWeightKg = t.profile.goalWeightKg;
  const eta = weight && goalWeightKg !== null ? goalEta(weight.trendKg, goalWeightKg, weight.perWeekKg, today) : null;
  const food = sumNutrients(entries);
  const targets = t.result.ok ? t.result.targets : null;
  const trainedToday = trainingDayKeys.includes(today);
  const workoutsThisWeek = trainingDayKeys.filter((d) => d >= monday && d <= today).length;

  const brief = dailyBrief({
    hour: now.getHours(),
    weekday: (now.getDay() + 6) % 7,
    name: t.profile.name,
    weight: weight
      ? { trendKg: weight.trendKg, perWeekKg: weight.perWeekKg, daysSinceLast: daysBetween(weight.latest.day, today) }
      : null,
    goalWeightKg: t.profile.goalWeightKg,
    targetRateKg: t.profile.weeklyRateKg,
    food: { kcal: food.kcal, proteinG: food.proteinG, entries: entries.length },
    targets: targets ? { kcal: targets.kcal, proteinG: targets.proteinG } : null,
    trainedToday,
    workoutsThisWeek,
    trainingDays: t.profile.trainingDays,
    daysSinceWorkout: trainingDayKeys[0] ? daysBetween(trainingDayKeys[0], today) : null,
    nextSession: plan?.next.name ?? null,
  });

  return {
    brief,
    activeWorkoutId,
    weight,
    weightSeries,
    goalWeightKg,
    goalEtaDay: eta && eta.weeks > 0 ? eta.day : null,
    food,
    targets,
    lastWorkout: workouts[0] ?? null,
    trainedToday,
    workoutsThisWeek,
    trainingDays: t.profile.trainingDays,
    comeback: comebackProgress(trainingDayKeys, today),
    nextSession: plan?.next ?? null,
    sleepMinutes,
    sleepGoalMinutes: t.profile.sleepGoalMin ?? 480,
  };
}
