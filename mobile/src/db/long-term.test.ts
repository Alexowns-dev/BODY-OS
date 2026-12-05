/// <reference types="node" />
/**
 * Langzeit-Test: drei Jahre Nutzung (erfundene Testwerte) – bleibt alles richtig und schnell?
 * Prüft Abfragen, die mit der Datenmenge wachsen, und Grenzfälle über Jahre (Jahreswechsel, Zeitumstellung).
 */
import assert from 'node:assert/strict';
import { before, describe, it } from 'node:test';

import { EXERCISE_CATALOG } from '../domain/exercise-catalog.ts';
import { comebackProgress, weekStart } from '../domain/comeback.ts';
import { weeklyInsight } from '../domain/insight.ts';
import { addDays, daysBetween, smoothTrend, weightStats } from '../domain/weight.ts';
import { foodsForMeal, lastPortions, nutritionByDay, usualMeal } from './food.ts';
import { createTestDb } from './test-db.ts';
import { listWeights, toDaily } from './weights.ts';
import {
  addExercise,
  completeSet,
  exerciseHistory,
  finishWorkout,
  getWorkout,
  lastPerformance,
  listWorkouts,
  startWorkout,
  strengthOverview,
  workoutDays,
  workoutEnd,
  workoutRecords,
} from './workouts.ts';

const FIRST_DAY = '2024-01-01';
const DAYS = 3 * 365;
const TODAY = addDays(FIRST_DAY, DAYS - 1);
const USER = 'local';
const EXERCISES = EXERCISE_CATALOG.slice(0, 12).map((e) => e.id);
const FOODS = ['basic_haehnchenbrust_roh', 'basic_banane', 'basic_haferflocken', 'basic_magerquark', 'basic_reis_gekocht'];

type TestDb = Awaited<ReturnType<typeof createTestDb>>;

/** Deterministischer Zufall, damit der Test immer gleich läuft. */
function rng(seed: number) {
  return () => {
    seed = (seed * 1103515245 + 12345) % 2 ** 31;
    return seed / 2 ** 31;
  };
}

