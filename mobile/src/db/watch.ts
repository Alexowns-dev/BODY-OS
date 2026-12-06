import { parseHeartSeries, type HeartSeries, type SessionSpan, type WatchSummary } from '../domain/watch.ts';
import { newId, nowIso } from '../lib/id.ts';
import { LOCAL_USER_ID } from './constants.ts';
import type { Db } from './types.ts';

/**
 * Apple-Watch-Werte je Einheit. Werden beim Apple-Health-Abgleich berechnet und hier abgelegt;
 * gelöschte Einheiten blenden ihre Werte über den Join aus.
 */

export type WatchData = {
  workoutId: string;
  activity: string | null;
  startAt: string;
  endAt: string;
  durationS: number;
  hrAvg: number | null;
  hrMax: number | null;
  hrMin: number | null;
  kcal: number | null;
  series: HeartSeries | null;
};

type Row = {
  workout_id: string;
  activity: string | null;
  start_at: string;
  end_at: string;
  duration_s: number;
  hr_avg: number | null;
  hr_max: number | null;
  hr_min: number | null;
  active_kcal: number | null;
  hr_series: string | null;
};

const COLUMNS = 'h.workout_id, h.activity, h.start_at, h.end_at, h.duration_s, h.hr_avg, h.hr_max, h.hr_min, h.active_kcal, h.hr_series';

const toData = (r: Row, withSeries: boolean): WatchData => ({
  workoutId: r.workout_id,
  activity: r.activity,
  startAt: r.start_at,
  endAt: r.end_at,
  durationS: r.duration_s,
  hrAvg: r.hr_avg,
  hrMax: r.hr_max,
  hrMin: r.hr_min,
  kcal: r.active_kcal,
  series: withSeries ? parseHeartSeries(r.hr_series) : null,
});

/** Abgeschlossene Einheiten, die den Zeitraum berühren – für die Zuordnung. */
export async function sessionSpans(db: Db, fromIso: string, toIso: string): Promise<SessionSpan[]> {
  const rows = await db.getAllAsync<{ id: string; started_at: string; ended_at: string }>(
    `SELECT id, started_at, ended_at FROM workouts
     WHERE user_id = ? AND deleted_at IS NULL AND ended_at IS NOT NULL AND ended_at >= ? AND started_at <= ?
     ORDER BY started_at`,
    [LOCAL_USER_ID, fromIso, toIso],
  );
  return rows
    .map((r) => ({ id: r.id, start: Date.parse(r.started_at), end: Date.parse(r.ended_at) }))
    .filter((s) => Number.isFinite(s.start) && Number.isFinite(s.end));
}

/** Gespeicherte Schlüssel je Einheit (um unveränderte Zuordnungen nicht neu zu berechnen). */
export async function watchMatchKeys(db: Db, workoutIds: readonly string[]): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  if (!workoutIds.length) return out;
  for (let i = 0; i < workoutIds.length; i += 400) {
    const chunk = workoutIds.slice(i, i + 400);
    const rows = await db.getAllAsync<{ workout_id: string; match_key: string }>(
      `SELECT workout_id, match_key FROM workout_health
       WHERE user_id = ? AND deleted_at IS NULL AND workout_id IN (${chunk.map(() => '?').join(', ')})`,
      [LOCAL_USER_ID, ...chunk],
    );
    for (const r of rows) out.set(r.workout_id, r.match_key);
  }
  return out;
}

export async function saveWatchData(
  db: Db,
  workoutId: string,
  matchKey: string,
  activity: string,
  s: WatchSummary,
  series: HeartSeries | null,
): Promise<void> {
  const now = nowIso();
  const values = [
    matchKey,
    activity,
    new Date(s.start).toISOString(),
    new Date(s.end).toISOString(),
    s.durationS,
    s.hrAvg,
    s.hrMax,
    s.hrMin,
    s.kcal,
    series ? JSON.stringify(series) : null,
  ];
  const existing = await db.getFirstAsync<{ id: string }>('SELECT id FROM workout_health WHERE workout_id = ?', [workoutId]);
  if (existing) {
    await db.runAsync(
      `UPDATE workout_health SET match_key = ?, activity = ?, start_at = ?, end_at = ?, duration_s = ?, hr_avg = ?, hr_max = ?,
         hr_min = ?, active_kcal = ?, hr_series = ?, deleted_at = NULL, updated_at = ?, dirty = 1 WHERE id = ?`,
      [...values, now, existing.id],
    );
    return;
  }
  await db.runAsync(
    `INSERT INTO workout_health (id, user_id, source, workout_id, match_key, activity, start_at, end_at, duration_s, hr_avg, hr_max,
       hr_min, active_kcal, hr_series) VALUES (?, ?, 'healthkit', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [newId(), LOCAL_USER_ID, workoutId, ...values],
  );
}

/** Kein passendes Watch-Training (mehr) – z. B. in Health gelöscht oder Einheit verschoben. */
export async function clearWatchData(db: Db, workoutId: string): Promise<boolean> {
  const now = nowIso();
  const r = await db.runAsync(
    'UPDATE workout_health SET deleted_at = ?, updated_at = ?, dirty = 1 WHERE workout_id = ? AND deleted_at IS NULL',
    [now, now, workoutId],
  );
  return r.changes > 0;
}

export async function getWatchData(db: Db, workoutId: string): Promise<WatchData | null> {
  const r = await db.getFirstAsync<Row>(
    `SELECT ${COLUMNS} FROM workout_health h JOIN workouts w ON w.id = h.workout_id
     WHERE h.workout_id = ? AND h.deleted_at IS NULL AND w.deleted_at IS NULL`,
    [workoutId],
  );
  return r ? toData(r, true) : null;
}

/** Watch-Werte (ohne Kurve) für mehrere Einheiten – für Listen und den Coach. */
export async function watchDataFor(db: Db, workoutIds: readonly string[]): Promise<Map<string, WatchData>> {
  const out = new Map<string, WatchData>();
  for (let i = 0; i < workoutIds.length; i += 400) {
    const chunk = workoutIds.slice(i, i + 400);
    const rows = await db.getAllAsync<Row>(
      `SELECT ${COLUMNS} FROM workout_health h JOIN workouts w ON w.id = h.workout_id
       WHERE h.user_id = ? AND h.deleted_at IS NULL AND w.deleted_at IS NULL
         AND h.workout_id IN (${chunk.map(() => '?').join(', ')})`,
      [LOCAL_USER_ID, ...chunk],
    );
    for (const r of rows) out.set(r.workout_id, toData(r, false));
  }
  return out;
}
