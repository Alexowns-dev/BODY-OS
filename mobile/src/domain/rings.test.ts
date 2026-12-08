import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { DEFAULT_RINGS, isGoalRing, normalizeRings, ringDetail, ringView, type RingInput } from './rings.ts';

// Erfundene Testwerte.
const input: RingInput = {
  food: { kcal: 1500, proteinG: 120, carbsG: 150, fatG: 50, fiberG: 12 },
  targets: { kcal: 2200, proteinG: 180, carbsG: 220, fatG: 70, fiberG: 30 },
  workoutsThisWeek: 1,
  trainingGoal: 3,
  trainedToday: false,
  sleepMinutes: null,
  sleepGoalMinutes: 480,
  steps: null,
  stepsGoal: 8000,
};

describe('Ringe', () => {
  it('Standard bleibt Kalorien, Protein, Training', () => {
    assert.deepEqual(normalizeRings(undefined), [...DEFAULT_RINGS]);
    assert.deepEqual(normalizeRings(['sleep', 'sleep', 'x', 'kcal', 'fat', 'fiber', 'carbs']), ['sleep', 'kcal', 'fat', 'fiber']);
    assert.deepEqual(normalizeRings([]), [...DEFAULT_RINGS]);
  });

  it('zeigt übrig/drüber und Makros mit Ziel', () => {
    assert.deepEqual([ringView('kcal', input).value, ringView('kcal', input).label], ['700', 'kcal übrig']);
    const over = ringView('kcal', { ...input, food: { ...input.food, kcal: 2500 } });
    assert.deepEqual([over.value, over.tone, over.label], ['300', 'over', 'kcal drüber']);
    assert.equal(ringView('fiber', input).suffix, '/ 30 g');
    assert.equal(ringView('training', input).suffix, '/ 3');
  });

  it('fehlender Schlaf ist kein 0 h', () => {
    const v = ringView('sleep', input);
    assert.equal(v.missing, true);
    assert.equal(v.value, '–');
    const s = ringView('sleep', { ...input, sleepMinutes: 435 });
    assert.deepEqual([s.value, s.suffix], ['7:15', '/ 8 h']);
  });

  it('erklärt jeden Ring ausführlich und feiert nur Erfolgs-Ziele', () => {
    const p = ringDetail('protein', input);
    assert.deepEqual([p.amount, p.status, p.percent, p.achieved], ['120 von 180 g', 'Noch 60 g', 67, false]);
    const done = ringDetail('protein', { ...input, food: { ...input.food, proteinG: 185 } });
    assert.deepEqual([done.status, done.achieved], ['Ziel erreicht', true]);
    // Kalorien sind eine Grenze – „voll“ ist kein Grund zum Feiern.
    const kcal = ringDetail('kcal', { ...input, food: { ...input.food, kcal: 2300 } });
    assert.deepEqual([kcal.status, kcal.achieved], ['100 kcal über dem Ziel', false]);
    const tr = ringDetail('training', { ...input, trainedToday: true });
    assert.deepEqual([tr.amount, tr.status], ['1 von 3 Einheiten diese Woche', 'Heute erledigt']);
    assert.equal(ringDetail('sleep', input).percent, null);
  });

  it('Grenzen (Kalorien, Kohlenhydrate, Fett) gelten über dem Ziel nicht als geschafft', () => {
    assert.deepEqual((['kcal', 'carbs', 'fat'] as const).map(isGoalRing), [false, false, false]);
    assert.deepEqual((['protein', 'fiber', 'training', 'sleep', 'steps'] as const).map(isGoalRing), [true, true, true, true, true]);
    const fat = ringDetail('fat', { ...input, food: { ...input.food, fatG: 90 } });
    assert.equal(fat.achieved, false);
  });

  it('gerundete Gramm passen zum Status (159,6 von 160 g)', () => {
    const p = ringDetail('protein', { ...input, targets: { ...input.targets!, proteinG: 160 }, food: { ...input.food, proteinG: 159.6 } });
    assert.deepEqual([p.amount, p.status, p.achieved], ['160 von 160 g', 'Ziel erreicht', true]);
    assert.equal(ringView('protein', { ...input, targets: { ...input.targets!, proteinG: 160 }, food: { ...input.food, proteinG: 159.6 } }).progress, 1);
  });
});
