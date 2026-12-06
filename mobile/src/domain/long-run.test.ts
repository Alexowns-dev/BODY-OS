/**
 * Langzeit-Simulation: ein erfundener Mensch über zwei Jahre, dessen wahres Gewicht bekannt ist.
 * Prüft, ob Trend, Tempo, Zieldatum und der gemessene Verbrauch über Wochen, Monate und Jahre stimmen –
 * und ob das Nachjustieren der Kalorien (die App „lernt“ den echten Verbrauch) zur Wahrheit hinführt.
 * Alle Werte sind erfundene Testwerte.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { calibratedTdee, estimateTdee, type FoodDay, type TrendPoint } from './coach-insights.ts';
import { KCAL_PER_KG_FAT } from './nutrition.ts';
import { addDays, forwardTrend, goalEta, weightStats, type DayWeight } from './weight.ts';

const START = '2025-01-01';

/** Deterministischer Zufall, damit die Simulation immer gleich läuft. */
function rng(seed: number) {
  return () => {
    seed = (seed * 1103515245 + 12345) % 2 ** 31;
    return seed / 2 ** 31;
  };
}

/** Normalverteiltes Rauschen (Box-Muller). */
function gauss(rand: () => number, sd: number): number {
  const u = Math.max(1e-9, rand());
  const v = rand();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v) * sd;
}

/** Wahrer Verbrauch: sinkt mit dem Gewicht (ca. 25 kcal pro kg). */
const trueTdee = (kg: number) => 2900 + 25 * (kg - 120);

type Day = { day: string; trueKg: number; scaleKg: number; eatenKcal: number; tdee: number };

/**
 * Simuliert Tage nach der Energiebilanz: Gewicht ändert sich um (gegessen − Verbrauch) / 7700.
 * Die Waage zeigt das wahre Gewicht plus Wasser-Schwankung (± ca. 0,6 kg).
 */
function simulate(days: number, eat: (day: number, kg: number) => number, seed = 7): Day[] {
  const rand = rng(seed);
  let kg = 120;
  const out: Day[] = [];
  for (let i = 0; i < days; i++) {
    const tdee = trueTdee(kg);
    const eaten = eat(i, kg);
    out.push({ day: addDays(START, i), trueKg: kg, scaleKg: Math.round((kg + gauss(rand, 0.6)) * 10) / 10, eatenKcal: eaten, tdee });
    kg += (eaten - tdee) / KCAL_PER_KG_FAT;
  }
  return out;
}

/** Wahres Tempo (kg/Woche) aus dem wahren Gewicht der letzten 28 Tage. */
function trueRate(sim: Day[], i: number): number {
  return ((sim[i].trueKg - sim[i - 28].trueKg) / 28) * 7;
}

/** Messungen nur an manchen Tagen (z. B. jeden 3. Tag, wöchentlich). */
function weighIns(sim: Day[], every: number): DayWeight[] {
  return sim.filter((_, i) => i % every === 0).map((d) => ({ day: d.day, kg: d.scaleKg }));
}

