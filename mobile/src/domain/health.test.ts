import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { healthAverages, healthDayLine, healthSummaryText, nightsFromSamples, SLEEP_VALUE, sleepDayOf, unionMinutes } from './health.ts';

// Erfundene Testwerte, keine echten Messungen.
const key = (d: Date) => d.toISOString().slice(0, 10);
const at = (s: string) => new Date(`${s}Z`);
const sample = (start: string, end: string, value: number) => ({ start: at(start), end: at(end), value });

describe('Apple Health: Schlaf', () => {
  it('ordnet Schlaf dem Tag des Aufwachens zu (spätes Einschlafen = nächster Tag)', () => {
    assert.equal(sleepDayOf(at('2026-12-01T23:30:00'), key), '2026-12-02');
    assert.equal(sleepDayOf(at('2026-12-02T07:00:00'), key), '2026-12-02');
    assert.equal(sleepDayOf(at('2026-12-02T15:00:00'), key), '2026-12-02');
  });

  it('zählt überlappende Abschnitte nur einmal', () => {
    assert.equal(
      unionMinutes([
        { start: at('2026-12-01T23:00:00'), end: at('2026-12-02T03:00:00') },
        { start: at('2026-12-02T02:00:00'), end: at('2026-12-02T06:00:00') },
        { start: at('2026-12-02T06:30:00'), end: at('2026-12-02T07:00:00') },
      ]),
      450,
    );
    assert.equal(unionMinutes([]), 0);
  });

  it('nutzt die Phasen der Watch und ignoriert dann den doppelten iPhone-Wert', () => {
    const nights = nightsFromSamples(
      [
        sample('2026-12-01T22:30:00', '2026-12-02T06:30:00', SLEEP_VALUE.inBed),
        sample('2026-12-01T23:00:00', '2026-12-02T06:00:00', SLEEP_VALUE.asleep),
        sample('2026-12-01T23:00:00', '2026-12-02T01:00:00', SLEEP_VALUE.core),
        sample('2026-12-02T01:00:00', '2026-12-02T02:00:00', SLEEP_VALUE.deep),
        sample('2026-12-02T02:00:00', '2026-12-02T02:15:00', SLEEP_VALUE.awake),
        sample('2026-12-02T02:15:00', '2026-12-02T04:15:00', SLEEP_VALUE.rem),
        sample('2026-12-02T04:15:00', '2026-12-02T06:00:00', SLEEP_VALUE.core),
      ],
      key,
    );
    assert.equal(nights.length, 1);
    const n = nights[0];
    assert.equal(n.day, '2026-12-02');
    assert.equal(n.asleepMin, 120 + 60 + 120 + 105);
    assert.equal(n.deepMin, 60);
    assert.equal(n.remMin, 120);
    assert.equal(n.coreMin, 225);
    assert.equal(n.awakeMin, 15);
    assert.equal(n.start, '2026-12-01T23:00:00.000Z');
    assert.equal(n.end, '2026-12-02T06:00:00.000Z');
  });

  it('ohne Phasen: „geschlafen“ zählt; nur „im Bett“ ist kein Schlaf', () => {
    const nights = nightsFromSamples(
      [
        sample('2026-12-02T23:30:00', '2026-12-03T06:30:00', SLEEP_VALUE.asleep),
        sample('2026-12-03T22:00:00', '2026-12-04T06:00:00', SLEEP_VALUE.inBed),
      ],
      key,
    );
    assert.deepEqual(
      nights.map((n) => [n.day, n.asleepMin, n.deepMin]),
      [['2026-12-03', 420, null]],
    );
  });
});

describe('Apple Health: Zusammenfassung', () => {
  const day = (d: string, v: Partial<Parameters<typeof healthDayLine>[0]>) => ({
    day: d,
    steps: null,
    activeKcal: null,
    restingHr: null,
    hrvMs: null,
    sleepMinutes: null,
    ...v,
  });

  it('mittelt nur über Tage mit Wert', () => {
    const a = healthAverages([day('2026-12-01', { steps: 4000 }), day('2026-12-02', { steps: 6000, restingHr: 60 }), day('2026-12-03', {})]);
    assert.equal(a.steps, 5000);
    assert.equal(a.restingHr, 60);
    assert.equal(a.sleepMin, null);
  });

  it('schreibt eine Tageszeile', () => {
    assert.equal(
      healthDayLine(day('2026-12-03', { sleepMinutes: 432, deepMin: 58, remMin: 91, steps: 8412, restingHr: 61, hrvMs: 48.4 })),
      '03.12. Schlaf 7:12 (Tief 0:58, REM 1:31), 8.412 Schritte, Ruhepuls 61, HRV 48 ms',
    );
    assert.equal(healthDayLine(day('2026-12-03', {})), null);
  });

  it('vergleicht die Woche mit den 4 Wochen davor', () => {
    const text = healthSummaryText(
      [
        day('2026-11-20', { sleepMinutes: 480, steps: 10000 }),
        day('2026-12-04', { sleepMinutes: 360, steps: 6000 }),
        day('2026-12-05', { sleepMinutes: 420, deepMin: 60 }),
      ],
      '2026-12-05',
    );
    assert.equal(
      text,
      'Gesundheit (7 Tage, in Klammern die 4 Wochen davor): Schlaf Ø 6:30 h (vorher 8:00 h), Schritte Ø 6.000 (vorher 10.000). Letzte Nacht: Schlaf 7:00 (Tief 1:00).',
    );
    assert.equal(healthSummaryText([], '2026-12-05'), null);
  });
});
