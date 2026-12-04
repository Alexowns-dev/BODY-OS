/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { exerciseSlug } from '../domain/exercise-catalog.ts';
import { parseGymBookLogs } from '../domain/gymbook.ts';
import { SAMPLE } from '../domain/gymbook.fixture.ts';
import { importGymBook, previewGymBook } from './import-gymbook.ts';
import { createTestDb } from './test-db.ts';
import { exerciseHistory, listWorkouts } from './workouts.ts';

describe('GymBook-Import (Datenbank)', () => {
  it('zeigt eine Vorschau, importiert alles als erledigt und nichts doppelt', async () => {
    const db = await createTestDb();
    const { workouts } = parseGymBookLogs(SAMPLE);
    const preview = await previewGymBook(db, workouts);
    assert.equal(preview.workouts, 2);
    assert.equal(preview.sets, 5);
    assert.equal(preview.existing, 0);
    assert.deepEqual(preview.newExercises, ['Laufband Test']);
    assert.deepEqual(preview.barbellExample, { exercise: 'Bankdrücken mit Langhantel', weightKg: 40.5, reps: 8 });

    const res = await importGymBook(db, workouts, { fileName: 'test.csv', barbellAddKg: 20 });
    assert.deepEqual(res, { added: 2, existing: 0, sets: 5, newExercises: 1 });
    const list = await listWorkouts(db);
    assert.equal(list.length, 2);
    assert.equal(list[0].title, 'Oberkörper');
    assert.equal(list[0].setCount, 3);

    // Stange eingerechnet (+20 kg), auch der „ausgelassene“ Satz zählt.
    const bench = await exerciseHistory(db, exerciseSlug('Bankdrücken mit Langhantel'));
    const weights = JSON.stringify(bench);
    assert.match(weights, /60\.5/);

    const again = await importGymBook(db, workouts, { fileName: 'test.csv' });
    assert.deepEqual(again, { added: 0, existing: 2, sets: 0, newExercises: 0 });
    assert.equal((await previewGymBook(db, workouts)).existing, 2);
    assert.equal((await listWorkouts(db)).length, 2);
  });
});
