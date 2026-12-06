import { LOCAL_USER_ID } from './constants.ts';
import type { Db } from './types.ts';

/**
 * CSV für Excel/Numbers (deutsch): Semikolon als Trenner, Komma als Dezimalzeichen,
 * UTF-8 mit BOM, damit Umlaute korrekt erscheinen.
 */
type Cell = string | number | null | undefined;

const num = (n: number) => String(Math.round(n * 100) / 100).replace('.', ',');

function cell(v: Cell): string {
  if (v === null || v === undefined) return '';
  // Text, der mit = + - @ beginnt, würde Excel als Formel ausführen (z. B. ein Produktname aus
  // Open Food Facts) – ein vorangestelltes ' macht ihn zu reinem Text.
  const s = typeof v === 'number' ? num(v) : /^[=+\-@\t\r]/.test(v) ? `'${v}` : v;
  return /[";\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function toCsv(header: string[], rows: Cell[][]): string {
  return '﻿' + [header, ...rows].map((r) => r.map(cell).join(';')).join('\r\n') + '\r\n';
}

/** ISO-Zeit → „2026-12-04 07:30“ in lokaler Zeit. */
function local(iso: string): string {
  const d = new Date(iso);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

export async function weightsCsv(db: Db): Promise<string> {
  const rows = await db.getAllAsync<{ measured_at: string; weight_kg: number; body_fat_pct: number | null; note: string | null }>(
    `SELECT measured_at, weight_kg, body_fat_pct, note FROM body_weights
     WHERE user_id = ? AND deleted_at IS NULL ORDER BY measured_at`,
    [LOCAL_USER_ID],
  );
  return toCsv(
    ['Datum', 'Gewicht (kg)', 'Körperfett (%)', 'Notiz'],
    rows.map((r) => [local(r.measured_at), r.weight_kg, r.body_fat_pct, r.note]),
  );
}

const SET_TYPE: Record<string, string> = { work: 'Arbeitssatz', warmup: 'Aufwärmen', cooldown: 'Abkühlen' };

export async function trainingCsv(db: Db): Promise<string> {
  const rows = await db.getAllAsync<{
    started_at: string;
    title: string | null;
    exercise: string;
    set_index: number;
    set_type: string;
    weight_kg: number | null;
    reps: number | null;
    duration_s: number | null;
    distance_m: number | null;
    rir: number | null;
  }>(
    `SELECT w.started_at, w.title, e.name AS exercise, ws.set_index, ws.set_type, ws.weight_kg, ws.reps,
       ws.duration_s, ws.distance_m, ws.rir
     FROM workout_sets ws
     JOIN workouts w ON w.id = ws.workout_id
     JOIN exercises e ON e.id = ws.exercise_id
     WHERE w.user_id = ? AND w.deleted_at IS NULL AND w.ended_at IS NOT NULL
       AND ws.deleted_at IS NULL AND ws.completed = 1
     ORDER BY w.started_at, ws.exercise_position, ws.set_index`,
    [LOCAL_USER_ID],
  );
  return toCsv(
    ['Datum', 'Training', 'Übung', 'Satz', 'Typ', 'Gewicht (kg)', 'Wdh.', 'Dauer (s)', 'Distanz (m)', 'RIR'],
    rows.map((r) => [
      local(r.started_at),
      r.title,
      r.exercise,
      r.set_index + 1,
      SET_TYPE[r.set_type] ?? r.set_type,
      r.weight_kg,
      r.reps,
      r.duration_s,
      r.distance_m,
      r.rir,
    ]),
  );
}

const MEAL: Record<string, string> = { breakfast: 'Frühstück', lunch: 'Mittag', dinner: 'Abend', snack: 'Snack' };

export async function foodCsv(db: Db): Promise<string> {
  const rows = await db.getAllAsync<{
    day: string;
    meal: string;
    name: string;
    amount_g: number | null;
    kcal: number;
    protein_g: number;
    carbs_g: number;
    fat_g: number;
  }>(
    `SELECT day, meal, name, amount_g, kcal, protein_g, carbs_g, fat_g FROM food_entries
     WHERE user_id = ? AND deleted_at IS NULL ORDER BY day, eaten_at`,
    [LOCAL_USER_ID],
  );
  return toCsv(
    ['Tag', 'Mahlzeit', 'Lebensmittel', 'Menge (g)', 'kcal', 'Protein (g)', 'Kohlenhydrate (g)', 'Fett (g)'],
    rows.map((r) => [r.day, MEAL[r.meal] ?? r.meal, r.name, r.amount_g, r.kcal, r.protein_g, r.carbs_g, r.fat_g]),
  );
}

export async function healthCsv(db: Db): Promise<string> {
  const rows = await db.getAllAsync<{
    day: string;
    sleep_minutes: number | null;
    sleep_deep_min: number | null;
    sleep_rem_min: number | null;
    sleep_core_min: number | null;
    sleep_awake_min: number | null;
    sleep_start: string | null;
    sleep_end: string | null;
    sleep_manual: number;
    steps: number | null;
    active_kcal: number | null;
    resting_hr: number | null;
    hrv_ms: number | null;
  }>(
    `SELECT day, sleep_minutes, sleep_deep_min, sleep_rem_min, sleep_core_min, sleep_awake_min, sleep_start, sleep_end,
            sleep_manual, steps, active_kcal, resting_hr, hrv_ms
     FROM health_daily WHERE user_id = ? AND deleted_at IS NULL ORDER BY day`,
    [LOCAL_USER_ID],
  );
  const h = (min: number | null) => (min === null ? null : min / 60);
  return toCsv(
    [
      'Datum',
      'Schlaf (h)',
      'Tiefschlaf (h)',
      'REM (h)',
      'Kernschlaf (h)',
      'Wach (h)',
      'Eingeschlafen',
      'Aufgewacht',
      'Schlaf-Quelle',
      'Schritte',
      'Aktive kcal',
      'Ruhepuls',
      'HRV (ms)',
    ],
    rows.map((r) => [
      r.day,
      h(r.sleep_minutes),
      h(r.sleep_deep_min),
      h(r.sleep_rem_min),
      h(r.sleep_core_min),
      h(r.sleep_awake_min),
      r.sleep_start ? local(r.sleep_start) : null,
      r.sleep_end ? local(r.sleep_end) : null,
      r.sleep_minutes === null ? null : r.sleep_manual ? 'selbst' : 'Apple Health',
      r.steps,
      r.active_kcal,
      r.resting_hr,
      r.hrv_ms,
    ]),
  );
}

/** Watch-Trainings je Einheit: Puls und aktive Kalorien aus Apple Health. */
export async function watchCsv(db: Db): Promise<string> {
  const rows = await db.getAllAsync<{
    started_at: string;
    title: string | null;
    activity: string | null;
    start_at: string;
    end_at: string;
    duration_s: number;
    hr_avg: number | null;
    hr_max: number | null;
    active_kcal: number | null;
  }>(
    `SELECT w.started_at, w.title, h.activity, h.start_at, h.end_at, h.duration_s, h.hr_avg, h.hr_max, h.active_kcal
     FROM workout_health h JOIN workouts w ON w.id = h.workout_id
     WHERE h.user_id = ? AND h.deleted_at IS NULL AND w.deleted_at IS NULL
     ORDER BY w.started_at`,
    [LOCAL_USER_ID],
  );
  const round = (v: number | null) => (v === null ? null : Math.round(v));
  return toCsv(
    ['Datum', 'Training', 'Watch-Training', 'Watch Start', 'Watch Ende', 'Dauer (min)', 'Ø Puls', 'Max Puls', 'Aktive kcal'],
    rows.map((r) => [
      local(r.started_at),
      r.title,
      r.activity,
      local(r.start_at),
      local(r.end_at),
      Math.round(r.duration_s / 60),
      round(r.hr_avg),
      round(r.hr_max),
      round(r.active_kcal),
    ]),
  );
}

export async function watchCount(db: Db): Promise<number> {
  const r = await db.getFirstAsync<{ n: number }>(
    `SELECT COUNT(*) AS n FROM workout_health h JOIN workouts w ON w.id = h.workout_id
     WHERE h.user_id = ? AND h.deleted_at IS NULL AND w.deleted_at IS NULL`,
    [LOCAL_USER_ID],
  );
  return r?.n ?? 0;
}
