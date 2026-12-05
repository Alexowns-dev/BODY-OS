/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { weeklyInsight, type DayNutrition, type InsightInput } from './insight.ts';

const TARGETS = { kcal: 2200, proteinG: 150 };

/** Erfundene Testwerte: eine Woche ab Montag, 2026-03-02. */
function week(
  perDay: Partial<DayNutrition['meals']>,
  opts: { days?: number; weekendExtraKcal?: number } = {},
): DayNutrition[] {
  return Array.from({ length: opts.days ?? 7 }, (_, i) => {
    const day = `2026-03-0${2 + i}`;
    const meals = { ...perDay };
    if (opts.weekendExtraKcal && i >= 5) meals.snack = { kcal: (meals.snack?.kcal ?? 0) + opts.weekendExtraKcal, proteinG: meals.snack?.proteinG ?? 0 };
    const vals = Object.values(meals);
    return { day, meals, kcal: vals.reduce((a, m) => a + m.kcal, 0), proteinG: vals.reduce((a, m) => a + m.proteinG, 0) };
  });
}

const BALANCED = {
  breakfast: { kcal: 550, proteinG: 40 },
  lunch: { kcal: 750, proteinG: 50 },
  dinner: { kcal: 750, proteinG: 55 },
  snack: { kcal: 150, proteinG: 5 },
};

const input = (over: Partial<InsightInput>): InsightInput => ({
  days: week(BALANCED),
  targets: TARGETS,
  weightPerWeekKg: null,
  targetRateKg: null,
  ...over,
});

describe('Wochenanalyse', () => {
  it('braucht ein paar Tage, bevor sie Muster nennt', () => {
    assert.equal(weeklyInsight(input({ days: [] })).kind, 'start');
    assert.equal(weeklyInsight(input({ days: week(BALANCED, { days: 2 }) })).kind, 'start');
  });

  it('lobt eine Woche genau im Ziel – ohne Tageszahlen zu wiederholen', () => {
    const r = weeklyInsight(input({}));
    assert.equal(r.kind, 'praise');
    assert.doesNotMatch(r.text, /\d/);
  });

  it('findet die Mahlzeit, die Protein kostet', () => {
    const r = weeklyInsight(input({ days: week({ ...BALANCED, breakfast: { kcal: 550, proteinG: 8 } }) }));
    assert.equal(r.kind, 'protein');
    assert.match(r.text, /118 von 150 g/);
    assert.match(r.text, /Frühstück mit rund 8 g/);
  });

  it('erklärt langsamen Fortschritt mit dem Kalorienschnitt', () => {
    const days = week({ ...BALANCED, snack: { kcal: 450, proteinG: 5 } });
    const r = weeklyInsight(input({ days, weightPerWeekKg: -0.1, targetRateKg: -0.5 }));
    assert.equal(r.kind, 'pace');
    assert.match(r.text, /300 kcal über dem Ziel/);
    assert.match(r.text, /−0,1 kg statt −0,5 kg/);
  });

  it('bremst, wenn es zu schnell runtergeht', () => {
    const r = weeklyInsight(input({ weightPerWeekKg: -1.1, targetRateKg: -0.5 }));
    assert.equal(r.kind, 'pace');
    assert.match(r.text, /schneller ab als geplant/);
  });

  it('nennt den größten Kalorienhebel', () => {
    const r = weeklyInsight(input({ days: week({ ...BALANCED, dinner: { kcal: 1100, proteinG: 55 } }) }));
    assert.equal(r.kind, 'kcal');
    assert.match(r.text, /350 kcal über dem Ziel/);
    assert.match(r.text, /Abendessen mit rund 1\.100 kcal/);
  });

  it('erkennt das Wochenend-Muster', () => {
    const days = week({ ...BALANCED, snack: { kcal: 0, proteinG: 5 } }, { weekendExtraKcal: 600 });
    const r = weeklyInsight(input({ days }));
    assert.equal(r.kind, 'weekend');
    assert.match(r.text, /600 kcal mehr/);
  });
});
