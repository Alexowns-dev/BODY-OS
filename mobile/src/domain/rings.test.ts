import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { DEFAULT_RINGS, normalizeRings, ringView, type RingInput } from './rings.ts';

// Erfundene Testwerte.
const input: RingInput = {
  food: { kcal: 1500, proteinG: 120, carbsG: 150, fatG: 50, fiberG: 12 },
  targets: { kcal: 2200, proteinG: 180, carbsG: 220, fatG: 70, fiberG: 30 },
  workoutsThisWeek: 1,
  trainingGoal: 3,
  trainedToday: false,
  sleepMinutes: null,
  sleepGoalMinutes: 480,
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
});
