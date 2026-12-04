import { draftFromLibrary, estimateMinutes, nextSlot, PLAN_LIBRARY, validateDraft, type DraftExercise, type PlanDraft, type PlanGoal } from '../domain/plan.ts';
import { newId, nowIso } from '../lib/id.ts';
import { LOCAL_USER_ID } from './constants.ts';
import { updateProfile } from './profile.ts';
import type { Db } from './types.ts';

export type PlanSessionInfo = {
  templateId: string;
  slot: number;
  name: string;
  exercises: DraftExercise[];
  exerciseNames: string[];
  minutes: number;
};

export type ActivePlan = {
  id: string;
  name: string;
  daysPerWeek: number;
  goal: PlanGoal | null;
  templateKey: string | null;
  sessions: PlanSessionInfo[];
  next: PlanSessionInfo;
};

type PlanRow = { id: string; name: string; days_per_week: number; goal: PlanGoal | null; template_key: string | null };

async function activePlanRow(db: Db): Promise<PlanRow | null> {
  return db.getFirstAsync<PlanRow>(
    `SELECT id, name, days_per_week, goal, template_key FROM training_plans
     WHERE user_id = ? AND active = 1 AND deleted_at IS NULL ORDER BY updated_at DESC LIMIT 1`,
    [LOCAL_USER_ID],
  );
}

async function sessionsOf(db: Db, planId: string): Promise<PlanSessionInfo[]> {
  const rows = await db.getAllAsync<{
    id: string;
    name: string;
    plan_slot: number;
    exercise_id: string | null;
    exercise_name: string | null;
    sets: number | null;
    rep_min: number | null;
    rep_max: number | null;
  }>(
    `SELECT t.id, t.name, t.plan_slot, te.exercise_id, e.name AS exercise_name, te.sets, te.rep_min, te.rep_max
     FROM workout_templates t
     LEFT JOIN template_exercises te ON te.template_id = t.id AND te.deleted_at IS NULL
     LEFT JOIN exercises e ON e.id = te.exercise_id
     WHERE t.user_id = ? AND t.plan_id = ? AND t.deleted_at IS NULL
     ORDER BY t.plan_slot, te.position`,
    [LOCAL_USER_ID, planId],
  );
  const sessions: PlanSessionInfo[] = [];
  for (const r of rows) {
    let s = sessions.find((x) => x.templateId === r.id);
    if (!s) {
      s = { templateId: r.id, slot: r.plan_slot, name: r.name, exercises: [], exerciseNames: [], minutes: 0 };
      sessions.push(s);
    }
    if (r.exercise_id && r.exercise_name) {
      s.exercises.push({
        exerciseId: r.exercise_id,
        name: r.exercise_name,
        sets: r.sets ?? 3,
        repMin: r.rep_min ?? 8,
        repMax: r.rep_max ?? r.rep_min ?? 12,
      });
      s.exerciseNames.push(r.exercise_name);
    }
  }
  for (const s of sessions) s.minutes = estimateMinutes(s.exercises.reduce((n, e) => n + e.sets, 0));
  return sessions;
}

/** Aktiver Plan mit der nächsten Einheit (Rotation nach der zuletzt beendeten Plan-Einheit). */
export async function getPlan(db: Db): Promise<ActivePlan | null> {
  const plan = await activePlanRow(db);
  if (!plan) return null;
  const sessions = await sessionsOf(db, plan.id);
  if (sessions.length === 0) return null;
  const last = await db.getFirstAsync<{ plan_slot: number }>(
    `SELECT t.plan_slot FROM workouts w JOIN workout_templates t ON t.id = w.template_id
     WHERE w.user_id = ? AND w.deleted_at IS NULL AND w.ended_at IS NOT NULL
       AND t.plan_id = ? AND t.deleted_at IS NULL
     ORDER BY w.started_at DESC LIMIT 1`,
    [LOCAL_USER_ID, plan.id],
  );
  // Slots sind nach dem Speichern lückenlos 0…n-1; die Position in der Liste ist maßgeblich.
  const lastIndex = last ? sessions.findIndex((s) => s.slot === last.plan_slot) : -1;
  const next = sessions[nextSlot(lastIndex < 0 ? null : lastIndex, sessions.length)];
  return {
    id: plan.id,
    name: plan.name,
    daysPerWeek: plan.days_per_week,
    goal: plan.goal,
    templateKey: plan.template_key,
    sessions,
    next,
  };
}

/** Plan als bearbeitbarer Entwurf (für den Editor oder einen Coach-Vorschlag). */
export async function getPlanDraft(db: Db, planId: string): Promise<PlanDraft | null> {
  const plan = await db.getFirstAsync<PlanRow>(
    'SELECT id, name, days_per_week, goal, template_key FROM training_plans WHERE id = ? AND deleted_at IS NULL',
    [planId],
  );
  if (!plan) return null;
  const sessions = await sessionsOf(db, planId);
  return {
    name: plan.name,
    daysPerWeek: plan.days_per_week,
    goal: plan.goal,
    templateKey: plan.template_key,
    sessions: sessions.map((s) => ({ templateId: s.templateId, name: s.name, exercises: s.exercises })),
  };
}

