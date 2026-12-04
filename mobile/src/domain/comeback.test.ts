/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { comebackProgress, weekStart } from './comeback.ts';

describe('Comeback', () => {
  it('startet nach der letzten langen Pause und zählt Trainings pro Woche', () => {
    const c = comebackProgress(['2024-03-01', '2024-03-04', '2026-11-16', '2026-11-18', '2026-11-25', '2026-12-03'], '2026-12-04');
    assert.ok(c);
    assert.equal(c.startDay, '2026-11-16');
    assert.equal(c.week, 3);
    assert.deepEqual(c.perWeek.slice(0, 4), [2, 1, 1, 0]);
  });

  it('kein Comeback ohne Training oder nach erneuter langer Pause', () => {
    assert.equal(comebackProgress([], '2026-12-04'), null);
    assert.equal(comebackProgress(['2026-10-01'], '2026-12-04'), null);
  });

  it('bleibt nach 12 Wochen bei Woche 12', () => {
    const days = Array.from({ length: 30 }, (_, i) => `2026-0${1 + Math.floor(i / 10)}-${String((i % 10) * 2 + 1).padStart(2, '0')}`);
    assert.equal(comebackProgress(days, '2026-04-05')?.week, 12);
  });

  it('Wochenstart ist Montag', () => {
    assert.equal(weekStart('2026-12-04'), '2026-11-30'); // Freitag
    assert.equal(weekStart('2026-11-30'), '2026-11-30');
    assert.equal(weekStart('2026-12-06'), '2026-11-30'); // Sonntag
  });
});
