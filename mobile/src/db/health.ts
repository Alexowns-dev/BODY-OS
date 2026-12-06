import type { HealthDayValues } from '../domain/health.ts';
import { newId, nowIso } from '../lib/id.ts';
import { LOCAL_USER_ID } from './constants.ts';
import type { Db } from './types.ts';

/**
 * Tageswerte: Schlaf, Schritte, Puls, HRV. Selbst eingetragen oder aus Apple Health (source = 'healthkit').
 * Schlaf zählt zu dem Tag, an dem du aufwachst. Selbst eingetragener Schlaf (sleep_manual = 1) hat Vorrang –
 * der Abgleich mit Apple Health überschreibt ihn nicht.
 */
export async function getSleep(db: Db, day: string): Promise<number | null> {
  const row = await db.getFirstAsync<{ sleep_minutes: number | null }>(
    'SELECT sleep_minutes FROM health_daily WHERE user_id = ? AND day = ? AND deleted_at IS NULL',
    [LOCAL_USER_ID, day],
  );
  return row?.sleep_minutes ?? null;
}

export type SleepDetail = {
  minutes: number | null;
  deepMin: number | null;
  remMin: number | null;
  coreMin: number | null;
  awakeMin: number | null;
  start: string | null;
  end: string | null;
  manual: boolean;
};

export async function getSleepDetail(db: Db, day: string): Promise<SleepDetail | null> {
  const r = await db.getFirstAsync<{
    sleep_minutes: number | null;
    sleep_deep_min: number | null;
    sleep_rem_min: number | null;
    sleep_core_min: number | null;
    sleep_awake_min: number | null;
    sleep_start: string | null;
    sleep_end: string | null;
    sleep_manual: number;
  }>(
    `SELECT sleep_minutes, sleep_deep_min, sleep_rem_min, sleep_core_min, sleep_awake_min, sleep_start, sleep_end, sleep_manual
     FROM health_daily WHERE user_id = ? AND day = ? AND deleted_at IS NULL`,
    [LOCAL_USER_ID, day],
  );
  if (!r || r.sleep_minutes === null) return null;
  return {
    minutes: r.sleep_minutes,
    deepMin: r.sleep_deep_min,
    remMin: r.sleep_rem_min,
    coreMin: r.sleep_core_min,
    awakeMin: r.sleep_awake_min,
    start: r.sleep_start,
    end: r.sleep_end,
    manual: r.sleep_manual === 1,
  };
}

/**
 * Schlaf selbst eintragen. Ein eigener Wert ersetzt den aus Apple Health (Phasen fallen dann weg);
 * Löschen gibt den Tag wieder für Apple Health frei.
 */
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
    await db.runAsync(
      `UPDATE health_daily SET sleep_minutes = ?, sleep_manual = ?, sleep_deep_min = NULL, sleep_rem_min = NULL,
         sleep_core_min = NULL, sleep_awake_min = NULL, sleep_start = NULL, sleep_end = NULL,
         deleted_at = NULL, updated_at = ?, dirty = 1 WHERE id = ?`,
      [minutes === null ? null : Math.round(minutes), minutes === null ? 0 : 1, now, existing.id],
    );
    return;
  }
  if (minutes === null) return;
  await db.runAsync('INSERT INTO health_daily (id, user_id, day, sleep_minutes, sleep_manual) VALUES (?, ?, ?, ?, 1)', [
    newId(),
    LOCAL_USER_ID,
    day,
    Math.round(minutes),
  ]);
}

/** Ein Tag aus Apple Health. undefined = nichts geliefert (bestehender Wert bleibt). */
export type HealthImport = {
  day: string;
  steps?: number | null;
  activeKcal?: number | null;
  restingHr?: number | null;
  hrvMs?: number | null;
  sleep?: {
    minutes: number;
    deepMin: number | null;
    remMin: number | null;
    coreMin: number | null;
    awakeMin: number | null;
    start: string;
    end: string;
  } | null;
};

const clean = {
  steps: (v: number | null | undefined) => (v == null || !Number.isFinite(v) || v < 0 ? null : Math.round(v)),
  kcal: (v: number | null | undefined) => (v == null || !Number.isFinite(v) || v < 0 ? null : Math.round(v)),
  hr: (v: number | null | undefined) => (v == null || !Number.isFinite(v) || v <= 0 ? null : Math.round(v)),
  hrv: (v: number | null | undefined) => (v == null || !Number.isFinite(v) || v <= 0 ? null : Math.round(v * 10) / 10),
};

