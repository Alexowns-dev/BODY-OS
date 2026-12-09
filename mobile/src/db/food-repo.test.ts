/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { blsFoods, searchBls } from '../domain/bls.ts';
import { BASIC_FOODS } from '../domain/food-catalog.ts';
import {
  addEstimatedEntry,
  addFoodEntry,
  adoptCoachEstimates,
  addQuickEntry,
  copyMeal,
  firstFoodDay,
  dayTotals,
  deleteEntry,
  restoreEntry,
  favoriteFoods,
  findFoodByBarcode,
  foodsForMeal,
  addUsualMeal,
  usualMeal,
  lastPortions,
  listEntries,
  nutritionByDay,
  recentFoods,
  getFood,
  saveBlsFood,
  saveFood,
  searchFoods,
  setFavorite,
  setFoodUnit,
  updateEntryAmount,
} from './food.ts';
import { createTestDb } from './test-db.ts';

const CHICKEN = 'basic_haehnchenbrust_roh';

describe('Lebensmittel', () => {
  it('bringt alle Grundnahrungsmittel mit und findet sie ohne Umlaute', async () => {
    const db = await createTestDb();
    const all = await searchFoods(db, '', 500);
    assert.equal(all.length, BASIC_FOODS.length);
    const hits = await searchFoods(db, 'hahnchen');
    assert.equal(hits[0].id, CHICKEN);
    assert.equal(hits[0].kind, 'basic');
    assert.equal(hits[0].portions[0].label, '1 Filet');
  });

  it('eigene Liste verzeiht Tippfehler – aber nur, wenn exakt nichts passt', async () => {
    const db = await createTestDb();
    assert.ok((await searchFoods(db, 'Haferflocken')).some((f) => f.id === 'basic_haferflocken'));
    assert.ok((await searchFoods(db, 'Haferflokken')).some((f) => f.id === 'basic_haferflocken'));
    assert.ok((await searchFoods(db, 'Brocoli')).some((f) => f.name === 'Brokkoli'));
    assert.equal((await searchFoods(db, 'xyzunbekannt')).length, 0);
    // Exakte Suche unverändert: nur echte Treffer.
    for (const f of await searchFoods(db, 'reis')) assert.match(f.name.toLowerCase(), /reis/);
  });

  it('eigene Liste kennt regionale Wörter („Topfen“ → Quark)', async () => {
    const db = await createTestDb();
    const quark = await searchFoods(db, 'quark');
    assert.ok(quark.length > 0);
    assert.deepEqual(
      (await searchFoods(db, 'Topfen')).map((f) => f.id),
      quark.map((f) => f.id),
    );
  });

  it('kennt Ballaststoffe der Grundnahrungsmittel', async () => {
    const db = await createTestDb();
    const oats = (await searchFoods(db, 'Haferflocken')).find((f) => f.id === 'basic_haferflocken');
    assert.equal(oats?.per100.fiber, 10);
    assert.equal((await searchFoods(db, 'hahnchen'))[0].per100.fiber, 0);
    // Jede Pflanze im Katalog hat einen Wert (Tippfehler im Namen würden hier auffallen).
    for (const name of ['Vollkornbrot', 'Brokkoli', 'Mandeln', 'Linsen, gekocht', 'Kidneybohnen, abgetropft', 'Avocado']) {
      assert.ok((BASIC_FOODS.find((b) => b.name === name)?.fiber ?? 0) > 0, name);
    }
    const id = await addFoodEntry(db, { foodId: 'basic_haferflocken', grams: 60, meal: 'breakfast', day: '2026-12-06' });
    const [entry] = await listEntries(db, '2026-12-06');
    assert.equal(entry.id, id);
    assert.equal(entry.fiberG, 6);
  });

  it('führt Getränke in ml und lässt die Einheit umstellen', async () => {
    const db = await createTestDb();
    const milk = (await searchFoods(db, 'Milch 1,5'))[0];
    assert.equal(milk.unit, 'ml');
    // Erfundenes Produkt, versehentlich in g gespeichert.
    const id = await saveFood(
      db,
      { name: 'Energy Zero', brand: null, barcode: '900', per100: { kcal: 2, protein: 0, carbs: 0, fat: 0 }, portions: [{ label: '1 Portion (125 g)', grams: 125 }], unit: 'g' },
      'off',
    );
    await addFoodEntry(db, { foodId: id, grams: 250, meal: 'lunch', day: '2026-12-05', portionLabel: null });
    await setFoodUnit(db, id, 'ml');
    const food = (await findFoodByBarcode(db, '900'))!;
    assert.equal(food.unit, 'ml');
    assert.equal(food.portions[0].label, '1 Portion (125 ml)');
    const [entry] = await listEntries(db, '2026-12-05');
    assert.equal(entry.unit, 'ml');
    assert.equal(entry.amountG, 250);
    await addQuickEntry(db, { name: 'Geschätzt', kcal: 300, meal: 'lunch', day: '2026-12-05' });
    assert.equal((await listEntries(db, '2026-12-05'))[1].unit, 'g');
  });

  it('legt Barcode-Produkte nur einmal an und prüft Nährwerte', async () => {
    const db = await createTestDb();
    const draft = { name: 'Skyr', brand: 'Test', barcode: '400', per100: { kcal: 64, protein: 11, carbs: 4, fat: 0.2 }, portions: [], unit: 'g' as const };
    const a = await saveFood(db, draft, 'off');
    const b = await saveFood(db, draft, 'off');
    assert.equal(a, b);
    assert.equal((await findFoodByBarcode(db, '400'))?.kind, 'off');
    await assert.rejects(saveFood(db, { ...draft, barcode: null, per100: { kcal: 100, protein: 80, carbs: 30, fat: 5 } }, 'custom'), /mehr als 100 g/);
  });

  it('erkennt einen Barcode mit und ohne führende Null (UPC-A = EAN-13 mit 0) – auch offline', async () => {
    const db = await createTestDb();
    const draft = { name: 'TEST Erdnussbutter', brand: null, barcode: '012345678905', per100: { kcal: 600, protein: 25, carbs: 15, fat: 50 }, portions: [], unit: 'g' as const };
    const id = await saveFood(db, draft, 'off');
    assert.equal((await findFoodByBarcode(db, '0012345678905'))?.id, id, 'als EAN-13 gescannt');
    assert.equal((await findFoodByBarcode(db, '12345678905'))?.id, id);
    assert.equal(await findFoodByBarcode(db, '112345678905'), null, 'andere Ziffern bleiben ein anderes Produkt');
    assert.equal(await findFoodByBarcode(db, '0000'), null);
    // Kein Doppel, wenn dasselbe Produkt in anderer Schreibweise nochmal gespeichert wird.
    assert.equal(await saveFood(db, { ...draft, barcode: '0012345678905' }, 'off'), id);
  });

  it('übernimmt ein BLS-Lebensmittel erst beim Antippen – mit fester ID, ohne Doppel', async () => {
    const db = await createTestDb();
    const oats = searchBls('haferflocken', 1)[0];
    assert.equal((await searchFoods(db, '', 500)).length, BASIC_FOODS.length, 'vorher nicht in der Liste');
    const id = await saveBlsFood(db, oats);
    assert.equal(id, `bls_${oats.code}`);
    assert.equal(await saveBlsFood(db, oats), id, 'zweimal antippen = derselbe Eintrag');
    const food = await getFood(db, id);
    assert.ok(food);
    assert.equal(food.kind, 'basic');
    assert.equal(food.per100.kcal, oats.per100.kcal);
    assert.equal(food.per100.fiber, oats.per100.fiber);
    await addFoodEntry(db, { foodId: id, grams: 60, meal: 'breakfast', day: '2026-01-05' });
    assert.equal((await dayTotals(db, '2026-01-05')).kcal, Math.round(oats.per100.kcal * 0.6));
    assert.equal((await searchFoods(db, 'hafer flocken'))[0].id, id, 'danach in der eigenen Suche');
    assert.ok((await searchFoods(db, 'haferflocken')).some((f) => f.id === id), 'auch zusammengeschrieben');
    const juice = blsFoods().find((f) => f.name === 'Apfelsaft');
    assert.ok(juice);
    assert.equal((await getFood(db, await saveBlsFood(db, juice)))?.unit, 'ml');
  });

  it('Favoriten und zuletzt gegessen', async () => {
    const db = await createTestDb();
    await setFavorite(db, CHICKEN, true);
    assert.deepEqual((await favoriteFoods(db)).map((f) => f.id), [CHICKEN]);
    await addFoodEntry(db, { foodId: 'basic_banane', grams: 120, meal: 'snack', day: '2026-01-01', eatenAt: '2026-01-01T10:00:00Z' });
    await addFoodEntry(db, { foodId: CHICKEN, grams: 200, meal: 'lunch', day: '2026-01-01', eatenAt: '2026-01-01T12:00:00Z' });
    const recent = await recentFoods(db);
    assert.deepEqual(recent.map((f) => f.id), [CHICKEN, 'basic_banane']);
    assert.equal(recent[0].lastAmountG, 200);
    // Favorit und häufig gegessen stehen in der Suche oben
    assert.equal((await searchFoods(db, ''))[0].id, CHICKEN);
  });
});

