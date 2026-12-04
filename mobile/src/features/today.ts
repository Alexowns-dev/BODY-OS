import type { Db } from '@/db';
import { listEntries } from '@/db/food';
import { listWorkouts } from '@/db/workouts';
import { comebackProgress, weekStart, type Comeback } from '@/domain/comeback';
import { sumNutrients, type Nutrients, type Targets } from '@/domain/nutrition';
import { weightStats } from '@/domain/weight';
import { toDayKey } from '@/lib/date';
import { listWeights, toDaily } from '@/db/weights';

import { loadTargets } from './targets';

export type TodayData = {
  weight: ReturnType<typeof weightStats>;
  weighedToday: number | null;
  food: Nutrients;
  foodEntries: number;
  targets: Targets | null;
  trainedToday: boolean;
  workoutsThisWeek: number;
  trainingDays: number | null;
  comeback: Comeback | null;
};

/** Alles, was „Heute“ braucht – in einem Rutsch, damit der Screen nicht stückweise aufploppt. */
export async function loadToday(db: Db): Promise<TodayData> {
  const today = toDayKey(new Date());
  const [weights, entries, workouts, targets] = await Promise.all([
    listWeights(db),
    listEntries(db, today),
    listWorkouts(db, { limit: 400 }),
    loadTargets(db),
  ]);
  const trainingDayKeys = workouts.map((w) => toDayKey(new Date(w.startedAt)));
  const monday = weekStart(today);
  return {
    weight: weightStats(toDaily(weights)),
    weighedToday: weights.filter((w) => w.day === today).at(-1)?.kg ?? null,
    food: sumNutrients(entries),
    foodEntries: entries.length,
    targets: targets.result.ok ? targets.result.targets : null,
    trainedToday: trainingDayKeys.includes(today),
    workoutsThisWeek: trainingDayKeys.filter((d) => d >= monday && d <= today).length,
    trainingDays: targets.profile.trainingDays,
    comeback: comebackProgress(trainingDayKeys, today),
  };
}
