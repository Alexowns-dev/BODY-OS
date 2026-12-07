/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { averageKcal, monthGrid, monthOf, monthRange, shiftMonth } from './month-grid.ts';

describe('Monatskalender', () => {
  it('Monate wechseln, auch über den Jahreswechsel', () => {
    assert.equal(monthOf('2026-12-07'), '2026-12');
    assert.equal(shiftMonth('2026-12', 1), '2027-01');
    assert.equal(shiftMonth('2027-01', -1), '2026-12');
    assert.equal(shiftMonth('2026-03', -14), '2025-01');
    assert.deepEqual(monthRange('2026-12'), { from: '2026-12-01', to: '2027-01-01' });
  });

  it('Wochen beginnen am Montag, alle Tage genau einmal', () => {
    const dec = monthGrid('2026-12'); // 1. Dezember 2026 ist ein Dienstag
    assert.deepEqual(dec[0].slice(0, 2), [null, '2026-12-01']);
    assert.ok(dec.every((w) => w.length === 7));
    assert.equal(dec.flat().filter(Boolean).length, 31);
    assert.equal(monthGrid('2027-02').flat().filter(Boolean).length, 28);
    assert.equal(monthGrid('2028-02').flat().filter(Boolean).length, 29, 'Schaltjahr');
    assert.equal(monthGrid('2027-03')[0][0], '2027-03-01', '1. März 2027 ist ein Montag');
  });

  it('Durchschnitt nur über Tage mit Einträgen', () => {
    assert.equal(averageKcal([{ kcal: 2000 }, { kcal: 0 }, { kcal: 2200 }]), 2100);
    assert.equal(averageKcal([]), null);
  });
});
