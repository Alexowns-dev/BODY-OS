/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { dailyBrief, type BriefInput } from './brief.ts';

// Erfundene Testwerte – keine echten Messungen.
const base: BriefInput = {
  hour: 18,
  weekday: 4,
  name: 'Test',
  weight: { trendKg: 110, perWeekKg: -0.6, daysSinceLast: 0 },
  goalWeightKg: 95,
  targetRateKg: -0.75,
  food: { kcal: 1200, proteinG: 80, entries: 3 },
  targets: { kcal: 2300, proteinG: 190 },
  trainedToday: false,
  workoutsThisWeek: 1,
  trainingDays: 3,
  daysSinceWorkout: 2,
};

describe('Tagesbrief', () => {
  it('begrüßt passend zur Tageszeit und mit Namen', () => {
    assert.equal(dailyBrief(base).greeting, 'Guten Abend, Test.');
    assert.equal(dailyBrief({ ...base, hour: 7, name: null }).greeting, 'Guten Morgen.');
  });

  it('fasst Training, Essen und Gewicht in höchstens drei Sätzen zusammen', () => {
    const b = dailyBrief(base);
    assert.equal(b.lines.length, 3);
    assert.deepEqual(
      b.lines.map((l) => l.kind),
      ['training', 'food', 'weight'],
    );
    assert.match(b.lines[0].text, /Noch 2 Einheiten bis Sonntag/);
    assert.match(b.lines[1].text, /Noch 110 g Protein offen – mach das Abendessen eiweißreich/);
    assert.match(b.lines[2].text, /−0,6 kg\/Woche – im Plan\. Noch 15 kg bis zum Ziel \(95 kg\)/);
  });

  it('bleibt fair, wenn Einträge fehlen', () => {
    const b = dailyBrief({ ...base, food: { kcal: 0, proteinG: 0, entries: 0 }, weight: { ...base.weight!, daysSinceLast: 6 } });
    assert.ok(b.lines.some(({ text: l }) => /nichts eingetragen\. Schätzen reicht/.test(l)));
    assert.ok(b.lines.some(({ text: l }) => /Letzte Messung vor 6 Tagen/.test(l)));
    assert.ok(b.lines.every(({ text: l }) => !/vergessen|schlecht/.test(l)));
  });

  it('erkennt Wochenziel, erledigtes Training und zu schnelles Abnehmen', () => {
    assert.match(dailyBrief({ ...base, workoutsThisWeek: 3 }).lines[0].text, /Wochenziel erreicht \(3\/3\)/);
    assert.match(dailyBrief({ ...base, trainedToday: true }).lines[0].text, /erledigt/);
    const fast = dailyBrief({ ...base, weight: { trendKg: 110, perWeekKg: -1.3, daysSinceLast: 1 } });
    assert.match(fast.lines[2].text, /schneller als geplant/);
  });

  it('wenig Kalorien, viel Protein offen: mageres Eiweiß', () => {
    const b = dailyBrief({ ...base, food: { kcal: 2100, proteinG: 100, entries: 4 } });
    assert.match(b.lines[1].text, /kaum Kalorien übrig/);
  });

  it('ohne Training bisher: Einheit 1', () => {
    assert.match(dailyBrief({ ...base, daysSinceWorkout: null, workoutsThisWeek: 0 }).lines[0].text, /Einheit 1/);
  });
  it('nennt die nächste Plan-Einheit', () => {
    const b = dailyBrief({ ...base, nextSession: 'Ganzkörper B' });
    assert.match(b.lines[0].text, /Ganzkörper B heute hält die Woche im Plan/);
    const late = dailyBrief({ ...base, weekday: 1, daysSinceWorkout: 4, nextSession: 'Ganzkörper B' });
    assert.match(late.lines[0].text, /vor 4 Tagen\. Heute wäre Ganzkörper B dran\./);
  });
});
