/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { createBackup, parseBackup, restoreBackup } from './backup.ts';
import { watchCount, watchCsv } from './csv-export.ts';
import { createTestDb } from './test-db.ts';
import { clearWatchData, getWatchData, saveWatchData, sessionSpans, watchDataFor, watchMatchKeys } from './watch.ts';
import { discardWorkout } from './workouts.ts';

// Erfundene Testwerte, keine echten Messungen.
const T0 = Date.parse('2026-12-07T18:00:00Z');
const summary = { start: T0, end: T0 + 3_600_000, durationS: 3600, hrAvg: 124, hrMax: 161, hrMin: 82, kcal: 410 };
const series = { start: T0, stepS: 60, bpm: [100, 120, null, 140] };

async function seed() {
  const db = await createTestDb();
  const add = db.raw.prepare('INSERT INTO workouts (id, user_id, title, started_at, ended_at) VALUES (?, ?, ?, ?, ?)');
  add.run('a', 'local', 'TEST Oberkörper', '2026-12-07T18:00:00.000Z', '2026-12-07T19:00:00.000Z');
  add.run('b', 'local', 'TEST Beine', '2026-12-09T18:00:00.000Z', '2026-12-09T19:10:00.000Z');
  add.run('läuft', 'local', 'TEST offen', '2026-12-10T18:00:00.000Z', null);
  return db;
}

describe('Watch-Werte je Einheit', () => {
  it('liefert nur abgeschlossene Einheiten im Zeitraum', async () => {
    const db = await seed();
    const spans = await sessionSpans(db, '2026-12-07T00:00:00Z', '2026-12-08T00:00:00Z');
    assert.deepEqual(spans.map((s) => s.id), ['a']);
    assert.deepEqual((await sessionSpans(db, '2026-12-01T00:00:00Z', '2026-12-31T00:00:00Z')).map((s) => s.id), ['a', 'b']);
  });

  it('speichert, aktualisiert und entfernt Watch-Werte', async () => {
    const db = await seed();
    await saveWatchData(db, 'a', 'k1', 'Krafttraining', summary, series);
    let w = await getWatchData(db, 'a');
    assert.equal(w?.hrAvg, 124);
    assert.equal(w?.kcal, 410);
    assert.deepEqual(w?.series?.bpm, [100, 120, null, 140]);
    assert.equal((await watchMatchKeys(db, ['a', 'b'])).get('a'), 'k1');

    await saveWatchData(db, 'a', 'k2', 'Krafttraining + Rudern', { ...summary, kcal: 520 }, null);
    w = await getWatchData(db, 'a');
    assert.equal(w?.kcal, 520);
    assert.equal(w?.activity, 'Krafttraining + Rudern');
    assert.equal(w?.series, null);
    assert.equal(db.raw.prepare('SELECT COUNT(*) AS n FROM workout_health').get()?.n, 1);

    assert.equal(await clearWatchData(db, 'a'), true);
    assert.equal(await getWatchData(db, 'a'), null);
    assert.equal(await clearWatchData(db, 'a'), false);
    assert.equal((await watchMatchKeys(db, ['a'])).size, 0);

    // Wieder zugeordnet → dieselbe Zeile lebt wieder auf.
    await saveWatchData(db, 'a', 'k3', 'Krafttraining', summary, null);
    assert.equal((await getWatchData(db, 'a'))?.hrMax, 161);
  });

  it('lässt fehlende Werte leer', async () => {
    const db = await seed();
    await saveWatchData(db, 'b', 'k', 'Krafttraining', { ...summary, hrAvg: null, hrMax: null, hrMin: null, kcal: null }, null);
    const w = await getWatchData(db, 'b');
    assert.equal(w?.hrAvg, null);
    assert.equal(w?.kcal, null);
    assert.equal(w?.durationS, 3600);
  });

  it('blendet Werte gelöschter Einheiten aus', async () => {
    const db = await seed();
    await saveWatchData(db, 'a', 'k', 'Krafttraining', summary, null);
    await saveWatchData(db, 'b', 'k', 'Krafttraining', summary, null);
    await discardWorkout(db, 'a');
    assert.equal(await getWatchData(db, 'a'), null);
    assert.deepEqual([...(await watchDataFor(db, ['a', 'b'])).keys()], ['b']);
  });

  it('exportiert eine Zeile je Einheit mit Watch', async () => {
    const db = await seed();
    assert.equal(await watchCount(db), 0);
    await saveWatchData(db, 'a', 'k', 'Krafttraining', summary, series);
    assert.equal(await watchCount(db), 1);
    const lines = (await watchCsv(db)).trim().split('\r\n');
    assert.equal(lines.length, 2);
    assert.match(lines[1], /;TEST Oberkörper;Krafttraining;.*;60;124;161;410$/);
  });

  it('kommt mit der Datensicherung mit', async () => {
    const db = await seed();
    await saveWatchData(db, 'a', 'k', 'Krafttraining', summary, series);
    const backup = parseBackup(JSON.stringify(await createBackup(db, new Date('2026-12-08T10:00:00Z'))));
    const fresh = await createTestDb();
    await restoreBackup(fresh, backup);
    const w = await getWatchData(fresh, 'a');
    assert.equal(w?.hrAvg, 124);
    assert.deepEqual(w?.series?.bpm, [100, 120, null, 140]);
  });
});
