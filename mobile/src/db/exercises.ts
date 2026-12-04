import type { Area, Equipment, Tracking } from '../domain/exercise-catalog.ts';
import { newId } from '../lib/id.ts';
import { LOCAL_USER_ID } from './constants.ts';
import type { Db } from './types.ts';

export type Exercise = {
  id: string;
  name: string;
  area: Area;
  primaryMuscles: string[];
  secondaryMuscles: string[];
  equipment: Equipment | null;
  tracking: Tracking;
  stepKg: number;
  restSeconds: number | null;
  custom: boolean;
  lastUsedAt: string | null;
};

type Row = {
  id: string;
  name: string;
  area: Area;
  primary_muscles: string;
  secondary_muscles: string;
  equipment: Equipment | null;
  tracking: Tracking;
  weight_step_kg: number;
  rest_seconds: number | null;
  source: string;
  last_used_at: string | null;
};

const SELECT = `
  SELECT e.id, e.name, e.area, e.primary_muscles, e.secondary_muscles, e.equipment, e.tracking,
         e.weight_step_kg, e.rest_seconds, e.source,
         (SELECT MAX(ws.performed_at) FROM workout_sets ws
           WHERE ws.exercise_id = e.id AND ws.completed = 1 AND ws.deleted_at IS NULL) AS last_used_at
  FROM exercises e
  WHERE e.deleted_at IS NULL AND e.user_id = ?`;

const toExercise = (r: Row): Exercise => ({
  id: r.id,
  name: r.name,
  area: r.area,
  primaryMuscles: JSON.parse(r.primary_muscles) as string[],
  secondaryMuscles: JSON.parse(r.secondary_muscles) as string[],
  equipment: r.equipment,
  tracking: r.tracking,
  stepKg: r.weight_step_kg,
  restSeconds: r.rest_seconds,
  custom: r.source === 'manual',
  lastUsedAt: r.last_used_at,
});

/** Sucht Übungen. Zuletzt genutzte zuerst, dann alphabetisch. Suche ignoriert Groß-/Kleinschreibung. */
export async function searchExercises(db: Db, opts: { query?: string; area?: Area | null } = {}): Promise<Exercise[]> {
  const params: (string | null)[] = [LOCAL_USER_ID];
  let where = '';
  if (opts.area) {
    where += ' AND e.area = ?';
    params.push(opts.area);
  }
  const rows = await db.getAllAsync<Row>(`${SELECT}${where}`, params);
  const words = normalize(opts.query ?? '')
    .split(' ')
    .filter(Boolean);
  // Treffer am Wortanfang zählen mehr: „rücken“ soll Rückenübungen vor „Bankdrücken“ zeigen.
  const score = (e: Exercise) => {
    const tokens = normalize(`${e.name} ${e.area} ${e.equipment ?? ''}`).split(' ');
    return words.filter((w) => tokens.some((t) => t.startsWith(w))).length;
  };
  return rows
    .map(toExercise)
    .filter((e) => words.every((w) => normalize(`${e.name} ${e.area} ${e.equipment ?? ''}`).includes(w)))
    .map((e) => ({ e, s: score(e) }))
    .sort((x, y) => y.s - x.s || byRecency(x.e, y.e))
    .map((x) => x.e);
}

function byRecency(a: Exercise, b: Exercise): number {
  if (a.lastUsedAt && b.lastUsedAt) return b.lastUsedAt.localeCompare(a.lastUsedAt);
  if (a.lastUsedAt) return -1;
  if (b.lastUsedAt) return 1;
  return a.name.localeCompare(b.name, 'de');
}

export async function getExercise(db: Db, id: string): Promise<Exercise | null> {
  const row = await db.getFirstAsync<Row>(`${SELECT} AND e.id = ?`, [LOCAL_USER_ID, id]);
  return row ? toExercise(row) : null;
}

export async function createExercise(
  db: Db,
  input: { name: string; area: Area; equipment: Equipment; tracking: Tracking },
): Promise<string> {
  const name = input.name.trim();
  if (name.length < 2) throw new Error('Bitte einen Namen mit mindestens 2 Zeichen eingeben.');
  const exists = await db.getFirstAsync<{ id: string }>(
    'SELECT id FROM exercises WHERE user_id = ? AND deleted_at IS NULL AND lower(name) = lower(?)',
    [LOCAL_USER_ID, name],
  );
  if (exists) throw new Error('Eine Übung mit diesem Namen gibt es schon.');
  const id = newId();
  await db.runAsync(
    `INSERT INTO exercises (id, user_id, name, area, equipment, tracking, weight_step_kg)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [id, LOCAL_USER_ID, name, input.area, input.equipment, input.tracking, input.equipment === 'Kurzhantel' ? 2 : 2.5],
  );
  return id;
}

function normalize(s: string): string {
  return s
    .toLowerCase()
    .replace(/ä/g, 'ae')
    .replace(/ö/g, 'oe')
    .replace(/ü/g, 'ue')
    .replace(/ß/g, 'ss')
    .replace(/[^a-z0-9 ]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}
