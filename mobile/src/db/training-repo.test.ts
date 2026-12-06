/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { EXERCISE_CATALOG, exerciseSlug } from '../domain/exercise-catalog.ts';
import { createExercise, getExercise, searchExercises } from './exercises.ts';
import { deleteTemplate, listTemplates, saveTemplateFromWorkout } from './templates.ts';
import { createTestDb } from './test-db.ts';
import {
  addExercise,
  addSet,
  addWarmups,
  completeSet,
  deleteSet,
  discardWorkout,
  exerciseHistory,
  finishWorkout,
  firstWorkoutAt,
  getActiveWorkoutId,
  getWorkout,
  lastPerformance,
  listWorkouts,
  removeExercise,
  startWorkout,
  strengthOverview,
  workoutIdsBetween,
  workoutRecords,
} from './workouts.ts';

const LAT = exerciseSlug('Lat-Ziehen mit Breitem Griff');
const ROW = exerciseSlug('Rudern am Kabel Sitzend');

/** Hilfsfunktion: ein komplettes Training mit gegebenen Sätzen loggen. */
async function logWorkout(
  db: Awaited<ReturnType<typeof createTestDb>>,
  startedAt: string,
  exerciseId: string,
  sets: [number, number][],
) {
  const id = await startWorkout(db, { startedAt });
  const pos = await addExercise(db, id, exerciseId);
  let w = await getWorkout(db, id);
  const ex = w!.exercises.find((e) => e.position === pos)!;
  while (ex.sets.length < sets.length) {
    await addSet(db, id, pos);
    w = await getWorkout(db, id);
    ex.sets = w!.exercises.find((e) => e.position === pos)!.sets;
  }
  for (const [i, [weightKg, reps]] of sets.entries()) await completeSet(db, ex.sets[i]!.id, { weightKg, reps });
  await finishWorkout(db, id, new Date(Date.parse(startedAt) + 60 * 60 * 1000).toISOString());
  return id;
}

describe('Übungskatalog', () => {
  it('enthält alle 37 GymBook-Übungen mit eindeutigen IDs', async () => {
    const ids = new Set(EXERCISE_CATALOG.map((e) => e.id));
    assert.equal(ids.size, EXERCISE_CATALOG.length);
    const gymbook = [
      'Vorwärtsheben mit Kurzhanteln', 'Reverse-Flyings am Hohen Kabel', 'Seitwärtsheben mit Kugelhanteln',
      'Seitwärtsheben mit Kurzhanteln', 'Hochstemmen der Kurzhanteln', 'Flyings am Tiefen Kabel', 'Flyings mit Kurzhanteln',
      'Bankdrücken mit Kurzhanteln', 'Bankdrücken mit Langhantel', 'Liegestützen', 'Schrägbankdrücken mit Kurzhanteln',
      'Bankdrücken am Gerät Sitzend', 'Rudern mit Langhantel', 'Einarmiges Rudern mit Kurzhantel', 'Klimmzüge',
      'Lat-Ziehen mit Breitem Griff', 'Kreuzheben mit Langhantel', 'Rudern am Kabel Sitzend', 'Oberkörperheben',
      'Armstrecken am Kabel', 'Trizeps-Kickbacks', 'Abwechselnde Curls in Hammerhaltung', 'Curls in Hammerhaltung',
      'Curls mit Kurzhanteln', 'Curls mit Kurzhanteln auf Schrägbank', 'Curls mit Langhantel', 'Konzentrations-Curls',
      'Preacher-Curls am Gerät', 'Crunches', 'Sit-Ups', 'Hüftstrecken am Kabel', 'Kniebeugen mit Langhantel Vorn',
      'Beinpressen', 'Fersenheben am Gerät Sitzend', 'Fersenheben mit Langhantel Stehend', 'Jogging',
      'Fussziehen-Dehnung Hinten Stehend',
    ];
    assert.equal(gymbook.length, 37);
    const names = new Set(EXERCISE_CATALOG.map((e) => e.name));
    for (const n of gymbook) assert.ok(names.has(n), `fehlt: ${n}`);
  });

  it('ist nach der Migration in der Datenbank und durchsuchbar (Umlaute egal)', async () => {
    const db = await createTestDb();
    assert.equal((await searchExercises(db)).length, EXERCISE_CATALOG.length);
    const hits = await searchExercises(db, { query: 'rücken' });
    const firstOther = hits.findIndex((h) => h.area !== 'Rücken');
    assert.ok(firstOther > 10, 'Rückenübungen zuerst');
    assert.ok(hits.slice(firstOther).every((h) => h.area !== 'Rücken'), 'Bankdrücken etc. erst danach');
    const lat = await searchExercises(db, { query: 'lat breit' });
    assert.equal(lat[0]?.id, LAT);
    assert.ok((await searchExercises(db, { area: 'Beine' })).every((e) => e.area === 'Beine'));
  });

  it('legt eigene Übungen an und verhindert Duplikate', async () => {
    const db = await createTestDb();
    const id = await createExercise(db, { name: 'Brustpresse Hammer Strength', area: 'Brust', equipment: 'Maschine', tracking: 'weight_reps' });
    assert.equal((await getExercise(db, id))?.custom, true);
    await assert.rejects(
      () => createExercise(db, { name: 'brustpresse hammer strength', area: 'Brust', equipment: 'Maschine', tracking: 'weight_reps' }),
      /gibt es schon/,
    );
  });
});

