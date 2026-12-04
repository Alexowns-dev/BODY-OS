import type { GymBookSet, GymBookWorkout } from '../domain/gymbook.ts';
import type { Tracking } from '../domain/exercise-catalog.ts';
import { newId, nowIso } from '../lib/id.ts';
import { LOCAL_USER_ID } from './constants.ts';
import type { Db } from './types.ts';

/**
 * GymBook-Trainings übernehmen. Alle Sätze zählen als erledigt – auch die in GymBook als
 * „ausgelassen“ markierten (Entscheidung in PROJEKT.md: es war echtes Training).
 * Ein zweiter Import derselben Datei legt nichts doppelt an.
 */

const toIso = (localAt: string) => new Date(`${localAt}:00`).toISOString();
const SET_END_MIN = 3;

export type ImportPreview = {
  workouts: number;
  sets: number;
  firstDay: string | null;
  lastDay: string | null;
  /** Schon importierte Trainings (werden übersprungen). */
  existing: number;
  /** Übungen, die es noch nicht gibt und neu angelegt werden. */
  newExercises: string[];
  /** Schwerster Langhantel-Satz – zur Entscheidung, ob die Stange eingerechnet war. */
  barbellExample: { exercise: string; weightKg: number; reps: number | null } | null;
};

type ExerciseRow = { id: string; name: string; equipment: string | null };

async function exerciseMap(db: Db): Promise<Map<string, ExerciseRow>> {
  const rows = await db.getAllAsync<ExerciseRow>(
    'SELECT id, name, equipment FROM exercises WHERE user_id = ? AND deleted_at IS NULL',
    [LOCAL_USER_ID],
  );
  return new Map(rows.map((r) => [r.name.toLowerCase(), r]));
}

async function importedStarts(db: Db): Promise<Set<string>> {
  const rows = await db.getAllAsync<{ started_at: string }>(
    "SELECT started_at FROM workouts WHERE user_id = ? AND source = 'import_gymbook' AND deleted_at IS NULL",
    [LOCAL_USER_ID],
  );
  return new Set(rows.map((r) => r.started_at));
}

const startOf = (w: GymBookWorkout) => toIso(w.sets[0].at);

export async function previewGymBook(db: Db, workouts: GymBookWorkout[]): Promise<ImportPreview> {
  const exercises = await exerciseMap(db);
  const done = await importedStarts(db);
  const newExercises = [...new Set(workouts.flatMap((w) => w.sets.map((s) => s.exercise)))].filter(
    (n) => !exercises.has(n.toLowerCase()),
  );
  let barbellExample: ImportPreview['barbellExample'] = null;
  for (const s of workouts.flatMap((w) => w.sets)) {
    const ex = exercises.get(s.exercise.toLowerCase());
    if (ex?.equipment !== 'Langhantel' || s.weightKg === null || s.setType !== 'work') continue;
    if (!barbellExample || s.weightKg > barbellExample.weightKg) {
      barbellExample = { exercise: s.exercise, weightKg: s.weightKg, reps: s.reps };
    }
  }
  return {
    workouts: workouts.length,
    sets: workouts.reduce((n, w) => n + w.sets.length, 0),
    firstDay: workouts[0]?.day ?? null,
    lastDay: workouts[workouts.length - 1]?.day ?? null,
    existing: workouts.filter((w) => done.has(startOf(w))).length,
    newExercises,
    barbellExample,
  };
}

function trackingFor(sets: GymBookSet[]): Tracking {
  if (sets.some((s) => s.distanceM !== null)) return 'distance_time';
  if (sets.some((s) => s.durationS !== null)) return 'time';
  if (sets.every((s) => s.weightKg === null)) return 'reps';
  return 'weight_reps';
}

export async function importGymBook(
  db: Db,
  workouts: GymBookWorkout[],
  opts: { fileName: string; barbellAddKg?: number },
): Promise<{ added: number; existing: number; sets: number; newExercises: number }> {
  const exercises = await exerciseMap(db);
  const done = await importedStarts(db);
  const bar = opts.barbellAddKg ?? 0;
  let added = 0;
  let existing = 0;
  let sets = 0;
  let created = 0;

  await db.withTransactionAsync(async () => {
    for (const w of workouts) {
      if (w.sets.length === 0) continue;
      const startedAt = startOf(w);
      if (done.has(startedAt)) {
        existing++;
        continue;
      }
      const endedAt = new Date(new Date(toIso(w.sets[w.sets.length - 1].at)).getTime() + SET_END_MIN * 60_000).toISOString();
      const workoutId = newId();
      await db.runAsync(
        `INSERT INTO workouts (id, user_id, source, title, started_at, ended_at, notes)
         VALUES (?, ?, 'import_gymbook', ?, ?, ?, ?)`,
        [workoutId, LOCAL_USER_ID, w.title ?? 'Training', startedAt, endedAt, 'Aus GymBook übernommen'],
      );

      const positions = new Map<string, number>();
      const setCounts = new Map<string, number>();
      for (const s of w.sets) {
        const key = s.exercise.toLowerCase();
        let ex = exercises.get(key);
        if (!ex) {
          const id = newId();
          const own = w.sets.filter((x) => x.exercise.toLowerCase() === key);
          await db.runAsync(
            `INSERT INTO exercises (id, user_id, source, name, area, tracking) VALUES (?, ?, 'import_gymbook', ?, ?, ?)`,
            [id, LOCAL_USER_ID, s.exercise, s.area ?? 'Dehnen', trackingFor(own)],
          );
          ex = { id, name: s.exercise, equipment: null };
          exercises.set(key, ex);
          created++;
        }
        if (!positions.has(key)) positions.set(key, positions.size);
        const setIndex = setCounts.get(key) ?? 0;
        setCounts.set(key, setIndex + 1);
        const weight = s.weightKg !== null && ex.equipment === 'Langhantel' ? s.weightKg + bar : s.weightKg;
        await db.runAsync(
          `INSERT INTO workout_sets (id, user_id, source, workout_id, exercise_id, exercise_position, set_index, set_type,
             weight_kg, reps, duration_s, distance_m, completed, skipped, performed_at, note)
           VALUES (?, ?, 'import_gymbook', ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 0, ?, ?)`,
          [
            newId(),
            LOCAL_USER_ID,
            workoutId,
            ex.id,
            positions.get(key)!,
            setIndex,
            s.setType,
            weight,
            s.reps,
            s.durationS,
            s.distanceM,
            toIso(s.at),
            s.note,
          ],
        );
        sets++;
      }
      done.add(startedAt);
      added++;
    }
    await db.runAsync(
      `INSERT INTO import_batches (id, user_id, source, file_name, imported_at, report) VALUES (?, ?, 'import_gymbook', ?, ?, ?)`,
      [
        newId(),
        LOCAL_USER_ID,
        opts.fileName,
        nowIso(),
        JSON.stringify({ added, existing, sets, newExercises: created, barbellAddKg: bar }),
      ],
    );
  });
  return { added, existing, sets, newExercises: created };
}
