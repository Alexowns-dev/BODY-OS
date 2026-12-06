import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  addSupplement,
  deleteSupplement,
  listSupplements,
  supplementDays,
  takeSupplement,
  untakeSupplement,
  updateSupplement,
} from './supplements.ts';
import { createTestDb } from './test-db.ts';

// Erfundene Beispiele – keine echten Daten.
describe('Supplements', () => {
  it('anlegen, abhaken, zuletzt genommen', async () => {
    const db = await createTestDb();
    const d3 = await addSupplement(db, '  D3 + K2 ', '1 Tropfen');
    const crea = await addSupplement(db, 'Kreatin', '');
    await assert.rejects(addSupplement(db, ' ', null), /Namen/);

    let list = await listSupplements(db, '2026-12-05');
    assert.deepEqual(
      list.map((s) => [s.name, s.dose, s.lastTakenAt, s.takenOnDay]),
      [
        ['D3 + K2', '1 Tropfen', null, null],
        ['Kreatin', null, null, null],
      ],
    );

    const morning = new Date(2026, 11, 5, 8, 15);
    await takeSupplement(db, d3, '2026-12-05', morning);
    await takeSupplement(db, d3, '2026-12-05', new Date(2026, 11, 5, 20, 0)); // doppelt zählt nicht
    await takeSupplement(db, d3, '2026-12-03', morning); // nachgetragen → mittags an dem Tag
    list = await listSupplements(db, '2026-12-05');
    assert.equal(list[0].takenOnDay, morning.toISOString());
    assert.equal(list[0].lastTakenAt, morning.toISOString());
    assert.equal((await listSupplements(db, '2026-12-03'))[0].takenOnDay, new Date(2026, 11, 3, 12).toISOString());

    await untakeSupplement(db, d3, '2026-12-05');
    list = await listSupplements(db, '2026-12-05');
    assert.equal(list[0].takenOnDay, null);
    assert.equal(list[0].lastTakenAt, new Date(2026, 11, 3, 12).toISOString());

    await takeSupplement(db, crea, '2026-12-04', morning);
    const week = await supplementDays(db, '2026-11-29', '2026-12-05');
    assert.deepEqual(
      week.map((w) => [w.name, w.days]),
      [
        ['D3 + K2', 1],
        ['Kreatin', 1],
      ],
    );

    await updateSupplement(db, crea, 'Kreatin Monohydrat', '5 g');
    await deleteSupplement(db, d3);
    list = await listSupplements(db, '2026-12-05');
    assert.deepEqual(list.map((s) => [s.name, s.dose]), [['Kreatin Monohydrat', '5 g']]);
  });
});