describe('Tagebuch', () => {
  it('rechnet Einträge, ändert Mengen, löscht und summiert', async () => {
    const db = await createTestDb();
    const day = '2026-01-02';
    const id = await addFoodEntry(db, { foodId: CHICKEN, grams: 200, meal: 'lunch', day });
    await addQuickEntry(db, { name: '', kcal: 300, proteinG: 20, meal: 'snack', day });

    let entries = await listEntries(db, day);
    assert.equal(entries.length, 2);
    assert.equal(entries[0].kcal, 220);
    assert.equal(entries[0].proteinG, 47);
    assert.equal(entries[1].name, 'Schnelleintrag');

    await updateEntryAmount(db, id, 100);
    assert.equal((await dayTotals(db, day)).kcal, 110 + 300);
    await assert.rejects(updateEntryAmount(db, entries[1].id, 50), /keine Menge/);

    const quickId = entries[1].id;
    await deleteEntry(db, quickId);
    entries = await listEntries(db, day);
    assert.equal(entries.length, 1);

    // Rückgängig: der Schnelleintrag ist mit allen Werten wieder da.
    await restoreEntry(db, quickId);
    assert.equal((await dayTotals(db, day)).kcal, 110 + 300);
    await deleteEntry(db, quickId);
    entries = await listEntries(db, day);
    assert.equal(entries.length, 1);
    await assert.rejects(addFoodEntry(db, { foodId: CHICKEN, grams: 0, meal: 'lunch', day }), /Menge/);
  });

  it('speichert geschätzte Einträge mit allen Makros, ohne Menge', async () => {
    const db = await createTestDb();
    const day = '2026-01-03';
    await addEstimatedEntry(db, { name: 'Erdbeeren (100 g)', kcal: 32.4, proteinG: 0.66, carbsG: 5.5, fatG: 0.4, meal: 'breakfast', day });
    const [e] = await listEntries(db, day);
    assert.equal(e.name, 'Erdbeeren (100 g)');
    assert.deepEqual([e.kcal, e.proteinG, e.carbsG, e.fatG, e.amountG], [32, 0.7, 5.5, 0.4, null]);
    await assert.rejects(updateEntryAmount(db, e.id, 50), /keine Menge/);
  });

  it('kennt den ersten Tag mit Einträgen', async () => {
    const db = await createTestDb();
    assert.equal(await firstFoodDay(db), null);
    await addQuickEntry(db, { name: 'Test', kcal: 100, meal: 'snack', day: '2026-02-03' });
    await addQuickEntry(db, { name: 'Test', kcal: 100, meal: 'snack', day: '2026-01-15' });
    assert.equal(await firstFoodDay(db), '2026-01-15');
  });

  it('kopiert eine Mahlzeit vom Vortag', async () => {
    const db = await createTestDb();
    await addFoodEntry(db, { foodId: 'basic_haferflocken', grams: 60, meal: 'breakfast', day: '2026-01-01' });
    await addFoodEntry(db, { foodId: 'basic_milch_1_5', grams: 250, meal: 'breakfast', day: '2026-01-01' });
    await addFoodEntry(db, { foodId: CHICKEN, grams: 200, meal: 'lunch', day: '2026-01-01' });
    assert.equal(await copyMeal(db, '2026-01-01', '2026-01-02', 'breakfast'), 2);
    const copied = await listEntries(db, '2026-01-02');
    assert.deepEqual(copied.map((e) => e.meal), ['breakfast', 'breakfast']);
    assert.equal((await dayTotals(db, '2026-01-02')).kcal, 222 + 118);
  });

  it('schlägt pro Mahlzeit vor, was du dazu oft isst – mit der dort gemerkten Menge', async () => {
    const db = await createTestDb();
    const add = (foodId: string, grams: number, meal: 'breakfast' | 'dinner', day: string, portionLabel: string | null = null) =>
      addFoodEntry(db, { foodId, grams, meal, day, portionLabel, eatenAt: `${day}T08:00:00Z` });
    await add('basic_banane', 120, 'breakfast', '2026-03-01', '1 Banane');
    await add('basic_banane', 120, 'breakfast', '2026-03-02', '1 Banane');
    await add(CHICKEN, 180, 'dinner', '2026-03-02');
    await add(CHICKEN, 200, 'dinner', '2026-03-03');
    await add('basic_banane', 60, 'dinner', '2026-03-03');

    const morning = await foodsForMeal(db, 'breakfast', '2026-03-04');
    assert.equal(morning[0].id, 'basic_banane');
    assert.deepEqual(morning[0].usual, { grams: 120, label: '1 Banane' });

    const evening = await foodsForMeal(db, 'dinner', '2026-03-04');
    assert.equal(evening[0].id, CHICKEN);
    assert.equal(evening.find((f) => f.id === 'basic_banane')?.usual?.grams, 60);

    const portions = await lastPortions(db, 'basic_banane');
    assert.deepEqual(portions.byMeal.breakfast, { grams: 120, label: '1 Banane' });
    assert.equal(portions.byMeal.dinner?.grams, 60);
    assert.equal(portions.last?.grams, 60);
  });

  it('vergisst alte Einträge (älter als 90 Tage) bei den Vorschlägen', async () => {
    const db = await createTestDb();
    await addFoodEntry(db, { foodId: CHICKEN, grams: 200, meal: 'lunch', day: '2025-01-01', eatenAt: '2025-01-01T12:00:00Z' });
    assert.equal((await foodsForMeal(db, 'lunch', '2026-03-04')).length, 0);
  });

  it('erkennt das übliche Frühstück und trägt es in einem Rutsch ein', async () => {
    const db = await createTestDb();
    for (const day of ['2026-03-01', '2026-03-02', '2026-03-03']) {
      await addFoodEntry(db, { foodId: 'basic_banane', grams: 120, meal: 'breakfast', day, portionLabel: '1 Banane', eatenAt: `${day}T07:00:00Z` });
      await addFoodEntry(db, { foodId: CHICKEN, grams: 100, meal: 'breakfast', day, eatenAt: `${day}T07:01:00Z` });
    }
    assert.equal(await usualMeal(db, 'lunch', '2026-03-04'), null);
    const usual = await usualMeal(db, 'breakfast', '2026-03-04');
    assert.ok(usual);
    assert.equal(usual.items.length, 2);
    assert.equal(usual.days, 3);
    assert.equal(await addUsualMeal(db, usual, '2026-03-04', 'breakfast'), 2);
    const today = await listEntries(db, '2026-03-04');
    assert.equal(today.length, 2);
    assert.equal(today.find((e) => e.foodId === 'basic_banane')?.portionLabel, '1 Banane');
  });

  it('summiert Tage je Mahlzeit für die Wochenanalyse', async () => {
    const db = await createTestDb();
    await addQuickEntry(db, { name: 'Müsli', kcal: 400, proteinG: 10, meal: 'breakfast', day: '2026-03-02' });
    await addQuickEntry(db, { name: 'Quark', kcal: 150, proteinG: 20, meal: 'breakfast', day: '2026-03-02' });
    await addQuickEntry(db, { name: 'Pasta', kcal: 700, proteinG: 25, meal: 'dinner', day: '2026-03-02' });
    await addQuickEntry(db, { name: 'Heute', kcal: 300, meal: 'lunch', day: '2026-03-09' });
    const days = await nutritionByDay(db, '2026-03-02', '2026-03-09');
    assert.equal(days.length, 1);
    assert.equal(days[0].kcal, 1250);
    assert.deepEqual(days[0].meals.breakfast, { kcal: 550, proteinG: 30 });
    assert.equal(days[0].meals.lunch, undefined);
  });

  it('alte „geschätzte“ Coach-Einträge werden echte Lebensmittel – mit Gramm und in der Suche', async () => {
    const db = await createTestDb();
    // So hat der Coach vor dem Update eingetragen (erfundene Werte): Vorschau im Chat + Eintrag ohne Lebensmittel.
    const item = { name: 'TEST Weckmann (Hefegebäck)', grams: 85, portion: '1 Weckmann', foodId: null, kcal: 245, proteinG: 5.8, carbsG: 40, fatG: 6.5, fiberG: 0 };
    const draft = { meal: 'snack', day: '2026-12-07', items: [item], status: 'saved' };
    await db.runAsync(`INSERT INTO coach_messages (id, user_id, role, kind, content, meta) VALUES ('m1', 'local', 'coach', 'chat', 'x', ?)`, [
      JSON.stringify({ draft }),
    ]);
    const old = await addEstimatedEntry(db, { ...item, name: 'TEST Weckmann (Hefegebäck) (1 Weckmann)', meal: 'snack', day: '2026-12-07' });
    const before = await dayTotals(db, '2026-12-07');

    assert.equal(await adoptCoachEstimates(db), 1);
    const [entry] = await listEntries(db, '2026-12-07');
    assert.equal(entry.id, old, 'derselbe Eintrag, nicht doppelt');
    assert.equal(entry.name, 'TEST Weckmann (Hefegebäck)');
    assert.equal(entry.amountG, 85, 'mit Gramm statt „geschätzt“');
    assert.ok(entry.foodId);
    assert.ok(Math.abs((await dayTotals(db, '2026-12-07')).kcal - before.kcal) <= 1, 'Kalorien bleiben gleich');
    const found = await searchFoods(db, 'weckmann');
    assert.deepEqual(found.map((f) => f.name), ['TEST Weckmann (Hefegebäck)']);
    assert.deepEqual(found[0].portions, [{ label: '1 Weckmann (85 g)', grams: 85 }]);
    // Zweiter Lauf: nichts mehr zu tun, Vorschau im Chat zeigt jetzt das Lebensmittel.
    assert.equal(await adoptCoachEstimates(db), 0);
    const meta = await db.getFirstAsync<{ meta: string }>(`SELECT meta FROM coach_messages WHERE id = ?`, ['m1']);
    assert.equal(JSON.parse(meta!.meta).draft.items[0].foodId, entry.foodId);
  });
});
