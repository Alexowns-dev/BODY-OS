/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { exerciseSlug } from '../domain/exercise-catalog.ts';
import {
  BACKUP_TABLES,
  backupFileName,
  createBackup,
  createRescueBackup,
  parseBackup,
  restoreBackup,
  summarizeBackup,
} from './backup.ts';
import { LATEST_VERSION } from './migrations.ts';
import { foodCsv, toCsv, trainingCsv, weightsCsv } from './csv-export.ts';
import { searchBls } from '../domain/bls.ts';
import { addFoodEntry, addQuickEntry, dayTotals, getFood, saveBlsFood, saveFood } from './food.ts';
import { adoptLibraryPlan } from './plan.ts';
import { updateProfile } from './profile.ts';
import { createTestDb } from './test-db.ts';
import { addWeight } from './weights.ts';
import { addExercise, completeSet, finishWorkout, getWorkout, startWorkout } from './workouts.ts';

// Erfundene Testwerte – keine echten Messungen.
async function filledDb() {
  const db = await createTestDb();
  await updateProfile(db, { name: 'Test', trainingDays: 2 });
  await adoptLibraryPlan(db, 'full2');
  await addWeight(db, 100.4, '2026-01-02T07:00:00.000Z');
  await addWeight(db, 99.8, '2026-01-03T07:00:00.000Z');
  await addQuickEntry(db, { name: 'Test; "Riegel"', kcal: 250, proteinG: 20, meal: 'snack', day: '2026-01-02' });
  const w = await startWorkout(db, { startedAt: '2026-01-02T17:00:00.000Z' });
  await addExercise(db, w, exerciseSlug('Beinpressen'));
  const set = (await getWorkout(db, w))!.exercises[0].sets[0];
  await completeSet(db, set.id, { weightKg: 82.5, reps: 12 });
  await finishWorkout(db, w, '2026-01-02T18:00:00.000Z');
  return db;
}

