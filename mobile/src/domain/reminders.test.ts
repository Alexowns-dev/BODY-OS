import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { DEFAULT_REMINDERS, foodLoggedEnough, parseTime, planReminders } from './reminders.ts';

const on = { weigh: { on: true, time: '07:30' }, food: { on: true, time: '20:00' } };
const none = { weighedToday: false, foodLoggedEnough: false };

describe('Erinnerungen', () => {
  it('plant nichts, wenn alles aus ist', () => {
    assert.equal(planReminders(DEFAULT_REMINDERS, new Date(2026, 11, 4, 6), none).length, 0);
  });

  it('plant je Art eine pro Tag für die nächsten Tage', () => {
    const list = planReminders(on, new Date(2026, 11, 4, 6, 0), none, 3);
    assert.equal(list.length, 6);
    assert.deepEqual(
      list.slice(0, 2).map((r) => [r.kind, r.at.getHours(), r.at.getMinutes(), r.url]),
      [
        ['weigh', 7, 30, '/gewicht'],
        ['food', 20, 0, '/essen'],
      ],
    );
    assert.equal(new Set(list.map((r) => r.id)).size, 6);
  });

  it('lässt heute aus, was schon erledigt oder vorbei ist', () => {
    const morning = planReminders(on, new Date(2026, 11, 4, 6, 0), { weighedToday: true, foodLoggedEnough: false }, 2);
    assert.equal(morning.filter((r) => r.at.getDate() === 4 && r.kind === 'weigh').length, 0);
    const late = planReminders(on, new Date(2026, 11, 4, 21, 0), none, 2);
    assert.ok(late.every((r) => r.at.getDate() === 5));
  });

  it('bewertet Essen fair und parst Zeiten', () => {
    assert.equal(foodLoggedEnough(1, 1700, 2300), true);
    assert.equal(foodLoggedEnough(2, 900, 2300), false);
    assert.equal(foodLoggedEnough(3, 0, null), true);
    assert.deepEqual(parseTime('7:05'), { h: 7, m: 5 });
    assert.equal(parseTime('25:00'), null);
  });
});
