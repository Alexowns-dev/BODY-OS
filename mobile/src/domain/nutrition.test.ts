/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  computeTargets,
  kcalShare,
  forAmount,
  mealForHour,
  mealScore,
  pickUsualCombo,
  mifflinStJeor,
  parseOffProduct,
  proteinReferenceKg,
  sumNutrients,
  type TargetInput,
} from './nutrition.ts';

// Erfundene Beispielperson für Tests – keine echten Daten.
const base: TargetInput = {
  sex: 'male',
  birthYear: 1990,
  heightCm: 180,
  weightKg: 100,
  goalWeightKg: 85,
  activity: 'moderate',
  weeklyRateKg: -0.5,
  kcalOverride: null,
  proteinOverride: null,
  year: 2026,
};

describe('Zielberechnung', () => {
  it('Mifflin-St-Jeor', () => {
    assert.equal(mifflinStJeor('male', 100, 180, 36), 1000 + 1125 - 180 + 5);
    assert.equal(mifflinStJeor('female', 70, 165, 30), 700 + 1031.25 - 150 - 161);
  });

  it('berechnet Bedarf, Defizit und Makros', () => {
    const r = computeTargets(base);
    assert.ok(r.ok);
    const t = r.targets;
    assert.equal(t.bmr, 1950);
    assert.equal(t.tdee, Math.round(1950 * 1.55));
    assert.equal(t.adjustment, -550); // 0,5 kg × 7700 / 7
    assert.equal(t.kcal % 5, 0);
    assert.ok(Math.abs(t.kcal - (1950 * 1.55 - 550)) <= 3);
    assert.equal(t.proteinG, 170); // 2 g × Zielgewicht 85 kg
    const kcalFromMacros = t.proteinG * 4 + t.fatG * 9 + t.carbsG * 4;
    assert.ok(Math.abs(kcalFromMacros - t.kcal) <= 20, `Makros ${kcalFromMacros} vs ${t.kcal}`);
  });

  it('begrenzt zu große Defizite', () => {
    const r = computeTargets({ ...base, weeklyRateKg: -1.5 });
    assert.ok(r.ok);
    assert.equal(r.targets.capped, true);
    assert.ok(r.targets.kcal >= r.targets.tdee * 0.75 - 5);
  });

  it('übernimmt manuelle Vorgaben', () => {
    const r = computeTargets({ ...base, kcalOverride: 2200, proteinOverride: 180 });
    assert.ok(r.ok);
    assert.equal(r.targets.kcal, 2200);
    assert.equal(r.targets.proteinG, 180);
    assert.ok(r.targets.manualKcal && r.targets.manualProtein);
  });

  it('nennt fehlende Angaben', () => {
    const r = computeTargets({ ...base, sex: null, heightCm: null });
    assert.deepEqual(r, { ok: false, missing: ['Geschlecht', 'Größe'] });
  });

  it('Protein-Bezugsgewicht bei Übergewicht', () => {
    assert.equal(proteinReferenceKg(120, 180, 90), 90);
    assert.ok(Math.abs(proteinReferenceKg(120, 180, null) - 81) < 0.01); // BMI 25
    assert.equal(proteinReferenceKg(70, 180, 75), 70); // nie mehr als das echte Gewicht
  });
});

describe('Nährwerte', () => {
  it('rechnet pro Menge und summiert', () => {
    const n = forAmount({ kcal: 110, protein: 23, carbs: 0, fat: 1.5 }, 250);
    assert.deepEqual(n, { kcal: 275, proteinG: 57.5, carbsG: 0, fatG: 3.8, fiberG: 0 });
    assert.equal(forAmount({ kcal: 350, protein: 12, carbs: 60, fat: 6, fiber: 10 }, 50).fiberG, 5);
    assert.deepEqual(sumNutrients([n, n]).kcal, 550);
  });

  it('wählt die Mahlzeit nach Uhrzeit', () => {
    assert.equal(mealForHour(7), 'breakfast');
    assert.equal(mealForHour(12), 'lunch');
    assert.equal(mealForHour(16), 'snack');
    assert.equal(mealForHour(19), 'dinner');
  });
});

