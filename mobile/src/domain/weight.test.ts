/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  addDays,
  bmi,
  checkWeight,
  dailyWeights,
  dampOutliers,
  forwardTrend,
  goalEta,
  parseWeightCsv,
  rangeStart,
  ratePace,
  smoothTrend,
  weightStats,
  type DayWeight,
} from './weight.ts';

/** Testreihe: jeden Tag `step` kg weniger, ab `start`. Erfundene Testdaten, keine echten Messungen. */
function series(startDay: string, days: number, start: number, step: number): DayWeight[] {
  return Array.from({ length: days }, (_, i) => ({ day: addDays(startDay, i), kg: start + step * i }));
}

describe('dailyWeights', () => {
  it('mittelt mehrere Messungen pro Tag und sortiert', () => {
    const out = dailyWeights([
      { day: '2026-01-02', kg: 100 },
      { day: '2026-01-01', kg: 101 },
      { day: '2026-01-02', kg: 99 },
    ]);
    assert.deepEqual(out, [
      { day: '2026-01-01', kg: 101 },
      { day: '2026-01-02', kg: 99.5 },
    ]);
  });
});

describe('Trend', () => {
  it('startet beim ersten Wert und folgt verzögert', () => {
    const pts = [
      { day: '2026-01-01', kg: 100 },
      { day: '2026-01-02', kg: 90 },
    ];
    const t = forwardTrend(pts);
    assert.equal(t[0], 100);
    assert.ok(Math.abs(t[1] - 98.3) < 1e-9); // 100 + 0,17 · (90 − 100)
  });

  it('lässt einen einzelnen Ausreißer den Trend nicht verziehen', () => {
    const pts = series('2026-01-01', 10, 100, 0);
    pts[5] = { ...pts[5], kg: 103 };
    const t = smoothTrend(pts);
    assert.ok(Math.abs(t[5] - 100) < 0.01);
    // Ein kleinerer Ausschlag (unter 2 kg) bleibt normal geglättet.
    pts[5] = { ...pts[5], kg: 101.5 };
    const u = smoothTrend(pts);
    assert.ok(u[5] < 101 && u[5] > 100);
  });

  it('ändert den Trend eines Tages nicht nachträglich', () => {
    const pts = [
      { day: '2026-01-01', kg: 80 },
      { day: '2026-01-02', kg: 80.2 },
      { day: '2026-01-03', kg: 83.5 },
    ];
    const before = forwardTrend(pts);
    const after = forwardTrend([...pts, { day: '2026-01-04', kg: 80.1 }]);
    assert.deepEqual(after.slice(0, 3), before);
    // Der einzelne Ausreißer verzieht auch den Trend „heute“ nicht.
    assert.ok(before[2] < 80.2);
  });

  it('überbrückt lange Lücken nicht', () => {
    const pts = [
      { day: '2025-01-01', kg: 110 },
      { day: '2025-01-02', kg: 110 },
      { day: '2025-06-01', kg: 120 }, // > 21 Tage später: neuer Abschnitt
    ];
    assert.equal(forwardTrend(pts)[2], 120);
    assert.equal(smoothTrend(pts)[2], 120);
  });
});

describe('weightStats', () => {
  it('berechnet das Wochentempo aus dem Trend', () => {
    const pts = series('2026-01-01', 60, 120, -0.1); // −0,7 kg pro Woche
    const s = weightStats(pts)!;
    assert.ok(s.perWeekKg! < -0.6 && s.perWeekKg! > -0.75, `Tempo ${s.perWeekKg}`);
    assert.ok(s.perWeekPct! < 0);
    assert.equal(s.rateWindowDays, 28);
  });

  it('liefert kein Tempo bei weniger als einer Woche Daten', () => {
    const s = weightStats(series('2026-01-01', 5, 100, -0.1))!;
    assert.equal(s.perWeekKg, null);
  });

  it('rechnet das Tempo nicht über eine Lücke hinweg', () => {
    const pts = [...series('2025-01-01', 30, 110, 0), ...series('2025-06-01', 3, 120, 0)];
    assert.equal(weightStats(pts)!.perWeekKg, null);
  });

  it('gibt null ohne Daten', () => {
    assert.equal(weightStats([]), null);
  });
});

