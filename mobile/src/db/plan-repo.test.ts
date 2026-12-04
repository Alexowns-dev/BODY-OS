/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { exerciseSlug } from '../domain/exercise-catalog.ts';
import { adoptLibraryPlan, deletePlan, getPlan, getPlanDraft, savePlan } from './plan.ts';
import { getProfile } from './profile.ts';
import { listTemplates } from './templates.ts';
import { createTestDb } from './test-db.ts';
import { completeSet, finishWorkout, getWorkout, listWorkouts, startWorkout } from './workouts.ts';

async function train(db: Awaited<ReturnType<typeof createTestDb>>, templateId: string) {
  const id = await startWorkout(db, { templateId });
  const w = await getWorkout(db, id);
  await completeSet(db, w!.exercises[0].sets[0].id, { weightKg: 50, reps: 10 });
  await finishWorkout(db, id);
  return w!;
}

describe('Trainingspläne', () => {
  it('Vorlage übernehmen, rotieren, Wochenziel folgt dem Plan', async () => {
    const db = await createTestDb();
    assert.equal(await getPlan(db), null);
    await adoptLibraryPlan(db, 'full3');
    let plan = await getPlan(db);
    assert.equal(plan?.sessions.length, 3);
    assert.equal(plan?.next.name, 'Ganzkörper A');
    assert.equal((await getProfile(db)).trainingDays, 3);
    assert.equal((await listTemplates(db)).length, 0, 'Plan-Einheiten sind keine eigenen Vorlagen');

    const w = await train(db, plan!.next.templateId);
    assert.equal(w.exercises[0].repMin, 10);
    plan = await getPlan(db);
    assert.equal(plan?.next.name, 'Ganzkörper B');
  });

  it('eigenen Plan erstellen und bearbeiten – Rotation und Verlauf bleiben', async () => {
    const db = await createTestDb();
    const bench = { exerciseId: exerciseSlug('Bankdrücken am Gerät Sitzend'), name: 'Bankdrücken am Gerät Sitzend', sets: 3, repMin: 8, repMax: 12 };
    const legs = { exerciseId: exerciseSlug('Beinpressen'), name: 'Beinpressen', sets: 4, repMin: 10, repMax: 15 };
    const id = await savePlan(db, {
      name: 'Test-Plan',
      daysPerWeek: 2,
      goal: null,
      templateKey: null,
      sessions: [
        { name: 'Oben', exercises: [bench] },
        { name: 'Unten', exercises: [legs] },
      ],
    });
    let plan = await getPlan(db);
    await train(db, plan!.next.templateId); // „Oben“ erledigt
    assert.equal((await getPlan(db))?.next.name, 'Unten');

    const draft = (await getPlanDraft(db, id))!;
    draft.name = 'Test-Plan 2';
    draft.sessions[1].exercises[0].sets = 5;
    draft.sessions.push({ name: 'Extra', exercises: [bench] });
    await savePlan(db, draft, id);
    plan = await getPlan(db);
    assert.equal(plan?.name, 'Test-Plan 2');
    assert.deepEqual(plan?.sessions.map((s) => s.name), ['Oben', 'Unten', 'Extra']);
    assert.equal(plan?.sessions[1].exercises[0].sets, 5);
    assert.equal(plan?.next.name, 'Unten', 'Rotation bleibt nach dem Bearbeiten erhalten');

    // Neuer Plan ersetzt den aktiven, alte Trainings bleiben.
    await adoptLibraryPlan(db, 'ul4');
    assert.equal((await getPlan(db))?.name, 'Oberkörper / Unterkörper');
    assert.equal((await listWorkouts(db)).length, 1);

    await deletePlan(db, (await getPlan(db))!.id);
    assert.equal(await getPlan(db), null);
    assert.equal((await listWorkouts(db)).length, 1);
  });

  it('lehnt ungültige Pläne ab', async () => {
    const db = await createTestDb();
    await assert.rejects(savePlan(db, { name: '', daysPerWeek: 3, goal: null, templateKey: null, sessions: [] }), /Namen/);
  });
});
