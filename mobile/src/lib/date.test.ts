/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { formatDayLong, toDayKey } from './date.ts';

describe('date', () => {
  it('formatiert deutsch', () => {
    assert.equal(formatDayLong(new Date(2026, 11, 4)), 'Freitag, 4. Dezember');
  });

  it('nutzt den lokalen Kalendertag, auch spät abends', () => {
    assert.equal(toDayKey(new Date(2026, 11, 4, 23, 30)), '2026-12-04');
    assert.equal(toDayKey(new Date(2026, 0, 9, 0, 5)), '2026-01-09');
  });
});