describe('goalEta', () => {
  it('schätzt das Zieldatum beim aktuellen Tempo', () => {
    const eta = goalEta(100, 95, -0.5, '2026-01-01')!;
    assert.equal(eta.weeks, 10);
    assert.equal(eta.day, '2026-03-12');
  });

  it('gibt null, wenn der Trend vom Ziel wegführt oder flach ist', () => {
    assert.equal(goalEta(100, 95, 0.3, '2026-01-01'), null);
    assert.equal(goalEta(100, 95, 0, '2026-01-01'), null);
    assert.equal(goalEta(100, 95, null, '2026-01-01'), null);
  });

  it('meldet erreicht, wenn der Trend am Ziel ist', () => {
    assert.deepEqual(goalEta(95.02, 95, -0.5, '2026-01-01'), { day: '2026-01-01', weeks: 0 });
  });
});

describe('Einordnung & Hilfen', () => {
  it('bewertet das Tempo', () => {
    assert.equal(ratePace(-0.7)!.tone, 'good');
    assert.equal(ratePace(-1.5)!.tone, 'warn');
    assert.equal(ratePace(0.05)!.tone, 'neutral');
    assert.equal(ratePace(0.4)!.tone, 'warn');
    assert.equal(ratePace(null), null);
  });

  it('BMI und Zeiträume', () => {
    assert.ok(Math.abs(bmi(100, 200) - 25) < 1e-9);
    assert.equal(rangeStart('1M', '2026-03-31'), '2026-03-01');
    assert.equal(rangeStart('Alle', '2026-03-31'), null);
  });
});

describe('parseWeightCsv', () => {
  it('liest das Happy-Scale-Format und ignoriert den mitgelieferten Trend', () => {
    const csv = 'Datum,Aufgezeichnet,Gleitender Durchschnitt\n2026-01-02,99.50,99.9\n2026-01-01,100.00,100.0\n';
    const { rows, skipped } = parseWeightCsv(csv);
    assert.deepEqual(rows, [
      { day: '2026-01-01', kg: 100 },
      { day: '2026-01-02', kg: 99.5 },
    ]);
    assert.equal(skipped, 0);
  });

  it('versteht Semikolon, deutsches Datum und Dezimalkomma', () => {
    const { rows } = parseWeightCsv('Datum;Gewicht\n03.02.2026;101,4\n');
    assert.deepEqual(rows, [{ day: '2026-02-03', kg: 101.4 }]);
  });

  it('zählt unlesbare Zeilen und meldet fehlende Spalten', () => {
    assert.equal(parseWeightCsv('Date,Weight\nkaputt,abc\n2026-01-01,90\n').skipped, 1);
    assert.throws(() => parseWeightCsv('foo,bar\n1,2'), /Spalten/);
  });
});

describe('Anzeige', () => {
  it('formatiert deutsch mit einer Nachkommastelle und Vorzeichen', async () => {
    const { formatWeight, formatSigned } = await import('./weight.ts');
    assert.equal(formatWeight(118.35), '118,4');
    assert.equal(formatSigned(-0.42), '−0,4');
    assert.equal(formatSigned(0.3), '+0,3');
    assert.equal(formatSigned(0.01), '±0,0');
  });
});

describe('Ausreißer und Plausibilität', () => {
  // Erfundene Testwerte.
  it('dämpft einen einzelnen Sprung, lässt echte Veränderungen stehen', () => {
    assert.deepEqual(dampOutliers([100, 103.5, 100.2]), [100, 100.1, 100.2]);
    assert.deepEqual(dampOutliers([100, 99.6, 99.2]), [100, 99.6, 99.2]);
    // Nachbarn uneinig → keine Korrektur
    assert.deepEqual(dampOutliers([100, 103, 102]), [100, 103, 102]);
  });

  it('erkennt Tippfehler und große Sprünge', () => {
    const last = { day: '2026-03-01', kg: 100 };
    assert.deepEqual(checkWeight(1002, last, '2026-03-02'), { kind: 'typo', suggestionKg: 100.2 });
    assert.deepEqual(checkWeight(10.1, last, '2026-03-02'), { kind: 'typo', suggestionKg: 101 });
    assert.equal(checkWeight(101.4, last, '2026-03-02'), null);
    assert.deepEqual(checkWeight(103, last, '2026-03-02'), { kind: 'jump', diffKg: 3, days: 1 });
    // Nach drei Wochen sind 3 kg kein Alarm
    assert.equal(checkWeight(97, last, '2026-03-22'), null);
    assert.equal(checkWeight(100, null, '2026-03-02'), null);
  });
});
