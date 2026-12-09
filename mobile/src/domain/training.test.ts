/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  bestE1rm,
  bestsFrom,
  e1rm,
  emptyBests,
  formatClock,
  formatDuration,
  formatKg,
  parseDecimal,
  parseIntSafe,
  prsForSet,
  suggestNext,
  volumeKg,
  warmupPlan,
  type LoggedSet,
  formatKgInput,
} from './training.ts';

const work = (weightKg: number | null, reps: number | null, completed = true): LoggedSet => ({
  weightKg,
  reps,
  setType: 'work',
  completed,
});

describe('Zahlen', () => {
  it('parst deutsche und englische Dezimalzahlen', () => {
    assert.equal(parseDecimal('62,5'), 62.5);
    assert.equal(parseDecimal('62.5'), 62.5);
    assert.equal(parseDecimal(' 100 '), 100);
    assert.equal(parseDecimal('60,'), 60);
    assert.equal(parseDecimal(''), null);
    assert.equal(parseDecimal('abc'), null);
    assert.equal(parseDecimal('-5'), null);
  });

  it('parst ganze Wiederholungen', () => {
    assert.equal(parseIntSafe('12'), 12);
    assert.equal(parseIntSafe('12,5'), null);
    assert.equal(parseIntSafe(''), null);
  });

  it('formatiert Gewichte deutsch ohne überflüssige Nullen', () => {
    assert.equal(formatKg(62.5), '62,5');
    assert.equal(formatKg(60), '60');
    assert.equal(formatKg(7.25), '7,25');
    assert.equal(formatKg(1250.5), '1.250,5');
  });

  it('formatiert Zeiten', () => {
    assert.equal(formatClock(90), '1:30');
    assert.equal(formatClock(5), '0:05');
    assert.equal(formatClock(3909), '1:05:09');
    assert.equal(formatDuration(52 * 60), '52 min');
    assert.equal(formatDuration(65 * 60), '1 h 05 min');
  });
});

describe('Kennzahlen', () => {
  it('e1RM nach Epley – stimmt mit der Sportlerakte überein', () => {
    assert.equal(e1rm(100, 1), 100);
    assert.equal(e1rm(65, 11)?.toFixed(1), '88.8');
    assert.equal(e1rm(60, 13)?.toFixed(1), '86.0');
    assert.equal(e1rm(0, 10), null);
    assert.equal(e1rm(60, 0), null);
  });

  it('zählt nur erledigte Arbeitssätze ins Volumen', () => {
    const sets: LoggedSet[] = [
      work(60, 10),
      work(60, 8),
      work(60, 8, false),
      { weightKg: 40, reps: 10, setType: 'warmup', completed: true },
    ];
    assert.equal(volumeKg(sets), 60 * 10 + 60 * 8);
    assert.equal(bestE1rm(sets)?.toFixed(1), '80.0');
  });
});

describe('Bestleistungen', () => {
  const history = bestsFrom([work(60, 13), work(60, 11), work(55, 14)]);

  it('ohne Historie gibt es keine PRs (erstes Training = Ausgangswert)', () => {
    assert.deepEqual(prsForSet(work(100, 5), emptyBests(), false), []);
  });

  it('erkennt schwerstes Gewicht und besseres e1RM', () => {
    const kinds = prsForSet(work(65, 10), history, true).map((p) => p.kind).sort();
    assert.deepEqual(kinds, ['e1rm', 'weight']);
  });

  it('erkennt mehr Wiederholungen beim gleichen Gewicht', () => {
    const prs = prsForSet(work(55, 15), history, true);
    assert.deepEqual(
      prs.map((p) => [p.kind, p.previous]),
      [['reps', 14]],
    );
  });

  it('kein PR bei schwächerem Satz oder Aufwärmsatz', () => {
    assert.deepEqual(prsForSet(work(60, 10), history, true), []);
    assert.deepEqual(prsForSet({ weightKg: 200, reps: 5, setType: 'warmup', completed: true }, history, true), []);
  });
});

describe('Progression', () => {
  it('ohne Bereich: letzte Werte übernehmen', () => {
    const p = suggestNext([work(60, 13), work(60, 11), work(60, 9)]);
    assert.deepEqual(p.sets, [
      { weightKg: 60, reps: 13 },
      { weightKg: 60, reps: 11 },
      { weightKg: 60, reps: 9 },
    ]);
  });

  it('alle Sätze oben im Bereich → Gewicht steigt, Wdh. starten unten', () => {
    const p = suggestNext([work(60, 12), work(60, 12), work(60, 13)], { repMin: 8, repMax: 12, stepKg: 2.5 });
    assert.deepEqual(p.sets.map((s) => [s.weightKg, s.reps]), [
      [62.5, 8],
      [62.5, 8],
      [62.5, 8],
    ]);
    assert.match(p.reason ?? '', /\+2,5 kg/);
  });

  it('nicht alle oben → gleiches Gewicht, +1 Wdh. bis zum oberen Ende', () => {
    const p = suggestNext([work(60, 12), work(60, 10), work(60, 7)], { repMin: 8, repMax: 12, stepKg: 2.5 });
    assert.deepEqual(p.sets.map((s) => [s.weightKg, s.reps]), [
      [60, 12],
      [60, 11],
      [60, 8],
    ]);
  });

  it('ignoriert nicht erledigte Sätze', () => {
    assert.deepEqual(suggestNext([work(60, 10, false)]).sets, []);
  });
});

describe('warmupPlan', () => {
  it('schlägt je nach Arbeitsgewicht 0, 2 oder 3 Aufwärmsätze vor', () => {
    assert.deepEqual(warmupPlan(25), []);
    assert.deepEqual(warmupPlan(60), [
      { weightKg: 30, reps: 8 },
      { weightKg: 45, reps: 4 },
    ]);
    assert.deepEqual(warmupPlan(100), [
      { weightKg: 40, reps: 8 },
      { weightKg: 60, reps: 5 },
      { weightKg: 80, reps: 3 },
    ]);
    // Abrunden auf die Gewichtsstufe der Maschine (5 kg)
    assert.deepEqual(warmupPlan(47, 5), [
      { weightKg: 20, reps: 8 },
      { weightKg: 35, reps: 4 },
    ]);
  });
});

describe('formatKgInput', () => {
  it('schreibt Gewichte ohne Tausenderpunkt, damit die Eingabe sie wieder richtig liest', () => {
    assert.equal(formatKgInput(1000), '1000');
    assert.equal(formatKgInput(82.5), '82,5');
    assert.equal(parseDecimal(formatKgInput(1250)), 1250);
  });
});
