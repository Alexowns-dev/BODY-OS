import type { Db } from '@/db';
import { getProfile, type Profile } from '@/db/profile';
import { listWeights, toDaily } from '@/db/weights';
import { computeTargets, type TargetResult } from '@/domain/nutrition';
import { weightStats } from '@/domain/weight';

export type TargetsWithContext = { profile: Profile; weightKg: number | null; result: TargetResult };

/** Tagesziele aus Profil + aktuellem Gewichtstrend (passt sich an, wenn du abnimmst). */
export async function loadTargets(db: Db): Promise<TargetsWithContext> {
  const [profile, weights] = await Promise.all([getProfile(db), listWeights(db)]);
  const weightKg = weightStats(toDaily(weights))?.trendKg ?? null;
  const result = computeTargets({
    sex: profile.sex,
    birthYear: profile.birthYear,
    heightCm: profile.heightCm,
    weightKg,
    goalWeightKg: profile.goalWeightKg,
    activity: profile.activity,
    weeklyRateKg: profile.weeklyRateKg,
    kcalOverride: profile.kcalTarget,
    proteinOverride: profile.proteinTargetG,
    carbsOverride: profile.carbsTargetG,
    fatOverride: profile.fatTargetG,
    fiberOverride: profile.fiberTargetG,
    year: new Date().getFullYear(),
  });
  return { profile, weightKg, result };
}