describe('Training loggen', () => {
  it('startet, legt 3 Standardsätze an und setzt ein laufendes Training fort', async () => {
    const db = await createTestDb();
    const id = await startWorkout(db);
    assert.equal(await getActiveWorkoutId(db), id);
    assert.equal(await startWorkout(db), id, 'zweiter Start setzt das laufende Training fort');
    await addExercise(db, id, LAT);
    const w = await getWorkout(db, id);
    assert.equal(w?.exercises[0]?.name, 'Lat-Ziehen mit Breitem Griff');
    assert.equal(w?.exercises[0]?.sets.length, 3);
  });

  it('übernimmt beim nächsten Mal Satzanzahl und letzte Werte', async () => {
    const db = await createTestDb();
    await logWorkout(db, '2026-12-01T17:00:00.000Z', LAT, [[60, 13], [60, 11], [60, 9], [55, 12]]);
    const id = await startWorkout(db, { startedAt: '2026-12-04T17:00:00.000Z' });
    await addExercise(db, id, LAT);
    const w = await getWorkout(db, id);
    assert.equal(w?.exercises[0]?.sets.length, 4);
    const last = await lastPerformance(db, LAT, id);
    assert.deepEqual(last.map((s) => [s.weightKg, s.reps]), [[60, 13], [60, 11], [60, 9], [55, 12]]);
  });

  it('meldet Bestleistungen erst ab dem zweiten Training', async () => {
    const db = await createTestDb();
    const first = await startWorkout(db, { startedAt: '2026-12-01T17:00:00.000Z' });
    await addExercise(db, first, LAT);
    const s1 = (await getWorkout(db, first))!.exercises[0]!.sets[0]!;
    assert.deepEqual(await completeSet(db, s1.id, { weightKg: 60, reps: 13 }), [], 'erstes Mal = Ausgangswert');
    await finishWorkout(db, first, '2026-12-01T18:00:00.000Z');

    const second = await startWorkout(db, { startedAt: '2026-12-04T17:00:00.000Z' });
    await addExercise(db, second, LAT);
    await addSet(db, second, 0); // letztes Mal nur 1 Satz → jetzt einen zweiten ergänzen
    const sets = (await getWorkout(db, second))!.exercises[0]!.sets;
    assert.equal(sets.length, 2);
    const prs = await completeSet(db, sets[0]!.id, { weightKg: 65, reps: 10 });
    assert.deepEqual(prs.map((p) => p.kind).sort(), ['e1rm', 'weight']);
    assert.deepEqual(await completeSet(db, sets[1]!.id, { weightKg: 65, reps: 9 }), [], 'schwächer als Satz 1');
    await finishWorkout(db, second, '2026-12-04T18:00:00.000Z');

    const records = await workoutRecords(db, second);
    assert.equal(records.size, 1);
    assert.ok(records.has(sets[0]!.id));
  });

  it('beendet: leere Sätze weg, Sätze mit Werten als ausgelassen, Zusammenfassung stimmt', async () => {
    const db = await createTestDb();
    const id = await startWorkout(db, { startedAt: '2026-12-04T17:00:00.000Z' });
    await addExercise(db, id, LAT);
    const sets = (await getWorkout(db, id))!.exercises[0]!.sets;
    await completeSet(db, sets[0]!.id, { weightKg: 60, reps: 10 });
    await completeSet(db, sets[1]!.id, { weightKg: 60, reps: 8 });
    await db.runAsync('UPDATE workout_sets SET weight_kg = 60 WHERE id = ?', [sets[2]!.id]);

    const summary = await finishWorkout(db, id, '2026-12-04T17:52:00.000Z');
    assert.equal(summary.setCount, 2);
    assert.equal(summary.volumeKg, 60 * 10 + 60 * 8);
    assert.equal(summary.durationS, 52 * 60);
    const after = (await getWorkout(db, id))!.exercises[0]!.sets;
    assert.equal(after.length, 3);
    assert.equal(after[2]!.skipped, true);
    assert.equal(await getActiveWorkoutId(db), null);
  });

  it('verweigert das Beenden ohne erledigten Satz', async () => {
    const db = await createTestDb();
    const id = await startWorkout(db);
    await addExercise(db, id, LAT);
    await assert.rejects(() => finishWorkout(db, id), /Noch kein Satz erledigt/);
  });

  it('löscht Sätze und Übungen und verwirft Trainings', async () => {
    const db = await createTestDb();
    const id = await startWorkout(db);
    await addExercise(db, id, LAT);
    const rowPos = await addExercise(db, id, ROW);
    const first = (await getWorkout(db, id))!.exercises[0]!.sets[0]!;
    await deleteSet(db, first.id);
    await removeExercise(db, id, rowPos);
    const w = await getWorkout(db, id);
    assert.equal(w?.exercises.length, 1);
    assert.equal(w?.exercises[0]?.sets.length, 2);
    await discardWorkout(db, id);
    assert.equal(await getWorkout(db, id), null);
    assert.equal(await getActiveWorkoutId(db), null);
  });

  it('Verlauf: neueste zuerst, Übungshistorie pro Einheit', async () => {
    const db = await createTestDb();
    await logWorkout(db, '2026-11-01T17:00:00.000Z', LAT, [[55, 14]]);
    await logWorkout(db, '2026-11-08T17:00:00.000Z', LAT, [[60, 12]]);
    const list = await listWorkouts(db);
    assert.deepEqual(list.map((w) => w.startedAt.slice(0, 10)), ['2026-11-08', '2026-11-01']);
    const hist = await exerciseHistory(db, LAT);
    assert.equal(hist.length, 2);
    assert.equal(hist[0]?.sets[0]?.weightKg, 60);
  });
});