describe('Langzeit: Gewichtstrend über zwei Jahre', () => {
  // Phasen: 9 Monate Defizit, 3 Monate halten, 6 Monate leichtes Defizit, 6 Monate halten.
  const eat = (i: number, kg: number) => {
    if (i < 270) return trueTdee(kg) - 600;
    if (i < 360) return trueTdee(kg);
    if (i < 540) return trueTdee(kg) - 300;
    return trueTdee(kg);
  };
  const sim = simulate(730, eat);

  // Je seltener gewogen wird, desto mehr Spielraum – einzelne Messungen schwanken (Wasser) und zählen dann mehr.
  // Grenzen mit Luft gewählt: auch mit anderen Zufallswerten durchgerechnet.
  const LIMITS = [
    { every: 1, label: 'täglich', trend: 1.0, rate: 0.2 },
    { every: 3, label: 'jeden 3. Tag', trend: 1.2, rate: 0.3 },
    { every: 7, label: 'einmal pro Woche', trend: 2.0, rate: 0.45 },
  ];
  for (const { every, label, trend: maxTrend, rate: maxRate } of LIMITS) {
    it(`Trend und Tempo stimmen beim Wiegen ${label}`, () => {
      const points = weighIns(sim, every);
      let worstTrend = 0;
      let worstRate = 0;
      // Jeden Monat prüfen – ab dem 2. Monat, und 6 Wochen nach jedem Phasenwechsel (Tempo braucht Zeit).
      for (let i = 60; i < sim.length; i += 30) {
        const seen = points.filter((p) => p.day <= sim[i].day);
        const s = weightStats(seen);
        assert.ok(s);
        worstTrend = Math.max(worstTrend, Math.abs(s.trendKg - sim[i].trueKg));
        const settled = [270, 360, 540].every((change) => i < change || i >= change + 42);
        if (settled && s.perWeekKg !== null) worstRate = Math.max(worstRate, Math.abs(s.perWeekKg - trueRate(sim, i)));
      }
      assert.ok(worstTrend < maxTrend, `Trend weicht bis ${worstTrend.toFixed(2)} kg ab (${label})`);
      assert.ok(worstRate < maxRate, `Tempo weicht bis ${worstRate.toFixed(2)} kg/Woche ab (${label})`);
    });
  }

  it('erkennt das Halten nach dem Abnehmen innerhalb von 6 Wochen', () => {
    const s = weightStats(weighIns(sim, 1).filter((p) => p.day <= sim[270 + 42].day));
    assert.ok(s && s.perWeekKg !== null);
    assert.ok(Math.abs(s.perWeekKg) < 0.25, `nach 6 Wochen Halten noch ${s.perWeekKg.toFixed(2)} kg/Woche`);
  });

  it('Zieldatum: beim gleichmäßigen Tempo trifft die Vorhersage aus Monat 3 das echte Datum auf etwa 2 Wochen', () => {
    // Konstantes Defizit, Ziel 110 kg.
    const steady = simulate(400, (_, kg) => trueTdee(kg) - 500, 11);
    const at = 90;
    const s = weightStats(weighIns(steady, 1).filter((p) => p.day <= steady[at].day));
    assert.ok(s);
    const eta = goalEta(s.trendKg, 110, s.perWeekKg, steady[at].day);
    assert.ok(eta);
    const reached = steady.findIndex((d) => d.trueKg <= 110);
    assert.ok(reached > at);
    // Die Vorhersage darf eher früh liegen (Tempo lässt nach) – deshalb zeigt die App eine Spanne.
    const diffDays = (Date.parse(steady[reached].day) - Date.parse(eta.day)) / 86_400_000;
    assert.ok(diffDays > -14 && diffDays < 45, `Vorhersage ${eta.day}, erreicht ${steady[reached].day}`);
  });

  it('nach 2 Monaten Pause beginnt der Trend neu und ist nach einer Woche wieder brauchbar', () => {
    const points = weighIns(sim, 1).filter((p, i) => i < 200 || i >= 260);
    const restart = points.filter((p) => p.day <= sim[268].day);
    const s = weightStats(restart);
    assert.ok(s);
    assert.ok(Math.abs(s.trendKg - sim[268].trueKg) < 1.0, `Trend ${s.trendKg.toFixed(1)} statt ${sim[268].trueKg.toFixed(1)}`);
  });
});

/** Gegessene Tage als FoodDay; `logged` entscheidet, ob der Tag eingetragen wurde. */
function foodDays(sim: Day[], logged: (i: number) => boolean, rand: () => number): FoodDay[] {
  return sim
    .map((d, i) => (logged(i) ? { day: d.day, kcal: Math.round(d.eatenKcal * (1 + gauss(rand, 0.05))), proteinG: 150 } : null))
    .filter((d): d is FoodDay => d !== null);
}

