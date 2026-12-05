/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { BASIC_FOODS } from '../domain/food-catalog.ts';
import {
  addFoodEntry,
  addQuickEntry,
  copyMeal,
  dayTotals,
  deleteEntry,
  favoriteFoods,
  findFoodByBarcode,
  foodsForMeal,
  addUsualMeal,
  usualMeal,
  lastPortions,
  listEntries,
  nutritionByDay,
  recentFoods,
  saveFood,
  searchFoods,
  setFavorite,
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

  it('legt Barcode-Produkte nur einmal an und prüft Nährwerte', async () => {
    const db = await createTestDb();
    const draft = { name: 'Skyr', brand: 'Test', barcode: '400', per100: { kcal: 64, protein: 11, carbs: 4, fat: 0.2 }, portions: [] };
    const a = await saveFood(db, draft, 'off');
    const b = await saveFood(db, draft, 'off');
    assert.equal(a, b);
    assert.equal((await findFoodByBarcode(db, '400'))?.kind, 'off');
    await assert.rejects(saveFood(db, { ...draft, barcode: null, per100: { kcal: 100, protein: 80, carbs: 30, fat: 5 } }, 'custom'), /mehr als 100 g/);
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

    await deleteEntry(db, entries[1].id);
    entries = await listEntries(db, day);
    assert.equal(entries.length, 1);
    await assert.rejects(addFoodEntry(db, { foodId: CHICKEN, grams: 0, meal: 'lunch', day }), /Menge/);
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
});