describe('Vorlagen', () => {
  it('speichert ein Training als Vorlage und startet daraus mit gleicher Satzanzahl', async () => {
    const db = await createTestDb();
    const wid = await startWorkout(db, { startedAt: '2026-12-01T17:00:00.000Z' });
    await addExercise(db, wid, LAT);
    await addExercise(db, wid, ROW);
    const w = (await getWorkout(db, wid))!;
    for (const s of w.exercises[0]!.sets) await completeSet(db, s.id, { weightKg: 60, reps: 10 });
    await completeSet(db, w.exercises[1]!.sets[0]!.id, { weightKg: 50, reps: 12 });
    await finishWorkout(db, wid, '2026-12-01T18:00:00.000Z');

    const tid = await saveTemplateFromWorkout(db, wid, 'Oberkörper');
    const templates = await listTemplates(db);
    assert.deepEqual(templates[0]?.exerciseNames, ['Lat-Ziehen mit Breitem Griff', 'Rudern am Kabel Sitzend']);

    const next = await startWorkout(db, { templateId: tid });
    const started = (await getWorkout(db, next))!;
    assert.equal(started.title, 'Oberkörper');
    assert.deepEqual(started.exercises.map((e) => e.sets.length), [3, 1]);

    await deleteTemplate(db, tid);
    assert.equal((await listTemplates(db)).length, 0);
  });
});

