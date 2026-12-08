import type { Tracking } from '../domain/exercise-catalog.ts';
import type { ExerciseSets } from '../domain/muscle-volume.ts';
import {
  bestsFrom,
  e1rm,
  emptyBests,
  prsForSet,
  volumeKg,
  type LoggedSet,
  type PersonalBests,
  type PersonalRecord,
  type SetType,
} from '../domain/training.ts';
import { newId, nowIso } from '../lib/id.ts';
import { LOCAL_USER_ID } from './constants.ts';
import type { Db, SqlParam } from './types.ts';

// ---------- Typen ----------

export type WorkoutSet = {
  id: string;
  exerciseId: string;
  exercisePosition: number;
  setIndex: number;
  setType: SetType;
  weightKg: number | null;
  reps: number | null;
  durationS: number | null;
  distanceM: number | null;
  rir: number | null;
  completed: boolean;
  skipped: boolean;
  performedAt: string | null;
};

export type WorkoutExercise = {
  position: number;
  exerciseId: string;
  name: string;
  tracking: Tracking;
  stepKg: number;
  restSeconds: number | null;
  /** Wiederholungsbereich aus der Vorlage (Plan) – für doppelte Progression. */
  repMin: number | null;
  repMax: number | null;
  sets: WorkoutSet[];
};

export type Workout = {
  id: string;
  title: string;
  templateId: string | null;
  startedAt: string;
  endedAt: string | null;
  exercises: WorkoutExercise[];
};

export type WorkoutSummary = {
  id: string;
  title: string;
  startedAt: string;
  endedAt: string;
  durationS: number;
  exerciseCount: number;
  setCount: number;
  volumeKg: number;
};

export type SetPatch = Partial<{
  weightKg: number | null;
  reps: number | null;
  durationS: number | null;
  distanceM: number | null;
  rir: number | null;
  setType: SetType;
}>;

type SetRow = {
  id: string;
  workout_id: string;
  exercise_id: string;
  exercise_position: number;
  set_index: number;
  set_type: SetType;
  weight_kg: number | null;
  reps: number | null;
  duration_s: number | null;
  distance_m: number | null;
  rir: number | null;
  completed: number;
  skipped: number;
  performed_at: string | null;
};

const SET_COLUMNS = `ws.id, ws.workout_id, ws.exercise_id, ws.exercise_position, ws.set_index, ws.set_type,
  ws.weight_kg, ws.reps, ws.duration_s, ws.distance_m, ws.rir, ws.completed, ws.skipped, ws.performed_at`;

const toSet = (r: SetRow): WorkoutSet => ({
  id: r.id,
  exerciseId: r.exercise_id,
  exercisePosition: r.exercise_position,
  setIndex: r.set_index,
  setType: r.set_type,
  weightKg: r.weight_kg,
  reps: r.reps,
  durationS: r.duration_s,
  distanceM: r.distance_m,
  rir: r.rir,
  completed: r.completed === 1,
  skipped: r.skipped === 1,
  performedAt: r.performed_at,
});

export const toLogged = (s: WorkoutSet): LoggedSet => ({
  weightKg: s.weightKg,
  reps: s.reps,
  setType: s.setType,
  completed: s.completed,
});

const DEFAULT_SET_COUNT = 3;

// ---------- Training starten / laden ----------

export async function getActiveWorkoutId(db: Db): Promise<string | null> {
  const row = await db.getFirstAsync<{ id: string }>(
    `SELECT id FROM workouts WHERE user_id = ? AND ended_at IS NULL AND deleted_at IS NULL
     ORDER BY started_at DESC LIMIT 1`,
    [LOCAL_USER_ID],
  );
  return row?.id ?? null;
}

