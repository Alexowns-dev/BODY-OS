/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { planFor } from '../domain/plan.ts';
import { ensurePlan, getPlan } from './plan.ts';
import { listTemplates } from './templates.ts';
import { createTestDb } from './test-db.ts';
import { completeSet, discardWorkout, finishWorkout, getWorkout, startWorkout } from './workouts.ts';

describe('Trainingsplan', () => {
  it('legt den Plan an und rotiert nach beendeten Einheiten', async () => {
    const db = await createTestDb();
    assert.equal(await getPlan(db), null);
    await ensurePlan(db, 3);
    let plan = await getPlan(db);
    assert.equal(plan?.sessions.length, 3);
    assert.equal(plan?.next.name, 'Ganzkörper A');
    assert.ok(plan!.next.minutes > 0);
    // Plan-Vorlagen erscheinen nicht bei den eigenen Vorlagen.
    assert.equal((await listTemplates(db)).length, 0);

    const id = await startWorkout(db, { templateId: plan!.next.templateId });
    const w = await getWorkout(db, id);
    assert.equal(w?.exercises.length, planFor(3).sessions[0].exercises.length);
    assert.equal(w?.exercises[0].repMin, 10);
    assert.equal(w?.exercises[0].repMax, 15);
    // Läuft noch → nächste Einheit bleibt A.
    assert.equal((await getPlan(db))?.next.name, 'Ganzkörper A');
    await completeSet(db, w!.exercises[0].sets[0].id, { weightKg: 80, reps: 12 });
    await finishWorkout(db, id);
    plan = await getPlan(db);
    assert.equal(plan?.next.name, 'Ganzkörper B');

    // Verworfene Einheit zählt nicht.
    const b = await startWorkout(db, { templateId: plan!.next.templateId });
    await discardWorkout(db, b);
    assert.equal((await getPlan(db))?.next.name, 'Ganzkörper B');
  });

  it('wechselt den Plan, wenn sich die Trainingstage ändern', async () => {
    const db = await createTestDb();
    await ensurePlan(db, 2);
    const first = await getPlan(db);
    await ensurePlan(db, 2);
    assert.equal((await getPlan(db))?.next.templateId, first?.next.templateId);
    await ensurePlan(db, 4);
    const plan = await getPlan(db);
    assert.equal(plan?.key, 'ul4');
    assert.deepEqual(
      plan?.sessions.map((s) => s.name),
      ['Oberkörper A', 'Unterkörper A', 'Oberkörper B', 'Unterkörper B'],
    );
  });
});
