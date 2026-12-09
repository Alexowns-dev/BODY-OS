/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  computeTargets,
  defaultPortion,
  EGG_GRAMS,
  eggSize,
  isEgg,
  kcalShare,
  forAmount,
  formatGramInput,
  mealForHour,
  mealScore,
  pickUsualCombo,
  mifflinStJeor,
  parseOffProduct,
  proteinReferenceKg,
  relabelPortion,
  sumNutrients,
  type TargetInput,
} from './nutrition.ts';
import { parseDecimal } from './training.ts';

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

  it('sehr niedrig gemessener Bedarf: beim Abnehmen nie ein Ziel über dem Bedarf', () => {
    for (const [sex, tdee] of [['male', 1300], ['male', 1500], ['female', 1100]] as const) {
      const r = computeTargets({ ...base, sex, tdeeOverride: tdee });
      assert.ok(r.ok);
      assert.equal(r.targets.kcal, tdee, `${sex} ${tdee}`);
      assert.equal(r.targets.adjustment, 0);
      assert.equal(r.targets.capped, true);
    }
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

  it('unsinnige Angaben zählen als fehlend (kein negatives Ziel aus einem Tippfehler)', () => {
    assert.deepEqual(computeTargets({ ...base, birthYear: 199 }), { ok: false, missing: ['Geburtsjahr'] });
    assert.deepEqual(computeTargets({ ...base, birthYear: 2030 }), { ok: false, missing: ['Geburtsjahr'] });
    assert.deepEqual(computeTargets({ ...base, heightCm: 30 }), { ok: false, missing: ['Größe'] });
    assert.deepEqual(computeTargets({ ...base, heightCm: 1800 }), { ok: false, missing: ['Größe'] });
    assert.ok(computeTargets({ ...base, birthYear: 2026 - 14, heightCm: 100 }).ok);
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
      unit: 'g',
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

  it('erkennt Getränke in ml und bietet die ganze Dose an', () => {
    // Erfundenes Beispielprodukt (Energydrink, Dose 250 ml, Portion 125 ml).
    const can = parseOffProduct({
      product_name: 'Energy Zero',
      serving_quantity: 125,
      serving_quantity_unit: 'ml',
      product_quantity: 250,
      product_quantity_unit: 'ml',
      nutriments: { 'energy-kcal_100g': 2 },
    });
    assert.equal(can?.unit, 'ml');
    assert.deepEqual(can?.portions, [
      { label: 'Ganze Packung (250 ml)', grams: 250 },
      { label: '1 Portion (125 ml)', grams: 125 },
    ]);
    // Nur „quantity“ als Text, Liter-Angabe.
    const bottle = parseOffProduct({ product_name: 'Wasser', quantity: '1,5 l', nutriments: { 'energy-kcal_100g': 0 } });
    assert.equal(bottle?.unit, 'ml');
    // Kategorie Getränk ohne Mengenangabe.
    const juice = parseOffProduct({ product_name: 'Saft', categories_tags: ['en:beverages'], nutriments: { 'energy-kcal_100g': 45 } });
    assert.equal(juice?.unit, 'ml');
    // Feste Lebensmittel bleiben in g; große Packung kommt nach der Portion.
    const oats = parseOffProduct({
      product_name: 'Haferflocken',
      serving_quantity: 40,
      quantity: '500 g',
      product_quantity: 500,
      nutriments: { 'energy-kcal_100g': 370 },
    });
    assert.equal(oats?.unit, 'g');
    assert.deepEqual(oats?.portions.map((p) => p.label), ['1 Portion (40 g)', 'Ganze Packung (500 g)']);
  });

  it('passt Portionsnamen an die Einheit an', () => {
    assert.equal(relabelPortion('1 Portion (125 g)', 'ml'), '1 Portion (125 ml)');
    assert.equal(relabelPortion('Ganze Packung (0,5 ml)', 'g'), 'Ganze Packung (0,5 g)');
    assert.equal(relabelPortion('1 Glas', 'ml'), '1 Glas');
  });

  it('verwirft Produkte ohne Kalorien oder Namen', () => {
    assert.equal(parseOffProduct({ product_name: 'x', nutriments: {} }), null);
    assert.equal(parseOffProduct({ nutriments: { 'energy-kcal_100g': 100 } }), null);
  });

  it('Startmenge: nie eine große ganze Packung, kleine Becher und Dosen schon', () => {
    const pack = (grams: number) => ({ label: `Ganze Packung (${grams} g)`, grams });
    assert.equal(defaultPortion([pack(400)], 'g'), null, '400-g-Glas → 100 g');
    assert.equal(defaultPortion([pack(150)], 'g')?.grams, 150, 'Joghurtbecher');
    assert.equal(defaultPortion([pack(1000), { label: '1 Portion (30 g)', grams: 30 }], 'g')?.grams, 30);
    assert.equal(defaultPortion([{ label: 'Ganze Packung (330 ml)', grams: 330 }], 'ml')?.grams, 330, 'Dose');
    assert.equal(defaultPortion([], 'g'), null);
  });

  it('„Portion“ so groß wie die Packung (400 g Hack) wird nicht vorgewählt', () => {
    // Werte wie in Open Food Facts für eine 400-g-Packung Hackfleisch.
    const d = parseOffProduct({
      product_name: 'TEST Hackfleisch',
      nutriments: { 'energy-kcal_100g': 128, proteins_100g: 20.7, carbohydrates_100g: 0.3, fat_100g: 3.8 },
      serving_quantity: 400,
      product_quantity: 400,
      product_quantity_unit: 'g',
    });
    assert.deepEqual(d?.portions, [{ label: 'Ganze Packung (400 g)', grams: 400 }]);
    assert.equal(defaultPortion(d!.portions, 'g'), null, '→ 100 g bzw. „Zuletzt“');
    const bar = parseOffProduct({ product_name: 'TEST Riegel', nutriments: { 'energy-kcal_100g': 400 }, serving_quantity: 40, product_quantity: 40 });
    assert.equal(defaultPortion(bar!.portions, 'g')?.grams, 40, 'kleiner Riegel bleibt ein Tipp');
  });

  it('Eier in Stück, Größe von der Packung', () => {
    const egg = { 'energy-kcal_100g': 137, proteins_100g: 12.6, carbohydrates_100g: 0.6, fat_100g: 9.6 };
    const d = parseOffProduct({ product_name: 'Freilandeier', quantity: '10 Stück, Größe M', product_quantity: 10, nutriments: egg });
    assert.deepEqual(d?.portions.map((p) => p.label), ['1 Ei (M)', '2 Eier (M)', '3 Eier (M)']);
    assert.equal(defaultPortion(d!.portions, 'g')?.grams, EGG_GRAMS.M);
    assert.equal(parseOffProduct({ product_name: 'Bio Eier L', nutriments: egg })?.portions[0].grams, EGG_GRAMS.L);
    assert.equal(eggSize('Eier XL 6 Stück'), 'XL');
    assert.equal(eggSize('Eier aus Bodenhaltung'), 'M', 'ohne Angabe M');
    // Keine Eier: Nudeln, Eiklar, Likör, Wachteleier.
    assert.equal(isEgg('Eiernudeln', { kcal: 360, protein: 13, carbs: 70, fat: 3 }), false);
    assert.equal(isEgg('Hühnerei Eiklar, roh', { kcal: 42, protein: 9.9, carbs: 0.4, fat: 0 }), false);
    assert.equal(isEgg('Wachteleier', { kcal: 158, protein: 13, carbs: 0.4, fat: 11 }), false);
    assert.equal(isEgg('Hühnerei roh', { kcal: 135, protein: 13.2, carbs: 0.3, fat: 9 }), true);
  });

  it('verwirft unmögliche Nährwerte aus der offenen Datenbank (Tippfehler dort)', () => {
    const p = (n: Record<string, number | string>) => parseOffProduct({ product_name: 'TEST Riegel', nutriments: n });
    assert.equal(p({ 'energy-kcal_100g': 1650 }), null, 'kJ als kcal eingetragen');
    assert.equal(p({ 'energy-kcal_100g': 400, proteins_100g: 120 }), null);
    assert.equal(p({ 'energy-kcal_100g': 400, proteins_100g: 40, carbs_100g: 0, carbohydrates_100g: 50, fat_100g: 20 }), null);
    assert.equal(p({ 'energy-kcal_100g': -5 }), null, 'negativ = keine Angabe');
    // Grenzfälle, die stimmen: reines Öl, Wasser/Cola Zero mit 0 kcal, Werte als Text mit Komma.
    assert.equal(p({ 'energy-kcal_100g': 900, fat_100g: 100 })?.per100.fat, 100);
    assert.equal(p({ 'energy-kcal_100g': 0 })?.per100.kcal, 0);
    assert.deepEqual(p({ 'energy-kcal_100g': '52,5', proteins_100g: '0,3', fiber_100g: 250 })?.per100, {
      kcal: 52.5,
      protein: 0.3,
      carbs: 0,
      fat: 0,
      fiber: null,
    });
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

describe('formatGramInput', () => {
  it('schreibt Mengen ohne Tausenderpunkt, damit die Eingabe sie wieder richtig liest', () => {
    assert.equal(formatGramInput(1000), '1000');
    assert.equal(formatGramInput(4999.5), '4999,5');
    assert.equal(formatGramInput(62.5), '62,5');
    assert.equal(parseDecimal(formatGramInput(1000)), 1000);
    assert.equal(parseDecimal(formatGramInput(1250.5)), 1250.5);
  });
});