/** Startet ein Training (leer oder aus Vorlage). Läuft schon eins, wird dieses zurückgegeben. */
export async function startWorkout(
  db: Db,
  opts: { templateId?: string; title?: string; startedAt?: string } = {},
): Promise<string> {
  const active = await getActiveWorkoutId(db);
  if (active) return active;

  const id = newId();
  await db.withTransactionAsync(async () => {
    let title = opts.title ?? 'Training';
    if (opts.templateId) {
      const t = await db.getFirstAsync<{ name: string }>('SELECT name FROM workout_templates WHERE id = ?', [opts.templateId]);
      if (!t) throw new Error('Vorlage nicht gefunden.');
      title = opts.title ?? t.name;
    }
    await db.runAsync('INSERT INTO workouts (id, user_id, template_id, title, started_at) VALUES (?, ?, ?, ?, ?)', [
      id,
      LOCAL_USER_ID,
      opts.templateId ?? null,
      title,
      opts.startedAt ?? nowIso(),
    ]);
    if (opts.templateId) {
      const items = await db.getAllAsync<{ exercise_id: string; position: number; sets: number }>(
        `SELECT exercise_id, position, sets FROM template_exercises
         WHERE template_id = ? AND deleted_at IS NULL ORDER BY position`,
        [opts.templateId],
      );
      for (const [i, item] of items.entries()) {
        for (let s = 0; s < item.sets; s++) await insertSet(db, id, item.exercise_id, i, s);
      }
    }
  });
  return id;
}

export async function getWorkout(db: Db, id: string): Promise<Workout | null> {
  const w = await db.getFirstAsync<{
    id: string;
    title: string | null;
    template_id: string | null;
    started_at: string;
    ended_at: string | null;
  }>('SELECT id, title, template_id, started_at, ended_at FROM workouts WHERE id = ? AND deleted_at IS NULL', [id]);
  if (!w) return null;

  const rows = await db.getAllAsync<
    SetRow & { name: string; tracking: Tracking; weight_step_kg: number; rest_seconds: number | null }
  >(
    `SELECT ${SET_COLUMNS}, e.name, e.tracking, e.weight_step_kg, e.rest_seconds
     FROM workout_sets ws JOIN exercises e ON e.id = ws.exercise_id
     WHERE ws.workout_id = ? AND ws.deleted_at IS NULL
     ORDER BY ws.exercise_position, ws.set_index`,
    [id],
  );

  const ranges = new Map<string, { rep_min: number | null; rep_max: number | null }>();
  if (w.template_id) {
    const tpl = await db.getAllAsync<{ exercise_id: string; rep_min: number | null; rep_max: number | null }>(
      'SELECT exercise_id, rep_min, rep_max FROM template_exercises WHERE template_id = ? AND deleted_at IS NULL',
      [w.template_id],
    );
    for (const t of tpl) ranges.set(t.exercise_id, t);
  }

  const exercises: WorkoutExercise[] = [];
  for (const r of rows) {
    let ex = exercises[exercises.length - 1];
    if (!ex || ex.position !== r.exercise_position) {
      ex = {
        position: r.exercise_position,
        exerciseId: r.exercise_id,
        name: r.name,
        tracking: r.tracking,
        stepKg: r.weight_step_kg,
        restSeconds: r.rest_seconds,
        repMin: ranges.get(r.exercise_id)?.rep_min ?? null,
        repMax: ranges.get(r.exercise_id)?.rep_max ?? null,
        sets: [],
      };
      exercises.push(ex);
    }
    ex.sets.push(toSet(r));
  }
  return {
    id: w.id,
    title: w.title ?? 'Training',
    templateId: w.template_id,
    startedAt: w.started_at,
    endedAt: w.ended_at,
    exercises,
  };
}

// ---------- Übungen und Sätze ----------

