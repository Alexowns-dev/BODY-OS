import { newId, nowIso } from '../lib/id.ts';
import { LOCAL_USER_ID } from './constants.ts';
import type { Db } from './types.ts';

/**
 * Tageswerte wie Schlaf. Heute selbst eingetragen, später auch aus Apple Health
 * (gleiche Tabelle, source = 'healthkit'). Schlaf zählt zu dem Tag, an dem du aufwachst.
 */
export async function getSleep(db: Db, day: string): Promise<number | null> {
  const row = await db.getFirstAsync<{ sleep_minutes: number | null }>(
    'SELECT sleep_minutes FROM health_daily WHERE user_id = ? AND day = ? AND deleted_at IS NULL',
    [LOCAL_USER_ID, day],
  );
  return row?.sleep_minutes ?? null;
}

export async function setSleep(db: Db, day: string, minutes: number | null): Promise<void> {
  if (minutes !== null && (!Number.isFinite(minutes) || minutes < 0 || minutes > 16 * 60)) {
    throw new Error('Bitte eine Schlafdauer zwischen 0 und 16 Stunden eingeben.');
  }
  const now = nowIso();
  const existing = await db.getFirstAsync<{ id: string }>('SELECT id FROM health_daily WHERE user_id = ? AND day = ?', [
    LOCAL_USER_ID,
    day,
  ]);
  if (existing) {
    await db.runAsync('UPDATE health_daily SET sleep_minutes = ?, deleted_at = NULL, updated_at = ?, dirty = 1 WHERE id = ?', [
      minutes === null ? null : Math.round(minutes),
      now,
      existing.id,
    ]);
    return;
  }
  if (minutes === null) return;
  await db.runAsync('INSERT INTO health_daily (id, user_id, day, sleep_minutes) VALUES (?, ?, ?, ?)', [
    newId(),
    LOCAL_USER_ID,
    day,
    Math.round(minutes),
  ]);
}