describe('Open Food Facts', () => {
  it('liest Suchtreffer mit Marken-Tags', () => {
    const d = parseOffProduct({
      code: '123',
      product_name: 'Skyr natur',
      brands: ['xx:k-classic'],
      serving_quantity: 100,
      nutriments: { 'energy-kcal_100g': 64, proteins_100g: 11, carbohydrates_100g: 4, fat_100g: 0.2 },
    });
    assert.deepEqual(d, {
      name: 'Skyr natur',
      brand: 'K Classic',
      barcode: '123',
      per100: { kcal: 64, protein: 11, carbs: 4, fat: 0.2, fiber: null },
      portions: [{ label: '1 Portion (100 g)', grams: 100 }],
    });
  });

  it('nutzt den deutschen Namen und rechnet kJ um', () => {
    const d = parseOffProduct({
      product_name: 'Chocolate',
      product_name_de: 'Schokolade',
      brands: 'Ritter Sport, Andere',
      nutriments: { 'energy-kj_100g': 2092 },
    });
    assert.equal(d?.name, 'Schokolade');
    assert.equal(d?.brand, 'Ritter Sport');
    assert.equal(d?.per100.kcal, 500);
  });

  it('verwirft Produkte ohne Kalorien oder Namen', () => {
    assert.equal(parseOffProduct({ product_name: 'x', nutriments: {} }), null);
    assert.equal(parseOffProduct({ nutriments: { 'energy-kcal_100g': 100 } }), null);
  });
  it('Makroziele: manuelle Werte haben Vorrang, Abweichung wird gezeigt statt versteckt', () => {
    const base = {
      sex: 'male' as const,
      birthYear: 1995,
      heightCm: 180,
      weightKg: 100,
      goalWeightKg: 85,
      activity: 'light' as const,
      weeklyRateKg: -0.5,
      kcalOverride: 2200,
      proteinOverride: null,
      year: 2026,
    };
    const auto = computeTargets(base);
    assert.ok(auto.ok);
    if (!auto.ok) return;
    assert.ok(Math.abs(auto.targets.macroDiff) <= 20, `Diff ${auto.targets.macroDiff}`);
    assert.equal(auto.targets.fiberG, 30);
    const manual = computeTargets({ ...base, carbsOverride: 150, fatOverride: 60 });
    assert.ok(manual.ok);
    if (!manual.ok) return;
    assert.deepEqual([manual.targets.carbsG, manual.targets.fatG, manual.targets.manualCarbs], [150, 60, true]);
    assert.equal(manual.targets.macroDiff, manual.targets.proteinG * 4 + 150 * 4 + 60 * 9 - 2200);
    assert.equal(kcalShare(170, 4, 2200), 31);
  });
});

describe('mealScore', () => {
  it('bevorzugt, was zu genau dieser Mahlzeit gegessen wird', () => {
    const oatsMorning = mealScore({ usesMeal: 5, usesAll: 5, daysSinceLast: 10 });
    const chickenOften = mealScore({ usesMeal: 0, usesAll: 8, daysSinceLast: 1 });
    assert.ok(oatsMorning > chickenOften);
  });

  it('gibt Kürzlichem einen kleinen Vorsprung', () => {
    assert.ok(mealScore({ usesMeal: 1, usesAll: 1, daysSinceLast: 1 }) > mealScore({ usesMeal: 1, usesAll: 1, daysSinceLast: 30 }));
  });
});

describe('pickUsualCombo', () => {
  it('braucht mindestens 3 Tage mit derselben Kombination aus 2+ Lebensmitteln', () => {
    const days = [
      { day: '2026-03-01', foodIds: ['skyr', 'hafer'] },
      { day: '2026-03-02', foodIds: ['hafer', 'skyr'] },
      { day: '2026-03-03', foodIds: ['skyr'] },
    ];
    assert.equal(pickUsualCombo(days), null);
    const more = [...days, { day: '2026-03-04', foodIds: ['skyr', 'hafer', 'hafer'] }];
    assert.deepEqual(pickUsualCombo(more), { foodIds: ['hafer', 'skyr'], days: 3 });
  });
});
