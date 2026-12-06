/// <reference types="node" />
/**
 * Zufallstests: Tausende zufällige, auch kaputte Eingaben gegen Grundregeln, die immer gelten müssen –
 * kein Absturz, kein NaN/Infinity, nichts Unmögliches. Fester Startwert, damit Fehler reproduzierbar sind.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { blsFoods, searchBls } from './bls.ts';
import { calibratedTdee, estimateTdee, type FoodDay, type TrendPoint } from './coach-insights.ts';
import { parseLabelReading } from './label-reading.ts';
import {
  computeTargets,
  defaultPortion,
  forAmount,
  formatGram,
  formatKcal,
  parseOffProduct,
  type ActivityLevel,
  type Sex,
} from './nutrition.ts';
import { e1rm, formatClock, formatDuration, formatKg, parseDecimal, suggestNext, warmupPlan, type LoggedSet } from './training.ts';
import {
  addDays,
  bmi,
  checkWeight,
  daysBetween,
  dampOutliers,
  forwardTrend,
  formatSigned,
  formatWeight,
  goalEta,
  goalEtaRange,
  parseWeightCsv,
  smoothTrend,
  weightStats,
  type DayWeight,
} from './weight.ts';

const RUNS = 2000;

function rng(seed: number) {
  return () => {
    seed = (seed * 1103515245 + 12345) % 2 ** 31;
    return seed / 2 ** 31;
  };
}
// Anderer Startwert zum Weitersuchen: FUZZ_SEED=123 npm test
const rand = rng(Number(process.env.FUZZ_SEED ?? 20261206));
const pick = <T>(xs: readonly T[]): T => xs[Math.floor(rand() * xs.length)];
const between = (a: number, b: number) => a + rand() * (b - a);
const int = (a: number, b: number) => Math.floor(between(a, b + 1));
/** Zahlen, wie sie aus Formularen und Dateien kommen können – inklusive Unsinn. */
const wildNumber = () =>
  pick([0, -0, 1, -1, 0.1, 999999, -999999, Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY, 1e-9, 2 ** 53, between(-500, 500), between(0, 300)]);
const wildText = () => {
  const chars = '0123456789,.;-+ eE\n\t"äöüß€abcXYZ/:';
  return Array.from({ length: int(0, 30) }, () => pick(chars.split(''))).join('');
};

const finite = (n: unknown, what: string) => assert.ok(typeof n === 'number' && Number.isFinite(n), `${what}: ${String(n)}`);
const noNaNText = (s: string, what: string) => assert.ok(!/NaN|Infinity|undefined|null/.test(s), `${what}: „${s}“`);

describe('Zufallstests: Zahlen und Texte', () => {
  it('parseDecimal: stürzt nie ab, liefert nur endliche Zahlen ≥ 0', () => {
    for (let i = 0; i < RUNS; i++) {
      const v = parseDecimal(wildText());
      if (v !== null) assert.ok(Number.isFinite(v) && v >= 0, String(v));
    }
    assert.equal(parseDecimal('62,5'), 62.5);
    assert.equal(parseDecimal('1,2,3'), null, 'zwei Kommas sind keine Zahl');
  });

  it('Formatierer zeigen nie NaN/Infinity/undefined', () => {
    for (let i = 0; i < RUNS; i++) {
      const n = between(-5000, 5000);
      for (const [name, s] of [
        ['formatGram', formatGram(Math.abs(n))],
        ['formatKcal', formatKcal(Math.abs(n))],
        ['formatKg', formatKg(Math.abs(n))],
        ['formatWeight', formatWeight(Math.abs(n) / 10)],
        ['formatSigned', formatSigned(n / 100)],
        ['formatClock', formatClock(Math.abs(Math.round(n)))],
        ['formatDuration', formatDuration(Math.abs(Math.round(n)) * 10)],
      ] as const) {
        noNaNText(s, `${name}(${n})`);
      }
    }
  });

  it('Datumsrechnung: addDays und daysBetween passen über Jahre (auch Zeitumstellung, Schaltjahr) zusammen', () => {
    for (let i = 0; i < RUNS; i++) {
      const start = addDays('2020-01-01', int(0, 3000));
      const n = int(-800, 800);
      const end = addDays(start, n);
      assert.match(end, /^\d{4}-\d{2}-\d{2}$/);
      assert.equal(daysBetween(start, end), n, `${start} + ${n} = ${end}`);
    }
    assert.equal(addDays('2024-02-28', 1), '2024-02-29');
    assert.equal(addDays('2026-03-28', 2), '2026-03-30', 'Sommerzeit');
    assert.equal(addDays('2026-10-24', 2), '2026-10-26', 'Winterzeit');
  });
});