/** Schreibt Werte aus Apple Health. Gibt die Zahl geänderter Tage zurück. */
export async function importHealthDays(db: Db, days: HealthImport[]): Promise<number> {
  let changed = 0;
  const now = nowIso();
  await db.withTransactionAsync(async () => {
    for (const d of days) {
      const row = await db.getFirstAsync<{ id: string; sleep_manual: number }>(
        'SELECT id, sleep_manual FROM health_daily WHERE user_id = ? AND day = ?',
        [LOCAL_USER_ID, d.day],
      );
      const sets: string[] = [];
      const params: (string | number | null)[] = [];
      const put = (col: string, v: string | number | null) => {
        sets.push(`${col} = ?`);
        params.push(v);
      };
      if (d.steps !== undefined) put('steps', clean.steps(d.steps));
      if (d.activeKcal !== undefined) put('active_kcal', clean.kcal(d.activeKcal));
      if (d.restingHr !== undefined) put('resting_hr', clean.hr(d.restingHr));
      if (d.hrvMs !== undefined) put('hrv_ms', clean.hrv(d.hrvMs));
      const sleepAllowed = !row || row.sleep_manual === 0;
      if (d.sleep && sleepAllowed && d.sleep.minutes > 0 && d.sleep.minutes <= 16 * 60) {
        put('sleep_minutes', Math.round(d.sleep.minutes));
        put('sleep_deep_min', d.sleep.deepMin);
        put('sleep_rem_min', d.sleep.remMin);
        put('sleep_core_min', d.sleep.coreMin);
        put('sleep_awake_min', d.sleep.awakeMin);
        put('sleep_start', d.sleep.start);
        put('sleep_end', d.sleep.end);
      }
      if (!sets.length) continue;
      if (!row) {
        const cols = sets.map((s) => s.split(' = ')[0]);
        const hasValue = params.some((p) => p !== null);
        if (!hasValue) continue;
        await db.runAsync(
          `INSERT INTO health_daily (id, user_id, day, source, ${cols.join(', ')}) VALUES (?, ?, ?, 'healthkit', ${cols.map(() => '?').join(', ')})`,
          [newId(), LOCAL_USER_ID, d.day, ...params],
        );
      } else {
        await db.runAsync(`UPDATE health_daily SET ${sets.join(', ')}, deleted_at = NULL, updated_at = ?, dirty = 1 WHERE id = ?`, [
          ...params,
          now,
          row.id,
        ]);
      }
      changed++;
    }
  });
  return changed;
}

/** Alle Tageswerte im Zeitraum (inklusive), aufsteigend. */
export async function healthDays(db: Db, fromDay: string, toDay: string): Promise<HealthDayValues[]> {
  const rows = await db.getAllAsync<{
    day: string;
    steps: number | null;
    active_kcal: number | null;
    resting_hr: number | null;
    hrv_ms: number | null;
    sleep_minutes: number | null;
    sleep_deep_min: number | null;
    sleep_rem_min: number | null;
    sleep_core_min: number | null;
    sleep_awake_min: number | null;
    sleep_start: string | null;
    sleep_end: string | null;
  }>(
    `SELECT day, steps, active_kcal, resting_hr, hrv_ms, sleep_minutes, sleep_deep_min, sleep_rem_min, sleep_core_min,
            sleep_awake_min, sleep_start, sleep_end
     FROM health_daily WHERE user_id = ? AND deleted_at IS NULL AND day BETWEEN ? AND ? ORDER BY day`,
    [LOCAL_USER_ID, fromDay, toDay],
  );
  return rows.map((r) => ({
    day: r.day,
    steps: r.steps,
    activeKcal: r.active_kcal,
    restingHr: r.resting_hr,
    hrvMs: r.hrv_ms,
    sleepMinutes: r.sleep_minutes,
    deepMin: r.sleep_deep_min,
    remMin: r.sleep_rem_min,
    coreMin: r.sleep_core_min,
    awakeMin: r.sleep_awake_min,
    sleepStart: r.sleep_start,
    sleepEnd: r.sleep_end,
  }));
}

/** Schritte eines Tages (null = keine Daten). */
export async function getSteps(db: Db, day: string): Promise<number | null> {
  const row = await db.getFirstAsync<{ steps: number | null }>(
    'SELECT steps FROM health_daily WHERE user_id = ? AND day = ? AND deleted_at IS NULL',
    [LOCAL_USER_ID, day],
  );
  return row?.steps ?? null;
}
