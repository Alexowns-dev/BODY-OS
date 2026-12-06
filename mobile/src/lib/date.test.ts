/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { dayParam, formatDayLong, formatDayShort, toDayKey } from './date.ts';

describe('date', () => {
  it('nimmt aus Links nur echte Tage, sonst heute', () => {
    const now = new Date(2026, 11, 6, 12);
    assert.equal(dayParam('2026-12-01', now), '2026-12-01');
    assert.equal(dayParam('2026-02-30', now), '2026-12-06');
    assert.equal(dayParam('quatsch', now), '2026-12-06');
    assert.equal(dayParam(undefined, now), '2026-12-06');
    assert.equal(dayParam(['2026-12-01'], now), '2026-12-06');
  });

  it('formatiert deutsch', () => {
    assert.equal(formatDayLong(new Date(2026, 11, 4)), 'Freitag, 4. Dezember');
  });

  it('kurzes Datum: Jahr nur, wenn nicht das laufende', () => {
    const now = new Date(2026, 11, 4);
    assert.equal(formatDayShort(new Date(2026, 11, 4), now), 'Fr., 4. Dez.');
    assert.equal(formatDayShort(new Date(2024, 7, 12), now), 'Mo., 12. Aug. 2024');
  });

  it('nutzt den lokalen Kalendertag, auch spät abends', () => {
    assert.equal(toDayKey(new Date(2026, 11, 4, 23, 30)), '2026-12-04');
    assert.equal(toDayKey(new Date(2026, 0, 9, 0, 5)), '2026-01-09');
  });
});
