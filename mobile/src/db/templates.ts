import { newId, nowIso } from '../lib/id.ts';
import { LOCAL_USER_ID } from './constants.ts';
import type { Db } from './types.ts';
import { getWorkout } from './workouts.ts';

export type TemplateSummary = {
  id: string;
  name: string;
  exerciseNames: string[];
  lastUsedAt: string | null;
};

/** Speichert die erledigten Übungen eines Trainings als Vorlage (Satzanzahl = erledigte Arbeitssätze). */
export async function saveTemplateFromWorkout(db: Db, workoutId: string, name: string): Promise<string> {
  const trimmed = name.trim();
  if (!trimmed) throw new Error('Bitte einen Namen für die Vorlage eingeben.');
  const workout = await getWorkout(db, workoutId);
  if (!workout) throw new Error('Training nicht gefunden.');

  const items = workout.exercises
    .map((e) => ({
      exerciseId: e.exerciseId,
      sets: e.sets.filter((s) => s.completed && s.setType === 'work').length,
    }))
    .filter((i) => i.sets > 0);
  if (items.length === 0) throw new Error('Dieses Training hat keine erledigten Sätze.');

  const id = newId();
  await db.withTransactionAsync(async () => {
    const pos = await db.getFirstAsync<{ next: number }>(
      'SELECT COALESCE(MAX(position) + 1, 0) AS next FROM workout_templates WHERE user_id = ? AND deleted_at IS NULL',
      [LOCAL_USER_ID],
    );
    await db.runAsync('INSERT INTO workout_templates (id, user_id, name, position) VALUES (?, ?, ?, ?)', [
      id,
      LOCAL_USER_ID,
      trimmed,
      pos?.next ?? 0,
    ]);
    for (const [i, item] of items.entries()) {
      await db.runAsync(
        `INSERT INTO template_exercises (id, user_id, template_id, exercise_id, position, sets)
         VALUES (?, ?, ?, ?, ?, ?)`,
        [newId(), LOCAL_USER_ID, id, item.exerciseId, i, item.sets],
      );
    }
  });
  return id;
}

export async function listTemplates(db: Db): Promise<TemplateSummary[]> {
  const rows = await db.getAllAsync<{ id: string; name: string; exercise_name: string | null; last_used_at: string | null }>(
    `SELECT t.id, t.name, e.name AS exercise_name,
       (SELECT MAX(w.started_at) FROM workouts w WHERE w.template_id = t.id AND w.deleted_at IS NULL) AS last_used_at
     FROM workout_templates t
     LEFT JOIN template_exercises te ON te.template_id = t.id AND te.deleted_at IS NULL
     LEFT JOIN exercises e ON e.id = te.exercise_id
     WHERE t.user_id = ? AND t.deleted_at IS NULL AND t.plan_key IS NULL AND t.plan_id IS NULL
     ORDER BY t.position, te.position`,
    [LOCAL_USER_ID],
  );
  const result: TemplateSummary[] = [];
  for (const r of rows) {
    let t = result.find((x) => x.id === r.id);
    if (!t) {
      t = { id: r.id, name: r.name, exerciseNames: [], lastUsedAt: r.last_used_at };
      result.push(t);
    }
    if (r.exercise_name) t.exerciseNames.push(r.exercise_name);
  }
  return result;
}

export async function deleteTemplate(db: Db, id: string): Promise<void> {
  const now = nowIso();
  await db.withTransactionAsync(async () => {
    await db.runAsync('UPDATE template_exercises SET deleted_at = ?, updated_at = ?, dirty = 1 WHERE template_id = ?', [
      now,
      now,
      id,
    ]);
    await db.runAsync('UPDATE workout_templates SET deleted_at = ?, updated_at = ?, dirty = 1 WHERE id = ?', [now, now, id]);
  });
}
