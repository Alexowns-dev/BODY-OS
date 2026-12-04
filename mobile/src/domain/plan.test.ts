import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { EXERCISE_CATALOG } from './exercise-catalog.ts';
import { estimateMinutes, nextSlot, planFor } from './plan.ts';

const names = new Set(EXERCISE_CATALOG.map((e) => e.name));

describe('planFor', () => {
  it('liefert passende Splits', () => {
    assert.deepEqual(
      [1, 2, 3, 4, 5, 6, 7].map((d) => planFor(d).sessions.length),
      [1, 2, 3, 4, 5, 3, 3],
    );
    assert.equal(planFor(2).sessions[0].name, 'Ganzkörper A');
  });

  it('nutzt nur Übungen aus dem Katalog mit Wiederholungs-Tracking', () => {
    for (const d of [1, 2, 3, 4, 5, 6]) {
      for (const s of planFor(d).sessions) {
        for (const e of s.exercises) {
          assert.ok(names.has(e.name), `${e.name} fehlt im Katalog`);
          const c = EXERCISE_CATALOG.find((x) => x.name === e.name)!;
          assert.ok(c.tracking === 'weight_reps' || c.tracking === 'reps', `${e.name}: ${c.tracking}`);
          assert.ok(e.repMin <= e.repMax && e.sets > 0);
        }
        assert.ok(new Set(s.exercises.map((e) => e.name)).size === s.exercises.length, `${s.name}: doppelte Übung`);
      }
    }
  });

  it('schätzt die Dauer realistisch', () => {
    for (const s of planFor(3).sessions) {
      const m = estimateMinutes(s);
      assert.ok(m >= 35 && m <= 60, `${s.name}: ${m} Min`);
    }
  });
});

describe('nextSlot', () => {
  it('rotiert und fängt bei 0 an', () => {
    assert.equal(nextSlot(null, 3), 0);
    assert.equal(nextSlot(0, 3), 1);
    assert.equal(nextSlot(2, 3), 0);
    assert.equal(nextSlot(5, 0), 0);
  });
});