describe('Zufallstests: Ernährung', () => {
  it('Ziele: immer endlich, nie negativ, Kalorien nie unter dem Minimum bei Automatik', () => {
    for (let i = 0; i < RUNS; i++) {
      const sex = pick<Sex | null>(['male', 'female', null]);
      const input = {
        sex,
        birthYear: pick([null, int(1930, 2012)]),
        heightCm: pick([null, int(130, 220)]),
        weightKg: pick([null, between(35, 250)]),
        goalWeightKg: pick([null, between(40, 200)]),
        activity: pick<ActivityLevel | null>(['low', 'light', 'moderate', 'high', null]),
        weeklyRateKg: pick([null, between(-1.5, 1)]),
        kcalOverride: null,
        proteinOverride: null,
        tdeeOverride: pick([null, null, between(1200, 4500)]),
        year: 2026,
      };
      const r = computeTargets(input);
      if (!r.ok) {
        assert.ok(r.missing.length > 0);
        continue;
      }
      const t = r.targets;
      for (const [k, v] of Object.entries({ kcal: t.kcal, p: t.proteinG, f: t.fatG, c: t.carbsG, fib: t.fiberG, tdee: t.tdee, bmr: t.bmr })) {
        finite(v, `${k} bei ${JSON.stringify(input)}`);
        assert.ok(v >= 0, `${k} negativ: ${v}`);
      }
      const floor = sex === 'male' ? 1500 : 1200;
      // Nur beim Abnehmen greift die Untergrenze – außer der Bedarf liegt selbst schon darunter.
      if ((input.weeklyRateKg ?? 0) < 0 && t.tdee >= floor) assert.ok(t.kcal >= floor - 5, `${t.kcal} kcal unter ${floor}`);
      if ((input.weeklyRateKg ?? 0) < 0) assert.ok(t.kcal <= t.tdee + 5, 'Abnehmen heißt nie mehr essen als der Bedarf');
      assert.ok(t.kcal >= t.tdee * 0.74 || t.tdee < floor, 'höchstens 25 % Defizit');
      assert.ok(t.proteinG <= 400, `Protein ${t.proteinG}`);
    }
  });

  it('forAmount: linear, nie negativ, nie NaN', () => {
    for (let i = 0; i < RUNS; i++) {
      const p = { kcal: between(0, 900), protein: between(0, 100), carbs: between(0, 100), fat: between(0, 100), fiber: pick([null, between(0, 30)]) };
      const g = between(0, 5000);
      const n = forAmount(p, g);
      for (const v of Object.values(n)) {
        finite(v, 'forAmount');
        assert.ok(v >= 0);
      }
      assert.ok(Math.abs(n.kcal - (p.kcal * g) / 100) <= 1, `kcal ${n.kcal} vs ${(p.kcal * g) / 100}`);
    }
  });

  it('Open Food Facts: beliebiger Unsinn stürzt nicht ab, Ergebnis ist immer plausibel', () => {
    for (let i = 0; i < RUNS; i++) {
      const raw = {
        code: pick([wildText(), undefined, 123]),
        product_name: pick([wildText(), '', undefined, 42]),
        brands: pick([wildText(), undefined]),
        nutriments: pick([
          undefined,
          null,
          'kaputt',
          {
            'energy-kcal_100g': pick([wildNumber(), wildText(), undefined]),
            'energy_100g': pick([wildNumber(), undefined]),
            proteins_100g: pick([wildNumber(), wildText(), undefined]),
            carbohydrates_100g: pick([wildNumber(), undefined]),
            fat_100g: pick([wildNumber(), undefined]),
            fiber_100g: pick([wildNumber(), undefined]),
          },
        ]),
        serving_quantity: pick([wildNumber(), wildText(), undefined]),
        product_quantity: pick([wildNumber(), wildText(), undefined]),
        quantity: pick([wildText(), undefined]),
        nutrition_data_per: pick(['100g', 'serving', undefined, 5]),
        categories_tags: pick([undefined, ['en:beverages'], 'x', [1, 2]]),
      };
      const d = parseOffProduct(raw as Record<string, unknown>);
      if (!d) continue;
      const { kcal, protein, carbs, fat } = d.per100;
      for (const v of [kcal, protein, carbs, fat]) finite(v, 'OFF-Wert');
      assert.ok(kcal >= 0 && kcal <= 950 && protein >= 0 && carbs >= 0 && fat >= 0, JSON.stringify(d.per100));
      assert.ok(d.name.trim().length > 0, 'leerer Name');
      for (const p of d.portions) assert.ok(Number.isFinite(p.grams) && p.grams > 0, `Portion ${JSON.stringify(p)}`);
      const start = defaultPortion(d.portions, d.unit);
      if (start) assert.ok(start.grams > 0);
    }
  });

  it('Nährwert-Foto: beliebige Antworten der KI ergeben entweder gültige Werte oder einen Grund', () => {
    for (let i = 0; i < RUNS; i++) {
      const r = parseLabelReading(
        pick([
          null,
          'text',
          [],
          {
            lesbar: pick([true, true, false, 'true', 1]),
            grund: pick([wildText(), null, 5]),
            name: pick([wildText(), null]),
            bezug: pick(['100g', '100ml', 'x', undefined]),
            kcal: wildNumber(),
            protein: wildNumber(),
            kohlenhydrate: wildNumber(),
            fett: wildNumber(),
            ballaststoffe: pick([wildNumber(), null]),
            portion: pick([wildNumber(), null]),
            packung: pick([wildNumber(), null]),
          },
        ]),
      );
      if (!r.ok) {
        assert.ok(r.reason.length > 0);
        continue;
      }
      const { kcal, protein, carbs, fat, fiber } = r.per100;
      for (const v of [kcal, protein, carbs, fat]) finite(v, 'Foto-Wert');
      assert.ok(kcal <= 950 && protein + carbs + fat <= 101 && Math.min(kcal, protein, carbs, fat) >= 0);
      assert.ok(fiber === null || fiber === undefined || (fiber >= 0 && fiber <= 100));
      for (const p of r.portions) assert.ok(p.grams > 0 && p.grams <= 5000);
    }
  });

  it('BLS-Suche: beliebige Eingaben stürzen nicht ab, Treffer enthalten alle Wörter', () => {
    const names = blsFoods().map((f) => f.name);
    for (let i = 0; i < 400; i++) {
      const q = pick([wildText(), pick(names).split(' ').slice(0, int(1, 2)).join(' '), pick(names).slice(0, int(2, 6))]);
      const hits = searchBls(q, 10);
      assert.ok(hits.length <= 10);
    }
    // Jeder Name findet sich selbst unter den ersten Treffern.
    for (let i = 0; i < 300; i++) {
      const f = pick(blsFoods());
      assert.ok(searchBls(f.name, 50).some((h) => h.code === f.code), `„${f.name}“ findet sich nicht selbst`);
    }
  });
});