async function seedThreeYears(): Promise<TestDb> {
  const db = await createTestDb();
  const rand = rng(42);
  const known = new Set(
    (db.raw.prepare('SELECT id FROM foods').all() as { id: string }[]).map((r) => r.id).filter((id) => FOODS.includes(id)),
  );
  assert.equal(known.size, FOODS.length, 'Grundnahrungsmittel fehlen im Katalog');

  const food = db.raw.prepare(
    `INSERT INTO food_entries (id, user_id, eaten_at, day, meal, food_id, name, amount_g, kcal, protein_g, carbs_g, fat_g)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  );
  const weight = db.raw.prepare('INSERT INTO body_weights (id, user_id, measured_at, weight_kg) VALUES (?, ?, ?, ?)');
  const workout = db.raw.prepare('INSERT INTO workouts (id, user_id, title, started_at, ended_at) VALUES (?, ?, ?, ?, ?)');
  const set = db.raw.prepare(
    `INSERT INTO workout_sets (id, user_id, workout_id, exercise_id, exercise_position, set_index, weight_kg, reps, completed, performed_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?)`,
  );

  db.raw.exec('BEGIN');
  let kg = 98;
  for (let i = 0; i < DAYS; i++) {
    const day = addDays(FIRST_DAY, i);
    // Essen: an ~85 % der Tage, je Mahlzeit 1–3 Einträge.
    if (rand() < 0.85) {
      for (const [mi, meal] of (['breakfast', 'lunch', 'dinner', 'snack'] as const).entries()) {
        const n = 1 + Math.floor(rand() * 3);
        for (let k = 0; k < n; k++) {
          const foodId = FOODS[(i + mi + k) % FOODS.length];
          food.run(`f-${i}-${mi}-${k}`, USER, `${day}T${String(7 + mi * 4).padStart(2, '0')}:0${k}:00Z`, day, meal, foodId, foodId, 120, 250 + rand() * 300, 10 + rand() * 30, 30, 10);
        }
      }
    }
    // Gewicht: an ~70 % der Tage, langsamer Trend mit Rauschen und einer Pause im Sommer 2025.
    kg += (rand() - 0.52) * 0.3;
    const pause = day >= '2025-07-01' && day < '2025-08-15';
    if (!pause && rand() < 0.7) weight.run(`w-${i}`, USER, `${day}T06:30:00Z`, Math.round(kg * 10) / 10);
    // Training: jeden 2.–3. Tag, 6 Übungen × 4 Sätze.
    if (i % 3 !== 2 && rand() < 0.75) {
      const id = `t-${i}`;
      workout.run(id, USER, 'Ganzkörper', `${day}T17:00:00.000Z`, `${day}T18:05:00.000Z`);
      for (let p = 0; p < 6; p++) {
        const ex = EXERCISES[(i + p) % EXERCISES.length];
        for (let s = 0; s < 4; s++) {
          set.run(`${id}-${p}-${s}`, USER, id, ex, p, s, 40 + (i / DAYS) * 30 + p * 5, 8 + (s % 3), `${day}T17:${String(5 + p * 9 + s).padStart(2, '0')}:00.000Z`);
        }
      }
    }
  }
  db.raw.exec('COMMIT');
  return db;
}

/** Misst eine Abfrage und meldet sie, wenn sie die Grenze reißt. */
async function timed<T>(label: string, limitMs: number, run: () => Promise<T>): Promise<T> {
  const start = performance.now();
  const result = await run();
  const ms = performance.now() - start;
  assert.ok(ms < limitMs, `${label} dauerte ${ms.toFixed(0)} ms (Grenze ${limitMs} ms)`);
  return result;
}

describe('Langzeit: drei Jahre Daten', () => {
  let db: TestDb;
  before(async () => {
    db = await seedThreeYears();
  });

  it('hat realistische Mengen angelegt', () => {
    const count = (t: string) => (db.raw.prepare(`SELECT COUNT(*) AS n FROM ${t}`).get() as { n: number }).n;
    assert.ok(count('food_entries') > 6000);
    assert.ok(count('workouts') > 450);
    assert.ok(count('workout_sets') > 10_000);
    assert.ok(count('body_weights') > 600);
  });

  it('Verlauf: die neuesten Einheiten mit richtigen Summen – nur deren Sätze werden gezählt', async () => {
    const list = await timed('listWorkouts', 150, () => listWorkouts(db, { limit: 20 }));
    assert.equal(list.length, 20);
    assert.ok(list[0].startedAt > list[19].startedAt);
    assert.ok(list.every((w) => w.setCount === 24 && w.exerciseCount === 6));
    // Gegenprobe mit der direkten Abfrage über alle Einheiten.
    const newest = db.raw
      .prepare(`SELECT id FROM workouts WHERE deleted_at IS NULL AND ended_at IS NOT NULL ORDER BY started_at DESC LIMIT 20`)
      .all() as { id: string }[];
    assert.deepEqual(
      list.map((w) => w.id),
      newest.map((r) => r.id),
    );
  });

  it('Heute: Trainingstage kommen schnell und ohne Sätze', async () => {
    const days = await timed('workoutDays', 60, () => workoutDays(db, 400));
    assert.equal(days.length, 400);
    assert.ok(days[0] > days[399]);
    const keys = days.map((d) => d.slice(0, 10));
    const comeback = comebackProgress(keys, TODAY);
    assert.ok(comeback === null || comeback.week >= 1);
  });

  it('Übungen: letzter Stand, Verlauf und Bestwerte bleiben schnell', async () => {
    const ex = EXERCISES[0];
    const last = await timed('lastPerformance', 80, () => lastPerformance(db, ex));
    assert.equal(last.length, 4);
    const history = await timed('exerciseHistory', 150, () => exerciseHistory(db, ex, 30));
    assert.equal(history.length, 30);
    assert.ok(history[0].startedAt > history[29].startedAt);
    const latest = (await listWorkouts(db, { limit: 1 }))[0];
    await timed('workoutRecords', 400, () => workoutRecords(db, latest.id));
    const strength = await timed('strengthOverview', 400, () => strengthOverview(db));
    assert.equal(strength.length, EXERCISES.length);
    assert.ok(strength.every((s) => s.sessions > 50 && s.bestE1rm >= s.firstE1rm));
  });

  it('Essen: Vorschläge, „Wie immer“, Portionen und Wochenanalyse', async () => {
    const meal = await timed('foodsForMeal', 150, () => foodsForMeal(db, 'breakfast', TODAY));
    assert.ok(meal.length > 0 && meal.length <= 12);
    await timed('usualMeal', 150, () => usualMeal(db, 'dinner', TODAY));
    await timed('lastPortions', 60, () => lastPortions(db, FOODS[0]));
    const week = await timed('nutritionByDay', 60, () => nutritionByDay(db, addDays(TODAY, -7), TODAY));
    assert.ok(week.length >= 3 && week.length <= 7);
    assert.ok(week.every((d) => d.day < TODAY && d.kcal > 0));
    const insight = weeklyInsight({ days: week, targets: { kcal: 2300, proteinG: 160 }, weightPerWeekKg: -0.2, targetRateKg: -0.5 });
    assert.ok(insight.text.length > 20);
  });

  it('Gewicht: Trend über drei Jahre mit Lücke bleibt endlich und plausibel', async () => {
    const daily = toDaily(await timed('listWeights', 100, () => listWeights(db)));
    const trend = smoothTrend(daily);
    assert.equal(trend.length, daily.length);
    assert.ok(trend.every((v) => Number.isFinite(v) && v > 60 && v < 140));
    const stats = weightStats(daily);
    assert.ok(stats && Number.isFinite(stats.trendKg));
  });
});

describe('Langzeit: vergessene Einheiten', () => {
  it('schätzt das Ende kurz nach dem letzten Satz, wenn erst Tage später abgeschlossen wird', () => {
    assert.equal(workoutEnd('2026-12-03T09:00:00.000Z', '2026-12-01T18:20:00.000Z'), '2026-12-01T18:30:00.000Z');
  });

  it('lässt normale Einheiten unverändert', () => {
    assert.equal(workoutEnd('2026-12-01T18:40:00.000Z', '2026-12-01T18:20:00.000Z'), '2026-12-01T18:40:00.000Z');
    assert.equal(workoutEnd('2026-12-01T18:40:00.000Z', null), '2026-12-01T18:40:00.000Z');
  });

  it('speichert bei einer über Nacht offenen Einheit keine Dauer von über einem Tag', async () => {
    const db = await createTestDb();
    const id = await startWorkout(db, { startedAt: '2026-12-01T17:00:00.000Z' });
    const pos = await addExercise(db, id, EXERCISES[0]);
    const set = (await getWorkout(db, id))!.exercises.find((e) => e.position === pos)!.sets[0];
    await completeSet(db, set.id, { weightKg: 50, reps: 10 });
    db.raw.prepare('UPDATE workout_sets SET performed_at = ? WHERE id = ?').run('2026-12-01T17:40:00.000Z', set.id);
    const summary = await finishWorkout(db, id, '2026-12-02T08:15:00.000Z');
    assert.equal(summary.endedAt, '2026-12-01T17:50:00.000Z');
    assert.equal(summary.durationS, 50 * 60);
  });
});

describe('Langzeit: Kalender über Jahre', () => {
  it('rechnet über Zeitumstellung und Jahreswechsel exakt in Tagen', () => {
    assert.equal(addDays('2026-03-28', 1), '2026-03-29');
    assert.equal(addDays('2026-03-29', 1), '2026-03-30');
    assert.equal(addDays('2026-10-24', 2), '2026-10-26');
    assert.equal(daysBetween('2026-03-01', '2026-04-01'), 31);
    assert.equal(addDays('2026-12-31', 1), '2027-01-01');
    assert.equal(addDays('2028-02-28', 1), '2028-02-29');
    assert.equal(weekStart('2027-01-01'), '2026-12-28');
    assert.equal(weekStart('2026-12-28'), '2026-12-28');
  });
});
