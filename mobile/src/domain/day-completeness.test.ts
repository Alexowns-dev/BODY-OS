/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { estimateTdee, shiftDay, type FoodDay, type TrendPoint } from './coach-insights.ts';
import { completeDays, type LoggedDay } from './day-completeness.ts';
import { KCAL_PER_KG_FAT, type Meal } from './nutrition.ts';

const ALL: Meal[] = ['breakfast', 'lunch', 'dinner', 'snack'];
const MAIN: Meal[] = ['breakfast', 'lunch', 'dinner'];
const day = (i: number) => shiftDay('2026-11-01', i);

/** 20 normale Tage mit ~2200 kcal und allen Mahlzeiten – dein übliches Muster. */
const usual = (meals: Meal[] = ALL): LoggedDay[] =>
  Array.from({ length: 20 }, (_, i) => ({ day: day(i), kcal: 2100 + (i % 5) * 50, meals }));

describe('Vollständig eingetragene Tage erkennen', () => {
  it('leichter, aber echter Tag zählt: 1600 statt 2200 kcal – auch wenn das Abendessen fehlt', () => {
    const days = [
      ...usual(),
      { day: day(20), kcal: 1600, meals: MAIN },
      { day: day(21), kcal: 1600, meals: ['breakfast', 'lunch'] as Meal[] },
    ];
    const c = completeDays(days);
    assert.ok(c.has(day(20)));
    assert.ok(c.has(day(21)), '1600 von 2200 ist ein leichter Tag, kein vergessener');
  });

  it('vergessenes Abendessen: deutlich weniger UND übliche Mahlzeit fehlt → zählt nicht', () => {
    const c = completeDays([...usual(), { day: day(20), kcal: 1200, meals: ['breakfast', 'lunch', 'snack'] }]);
    assert.ok(!c.has(day(20)));
  });

  it('sehr wenig gegessen, aber alle Mahlzeiten eingetragen (z. B. krank) → zählt', () => {
    const c = completeDays([...usual(), { day: day(20), kcal: 1100, meals: MAIN }]);
    assert.ok(c.has(day(20)));
  });

  it('fehlender Snack ist kein Hinweis – Snacks sind unregelmäßig', () => {
    const c = completeDays([...usual(), { day: day(20), kcal: 1300, meals: MAIN }]);
    assert.ok(c.has(day(20)));
  });

  it('wer nie frühstückt, dem fehlt kein Frühstück', () => {
    const c = completeDays([...usual(['lunch', 'dinner']), { day: day(20), kcal: 1300, meals: ['lunch', 'dinner'] }]);
    assert.ok(c.has(day(20)));
  });

  it('unter 800 kcal zählt nie – ganz ohne Muster, wie bisher', () => {
    const c = completeDays([...usual(), { day: day(20), kcal: 650, meals: MAIN }]);
    assert.ok(!c.has(day(20)));
    assert.ok(!completeDays([{ day: day(0), kcal: 799 }]).has(day(0)));
    assert.ok(completeDays([{ day: day(0), kcal: 800 }]).has(day(0)));
  });

  it('ohne genug Vergleichstage oder ohne Mahlzeit-Angaben gilt nur die 800-kcal-Grenze', () => {
    const few = [...usual().slice(0, 5), { day: day(20), kcal: 1000, meals: ['breakfast'] as Meal[] }];
    assert.ok(completeDays(few).has(day(20)));
    const noMeals = [...usual().map(({ day: d, kcal }) => ({ day: d, kcal })), { day: day(20), kcal: 1000 }];
    assert.ok(completeDays(noMeals).has(day(20)));
  });

  it('kaputte Werte stürzen nicht ab', () => {
    const c = completeDays([...usual(), { day: day(20), kcal: Number.NaN, meals: MAIN }, { day: day(21), kcal: -5, meals: [] }]);
    assert.ok(!c.has(day(20)) && !c.has(day(21)));
    assert.equal(completeDays([]).size, 0);
  });
});

describe('Echter Verbrauch bleibt richtig', () => {
  const TRUE_TDEE = 2500;
  const today = day(40);

  /** 28 Tage bis gestern: echte Kalorien je Tag, eingetragene Kalorien und Mahlzeiten. Gewicht folgt dem echten Essen. */
  function scenario(days: { real: number; logged: number; meals: Meal[] }[]) {
    const end = shiftDay(today, -1);
    const food: FoodDay[] = days.map((d, i) => ({ day: shiftDay(end, i - 27), kcal: d.logged, proteinG: 150, meals: d.meals }));
    // Vergleichstage davor (dein Muster).
    for (let i = 0; i < 14; i++) food.unshift({ day: shiftDay(end, -28 - i), kcal: 2200, proteinG: 150, meals: ALL });
    let kg = 90;
    const trend: TrendPoint[] = days.map((d, i) => {
      const p = { day: shiftDay(end, i - 27), kg, trendKg: kg };
      kg += (d.real - TRUE_TDEE) / KCAL_PER_KG_FAT;
      return p;
    });
    return estimateTdee(food, trend, today);
  }

  it('vergessene Abendessen ziehen den Verbrauch nicht mehr nach unten', () => {
    const days = Array.from({ length: 28 }, (_, i) =>
      i % 5 === 2 ? { real: 2200, logged: 1400, meals: ['breakfast', 'lunch'] as Meal[] } : { real: 2200, logged: 2200, meals: ALL },
    );
    const t = scenario(days);
    assert.ok(t.ok);
    assert.ok(Math.abs(t.kcal - TRUE_TDEE) <= 40, `geschätzt ${t.kcal}, echt ${TRUE_TDEE}`);
    assert.equal(t.loggedDays, 22);
  });

  it('echte leichte Tage zählen mit – der Verbrauch stimmt trotzdem', () => {
    const days = Array.from({ length: 28 }, (_, i) =>
      i % 5 === 2 ? { real: 1600, logged: 1600, meals: ALL } : { real: 2200, logged: 2200, meals: ALL },
    );
    const t = scenario(days);
    assert.ok(t.ok);
    assert.ok(Math.abs(t.kcal - TRUE_TDEE) <= 40, `geschätzt ${t.kcal}, echt ${TRUE_TDEE}`);
    assert.equal(t.loggedDays, 28, 'alle Tage zählen');
  });
});