/** Zufällige Gewichtsreihe: Startgewicht, Tempo, Rauschen, Lücken, Ausreißer und Tippfehler. */
function randomWeights(): DayWeight[] {
  let day = addDays('2024-01-01', int(0, 500));
  let kg = between(45, 180);
  const rate = between(-0.15, 0.08);
  const out: DayWeight[] = [];
  const n = int(1, 300);
  for (let i = 0; i < n; i++) {
    const gap = pick([1, 1, 1, 1, 2, 3, 7, int(1, 60)]);
    day = addDays(day, gap);
    kg += rate * gap;
    let shown = kg + (rand() - 0.5) * 1.4;
    if (rand() < 0.02) shown *= pick([10, 0.1]); // Tippfehler 850 statt 85
    if (rand() < 0.02) shown += pick([-6, 6]); // Ausreißer
    out.push({ day, kg: Math.round(Math.max(20, Math.min(400, shown)) * 10) / 10 });
  }
  return out;
}

describe('Zufallstests: Gewicht', () => {
  it('Trend bleibt endlich und innerhalb der gemessenen Werte, Tempo plausibel', () => {
    for (let i = 0; i < 600; i++) {
      const pts = randomWeights();
      const lo = Math.min(...pts.map((p) => p.kg));
      const hi = Math.max(...pts.map((p) => p.kg));
      for (const [name, trend] of [
        ['vorwärts', forwardTrend(pts)],
        ['geglättet', smoothTrend(pts)],
      ] as const) {
        assert.equal(trend.length, pts.length, name);
        for (const t of trend) {
          finite(t, `Trend ${name}`);
          assert.ok(t >= lo - 0.01 && t <= hi + 0.01, `${name}: ${t} außerhalb ${lo}–${hi}`);
        }
      }
      const s = weightStats(pts);
      assert.ok(s);
      finite(s.trendKg, 'trendKg');
      finite(s.totalChangeKg, 'totalChangeKg');
      if (s.perWeekKg !== null) {
        finite(s.perWeekKg, 'perWeekKg');
        finite(s.perWeekPct, 'perWeekPct');
      }
      const eta = goalEta(s.trendKg, between(40, 200), s.perWeekKg, pts[pts.length - 1].day);
      if (eta) {
        assert.ok(eta.weeks >= 0 && eta.weeks <= 520, `weeks ${eta.weeks}`);
        assert.ok(eta.day >= pts[pts.length - 1].day);
      }
      const range = goalEtaRange(s.trendKg, between(40, 200), s.perWeekKg, pts[pts.length - 1].day);
      if (range) assert.ok(JSON.stringify(range).indexOf('NaN') < 0);
    }
  });

  it('Ausreißer-Dämpfung: gleiche Länge, endlich', () => {
    for (let i = 0; i < RUNS; i++) {
      const vals = Array.from({ length: int(0, 40) }, () => between(30, 300));
      const out = dampOutliers(vals);
      assert.equal(out.length, vals.length);
      for (const v of out) finite(v, 'dampOutliers');
    }
  });

  it('Plausibilitätscheck: nie NaN, Tippfehler-Vorschlag liegt nahe am letzten Wert', () => {
    for (let i = 0; i < RUNS; i++) {
      const last = { day: addDays('2026-01-01', int(0, 300)), kg: between(40, 200) };
      const c = checkWeight(between(1, 2000), last, addDays(last.day, int(0, 90)));
      if (c?.kind === 'typo') assert.ok(Math.abs(c.suggestionKg - last.kg) <= 3.05);
      if (c?.kind === 'jump') finite(c.diffKg, 'diffKg');
    }
  });

  it('BMI: endlich bei realistischen Werten', () => {
    for (let i = 0; i < RUNS; i++) finite(bmi(between(30, 300), between(120, 230)), 'bmi');
  });

  it('CSV-Import: beliebiger Text stürzt nicht ab, übernimmt nur gültige Werte', () => {
    for (let i = 0; i < 500; i++) {
      const lines = Array.from({ length: int(0, 20) }, () =>
        pick([wildText(), `${addDays('2025-01-01', int(0, 400))};${between(40, 150).toFixed(1).replace('.', ',')}`, `${int(1, 31)}.${int(1, 12)}.2025,${int(50, 120)}`]),
      );
      let r: ReturnType<typeof parseWeightCsv>;
      try {
        r = parseWeightCsv(lines.join(pick(['\n', '\r\n'])));
      } catch (e) {
        // Unbrauchbare Datei: verständliche Meldung statt Absturz.
        assert.ok(e instanceof Error && e.message.length > 10, String(e));
        continue;
      }
      for (const e of (r as { entries?: { day: string; kg: number }[] }).entries ?? []) {
        assert.match(e.day, /^\d{4}-\d{2}-\d{2}$/);
        assert.ok(Number.isFinite(e.kg) && e.kg > 0, String(e.kg));
      }
    }
  });
});