describe('Kraft-Übersicht', () => {
  it('zeigt Start, letzten Stand und Bestwert pro Übung', async () => {
    const db = await createTestDb();
    await logWorkout(db, '2026-11-01T17:00:00.000Z', LAT, [[50, 10], [55, 6]]);
    await logWorkout(db, '2026-11-08T17:00:00.000Z', LAT, [[60, 10]]);
    await logWorkout(db, '2026-11-15T17:00:00.000Z', LAT, [[57.5, 10]]);
    await logWorkout(db, '2026-11-02T17:00:00.000Z', ROW, [[40, 12]]);

    const [lat, row] = await strengthOverview(db);
    assert.equal(lat.exerciseId, LAT); // zuletzt trainiert zuerst
    assert.equal(lat.sessions, 3);
    assert.ok(Math.abs(lat.firstE1rm - 50 * (1 + 10 / 30)) < 1e-9); // bester Satz der ersten Einheit
    assert.ok(Math.abs(lat.bestE1rm - 80) < 1e-9);
    assert.ok(Math.abs(lat.lastE1rm - 57.5 * (1 + 10 / 30)) < 1e-9);
    assert.equal(row.exerciseId, ROW);
  });

  it('setzt Aufwärmsätze vor die Arbeitssätze', async () => {
    const db = await createTestDb();
    const id = await startWorkout(db);
    const pos = await addExercise(db, id, LAT);
    await addWarmups(db, id, pos, [
      { weightKg: 30, reps: 8 },
      { weightKg: 45, reps: 4 },
    ]);
    const ex = (await getWorkout(db, id))!.exercises.find((e) => e.position === pos)!;
    assert.deepEqual(
      ex.sets.slice(0, 3).map((s) => [s.setType, s.weightKg, s.reps]),
      [
        ['warmup', 30, 8],
        ['warmup', 45, 4],
        ['work', null, null],
      ],
    );
  });
});

describe('Verlauf für den Coach', () => {
  it('findet Einheiten im Zeitraum (neueste zuerst) und die erste Einheit', async () => {
    const db = await createTestDb();
    assert.equal(await firstWorkoutAt(db), null);
    const a = await logWorkout(db, '2026-11-03T08:00:00.000Z', LAT, [[50, 10]]);
    const b = await logWorkout(db, '2026-11-10T08:00:00.000Z', ROW, [[60, 8]]);
    await logWorkout(db, '2026-11-20T08:00:00.000Z', LAT, [[52.5, 10]]);
    assert.deepEqual(await workoutIdsBetween(db, '2026-11-01T00:00:00.000Z', '2026-11-15T00:00:00.000Z'), [b, a]);
    assert.deepEqual(await workoutIdsBetween(db, '2026-11-01T00:00:00.000Z', '2026-12-01T00:00:00.000Z', 1).then((x) => x.length), 1);
    assert.equal(await firstWorkoutAt(db), '2026-11-03T08:00:00.000Z');
  });
});
