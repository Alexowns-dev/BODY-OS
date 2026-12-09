import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import type { ChatMessage } from './coach-ai.ts';
import { parseSummary, summariesText, transcriptForSummary } from './coach-ai.ts';
import { calibratedTdee, type TdeeEstimate } from './coach-insights.ts';
import { computeTargets } from './nutrition.ts';
import { adjustProgression, exerciseContext, suggestNext, type LoggedSet } from './training.ts';
import { goalEtaRange, weightNote, weightPauseNote, type DayWeight } from './weight.ts';

// Alle Werte sind erfundene Testwerte.
const work = (weightKg: number, reps: number): LoggedSet => ({ weightKg, reps, setType: 'work', completed: true });
const session = (day: string, kg: number, reps: number[]) => ({ day, sets: reps.map((r) => work(kg, r)) });
const RANGE = { repMin: 6, repMax: 10, stepKg: 2.5 };

describe('Training: Pause und Stillstand', () => {
  it('erkennt Pausen und Stillstand', () => {
    const ctx = exerciseContext([session('2026-11-20', 80, [8, 8, 7])], '2026-12-05');
    assert.deepEqual(ctx, { daysSince: 15, stalled: false });
    const stuck = exerciseContext(
      [session('2026-12-03', 80, [8, 7, 7]), session('2026-11-30', 80, [8, 8, 7]), session('2026-11-27', 80, [8, 8, 7])],
      '2026-12-05',
    );
    assert.equal(stuck.stalled, true);
    const moving = exerciseContext(
      [session('2026-12-03', 80, [9, 8, 8]), session('2026-11-30', 80, [8, 8, 7]), session('2026-11-27', 80, [8, 7, 7])],
      '2026-12-05',
    );
    assert.equal(moving.stalled, false);
    assert.deepEqual(exerciseContext([], '2026-12-05'), { daysSince: null, stalled: false });
  });

  it('startet nach einer Pause leichter', () => {
    const p = suggestNext([work(80, 8), work(80, 8)], RANGE);
    const short = adjustProgression(p, { daysSince: 12, stalled: false }, { stepKg: 2.5, repMin: 6 });
    assert.deepEqual(short.sets[0], { weightKg: 72.5, reps: 6 });
    assert.match(short.reason ?? '', /vor 12 Tagen → 10 % leichter/);
    const long = adjustProgression(p, { daysSince: 30, stalled: false }, { stepKg: 2.5, repMin: 6 });
    assert.equal(long.sets[0].weightKg, 65);
    assert.match(long.reason ?? '', /20 %/);
  });

  it('entlastet bei Stillstand einmal, aber nicht wenn das Gewicht ohnehin steigt', () => {
    const same = suggestNext([work(80, 8), work(80, 7)], RANGE);
    const deload = adjustProgression(same, { daysSince: 3, stalled: true }, { stepKg: 2.5, repMin: 6 });
    assert.equal(deload.sets[0].weightKg, 72.5);
    assert.match(deload.reason ?? '', /Deload|10 % leichter/);
    const up = suggestNext([work(80, 10), work(80, 10)], RANGE);
    assert.equal(adjustProgression(up, { daysSince: 3, stalled: true }, { stepKg: 2.5, repMin: 6 }), up);
    assert.equal(adjustProgression(same, { daysSince: 3, stalled: false }, { stepKg: 2.5 }), same);
  });
});

