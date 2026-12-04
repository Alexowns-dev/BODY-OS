import { nowIso } from '../lib/id.ts';
import { LOCAL_USER_ID } from './constants.ts';
import type { Db } from './types.ts';

/** Ein Profil pro Nutzer; bis zum Login (Schritt 4) gibt es nur den lokalen. */
const PROFILE_ID = `profile-${LOCAL_USER_ID}`;

export type Profile = {
  goalWeightKg: number | null;
  heightCm: number | null;
};

export async function getProfile(db: Db): Promise<Profile> {
  const row = await db.getFirstAsync<{ goal_weight_kg: number | null; height_cm: number | null }>(
    'SELECT goal_weight_kg, height_cm FROM profile WHERE id = ? AND deleted_at IS NULL',
    [PROFILE_ID],
  );
  return { goalWeightKg: row?.goal_weight_kg ?? null, heightCm: row?.height_cm ?? null };
}

export async function updateProfile(db: Db, patch: Partial<Profile>): Promise<void> {
  if (patch.goalWeightKg != null && (patch.goalWeightKg < 30 || patch.goalWeightKg > 300)) {
    throw new Error('Bitte ein Zielgewicht zwischen 30 und 300 kg eingeben.');
  }
  if (patch.heightCm != null && (patch.heightCm < 100 || patch.heightCm > 250)) {
    throw new Error('Bitte eine Größe zwischen 100 und 250 cm eingeben.');
  }
  await db.runAsync('INSERT OR IGNORE INTO profile (id, user_id) VALUES (?, ?)', [PROFILE_ID, LOCAL_USER_ID]);
  const sets: string[] = [];
  const params: (number | string | null)[] = [];
  if ('goalWeightKg' in patch) {
    sets.push('goal_weight_kg = ?');
    params.push(patch.goalWeightKg ?? null);
  }
  if ('heightCm' in patch) {
    sets.push('height_cm = ?');
    params.push(patch.heightCm ?? null);
  }
  if (sets.length === 0) return;
  await db.runAsync(`UPDATE profile SET ${sets.join(', ')}, updated_at = ?, dirty = 1 WHERE id = ?`, [
    ...params,
    nowIso(),
    PROFILE_ID,
  ]);
}
