import { exerciseSlug } from '../domain/exercise-catalog.ts';
import { estimateMinutes, nextSlot, planFor, type Plan } from '../domain/plan.ts';
import { newId, nowIso } from '../lib/id.ts';
import { LOCAL_USER_ID } from './constants.ts';
import type { Db } from './types.ts';

export type PlanSessionInfo = {
  templateId: string;
  slot: number;
  name: string;
  exerciseNames: string[];
  minutes: number;
};

export type ActivePlan = {
  key: string;
  name: string;
  sessions: PlanSessionInfo[];
  next: PlanSessionInfo;
};

/** Legt den Plan als Vorlagen an (ersetzt einen bestehenden Plan). Eigene Vorlagen bleiben unberührt. */
export async function createPlan(db: Db, plan: Plan): Promise<void> {
  const now = nowIso();
  await db.withTransactionAsync(async () => {
    const old = await db.getAllAsync<{ id: string }>(
      'SELECT id FROM workout_templates WHERE user_id = ? AND plan_key IS NOT NULL AND deleted_at IS NULL',
      [LOCAL_USER_ID],
    );
    for (const { id } of old) {
      await db.runAsync('UPDATE template_exercises SET deleted_at = ?, updated_at = ?, dirty = 1 WHERE template_id = ?', [
        now,
        now,
        id,
      ]);
      await db.runAsync('UPDATE workout_templates SET deleted_at = ?, updated_at = ?, dirty = 1 WHERE id = ?', [now, now, id]);
    }
    for (const [slot, session] of plan.sessions.entries()) {
      const id = newId();
      await db.runAsync(
        'INSERT INTO workout_templates (id, user_id, name, notes, position, plan_key, plan_slot) VALUES (?, ?, ?, ?, ?, ?, ?)',
        [id, LOCAL_USER_ID, session.name, plan.name, slot, plan.key, slot],
      );
      for (const [i, e] of session.exercises.entries()) {
        await db.runAsync(
          `INSERT INTO template_exercises (id, user_id, template_id, exercise_id, position, sets, rep_min, rep_max)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
          [newId(), LOCAL_USER_ID, id, exerciseSlug(e.name), i, e.sets, e.repMin, e.repMax],
        );
      }
    }
  });
}

/** Sorgt dafür, dass der Plan zu den Trainingstagen passt. Ohne Trainingstage: nichts tun. */
export async function ensurePlan(db: Db, trainingDays: number | null): Promise<void> {
  if (!trainingDays) return;
  const plan = planFor(trainingDays);
  const current = await db.getFirstAsync<{ plan_key: string }>(
    'SELECT plan_key FROM workout_templates WHERE user_id = ? AND plan_key IS NOT NULL AND deleted_at IS NULL LIMIT 1',
    [LOCAL_USER_ID],
  );
  if (current?.plan_key !== plan.key) await createPlan(db, plan);
}

/** Aktueller Plan mit der nächsten Einheit (Rotation nach der zuletzt beendeten Plan-Einheit). */
export async function getPlan(db: Db): Promise<ActivePlan | null> {
  const rows = await db.getAllAsync<{
    id: string;
    name: string;
    notes: string | null;
    plan_key: string;
    plan_slot: number;
    exercise_name: string | null;
    sets: number | null;
  }>(
    `SELECT t.id, t.name, t.notes, t.plan_key, t.plan_slot, e.name AS exercise_name, te.sets
     FROM workout_templates t
     LEFT JOIN template_exercises te ON te.template_id = t.id AND te.deleted_at IS NULL
     LEFT JOIN exercises e ON e.id = te.exercise_id
     WHERE t.user_id = ? AND t.plan_key IS NOT NULL AND t.deleted_at IS NULL
     ORDER BY t.plan_slot, te.position`,
    [LOCAL_USER_ID],
  );
  if (rows.length === 0) return null;

  const sessions: (PlanSessionInfo & { sets: number })[] = [];
  for (const r of rows) {
    let s = sessions.find((x) => x.templateId === r.id);
    if (!s) {
      s = { templateId: r.id, slot: r.plan_slot, name: r.name, exerciseNames: [], minutes: 0, sets: 0 };
      sessions.push(s);
    }
    if (r.exercise_name) s.exerciseNames.push(r.exercise_name);
    s.sets += r.sets ?? 0;
  }
  for (const s of sessions)
    s.minutes = estimateMinutes({ name: s.name, exercises: [{ name: '', sets: s.sets, repMin: 0, repMax: 0 }] });

  const last = await db.getFirstAsync<{ plan_slot: number }>(
    `SELECT t.plan_slot FROM workouts w JOIN workout_templates t ON t.id = w.template_id
     WHERE w.user_id = ? AND w.deleted_at IS NULL AND w.ended_at IS NOT NULL
       AND t.plan_key = ? AND t.deleted_at IS NULL
     ORDER BY w.started_at DESC LIMIT 1`,
    [LOCAL_USER_ID, rows[0].plan_key],
  );
  const clean = sessions.map(({ sets: _sets, ...s }) => s);
  const slot = nextSlot(last?.plan_slot ?? null, clean.length);
  return {
    key: rows[0].plan_key,
    name: rows[0].notes ?? '',
    sessions: clean,
    next: clean.find((s) => s.slot === slot) ?? clean[0],
  };
}