describe('Gewicht einordnen', () => {
  const series = (last: number): DayWeight[] => [
    ...['2026-11-28', '2026-11-29', '2026-11-30', '2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04'].map((day) => ({ day, kg: 100 })),
    { day: '2026-12-05', kg: last },
  ];

  it('erklärt Sprünge als Wasser – nur bei deutlicher Abweichung', () => {
    assert.match(weightNote(series(101.4), '2026-12-05') ?? '', /^Heute \+1,4 kg über deinem Trend – meist Wasser/);
    assert.match(weightNote(series(98.9), '2026-12-05') ?? '', /unter deinem Trend/);
    assert.equal(weightNote(series(100.3), '2026-12-05'), null);
    assert.match(weightNote(series(101.4), '2026-12-06') ?? '', /^Gestern/);
    assert.equal(weightNote(series(101.4), '2026-12-09'), null);
    assert.equal(weightNote(series(101.4).slice(-3), '2026-12-05'), null);
  });

  it('sagt nach einer Wiege-Pause nichts über Wasser', () => {
    // Viele Messungen bis September, dann erst wieder im Dezember: Der Unterschied ist kein Wasser-Sprung.
    const old = Array.from({ length: 10 }, (_, i) => ({ day: `2026-09-${String(15 + i).padStart(2, '0')}`, kg: 116 }));
    assert.equal(weightNote([...old, { day: '2026-12-06', kg: 120 }], '2026-12-06'), null);
    // Kurz vor der neuen Messung zwar eine, aber der neue Abschnitt hat noch zu wenig Verlauf.
    assert.equal(weightNote([...old, { day: '2026-12-01', kg: 118 }, { day: '2026-12-06', kg: 120 }], '2026-12-06'), null);
    // Letzte Messung davor mehr als eine Woche her.
    const gap = [...series(100).slice(0, 7), { day: '2026-12-13', kg: 101.6 }];
    assert.equal(weightNote(gap, '2026-12-13'), null);
  });

  it('sagt nach einer Pause ehrlich, dass der Trend neu beginnt', () => {
    const old = Array.from({ length: 10 }, (_, i) => ({ day: `2026-09-${String(15 + i).padStart(2, '0')}`, kg: 116 }));
    assert.match(weightPauseNote([...old, { day: '2026-12-06', kg: 120 }]) ?? '', /^Erste Messung nach 10 Wochen Pause/);
    assert.match(weightPauseNote([...old, { day: '2026-12-01', kg: 118 }, { day: '2026-12-06', kg: 120 }]) ?? '', /^Neu gestartet/);
    assert.equal(weightPauseNote(old), null);
    const later = Array.from({ length: 6 }, (_, i) => ({ day: `2026-12-0${i + 1}`, kg: 120 }));
    assert.equal(weightPauseNote([...old, ...later]), null);
  });

  it('nennt das Zieldatum als Spanne', () => {
    const r = goalEtaRange(100, 94, -0.5, '2026-12-05');
    assert.ok(r);
    assert.equal(r.early, '2027-02-27'); // 12 Wochen
    assert.equal(r.late, '2027-03-27'); // 16 Wochen
    assert.equal(goalEtaRange(100, 94, 0.2, '2026-12-05'), null);
  });
});

describe('Kalorienziel nachjustieren', () => {
  const est = (kcal: number): TdeeEstimate => ({ ok: true, kcal, loggedDays: 24, windowDays: 28, trendChangeKg: -0.4, confidence: 'hoch' });

  it('schlägt erst ab 100 kcal Abweichung vor und geht in halben Etappen (höchstens 250 kcal)', () => {
    assert.equal(calibratedTdee(est(2950), 2900), null);
    assert.equal(calibratedTdee(est(2700), 2900), 2800);
    assert.equal(calibratedTdee(est(2400), 2900), 2650);
    assert.equal(calibratedTdee(est(3300), 2900), 3100);
    assert.equal(calibratedTdee({ ok: false, reason: 'x' }, 2900), null);
  });

  it('rechnet das Ziel mit dem gemessenen Verbrauch', () => {
    const base = {
      sex: 'male' as const,
      birthYear: 1990,
      heightCm: 185,
      weightKg: 110,
      goalWeightKg: 95,
      activity: 'light' as const,
      weeklyRateKg: -0.5,
      kcalOverride: null,
      proteinOverride: null,
      year: 2026,
    };
    const formula = computeTargets(base);
    const measured = computeTargets({ ...base, tdeeOverride: 2600 });
    assert.ok(formula.ok && measured.ok);
    assert.equal(measured.targets.tdee, 2600);
    assert.equal(measured.targets.measuredTdee, true);
    assert.equal(formula.targets.measuredTdee, false);
    assert.equal(measured.targets.kcal, 2050);
  });
});

describe('Gesprächs-Kurzfassung', () => {
  const m = (role: ChatMessage['role'], text: string, extra: Partial<ChatMessage> = {}): ChatMessage => ({
    id: text,
    role,
    text,
    at: '2026-12-05T08:00:00.000Z',
    ...extra,
  });

  it('baut einen schlichten Verlauf ohne Fehler', () => {
    const t = transcriptForSummary([m('user', 'Mein Knie zwickt'), m('coach', 'Nicht verfügbar', { error: true }), m('coach', 'Dann Kniebeuge leichter.')]);
    assert.equal(t, 'Nutzer: Mein Knie zwickt\nCoach: Dann Kniebeuge leichter.');
    const long = transcriptForSummary(
      Array.from({ length: 40 }, (_, i) => m('user', `Nachricht ${i} ${'x'.repeat(50)}`)),
      600,
    );
    assert.ok(long.length <= 600);
    assert.match(long, /Nachricht 39/);
  });

  it('säubert die Antwort und kennt „nichts“', () => {
    assert.equal(parseSummary('„Knie zwickt, Kniebeuge vorerst leichter.“'), 'Knie zwickt, Kniebeuge vorerst leichter.');
    assert.equal(parseSummary('Nichts.'), '');
    assert.equal(parseSummary('  '), '');
    assert.equal(summariesText([]), '');
    assert.match(summariesText([{ at: new Date(2026, 11, 3, 18).toISOString(), summary: 'Knie zwickt.' }]), /Frühere Gespräche.*\n• 03\.12\.: Knie zwickt\./);
  });
});
