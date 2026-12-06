import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  formatExerciseHistory,
  formatFoodDays,
  formatWeights,
  formatWorkouts,
  LOOKUP_TOOLS,
  parseRange,
  samplePoints,
  setsText,
  type CoachSet,
} from './coach-tools.ts';

// Alle Werte sind erfundene Testwerte.
const set = (weightKg: number | null, reps: number | null, setType: CoachSet['setType'] = 'work'): CoachSet => ({
  setType,
  weightKg,
  reps,
  durationS: null,
  distanceM: null,
});

describe('Zeiträume', () => {
  it('vertauscht, endet heute und kürzt auf die jüngsten Tage', () => {
    assert.deepEqual(parseRange({ von: '2026-11-10', bis: '2026-11-03' }, '2026-12-05', 92), {
      from: '2026-11-03',
      to: '2026-11-10',
      clamped: false,
    });
    assert.deepEqual(parseRange({ von: '2026-12-01', bis: '2027-01-01' }, '2026-12-05', 92), {
      from: '2026-12-01',
      to: '2026-12-05',
      clamped: true,
    });
    const long = parseRange({ von: '2020-01-01', bis: '2026-12-05' }, '2026-12-05', 92);
    assert.equal(long?.from, '2026-09-05');
    assert.equal(long?.clamped, true);
  });

  it('lehnt Unsinn ab', () => {
    assert.equal(parseRange({ von: 'gestern', bis: '2026-12-05' }, '2026-12-05', 92), null);
    assert.equal(parseRange(null, '2026-12-05', 92), null);
    assert.equal(parseRange({ von: '2027-01-01', bis: '2027-02-01' }, '2026-12-05', 92), null);
  });
});

describe('Training für den Coach', () => {
  it('fasst gleiche Sätze zusammen und lässt Aufwärmsätze weg', () => {
    assert.equal(setsText([set(40, 10, 'warmup'), set(80, 8), set(80, 8), set(80, 8), set(82.5, 6)]), '80×8 ×3, 82,5×6');
    assert.equal(setsText([set(null, 15), set(null, 12)]), '15 Wdh., 12 Wdh.');
  });

  it('listet Einheiten mit Wochentag, Dauer und Übungen', () => {
    const text = formatWorkouts(
      [{ day: '2026-11-10', title: 'Ganzkörper A', minutes: 52, exercises: [{ name: 'Bankdrücken', sets: [set(80, 8), set(80, 8)] }] }],
      { from: '2026-11-08', to: '2026-11-14', clamped: false },
      false,
    );
    assert.match(text, /1 Einheiten/);
    assert.match(text, /Di 2026-11-10 · Ganzkörper A · 52 Min/);
    assert.match(text, /Bankdrücken: 80×8 ×2/);
    assert.match(formatWorkouts([], { from: '2026-11-08', to: '2026-11-14', clamped: false }, false), /Keine Einheiten/);
    assert.doesNotMatch(text, /Watch/);
  });

  it('zeigt Watch-Werte unter der Einheit, wenn vorhanden', () => {
    const text = formatWorkouts(
      [{ day: '2026-11-10', title: 'Ganzkörper A', minutes: 52, exercises: [], watch: 'Watch: Krafttraining, 50 Min., Ø 121 / max 158 bpm' }],
      { from: '2026-11-08', to: '2026-11-14', clamped: false },
      false,
    );
    assert.match(text, /52 Min\n {2}Watch: Krafttraining, 50 Min\., Ø 121 \/ max 158 bpm/);
  });

  it('zeigt den Verlauf einer Übung mit e1RM', () => {
    const text = formatExerciseHistory('Kniebeuge', [{ day: '2026-11-10', sets: [set(100, 5), set(100, 5)] }]);
    assert.match(text, /2026-11-10: 100×5 ×2 \(e1RM 117 kg\)/);
  });
});

describe('Essen und Gewicht für den Coach', () => {
  it('zeigt Tagessummen, Einträge und den Schnitt', () => {
    const text = formatFoodDays(
      [
        { day: '2026-12-04', kcal: 2400, proteinG: 150, carbsG: 250, fatG: 80, entries: [{ meal: 'breakfast', name: 'Haferflocken 60 g', kcal: 222 }] },
        { day: '2026-12-05', kcal: 2000, proteinG: 130 },
      ],
      { from: '2026-12-04', to: '2026-12-05', clamped: false },
    );
    assert.match(text, /Fr 2026-12-04: 2\.400 kcal, 150 g P, 250 g KH, 80 g F/);
    assert.match(text, /Frühstück: Haferflocken 60 g \(222 kcal\)/);
    assert.match(text, /Schnitt: 2\.200 kcal, 140 g Protein/);
  });

  it('dünnt lange Gewichtsreihen aus und nennt die Trend-Veränderung', () => {
    assert.deepEqual(samplePoints([1, 2, 3, 4, 5, 6, 7, 8, 9, 10], 4), [1, 4, 7, 10]);
    const points = Array.from({ length: 100 }, (_, i) => ({ day: `D${i}`, kg: 100 - i * 0.05, trendKg: 100 - i * 0.05 }));
    const text = formatWeights(points, { from: '2026-01-01', to: '2026-12-05', clamped: false });
    assert.match(text, /100 Messtage\. Gezeigt: 40/);
    assert.match(text, /Trend-Veränderung im Zeitraum: −5,0 kg/);
  });
});

describe('Werkzeuge', () => {
  it('sind streng beschrieben', () => {
    for (const t of Object.values(LOOKUP_TOOLS)) {
      assert.equal(t.strict, true, t.name);
      assert.equal(t.input_schema.additionalProperties, false, t.name);
    }
  });
});