function trendPoints(points: DayWeight[]): TrendPoint[] {
  const trend = forwardTrend(points);
  return points.map((p, i) => ({ day: p.day, kg: p.kg, trendKg: trend[i] }));
}

describe('Langzeit: gemessener Verbrauch', () => {
  const sim = simulate(730, (i, kg) => trueTdee(kg) - (i < 365 ? 550 : 0), 3);

  // Täglich gewogen: auf etwa 250 kcal genau. Nur jeden 3. Tag: bis etwa 450 kcal – deshalb geht die App
  // beim Nachjustieren in halben Etappen (höchstens 250 kcal pro Woche) und rechnet jede Woche neu.
  for (const { every, max } of [
    { every: 1, max: 250 },
    { every: 3, max: 450 },
  ]) {
    it(`trifft den wahren Verbrauch jeden Monat auf etwa ${max} kcal (Wiegen ${every === 1 ? 'täglich' : 'jeden 3. Tag'}, 3 von 4 Tagen eingetragen)`, () => {
      const rand = rng(5);
      const food = foodDays(sim, (i) => i % 4 !== 0, rand);
      const weights = trendPoints(weighIns(sim, every));
      let worst = 0;
      let checked = 0;
      for (let i = 60; i < sim.length; i += 30) {
        if (i >= 365 && i < 365 + 42) continue; // Wechsel ins Halten: der 4-Wochen-Blick mischt beide Phasen
        const today = sim[i].day;
        const est = estimateTdee(food, weights, today);
        assert.ok(est.ok, `kein Ergebnis am ${today}`);
        const truth = sim.slice(i - 28, i).reduce((a, d) => a + d.tdee, 0) / 28;
        worst = Math.max(worst, Math.abs(est.kcal - truth));
        checked++;
      }
      assert.ok(checked >= 20);
      assert.ok(worst < max, `weicht bis ${Math.round(worst)} kcal ab`);
    });
  }

  for (const every of [1, 3]) {
  it(`lernt aus Monaten Daten (Wiegen ${every === 1 ? 'täglich' : 'jeden 3. Tag'}): eine falsche Formel-Schätzung nähert sich dem echten Verbrauch`, () => {
    // Die Formel liegt 450 kcal zu hoch. Der Mensch isst jeden Tag „Verbrauch laut App − 500“
    // und übernimmt jede Woche den Vorschlag (halber Unterschied, höchstens 250 kcal pro Schritt).
    const rand = rng(9);
    let appTdee = trueTdee(120) + 450;
    let kg = 120;
    const days: Day[] = [];
    const gaps: number[] = [];
    for (let i = 0; i < 365; i++) {
      const day = addDays(START, i);
      const tdee = trueTdee(kg);
      const eaten = appTdee - 500;
      days.push({ day, trueKg: kg, scaleKg: Math.round((kg + gauss(rand, 0.6)) * 10) / 10, eatenKcal: eaten, tdee });
      kg += (eaten - tdee) / KCAL_PER_KG_FAT;
      if (i % 7 === 6 && i >= 28) {
        const food = foodDays(days, () => true, rand);
        const est = estimateTdee(food, trendPoints(weighIns(days, every)), addDays(day, 1));
        const next = calibratedTdee(est, appTdee);
        if (next !== null) appTdee = next;
        gaps.push(appTdee - trueTdee(kg));
      }
    }
    // Nach etwa 2 Monaten liegt die App nah am echten Verbrauch – und bleibt dort, obwohl er mit dem Gewicht sinkt.
    const later = gaps.slice(6);
    const worst = Math.max(...later.map(Math.abs));
    assert.ok(worst < (every === 1 ? 200 : 350), `nach dem Einlernen noch bis ${Math.round(worst)} kcal daneben`);
    assert.ok(kg < 110, `nach einem Jahr ${kg.toFixed(1)} kg – das Defizit hat gewirkt`);
  })
  };
});