async function insertSet(
  db: Db,
  workoutId: string,
  exerciseId: string,
  position: number,
  setIndex: number,
  setType: SetType = 'work',
): Promise<string> {
  const id = newId();
  await db.runAsync(
    `INSERT INTO workout_sets (id, user_id, workout_id, exercise_id, exercise_position, set_index, set_type)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [id, LOCAL_USER_ID, workoutId, exerciseId, position, setIndex, setType],
  );
  return id;
}

/** Hängt eine Übung an. Satzanzahl wie beim letzten Mal (sonst 3). */
export async function addExercise(db: Db, workoutId: string, exerciseId: string): Promise<number> {
  const pos = await db.getFirstAsync<{ next: number }>(
    'SELECT COALESCE(MAX(exercise_position) + 1, 0) AS next FROM workout_sets WHERE workout_id = ? AND deleted_at IS NULL',
    [workoutId],
  );
  const position = pos?.next ?? 0;
  const last = await lastPerformance(db, exerciseId, workoutId);
  const count = last.filter((s) => s.setType === 'work').length || DEFAULT_SET_COUNT;
  await db.withTransactionAsync(async () => {
    for (let i = 0; i < count; i++) await insertSet(db, workoutId, exerciseId, position, i);
  });
  return position;
}

export async function addSet(db: Db, workoutId: string, position: number): Promise<string> {
  const row = await db.getFirstAsync<{ exercise_id: string; next: number }>(
    `SELECT exercise_id, MAX(set_index) + 1 AS next FROM workout_sets
     WHERE workout_id = ? AND exercise_position = ? AND deleted_at IS NULL`,
    [workoutId, position],
  );
  if (!row?.exercise_id) throw new Error('Übung nicht gefunden.');
  return insertSet(db, workoutId, row.exercise_id, position, row.next);
}

/**
 * Aufwärmsätze vor die Arbeitssätze einer Übung setzen (Gewicht und Wdh. vorbelegt).
 * Bestehende Sätze rücken nach hinten.
 */
export async function addWarmups(
  db: Db,
  workoutId: string,
  position: number,
  sets: { weightKg: number; reps: number }[],
): Promise<void> {
  if (sets.length === 0) return;
  const row = await db.getFirstAsync<{ exercise_id: string }>(
    'SELECT exercise_id FROM workout_sets WHERE workout_id = ? AND exercise_position = ? AND deleted_at IS NULL LIMIT 1',
    [workoutId, position],
  );
  if (!row?.exercise_id) throw new Error('Übung nicht gefunden.');
  await db.withTransactionAsync(async () => {
    await db.runAsync(
      `UPDATE workout_sets SET set_index = set_index + ?, updated_at = ?, dirty = 1
       WHERE workout_id = ? AND exercise_position = ? AND deleted_at IS NULL`,
      [sets.length, nowIso(), workoutId, position],
    );
    for (const [i, s] of sets.entries()) {
      const id = await insertSet(db, workoutId, row.exercise_id, position, i, 'warmup');
      await updateSet(db, id, { weightKg: s.weightKg, reps: s.reps });
    }
  });
}

const PATCH_COLUMNS: Record<keyof SetPatch, string> = {
  weightKg: 'weight_kg',
  reps: 'reps',
  durationS: 'duration_s',
  distanceM: 'distance_m',
  rir: 'rir',
  setType: 'set_type',
};

export async function updateSet(db: Db, setId: string, patch: SetPatch): Promise<void> {
  const entries = Object.entries(patch) as [keyof SetPatch, SqlParam][];
  if (entries.length === 0) return;
  const assignments = entries.map(([k]) => `${PATCH_COLUMNS[k]} = ?`).join(', ');
  await db.runAsync(`UPDATE workout_sets SET ${assignments}, updated_at = ?, dirty = 1 WHERE id = ?`, [
    ...entries.map(([, v]) => v),
    nowIso(),
    setId,
  ]);
}

/** Markiert einen Satz als erledigt und liefert neue Bestleistungen (für die PR-Feier). */
export async function completeSet(db: Db, setId: string, values: SetPatch = {}): Promise<PersonalRecord[]> {
  await updateSet(db, setId, values);
  const now = nowIso();
  await db.runAsync(
    'UPDATE workout_sets SET completed = 1, skipped = 0, performed_at = ?, updated_at = ?, dirty = 1 WHERE id = ?',
    [now, now, setId],
  );
  const set = await db.getFirstAsync<SetRow>(`SELECT ${SET_COLUMNS} FROM workout_sets ws WHERE ws.id = ?`, [setId]);
  if (!set) return [];

  const { bests, hasHistory } = await bestsForExercise(db, set.exercise_id, { excludeWorkoutId: set.workout_id });
  const earlier = await db.getAllAsync<SetRow>(
    `SELECT ${SET_COLUMNS} FROM workout_sets ws
     WHERE ws.workout_id = ? AND ws.exercise_id = ? AND ws.completed = 1 AND ws.deleted_at IS NULL AND ws.id != ?
       AND (ws.exercise_position < ? OR (ws.exercise_position = ? AND ws.set_index < ?))`,
    [set.workout_id, set.exercise_id, setId, set.exercise_position, set.exercise_position, set.set_index],
  );
  const before = bestsFrom(earlier.map(toSet).map(toLogged), bests);
  return prsForSet(toLogged(toSet(set)), before, hasHistory);
}

export async function uncompleteSet(db: Db, setId: string): Promise<void> {
  await db.runAsync('UPDATE workout_sets SET completed = 0, performed_at = NULL, updated_at = ?, dirty = 1 WHERE id = ?', [
    nowIso(),
    setId,
  ]);
}

export async function deleteSet(db: Db, setId: string): Promise<void> {
  const now = nowIso();
  await db.runAsync('UPDATE workout_sets SET deleted_at = ?, updated_at = ?, dirty = 1 WHERE id = ?', [now, now, setId]);
}

export async function removeExercise(db: Db, workoutId: string, position: number): Promise<void> {
  const now = nowIso();
  await db.runAsync(
    `UPDATE workout_sets SET deleted_at = ?, updated_at = ?, dirty = 1
     WHERE workout_id = ? AND exercise_position = ? AND deleted_at IS NULL`,
    [now, now, workoutId, position],
  );
}

// ---------- Beenden / Verwerfen ----------

/**
 * Beendet ein Training. Leere, nicht erledigte Sätze werden entfernt; nicht erledigte Sätze
 * mit Werten bleiben als „ausgelassen“ erhalten (wie in GymBook).
 */
export async function finishWorkout(db: Db, id: string, finishAt: string = nowIso()): Promise<WorkoutSummary> {
  const done = await db.getFirstAsync<{ n: number; last: string | null }>(
    'SELECT COUNT(*) AS n, MAX(performed_at) AS last FROM workout_sets WHERE workout_id = ? AND completed = 1 AND deleted_at IS NULL',
    [id],
  );
  if (!done?.n) throw new Error('Noch kein Satz erledigt. Hake mindestens einen Satz ab oder verwirf das Training.');
  const endedAt = workoutEnd(finishAt, done.last);

  await db.withTransactionAsync(async () => {
    await db.runAsync(
      `UPDATE workout_sets SET deleted_at = ?, updated_at = ?, dirty = 1
       WHERE workout_id = ? AND completed = 0 AND deleted_at IS NULL
         AND weight_kg IS NULL AND reps IS NULL AND duration_s IS NULL AND distance_m IS NULL`,
      [endedAt, endedAt, id],
    );
    await db.runAsync(
      `UPDATE workout_sets SET skipped = 1, updated_at = ?, dirty = 1
       WHERE workout_id = ? AND completed = 0 AND deleted_at IS NULL`,
      [endedAt, id],
    );
    await db.runAsync('UPDATE workouts SET ended_at = ?, updated_at = ?, dirty = 1 WHERE id = ?', [endedAt, endedAt, id]);
  });
  const summary = (await listWorkouts(db, { ids: [id] }))[0];
  if (!summary) throw new Error('Training nicht gefunden.');
  return summary;
}

export async function discardWorkout(db: Db, id: string): Promise<void> {
  const now = nowIso();
  await db.withTransactionAsync(async () => {
    await db.runAsync(
      'UPDATE workout_sets SET deleted_at = ?, updated_at = ?, dirty = 1 WHERE workout_id = ? AND deleted_at IS NULL',
      [now, now, id],
    );
    await db.runAsync('UPDATE workouts SET deleted_at = ?, updated_at = ?, dirty = 1 WHERE id = ?', [now, now, id]);
  });
}

/** Länger als das nach dem letzten Satz offen → vergessen abzuschließen. */
const FORGOTTEN_AFTER_MS = 2 * 60 * 60 * 1000;
/** Pauschale für Abwärmen/Dehnen nach dem letzten Satz, wenn das Ende geschätzt werden muss. */
const COOLDOWN_MS = 10 * 60 * 1000;

/**
 * Ende einer Einheit. Wurde sie erst Stunden oder Tage später abgeschlossen, zählt das Ende kurz nach
 * dem letzten Satz – sonst stünde im Verlauf eine Trainingsdauer von „27 Std.“.
 */
export function workoutEnd(finishAt: string, lastSetAt: string | null): string {
  if (!lastSetAt) return finishAt;
  const last = Date.parse(lastSetAt);
  const finish = Date.parse(finishAt);
  if (!(finish - last > FORGOTTEN_AFTER_MS)) return finishAt;
  return new Date(last + COOLDOWN_MS).toISOString();
}

/** Tage mit Training (neueste zuerst) – schlanke Abfrage für „Heute“, ohne Sätze zu laden. */
export async function workoutDays(db: Db, limit = 400): Promise<string[]> {
  const rows = await db.getAllAsync<{ started_at: string }>(
    `SELECT started_at FROM workouts WHERE user_id = ? AND deleted_at IS NULL AND ended_at IS NOT NULL
     ORDER BY started_at DESC LIMIT ?`,
    [LOCAL_USER_ID, limit],
  );
  return rows.map((r) => r.started_at);
}

// ---------- Verlauf ----------

/** Abgeschlossene Einheiten zwischen zwei Zeitpunkten (ISO), neueste zuerst – für den Coach. */
export async function workoutIdsBetween(db: Db, fromIso: string, toIso: string, limit = 30): Promise<string[]> {
  const rows = await db.getAllAsync<{ id: string }>(
    `SELECT id FROM workouts WHERE user_id = ? AND deleted_at IS NULL AND ended_at IS NOT NULL
       AND started_at >= ? AND started_at < ? ORDER BY started_at DESC LIMIT ?`,
    [LOCAL_USER_ID, fromIso, toIso, limit],
  );
  return rows.map((r) => r.id);
}

/** Beginn der ersten abgeschlossenen Einheit (oder null). */
export async function firstWorkoutAt(db: Db): Promise<string | null> {
  const row = await db.getFirstAsync<{ at: string | null }>(
    'SELECT MIN(started_at) AS at FROM workouts WHERE user_id = ? AND deleted_at IS NULL AND ended_at IS NOT NULL',
    [LOCAL_USER_ID],
  );
  return row?.at ?? null;
}

export async function listWorkouts(db: Db, opts: { limit?: number; ids?: string[] } = {}): Promise<WorkoutSummary[]> {
  const params: SqlParam[] = [LOCAL_USER_ID];
  let filter = '';
  if (opts.ids?.length) {
    filter = ` AND w.id IN (${opts.ids.map(() => '?').join(', ')})`;
    params.push(...opts.ids);
  }
  params.push(opts.limit ?? 50);
  const rows = await db.getAllAsync<{
    id: string;
    title: string | null;
    started_at: string;
    ended_at: string;
    exercise_count: number;
    set_count: number;
    volume: number | null;
  }>(
    // Erst die neuesten Einheiten wählen (Index), dann nur deren Sätze zusammenzählen –
    // sonst würde bei jedem Aufruf der gesamte Verlauf aggregiert, was mit den Jahren spürbar langsamer wird.
    `SELECT w.id, w.title, w.started_at, w.ended_at,
       COUNT(DISTINCT CASE WHEN ws.completed = 1 THEN ws.exercise_id END) AS exercise_count,
       SUM(CASE WHEN ws.completed = 1 THEN 1 ELSE 0 END) AS set_count,
       SUM(CASE WHEN ws.completed = 1 AND ws.set_type = 'work' THEN COALESCE(ws.weight_kg, 0) * COALESCE(ws.reps, 0) ELSE 0 END) AS volume
     FROM (
       SELECT id, title, started_at, ended_at FROM workouts w
       WHERE w.user_id = ? AND w.deleted_at IS NULL AND w.ended_at IS NOT NULL${filter}
       ORDER BY w.started_at DESC
       LIMIT ?
     ) w
     LEFT JOIN workout_sets ws ON ws.workout_id = w.id AND ws.deleted_at IS NULL
     GROUP BY w.id
     ORDER BY w.started_at DESC`,
    params,
  );
  return rows.map((r) => ({
    id: r.id,
    title: r.title ?? 'Training',
    startedAt: r.started_at,
    endedAt: r.ended_at,
    durationS: Math.max(0, (Date.parse(r.ended_at) - Date.parse(r.started_at)) / 1000),
    exerciseCount: r.exercise_count,
    setCount: r.set_count ?? 0,
    volumeKg: r.volume ?? 0,
  }));
}

/** Sätze dieser Übung aus dem letzten abgeschlossenen Training (für „Vorher“ und Vorschläge). */
export async function lastPerformance(db: Db, exerciseId: string, excludeWorkoutId?: string): Promise<WorkoutSet[]> {
  const last = await db.getFirstAsync<{ workout_id: string }>(
    `SELECT ws.workout_id FROM workout_sets ws JOIN workouts w ON w.id = ws.workout_id
     WHERE ws.exercise_id = ? AND ws.completed = 1 AND ws.deleted_at IS NULL
       AND w.deleted_at IS NULL AND w.ended_at IS NOT NULL AND w.id != ?
     ORDER BY w.started_at DESC LIMIT 1`,
    [exerciseId, excludeWorkoutId ?? ''],
  );
  if (!last) return [];
  const rows = await db.getAllAsync<SetRow>(
    `SELECT ${SET_COLUMNS} FROM workout_sets ws
     WHERE ws.workout_id = ? AND ws.exercise_id = ? AND ws.deleted_at IS NULL
     ORDER BY ws.exercise_position, ws.set_index`,
    [last.workout_id, exerciseId],
  );
  return rows.map(toSet);
}

export type ExerciseSession = { workoutId: string; startedAt: string; title: string; sets: WorkoutSet[] };

export async function exerciseHistory(db: Db, exerciseId: string, limit = 30): Promise<ExerciseSession[]> {
  const rows = await db.getAllAsync<SetRow & { started_at: string; title: string | null }>(
    `SELECT ${SET_COLUMNS}, w.started_at, w.title FROM workout_sets ws JOIN workouts w ON w.id = ws.workout_id
     WHERE ws.exercise_id = ? AND ws.deleted_at IS NULL AND w.deleted_at IS NULL AND w.ended_at IS NOT NULL
       AND w.id IN (
         SELECT w2.id FROM workouts w2 JOIN workout_sets s2 ON s2.workout_id = w2.id
         WHERE s2.exercise_id = ? AND s2.completed = 1 AND s2.deleted_at IS NULL
           AND w2.deleted_at IS NULL AND w2.ended_at IS NOT NULL
         GROUP BY w2.id ORDER BY w2.started_at DESC LIMIT ?)
     ORDER BY w.started_at DESC, ws.exercise_position, ws.set_index`,
    [exerciseId, exerciseId, limit],
  );
  const sessions: ExerciseSession[] = [];
  for (const r of rows) {
    let s = sessions[sessions.length - 1];
    if (!s || s.workoutId !== r.workout_id) {
      s = { workoutId: r.workout_id, startedAt: r.started_at, title: r.title ?? 'Training', sets: [] };
      sessions.push(s);
    }
    s.sets.push(toSet(r));
  }
  return sessions;
}

/** Bestwerte einer Übung aus abgeschlossenen Trainings (optional nur vor einem Zeitpunkt). */
export async function bestsForExercise(
  db: Db,
  exerciseId: string,
  opts: { excludeWorkoutId?: string; before?: string } = {},
): Promise<{ bests: PersonalBests; hasHistory: boolean }> {
  const rows = await db.getAllAsync<SetRow>(
    `SELECT ${SET_COLUMNS} FROM workout_sets ws JOIN workouts w ON w.id = ws.workout_id
     WHERE ws.exercise_id = ? AND ws.completed = 1 AND ws.deleted_at IS NULL
       AND w.deleted_at IS NULL AND w.ended_at IS NOT NULL AND w.id != ? AND w.started_at < ?`,
    [exerciseId, opts.excludeWorkoutId ?? '', opts.before ?? '9999'],
  );
  const sets = rows.map(toSet).map(toLogged);
  return { bests: bestsFrom(sets, emptyBests()), hasHistory: sets.length > 0 };
}

/** Alle Bestleistungen eines Trainings, in Satz-Reihenfolge (für Zusammenfassung und Verlauf). */
export async function workoutRecords(db: Db, workoutId: string): Promise<Map<string, PersonalRecord[]>> {
  const workout = await getWorkout(db, workoutId);
  const result = new Map<string, PersonalRecord[]>();
  if (!workout) return result;
  const byExercise = new Map<string, WorkoutSet[]>();
  for (const ex of workout.exercises) byExercise.set(ex.exerciseId, [...(byExercise.get(ex.exerciseId) ?? []), ...ex.sets]);

  for (const [exerciseId, sets] of byExercise) {
    const { bests, hasHistory } = await bestsForExercise(db, exerciseId, {
      excludeWorkoutId: workoutId,
      before: workout.startedAt,
    });
    let running = bests;
    for (const s of sets) {
      const prs = prsForSet(toLogged(s), running, hasHistory);
      if (prs.length) result.set(s.id, prs);
      running = bestsFrom([toLogged(s)], running);
    }
  }
  return result;
}

export function workoutVolume(workout: Workout): number {
  return volumeKg(workout.exercises.flatMap((e) => e.sets.map(toLogged)));
}

// ---------- Kraft-Übersicht (Fortschritt-Tab) ----------

export type StrengthSummary = {
  exerciseId: string;
  name: string;
  /** Bester geschätzter 1RM aller Zeiten. */
  bestE1rm: number;
  /** Bester 1RM der letzten Einheit. */
  lastE1rm: number;
  /** Bester 1RM der ersten Einheit (Startpunkt). */
  firstE1rm: number;
  sessions: number;
  lastAt: string;
  /** Bester 1RM der letzten (bis zu 10) Einheiten, älteste zuerst – für Fortschritt und Stillstand. */
  recent: { at: string; e1rm: number }[];
};

/** Pro Übung (Gewicht × Wdh.): Start, letzter Stand und Bestwert – zuletzt trainierte zuerst. */
/** Abgeschlossene Arbeitssätze je Übung aus beendeten Einheiten ab `fromIso` – mit Muskeln, für den Umfang je Muskelgruppe. */
export async function workSetsByExercise(db: Db, fromIso: string): Promise<ExerciseSets[]> {
  const rows = await db.getAllAsync<{ area: string; primary_muscles: string; secondary_muscles: string; n: number }>(
    `SELECT e.area, e.primary_muscles, e.secondary_muscles, COUNT(*) AS n
     FROM workout_sets ws
     JOIN workouts w ON w.id = ws.workout_id
     JOIN exercises e ON e.id = ws.exercise_id
     WHERE ws.user_id = ? AND ws.deleted_at IS NULL AND w.deleted_at IS NULL AND w.ended_at IS NOT NULL
       AND ws.completed = 1 AND ws.set_type = 'work' AND w.started_at >= ?
     GROUP BY e.id`,
    [LOCAL_USER_ID, fromIso],
  );
  const list = (raw: string): string[] => {
    try {
      const v: unknown = JSON.parse(raw);
      return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];
    } catch {
      return [];
    }
  };
  return rows.map((r) => ({ area: r.area, primary: list(r.primary_muscles), secondary: list(r.secondary_muscles), sets: r.n }));
}

export async function strengthOverview(db: Db): Promise<StrengthSummary[]> {
  const rows = await db.getAllAsync<{
    exercise_id: string;
    name: string;
    workout_id: string;
    started_at: string;
    weight_kg: number;
    reps: number;
  }>(
    `SELECT ws.exercise_id, e.name, w.id AS workout_id, w.started_at, ws.weight_kg, ws.reps
     FROM workout_sets ws
     JOIN workouts w ON w.id = ws.workout_id
     JOIN exercises e ON e.id = ws.exercise_id
     WHERE ws.completed = 1 AND ws.set_type = 'work' AND ws.deleted_at IS NULL
       AND w.deleted_at IS NULL AND w.ended_at IS NOT NULL AND w.user_id = ?
       AND ws.weight_kg > 0 AND ws.reps > 0
     ORDER BY w.started_at ASC`,
    [LOCAL_USER_ID],
  );

  const byExercise = new Map<string, { name: string; sessions: Map<string, { at: string; best: number }> }>();
  for (const r of rows) {
    const est = e1rm(r.weight_kg, r.reps) ?? 0;
    const ex = byExercise.get(r.exercise_id) ?? { name: r.name, sessions: new Map() };
    const s = ex.sessions.get(r.workout_id);
    if (!s) ex.sessions.set(r.workout_id, { at: r.started_at, best: est });
    else s.best = Math.max(s.best, est);
    byExercise.set(r.exercise_id, ex);
  }

  return [...byExercise.entries()]
    .map(([exerciseId, { name, sessions }]) => {
      const list = [...sessions.values()];
      return {
        exerciseId,
        name,
        bestE1rm: Math.max(...list.map((s) => s.best)),
        lastE1rm: list[list.length - 1].best,
        firstE1rm: list[0].best,
        sessions: list.length,
        lastAt: list[list.length - 1].at,
        recent: list.slice(-10).map((s) => ({ at: s.at, e1rm: s.best })),
      };
    })
    .sort((a, b) => (a.lastAt < b.lastAt ? 1 : -1));
}
