/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { healthCsv } from './csv-export.ts';
import { getSleep, getSleepDetail, getSteps, healthDays, importHealthDays, setSleep } from './health.ts';
import { EMPTY_PROFILE, getProfile, updateProfile } from './profile.ts';
import { createTestDb } from './test-db.ts';
import {
  addWeight,
  dayToMeasuredAt,
  deleteWeight,
  getWeight,
  importHealthWeights,
  importWeights,
  listWeights,
  setWeightHealthUuid,
  toDaily,
} from './weights.ts';

// Erfundene Testwerte – keine echten Messungen.
describe('Gewichte', () => {
  it('speichert, listet, löscht (soft) und fasst pro Tag zusammen', async () => {
    const db = await createTestDb();
    await addWeight(db, 100.456, dayToMeasuredAt('2026-01-01'));
    const id = await addWeight(db, 99, dayToMeasuredAt('2026-01-02'));
    await addWeight(db, 101, dayToMeasuredAt('2026-01-02'));

    let entries = await listWeights(db);
    assert.equal(entries.length, 3);
    assert.equal(entries[0].kg, 100.46); // auf 10 g gerundet
    assert.equal(entries[0].day, '2026-01-01');
    assert.deepEqual(toDaily(entries).map((d) => d.kg), [100.46, 100]);

    await deleteWeight(db, id);
    entries = await listWeights(db);
    assert.equal(entries.length, 2);
    const raw = db.raw.prepare('SELECT deleted_at FROM body_weights WHERE id = ?').get(id) as { deleted_at: string };
    assert.ok(raw.deleted_at, 'Datensatz bleibt für den Sync erhalten');
  });

  it('lehnt unplausible Werte ab', async () => {
    const db = await createTestDb();
    await assert.rejects(addWeight(db, 5), /zwischen 20 und 400/);
    await assert.rejects(addWeight(db, Number.NaN), /zwischen 20 und 400/);
  });

  it('importiert ohne Doppelungen', async () => {
    const db = await createTestDb();
    await addWeight(db, 100, dayToMeasuredAt('2026-01-01'));
    const rows = [
      { day: '2026-01-01', kg: 101 },
      { day: '2026-01-02', kg: 100.5 },
    ];
    assert.deepEqual(await importWeights(db, rows), { added: 1, existing: 1 });
    assert.deepEqual(await importWeights(db, rows), { added: 0, existing: 2 });
    const entries = await listWeights(db);
    assert.equal(entries.length, 2);
    assert.equal(entries[1].source, 'import_happyscale');
  });
});

describe('Profil', () => {
  it('legt das Profil bei Bedarf an und ändert nur übergebene Felder', async () => {
    const db = await createTestDb();
    assert.deepEqual(await getProfile(db), EMPTY_PROFILE);
    await updateProfile(db, { goalWeightKg: 95, sex: 'male', activity: 'moderate' });
    await updateProfile(db, { heightCm: 185, weeklyRateKg: -0.5 });
    let p = await getProfile(db);
    assert.equal(p.goalWeightKg, 95);
    assert.equal(p.heightCm, 185);
    assert.equal(p.sex, 'male');
    assert.equal(p.activity, 'moderate');
    assert.equal(p.weeklyRateKg, -0.5);
    await updateProfile(db, { goalWeightKg: null });
    p = await getProfile(db);
    assert.equal(p.goalWeightKg, null);
    assert.equal(p.heightCm, 185);
    await assert.rejects(updateProfile(db, { goalWeightKg: 10 }), /Zielgewicht/);
    await assert.rejects(updateProfile(db, { restSeconds: 5 }), /Pause/);
    await updateProfile(db, { name: '  Test  ' });
    assert.equal((await getProfile(db)).name, 'Test');
    await updateProfile(db, { name: ' ' });
    assert.equal((await getProfile(db)).name, null);
  });
});


describe('Schlaf', () => {
  it('speichert, ändert und löscht – ohne Wert bleibt null statt 0', async () => {
    const db = await createTestDb();
    assert.equal(await getSleep(db, '2026-12-04'), null);
    await setSleep(db, '2026-12-04', 435);
    await setSleep(db, '2026-12-04', 450);
    assert.equal(await getSleep(db, '2026-12-04'), 450);
    await setSleep(db, '2026-12-04', null);
    assert.equal(await getSleep(db, '2026-12-04'), null);
    await assert.rejects(setSleep(db, '2026-12-04', 2000), /Schlafdauer/);
  });
});

