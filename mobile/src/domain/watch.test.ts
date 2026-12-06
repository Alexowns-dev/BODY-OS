import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  activitiesLabel,
  assignWatchWorkouts,
  combineWatch,
  heartSeries,
  parseHeartSeries,
  watchKey,
  watchLine,
  watchWindow,
} from './watch.ts';

// Erfundene Testzeiten und -werte, keine echten Messungen.
const t = (hhmm: string, day = '2026-12-07') => Date.parse(`${day}T${hhmm}:00Z`);
const session = (id: string, from: string, to: string, day?: string) => ({ id, start: t(from, day), end: t(to, day) });
const watch = (uuid: string, from: string, to: string, activityType = 50, day?: string) => ({ uuid, start: t(from, day), end: t(to, day), activityType });

describe('Apple Watch: Zuordnung', () => {
  it('erkennt das Watch-Training zur Einheit – auch wenn es etwas früher startet und später endet', () => {
    const m = assignWatchWorkouts([session('a', '18:00', '19:10')], [watch('w1', '17:56', '19:14')]);
    assert.deepEqual(m.get('a')?.map((w) => w.uuid), ['w1']);
  });

  it('lässt die Einheit leer, wenn keine Watch lief', () => {
    const m = assignWatchWorkouts([session('a', '18:00', '19:10')], []);
    assert.equal(m.get('a'), undefined);
  });

  it('zählt den Fußweg zum Gym nicht mit (kaum Überschneidung)', () => {
    const m = assignWatchWorkouts([session('a', '18:00', '19:10')], [watch('walk', '17:35', '18:04', 52), watch('lift', '18:02', '19:08')]);
    assert.deepEqual(m.get('a')?.map((w) => w.uuid), ['lift']);
  });

  it('nimmt Watch-Trainings an anderen Tagen oder zu anderen Zeiten nicht', () => {
    const m = assignWatchWorkouts(
      [session('a', '18:00', '19:10')],
      [watch('morgens', '07:00', '07:45', 37), watch('gestern', '18:00', '19:10', 50, '2026-12-06')],
    );
    assert.equal(m.size, 0);
  });

  it('ordnet mehrere Watch-Trainings einer Einheit zu (Kraft, danach Rudern)', () => {
    const m = assignWatchWorkouts([session('a', '18:00', '19:20')], [watch('row', '19:00', '19:18', 35), watch('lift', '18:00', '18:58')]);
    assert.deepEqual(m.get('a')?.map((w) => w.uuid), ['lift', 'row']);
  });

  it('gibt jedes Watch-Training nur der Einheit mit der größten Überschneidung', () => {
    const m = assignWatchWorkouts(
      [session('früh', '08:00', '09:00'), session('spät', '09:05', '10:00')],
      [watch('w', '08:10', '09:20')],
    );
    assert.deepEqual(m.get('früh')?.map((w) => w.uuid), ['w']);
    assert.equal(m.get('spät'), undefined);
  });

  it('übernimmt ein vergessenes, stundenlang laufendes Watch-Training, kappt aber Puls und Kalorien', () => {
    const s = session('a', '18:00', '19:00');
    const w = watch('lang', '17:58', '21:30');
    assert.deepEqual(assignWatchWorkouts([s], [w]).get('a')?.map((x) => x.uuid), ['lang']);
    const win = watchWindow(s, w);
    assert.equal(win.start, t('17:58'));
    assert.equal(win.end, t('19:15'));
  });

  it('ignoriert kaputte Zeiträume', () => {
    const m = assignWatchWorkouts([{ id: 'a', start: t('18:00'), end: t('18:00') }], [watch('w', '18:00', '19:00')]);
    assert.equal(m.size, 0);
  });

  it('merkt Änderungen über den Schlüssel', () => {
    const s = session('a', '18:00', '19:00');
    assert.notEqual(watchKey(s, [watch('w', '18:00', '19:00')]), watchKey(s, [watch('w', '18:00', '19:05')]));
    assert.equal(watchKey(s, [watch('w', '18:00', '19:00')]), watchKey(s, [watch('w', '18:00', '19:00')]));
  });
});

describe('Apple Watch: Werte', () => {
  it('fasst mehrere Teile zusammen – Puls nach Dauer gewichtet', () => {
    const c = combineWatch([
      { start: t('18:00'), end: t('19:00'), hrAvg: 120, hrMax: 160, hrMin: 80, kcal: 300 },
      { start: t('19:00'), end: t('19:20'), hrAvg: 150, hrMax: 172, hrMin: 110, kcal: 150 },
    ]);
    assert.ok(c);
    assert.equal(c.hrAvg, 127.5);
    assert.equal(c.hrMax, 172);
    assert.equal(c.hrMin, 80);
    assert.equal(c.kcal, 450);
    assert.equal(c.durationS, 80 * 60);
  });

  it('lässt fehlende Werte leer statt 0', () => {
    const c = combineWatch([{ start: t('18:00'), end: t('19:00'), hrAvg: null, hrMax: null, hrMin: null, kcal: null }]);
    assert.ok(c);
    assert.equal(c.hrAvg, null);
    assert.equal(c.kcal, null);
    assert.equal(combineWatch([]), null);
  });

  it('verwirft unmögliche Pulswerte', () => {
    const c = combineWatch([{ start: t('18:00'), end: t('19:00'), hrAvg: 400, hrMax: 0, hrMin: -3, kcal: -5 }]);
    assert.equal(c?.hrAvg, null);
    assert.equal(c?.hrMax, null);
    assert.equal(c?.kcal, null);
  });

  it('baut eine Pulskurve je Minute und übersteht Speichern/Laden', () => {
    const span = { start: t('18:00'), end: t('18:05') };
    const samples = [
      { t: t('18:00') + 10_000, bpm: 100 },
      { t: t('18:00') + 40_000, bpm: 110 },
      { t: t('18:03') + 5_000, bpm: 140 },
    ];
    const s = heartSeries(samples, span);
    assert.deepEqual(s?.bpm, [105, null, null, 140, null]);
    assert.deepEqual(parseHeartSeries(JSON.stringify(s)), s);
    assert.equal(parseHeartSeries('kaputt'), null);
    assert.equal(parseHeartSeries(JSON.stringify({ start: 1, stepS: 60, bpm: [100] })), null);
  });

  it('fasst lange Kurven zusammen (höchstens 240 Punkte)', () => {
    const span = { start: t('10:00'), end: t('16:00') };
    const samples = Array.from({ length: 360 }, (_, i) => ({ t: span.start + i * 60_000, bpm: 100 }));
    const s = heartSeries(samples, span);
    assert.ok(s && s.bpm.length <= 240 && s.stepS === 120);
  });

  it('benennt Trainingsarten und beschreibt sie für den Coach', () => {
    assert.equal(activitiesLabel([50, 35, 50]), 'Krafttraining + Rudern');
    assert.equal(activitiesLabel([9999]), 'Training');
    assert.equal(
      watchLine({ activity: 'Krafttraining', durationS: 68 * 60, hrAvg: 124.4, hrMax: 162, kcal: 410.2 }),
      'Watch: Krafttraining, 68 Min., Ø 124 / max 162 bpm, 410 kcal aktiv',
    );
    assert.equal(watchLine({ activity: null, durationS: 3000, hrAvg: null, hrMax: null, kcal: null }), 'Watch: Training, 50 Min.');
  });
});