/**
 * Speichert einen Entwurf. Ohne planId entsteht ein neuer, aktiver Plan (der bisherige wird
 * inaktiv, bleibt aber erhalten). Einheiten behalten ihre ID, damit Verlauf und Rotation stimmen.
 * Das Wochenziel (Trainingsring) folgt den Trainingstagen des Plans.
 */
export async function savePlan(db: Db, draft: PlanDraft, planId?: string): Promise<string> {
  const problem = validateDraft(draft);
  if (problem) throw new Error(problem);
  const now = nowIso();
  const id = planId ?? newId();

  await db.withTransactionAsync(async () => {
    if (planId) {
      await db.runAsync(
        'UPDATE training_plans SET name = ?, days_per_week = ?, goal = ?, updated_at = ?, dirty = 1 WHERE id = ?',
        [draft.name.trim(), draft.daysPerWeek, draft.goal, now, id],
      );
    } else {
      await db.runAsync('UPDATE training_plans SET active = 0, updated_at = ?, dirty = 1 WHERE user_id = ? AND active = 1', [
        now,
        LOCAL_USER_ID,
      ]);
      await db.runAsync(
        'INSERT INTO training_plans (id, user_id, name, days_per_week, goal, template_key, active) VALUES (?, ?, ?, ?, ?, ?, 1)',
        [id, LOCAL_USER_ID, draft.name.trim(), draft.daysPerWeek, draft.goal, draft.templateKey],
      );
    }

    const existing = await db.getAllAsync<{ id: string }>(
      'SELECT id FROM workout_templates WHERE plan_id = ? AND deleted_at IS NULL',
      [id],
    );
    const keep = new Set(draft.sessions.map((s) => s.templateId).filter(Boolean));
    for (const { id: tid } of existing) {
      if (!keep.has(tid)) {
        await db.runAsync('UPDATE template_exercises SET deleted_at = ?, updated_at = ?, dirty = 1 WHERE template_id = ?', [now, now, tid]);
        await db.runAsync('UPDATE workout_templates SET deleted_at = ?, updated_at = ?, dirty = 1 WHERE id = ?', [now, now, tid]);
      }
    }

    for (const [slot, s] of draft.sessions.entries()) {
      let tid = s.templateId && existing.some((e) => e.id === s.templateId) ? s.templateId : null;
      if (tid) {
        await db.runAsync(
          'UPDATE workout_templates SET name = ?, notes = ?, position = ?, plan_slot = ?, updated_at = ?, dirty = 1 WHERE id = ?',
          [s.name.trim(), draft.name.trim(), slot, slot, now, tid],
        );
        await db.runAsync(
          'UPDATE template_exercises SET deleted_at = ?, updated_at = ?, dirty = 1 WHERE template_id = ? AND deleted_at IS NULL',
          [now, now, tid],
        );
      } else {
        tid = newId();
        await db.runAsync(
          'INSERT INTO workout_templates (id, user_id, name, notes, position, plan_id, plan_slot) VALUES (?, ?, ?, ?, ?, ?, ?)',
          [tid, LOCAL_USER_ID, s.name.trim(), draft.name.trim(), slot, id, slot],
        );
      }
      for (const [i, e] of s.exercises.entries()) {
        await db.runAsync(
          `INSERT INTO template_exercises (id, user_id, template_id, exercise_id, position, sets, rep_min, rep_max)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
          [newId(), LOCAL_USER_ID, tid, e.exerciseId, i, e.sets, e.repMin, e.repMax],
        );
      }
    }
  });
  await updateProfile(db, { trainingDays: draft.daysPerWeek });
  return id;
}

/** Vorlage übernehmen → neuer aktiver Plan (danach frei bearbeitbar). */
export async function adoptLibraryPlan(db: Db, key: string): Promise<string> {
  const lib = PLAN_LIBRARY.find((p) => p.key === key);
  if (!lib) throw new Error('Vorlage nicht gefunden.');
  return savePlan(db, draftFromLibrary(lib));
}

/** Plan beenden: er verschwindet aus „Heute“, die gemachten Trainings bleiben im Verlauf. */
export async function deletePlan(db: Db, planId: string): Promise<void> {
  const now = nowIso();
  await db.withTransactionAsync(async () => {
    const templates = await db.getAllAsync<{ id: string }>('SELECT id FROM workout_templates WHERE plan_id = ?', [planId]);
    for (const { id } of templates) {
      await db.runAsync('UPDATE template_exercises SET deleted_at = ?, updated_at = ?, dirty = 1 WHERE template_id = ? AND deleted_at IS NULL', [now, now, id]);
    }
    await db.runAsync('UPDATE workout_templates SET deleted_at = ?, updated_at = ?, dirty = 1 WHERE plan_id = ? AND deleted_at IS NULL', [now, now, planId]);
    await db.runAsync('UPDATE training_plans SET deleted_at = ?, active = 0, updated_at = ?, dirty = 1 WHERE id = ?', [now, now, planId]);
  });
}