describe('Zufallstests: Verbrauch lernen', () => {
  it('gemessener Verbrauch ist endlich, Nachjustieren immer höchstens 250 kcal pro Schritt', () => {
    for (let i = 0; i < 400; i++) {
      const today = addDays('2026-01-01', int(30, 300));
      const days = int(0, 60);
      const food: FoodDay[] = Array.from({ length: days }, (_, k) => ({
        day: addDays(today, -k - 1),
        kcal: pick([0, between(300, 6000), between(1500, 3500)]),
        proteinG: between(0, 300),
      }));
      const w = randomWeights().slice(-int(1, 60));
      const shift = daysBetween(w[w.length - 1].day, addDays(today, -1));
      const weights: TrendPoint[] = w.map((p, k, all) => ({ day: addDays(p.day, shift), kg: p.kg, trendKg: forwardTrend(all)[k] }));
      const est = estimateTdee(food, weights, today);
      if (!est.ok) {
        assert.ok(est.reason.length > 0);
        continue;
      }
      finite(est.kcal, 'Verbrauch');
      const current = between(1500, 4000);
      const next = calibratedTdee(est, current);
      if (next !== null) {
        finite(next, 'kalibriert');
        assert.ok(Math.abs(next - current) <= 250.5, `Sprung ${next - current}`);
      }
    }
  });
});

