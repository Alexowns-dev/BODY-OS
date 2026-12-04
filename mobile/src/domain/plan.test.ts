import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { EXERCISE_CATALOG } from './exercise-catalog.ts';
import {
  draftFromLibrary,
  emptyDraft,
  estimateMinutes,
  formatScheme,
  nextSessionName,
  nextSlot,
  PLAN_LIBRARY,
  recommendPlans,
  validateDraft,
} from './plan.ts';

const byName = new Map(EXERCISE_CATALOG.map((e) => [e.name, e]));

describe('Plan-Vorlagen', () => {
  it('nutzen nur Katalog-Übungen mit Wiederholungen, ohne Doppelungen', () => {
    for (const p of PLAN_LIBRARY) {
      assert.equal(validateDraft(draftFromLibrary(p)), null, p.key);
      for (const s of p.sessions) {
        assert.equal(new Set(s.exercises.map((e) => e.name)).size, s.exercises.length, `${s.name} doppelt`);
        for (const e of s.exercises) {
          const c = byName.get(e.name);
          assert.ok(c, `${e.name} fehlt im Katalog`);
          assert.ok(c.tracking === 'weight_reps' || c.tracking === 'reps', e.name);
        }
        const sets = s.exercises.reduce((n, e) => n + e.sets, 0);
        assert.ok(estimateMinutes(sets) >= 30 && estimateMinutes(sets) <= 60, `${s.name}: ${estimateMinutes(sets)} Min`);
      }
    }
    assert.equal(new Set(PLAN_LIBRARY.map((p) => p.key)).size, PLAN_LIBRARY.length);
  });

  it('empfiehlt passend zu den Trainingstagen', () => {
    assert.equal(recommendPlans(4)[0].key, 'ul4');
    assert.equal(recommendPlans(2)[0].key, 'full2');
    assert.equal(recommendPlans(null)[0].daysPerWeek, 3);
  });
});

describe('Plan-Entwürfe', () => {
  it('prüft verständlich', () => {
    const d = emptyDraft();
    assert.match(validateDraft(d)!, /„Tag A“ hat noch keine Übung/);
    d.sessions[0].exercises.push({ exerciseId: 'x', name: 'Test', sets: 3, repMin: 12, repMax: 8 });
    assert.match(validateDraft(d)!, /Wiederholungen prüfen/);
    d.sessions[0].exercises[0].repMax = 15;
    assert.equal(validateDraft(d), null);
    assert.equal(nextSessionName(d), 'Tag B');
    assert.equal(formatScheme({ sets: 3, repMin: 8, repMax: 12 }), '3 × 8–12');
  });

  it('rotiert und fängt bei 0 an', () => {
    assert.equal(nextSlot(null, 3), 0);
    assert.equal(nextSlot(2, 3), 0);
    assert.equal(nextSlot(5, 0), 0);
  });
});