describe('Apple Health', () => {
  // Erfundene Testwerte.
  const night = { minutes: 420, deepMin: 60, remMin: 90, coreMin: 270, awakeMin: 10, start: '2026-12-03T22:30:00.000Z', end: '2026-12-04T05:40:00.000Z' };

  it('übernimmt Tageswerte und aktualisiert sie beim nächsten Abgleich', async () => {
    const db = await createTestDb();
    assert.equal(await importHealthDays(db, [{ day: '2026-12-04', steps: 4000.4, restingHr: 61.6, hrvMs: 48.44, sleep: night }]), 1);
    await importHealthDays(db, [{ day: '2026-12-04', steps: 9000 }]);
    const [d] = await healthDays(db, '2026-12-01', '2026-12-05');
    assert.deepEqual(
      [d.steps, d.restingHr, d.hrvMs, d.sleepMinutes, d.deepMin, d.remMin],
      [9000, 62, 48.4, 420, 60, 90],
    );
    assert.equal(await getSteps(db, '2026-12-04'), 9000);
    const csv = await healthCsv(db);
    assert.match(csv, /2026-12-04;7;1;1,5;4,5;0,17;.*;Apple Health;9000;;62;48,4/);
  });

  it('selbst eingetragener Schlaf hat Vorrang; Löschen gibt den Tag wieder frei', async () => {
    const db = await createTestDb();
    await importHealthDays(db, [{ day: '2026-12-04', sleep: night }]);
    await setSleep(db, '2026-12-04', 480);
    await importHealthDays(db, [{ day: '2026-12-04', sleep: night }]);
    const own = await getSleepDetail(db, '2026-12-04');
    assert.deepEqual([own?.minutes, own?.manual, own?.deepMin], [480, true, null]);
    await setSleep(db, '2026-12-04', null);
    await importHealthDays(db, [{ day: '2026-12-04', sleep: night }]);
    const back = await getSleepDetail(db, '2026-12-04');
    assert.deepEqual([back?.minutes, back?.manual, back?.deepMin], [420, false, 60]);
  });

  it('legt keine leeren Tage an', async () => {
    const db = await createTestDb();
    assert.equal(await importHealthDays(db, [{ day: '2026-12-04', steps: null }]), 0);
    assert.deepEqual(await healthDays(db, '2026-12-01', '2026-12-05'), []);
  });
});

describe('Gewicht aus Apple Health', () => {
  // Erfundene Testwerte.
  it('übernimmt Waagen-Messungen ohne Doppelungen', async () => {
    const db = await createTestDb();
    const own = await addWeight(db, 90, '2026-12-04T06:00:00.000Z');
    await setWeightHealthUuid(db, own, 'HK-OWN');
    const list = [
      { uuid: 'HK-OWN', measuredAt: '2026-12-04T06:00:00.000Z', kg: 90 },
      { uuid: 'HK-TIPP', measuredAt: '2026-12-04T06:05:00.000Z', kg: 90.05 },
      { uuid: 'HK-SCALE', measuredAt: '2026-12-05T06:10:00.000Z', kg: 89.6 },
    ];
    assert.equal(await importHealthWeights(db, list), 1);
    assert.equal(await importHealthWeights(db, list), 0);
    const all = await listWeights(db);
    assert.deepEqual(all.map((w) => [w.kg, w.source]), [[90, 'manual'], [89.6, 'healthkit']]);
    assert.equal((await getWeight(db, own))?.healthUuid, 'HK-OWN');
  });

  it('holt eine in BODY OS gelöschte Messung nicht zurück', async () => {
    const db = await createTestDb();
    await importHealthWeights(db, [{ uuid: 'HK-1', measuredAt: '2026-12-05T06:00:00.000Z', kg: 88 }]);
    const [w] = await listWeights(db);
    await deleteWeight(db, w.id);
    assert.equal(await importHealthWeights(db, [{ uuid: 'HK-1', measuredAt: '2026-12-05T06:00:00.000Z', kg: 88 }]), 0);
    assert.equal((await listWeights(db)).length, 0);
  });
});