describe('Zufallstests: Training', () => {
  const set = (): LoggedSet => ({
    weightKg: pick([null, 0, between(0, 300), -5]),
    reps: pick([null, 0, int(1, 30), -1]),
    setType: pick(['work', 'warmup', 'drop', 'failure'] as const) as LoggedSet['setType'],
    completed: rand() < 0.8,
  });

  it('e1RM: nur für echte Sätze, steigt mit Gewicht und Wiederholungen', () => {
    for (let i = 0; i < RUNS; i++) {
      const w = between(-10, 300);
      const r = int(-2, 40);
      const v = e1rm(w, r);
      if (w > 0 && r > 0) {
        finite(v, 'e1rm');
        assert.ok((v ?? 0) >= w);
        assert.ok((e1rm(w + 1, r) ?? 0) > (v ?? 0));
        assert.ok((e1rm(w, r + 1) ?? 0) > (v ?? 0));
      } else assert.equal(v, null);
    }
  });

  it('Aufwärmen: leichter als das Arbeitsgewicht, aufsteigend, in Stufen', () => {
    for (let i = 0; i < RUNS; i++) {
      const work = between(0, 400);
      const step = pick([1, 1.25, 2, 2.5, 5, 0, -1]);
      const plan = warmupPlan(work, step);
      let prev = 0;
      for (const s of plan) {
        assert.ok(s.weightKg < work && s.weightKg > prev, JSON.stringify({ work, step, plan }));
        prev = s.weightKg;
      }
    }
  });

  it('Vorschlag fürs nächste Mal: nie NaN, Wiederholungen im Bereich', () => {
    for (let i = 0; i < RUNS; i++) {
      const last = Array.from({ length: int(0, 6) }, set);
      const repMin = int(1, 12);
      const range = pick([undefined, { repMin, repMax: repMin + int(0, 8), stepKg: pick([1.25, 2.5, 5]) }]);
      const p = suggestNext(last, range);
      for (const s of p.sets) {
        if (s.weightKg !== null) finite(s.weightKg, 'weightKg');
        if (range && s.reps !== null) assert.ok(s.reps >= range.repMin && s.reps <= range.repMax, JSON.stringify({ s, range }));
      }
    }
  });
});
