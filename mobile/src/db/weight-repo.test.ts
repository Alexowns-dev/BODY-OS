/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { getSleep, setSleep } from './health.ts';
import { EMPTY_PROFILE, getProfile, updateProfile } from './profile.ts';
import { createTestDb } from './test-db.ts';
import { addWeight, dayToMeasuredAt, deleteWeight, importWeights, listWeights, toDaily } from './weights.ts';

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
