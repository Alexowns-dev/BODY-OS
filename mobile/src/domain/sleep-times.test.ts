import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { bedtimeMinutes, formatBedtime, usualBedtime } from './sleep-times.ts';

// Erfundene Testwerte, keine echten Messungen. Uhrzeiten in Ortszeit.
const iso = (day: number, h: number, m = 0) => new Date(2026, 11, day, h, m).toISOString();

describe('Schlafzeiten', () => {
  it('Uhrzeit ab Mittag: Nacht am Stück', () => {
    assert.equal(bedtimeMinutes(iso(1, 23, 0)), 660);
    assert.equal(bedtimeMinutes(iso(2, 1, 0)), 780);
    assert.equal(bedtimeMinutes('kaputt'), null);
    assert.equal(formatBedtime(660), '23:00');
    assert.equal(formatBedtime(780), '01:00');
  });

  it('übliche Einschlafzeit erst ab drei Nächten (Median)', () => {
    const nights = [23, 23, 0, 22].map((h, i) => ({ sleepStart: iso(i + 1, h, 30) }));
    assert.equal(usualBedtime(nights.slice(0, 2)), null);
    // 23:30, 23:30, 00:30, 22:30 → Median 23:30
    assert.equal(usualBedtime(nights), 690);
  });
});