describe('Datensicherung', () => {
  it('sichert und stellt alles wieder her', async () => {
    const src = await filledDb();
    const backup = await createBackup(src);
    const text = JSON.stringify(backup);

    const parsed = parseBackup(text);
    assert.deepEqual({ ...summarizeBackup(parsed), exportedAt: '' }, { weights: 2, workouts: 1, foodEntries: 1, exportedAt: '' });

    const dst = await createTestDb();
    await addWeight(dst, 70, '2026-02-01T07:00:00.000Z'); // wird ersetzt
    await restoreBackup(dst, parsed);
    const again = await createBackup(dst);
    for (const t of Object.keys(backup.tables) as (keyof typeof backup.tables)[]) {
      assert.equal(again.tables[t]?.length, backup.tables[t]?.length, t);
    }
    assert.deepEqual(again.tables.workout_sets, backup.tables.workout_sets);
    assert.equal(dst.raw.prepare('PRAGMA foreign_key_check').all().length, 0);
  });

  it('Rundlauf mit neuen Lebensmitteln: BLS und Nährwert-Foto bleiben samt Ballaststoffen und Herkunft erhalten', async () => {
    const src = await createTestDb();
    const oats = await saveBlsFood(src, searchBls('haferflocken', 1)[0]);
    const bar = await saveFood(
      src,
      { name: 'TEST Riegel', brand: null, barcode: '2999999999990', per100: { kcal: 400, protein: 30, carbs: 35, fat: 15, fiber: 5 }, portions: [{ label: '1 Portion (45 g)', grams: 45 }], unit: 'g' },
      'label_photo',
    );
    await addFoodEntry(src, { foodId: oats, grams: 60, meal: 'breakfast', day: '2026-01-05' });
    await addFoodEntry(src, { foodId: bar, grams: 45, meal: 'snack', day: '2026-01-05' });
    const before = await dayTotals(src, '2026-01-05');

    const dst = await createTestDb();
    await restoreBackup(dst, parseBackup(JSON.stringify(await createBackup(src))));
    assert.deepEqual(await dayTotals(dst, '2026-01-05'), before);
    assert.deepEqual(await getFood(dst, bar), await getFood(src, bar));
    assert.deepEqual(await getFood(dst, oats), await getFood(src, oats));
    // Nach dem Wiederherstellen legt erneutes Antippen kein Doppel an.
    assert.equal(await saveBlsFood(dst, searchBls('haferflocken', 1)[0]), oats);
  });

  it('Notfall-Sicherung: gleicher Inhalt wie die normale Sicherung', async () => {
    const db = await filledDb();
    const normal = await createBackup(db, new Date('2026-01-04T10:00:00.000Z'));
    const rescue = await createRescueBackup(db, new Date('2026-01-04T10:00:00.000Z'));
    assert.deepEqual(rescue, normal);
  });

  it('Notfall-Sicherung nach gescheitertem Update: echter Stand, fehlende Tabellen bleiben weg, Einspielen klappt', async () => {
    const src = await filledDb();
    // So sähe eine Datenbank aus, deren Update auf eine spätere Version abgebrochen ist.
    src.raw.exec(`DROP TABLE supplement_intakes; PRAGMA user_version = ${LATEST_VERSION - 2};`);
    const b = await createRescueBackup(src);
    assert.equal(b.dbVersion, LATEST_VERSION - 2);
    assert.equal(b.tables.supplement_intakes, undefined);
    assert.equal(summarizeBackup(b).weights, 2);

    const dst = await createTestDb();
    await restoreBackup(dst, parseBackup(JSON.stringify(b)));
    const n = (t: string) => (dst.raw.prepare(`SELECT COUNT(*) AS n FROM ${t} WHERE deleted_at IS NULL`).get() as { n: number }).n;
    assert.equal(n('body_weights'), 2);
    assert.equal(n('workouts'), 1);
  });

  it('sichert jede Tabelle der Datenbank', async () => {
    const db = await createTestDb();
    const tables = (db.raw.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'").all() as { name: string }[])
      .map((t) => t.name)
      .sort();
    assert.deepEqual([...BACKUP_TABLES].sort(), tables);
  });

  it('ältere Sicherung: Datenkorrekturen späterer Versionen werden nachgeholt', async () => {
    const src = await createTestDb();
    await addFoodEntry(src, { foodId: 'basic_haferflocken', grams: 60, meal: 'breakfast', day: '2026-01-05' });
    src.raw.prepare("INSERT INTO health_daily (id, user_id, day, sleep_minutes) VALUES ('h1', 'local', '2026-01-05', 420)").run();
    const b = await createBackup(src);
    // So sah eine Sicherung von Version 8 aus: Getränke in g, keine Ballaststoffe, kein „selbst eingetragen“.
    b.dbVersion = 8;
    for (const f of b.tables.foods ?? []) Object.assign(f, { unit: 'g', fiber_100: null });
    for (const e of b.tables.food_entries ?? []) e.fiber_g = null;
    for (const h of b.tables.health_daily ?? []) h.sleep_manual = 0;

    const dst = await createTestDb();
    await restoreBackup(dst, parseBackup(JSON.stringify(b)));
    const milk = dst.raw.prepare("SELECT unit FROM foods WHERE id = 'basic_milch_1_5'").get() as { unit: string } | undefined;
    const oats = dst.raw.prepare("SELECT fiber_100 FROM foods WHERE id = 'basic_haferflocken'").get() as { fiber_100: number };
    const entry = dst.raw.prepare('SELECT fiber_g FROM food_entries').get() as { fiber_g: number };
    const sleep = dst.raw.prepare("SELECT sleep_manual FROM health_daily WHERE id = 'h1'").get() as { sleep_manual: number };
    assert.equal(milk?.unit, 'ml');
    assert.equal(oats.fiber_100, 10);
    assert.equal(entry.fiber_g, 6);
    assert.equal(sleep.sleep_manual, 1);
  });

  it('sehr alte, leere Sicherung: Übungen und Grundnahrungsmittel sind danach wieder da', async () => {
    const dst = await createTestDb();
    await restoreBackup(dst, parseBackup('{"app":"BODY OS","format":1,"dbVersion":1,"tables":{}}'));
    const n = (t: string) => (dst.raw.prepare(`SELECT COUNT(*) AS n FROM ${t}`).get() as { n: number }).n;
    const fresh = await createTestDb();
    const m = (t: string) => (fresh.raw.prepare(`SELECT COUNT(*) AS n FROM ${t}`).get() as { n: number }).n;
    assert.equal(n('exercises'), m('exercises'));
    assert.equal(n('foods'), m('foods'));
  });

  it('lehnt fremde oder neuere Dateien verständlich ab', () => {
    assert.throws(() => parseBackup('kein json'), /keine BODY-OS-Sicherung/);
    assert.throws(() => parseBackup('{"app":"X"}'), /keine BODY-OS-Sicherung/);
    assert.throws(() => parseBackup('{"app":"BODY OS","format":1,"dbVersion":999,"tables":{}}'), /neueren App-Version/);
    assert.throws(() => parseBackup('{"app":"BODY OS","format":1,"dbVersion":1,"tables":{"evil":[]}}'), /Unbekannter Inhalt/);
  });

  it('nimmt Einstellungen mit – ältere Sicherungen ohne Einstellungen gehen weiter', async () => {
    const db = await createTestDb();
    const withSettings = await createBackup(db, new Date(), { rings: ['kcal'] });
    assert.deepEqual(parseBackup(JSON.stringify(withSettings)).settings, { rings: ['kcal'] });
    const old = await createBackup(db);
    assert.equal('settings' in old, false);
    assert.equal(parseBackup(JSON.stringify(old)).settings, undefined);
    assert.throws(
      () => parseBackup('{"app":"BODY OS","format":1,"dbVersion":1,"tables":{},"settings":[1]}'),
      /Einstellungen in der Sicherung/,
    );
  });

  it('benennt die Datei nach dem Datum', () => {
    assert.equal(backupFileName(new Date(2026, 11, 4)), 'BODY-OS-Sicherung-2026-12-04.json');
  });
});

describe('CSV-Export', () => {
  it('schreibt deutsches CSV mit Semikolon, Dezimalkomma und Escaping', async () => {
    assert.equal(toCsv(['a', 'b'], [[1.5, 'x;y']]), '﻿a;b\r\n1,5;"x;y"\r\n');
    // Formeln aus fremden Namen werden zu Text; echte negative Zahlen bleiben Zahlen.
    assert.equal(toCsv(['a', 'b', 'c'], [['=HYPERLINK("x")', -0.5, '@SUM']]), '﻿a;b;c\r\n"\'=HYPERLINK(""x"")";-0,5;\'@SUM\r\n');
    const db = await filledDb();
    const weights = (await weightsCsv(db)).split('\r\n');
    assert.equal(weights.length, 4);
    assert.match(weights[1], /;100,4;;$/);
    const training = (await trainingCsv(db)).split('\r\n');
    assert.match(training[1], /;Training;Beinpressen;1;Arbeitssatz;82,5;12;;;$/);
    assert.match(await foodCsv(db), /2026-01-02;Snack;"Test; ""Riegel""";;250;20;0;0/);
  });
});
