import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  estimateTdee,
  findPatterns,
  formatWeek,
  isoWeekKey,
  shiftDay,
  weekdayMon,
  weeklySummaries,
  weekStart,
  type FoodDay,
  type TrendPoint,
} from './coach-insights.ts';

// Alle Werte sind erfundene Testwerte.
const TODAY = '2026-12-05'; // Samstag

const days = (from: string, n: number) => Array.from({ length: n }, (_, i) => shiftDay(from, i));

describe('Kalender', () => {
  it('kennt Wochentage, Wochenanfang und ISO-Wochen', () => {
    assert.equal(weekdayMon('2026-12-05'), 5);
    assert.equal(weekdayMon('2026-11-30'), 0);
    assert.equal(weekStart('2026-12-06'), '2026-11-30');
    assert.equal(isoWeekKey('2026-12-05'), '2026-W49');
    assert.equal(isoWeekKey('2026-01-01'), '2026-W01');
    assert.equal(isoWeekKey('2027-01-01'), '2026-W53');
    assert.equal(isoWeekKey('2024-12-30'), '2025-W01');
  });
});

describe('Wochenbilanzen', () => {
  it('fasst Essen, Training und Trend pro Woche zusammen', () => {
    const food: FoodDay[] = days('2026-11-23', 13).map((day) => ({ day, kcal: 2200, proteinG: 150 }));
    food.push({ day: '2026-11-24', kcal: 300, proteinG: 10 }); // doppelt – unvollständiger Tag zählt nur als erfasst
    const weeks = weeklySummaries({
      today: TODAY,
      weeks: 4,
      food,
      workoutDays: ['2026-11-24', '2026-11-26', '2026-12-01'],
      weights: [
        { day: '2026-11-23', kg: 90, trendKg: 90 },
        { day: '2026-11-29', kg: 89.5, trendKg: 89.6 },
      ],
      health: [],
      checkins: [{ week: '2026-W48', sleep: 4, stress: 2, hunger: 3, motivation: 5 }],
      proteinTargetG: 160,
    });
    assert.equal(weeks.length, 2);
    assert.equal(weeks[0].week, '2026-W49');
    assert.equal(weeks[0].current, true);
    assert.equal(weeks[0].trainings, 1);
    const last = weeks[1];
    assert.equal(last.week, '2026-W48');
    assert.equal(last.trainings, 2);
    assert.equal(last.avgKcal, 2200);
    assert.equal(last.proteinHitDays, 7);
    assert.equal(last.checkin?.motivation, 5);
    const text = formatWeek(last, 160);
    assert.match(text, /KW 48 \(23\.11\.–29\.11\.\)/);
    assert.match(text, /Ø 2\.200 kcal/);
    assert.match(text, /2 Trainings/);
    assert.match(text, /Trend 90,0→89,6 kg/);
    assert.match(text, /Check-in: Schlaf 4\/5/);
  });
});

describe('Echter Verbrauch', () => {
  const food = (n: number, kcal = 2300): FoodDay[] => days(shiftDay(TODAY, -n), n).map((day) => ({ day, kcal, proteinG: 140 }));
  const trend = (from: number, to: number): TrendPoint[] =>
    days(shiftDay(TODAY, -27), 27)
      .filter((_, i) => i % 3 === 0)
      .map((day, i, all) => {
        const kg = from + ((to - from) * i) / (all.length - 1);
        return { day, kg, trendKg: kg };
      });

  it('rechnet aus Essen und Trend', () => {
    // 1 kg weniger über 24 Tage bei 2.300 kcal → ca. 2.300 + 7700/24 ≈ 2.620
    const t = estimateTdee(food(28), trend(90, 89), TODAY);
    assert.equal(t.ok, true);
    if (t.ok) {
      assert.ok(t.kcal > 2550 && t.kcal < 2700, String(t.kcal));
      assert.equal(t.confidence, 'hoch');
    }
  });

  it('sagt ehrlich, wenn Daten fehlen', () => {
    const few = estimateTdee(food(10), trend(90, 89), TODAY);
    assert.equal(few.ok, false);
    if (!few.ok) assert.match(few.reason, /10 von mindestens 14/);
    const noWeights = estimateTdee(food(28), [], TODAY);
    assert.equal(noWeights.ok, false);
  });
});

describe('Muster', () => {
  it('findet Wochenend-Effekt, Protein-Treffer und Stagnation', () => {
    const food: FoodDay[] = days(shiftDay(TODAY, -56), 56).map((day) => ({
      day,
      kcal: weekdayMon(day) >= 5 ? 2900 : 2100,
      proteinG: 170,
    }));
    const lifts = [
      {
        name: 'Bankdrücken',
        sessions: [100, 102, 101, 100, 101, 102].map((e1rm, i) => ({ day: shiftDay(TODAY, -30 + i * 5), e1rm })),
      },
    ];
    const p = findPatterns({ today: TODAY, food, workoutDays: [], health: [], lifts, proteinTargetG: 160, plannedTrainingDays: null });
    assert.ok(p.some((x) => /Wochenende isst du im Schnitt 800 kcal mehr/.test(x)), p.join('\n'));
    assert.ok(p.some((x) => /Protein sitzt/.test(x)));
    assert.ok(p.some((x) => /Bankdrücken: seit 4 Einheiten kein neuer Bestwert/.test(x)));
  });

  it('warnt bei lückenhafter Erfassung und wenig Schlaf', () => {
    const p = findPatterns({
      today: TODAY,
      food: [{ day: shiftDay(TODAY, -2), kcal: 2000, proteinG: 100 }],
      workoutDays: [],
      health: days(shiftDay(TODAY, -7), 7).map((day) => ({ day, sleepMinutes: 340, steps: null })),
      lifts: [],
      proteinTargetG: null,
      plannedTrainingDays: null,
    });
    assert.match(p[0], /nur an 1 der letzten 7 Tage/);
    assert.ok(p.some((x) => /Schlaf im Schnitt nur 5,7 h/.test(x)));
  });
});
