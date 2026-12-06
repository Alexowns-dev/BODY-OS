import type { ActivityLevel, Sex } from '../domain/nutrition.ts';
import { nowIso } from '../lib/id.ts';
import { LOCAL_USER_ID } from './constants.ts';
import type { Db, SqlParam } from './types.ts';

/** Ein Profil pro Nutzer; bis zum Login (Schritt 4) gibt es nur den lokalen. */
const PROFILE_ID = `profile-${LOCAL_USER_ID}`;

export type Profile = {
  /** Wie der Coach dich anspricht. */
  name: string | null;
  sex: Sex | null;
  birthYear: number | null;
  heightCm: number | null;
  goalWeightKg: number | null;
  activity: ActivityLevel | null;
  trainingDays: number | null;
  /** Gewünschtes Tempo in kg/Woche (negativ = abnehmen). */
  weeklyRateKg: number | null;
  /** Manuelle Vorgaben; null = automatisch berechnen. */
  kcalTarget: number | null;
  proteinTargetG: number | null;
  carbsTargetG: number | null;
  fatTargetG: number | null;
  fiberTargetG: number | null;
  /** Schlafziel in Minuten (Ring „Schlaf“). */
  sleepGoalMin: number | null;
  /** Schrittziel pro Tag (Ring „Schritte“). */
  stepsGoal: number | null;
  /** Standard-Pause für Übungen ohne eigene Pausenzeit. */
  restSeconds: number | null;
  /** Gemessener Verbrauch statt Formel (null = Formel) und wann übernommen (JJJJ-MM-TT). */
  measuredTdee: number | null;
  measuredTdeeAt: string | null;
};

const COLUMNS: Record<keyof Profile, string> = {
  name: 'display_name',
  sex: 'sex',
  birthYear: 'birth_year',
  heightCm: 'height_cm',
  goalWeightKg: 'goal_weight_kg',
  activity: 'activity_level',
  trainingDays: 'training_days',
  weeklyRateKg: 'weekly_rate_kg',
  kcalTarget: 'kcal_target',
  proteinTargetG: 'protein_target_g',
  carbsTargetG: 'carbs_target_g',
  fatTargetG: 'fat_target_g',
  fiberTargetG: 'fiber_target_g',
  sleepGoalMin: 'sleep_goal_min',
  stepsGoal: 'steps_goal',
  restSeconds: 'rest_seconds',
  measuredTdee: 'tdee_measured',
  measuredTdeeAt: 'tdee_measured_at',
};

const KEYS = Object.keys(COLUMNS) as (keyof Profile)[];

export const EMPTY_PROFILE: Profile = Object.fromEntries(KEYS.map((k) => [k, null])) as Profile;

export async function getProfile(db: Db): Promise<Profile> {
  const row = await db.getFirstAsync<Record<string, unknown>>(
    `SELECT ${KEYS.map((k) => COLUMNS[k]).join(', ')} FROM profile WHERE id = ? AND deleted_at IS NULL`,
    [PROFILE_ID],
  );
  if (!row) return { ...EMPTY_PROFILE };
  return Object.fromEntries(KEYS.map((k) => [k, row[COLUMNS[k]] ?? null])) as Profile;
}

type Rule = { min: number; max: number; label: string };
const RULES: Partial<Record<keyof Profile, Rule>> = {
  birthYear: { min: 1920, max: 2015, label: 'Geburtsjahr' },
  heightCm: { min: 100, max: 250, label: 'Größe (cm)' },
  goalWeightKg: { min: 30, max: 300, label: 'Zielgewicht (kg)' },
  trainingDays: { min: 1, max: 7, label: 'Trainingstage' },
  weeklyRateKg: { min: -1.5, max: 1, label: 'Tempo (kg/Woche)' },
  kcalTarget: { min: 800, max: 6000, label: 'Kalorienziel' },
  proteinTargetG: { min: 20, max: 400, label: 'Proteinziel (g)' },
  carbsTargetG: { min: 0, max: 1000, label: 'Kohlenhydrate (g)' },
  fatTargetG: { min: 10, max: 400, label: 'Fett (g)' },
  fiberTargetG: { min: 5, max: 100, label: 'Ballaststoffe (g)' },
  sleepGoalMin: { min: 240, max: 720, label: 'Schlafziel' },
  stepsGoal: { min: 1000, max: 40000, label: 'Schrittziel' },
  restSeconds: { min: 15, max: 600, label: 'Pause (Sekunden)' },
  measuredTdee: { min: 1200, max: 6000, label: 'Gemessener Verbrauch' },
};

/** Ändert nur die übergebenen Felder; null löscht einen Wert. */
export async function updateProfile(db: Db, patch: Partial<Profile>): Promise<void> {
  if (typeof patch.name === 'string') {
    const name = patch.name.trim();
    if (name.length > 30) throw new Error('Name: bitte höchstens 30 Zeichen.');
    patch = { ...patch, name: name || null };
  }
  const keys = KEYS.filter((k) => k in patch);
  for (const k of keys) {
    const v = patch[k];
    const rule = RULES[k];
    if (rule && typeof v === 'number' && (v < rule.min || v > rule.max || !Number.isFinite(v))) {
      throw new Error(`${rule.label}: bitte einen Wert zwischen ${rule.min} und ${rule.max} eingeben.`);
    }
  }
  await db.runAsync('INSERT OR IGNORE INTO profile (id, user_id) VALUES (?, ?)', [PROFILE_ID, LOCAL_USER_ID]);
  if (keys.length === 0) return;
  await db.runAsync(
    `UPDATE profile SET ${keys.map((k) => `${COLUMNS[k]} = ?`).join(', ')}, updated_at = ?, dirty = 1 WHERE id = ?`,
    [...keys.map((k) => (patch[k] ?? null) as SqlParam), nowIso(), PROFILE_ID],
  );
}
