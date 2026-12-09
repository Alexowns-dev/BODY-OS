import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { bedtimeMinutes, formatBedtime, scoreNights, sleepRating, sleepScore, usualBedtime, type ScoreNight } from './sleep-score.ts';

// Erfundene Testwerte, keine echten Messungen. Uhrzeiten in Ortszeit.
const iso = (day: number, h: number, m = 0) => new Date(2026, 11, day, h, m).toISOString();
const night = (day: number, minutes: number | null, startH: number, startM = 0, awakeMin: number | null = 5): ScoreNight => ({
  day: `2026-12-${String(day).padStart(2, '0')}`,
  sleepMinutes: minutes,
  awakeMin,
  sleepStart: iso(day - 1, startH, startM),
});
const usual = [1, 2, 3, 4, 5].map((d) => night(d + 1, 450, 23, 0));

describe('Schlafwert', () => {
  it('Uhrzeit ab Mittag: Nacht am Stück', () => {
    assert.equal(bedtimeMinutes(iso(1, 23, 0)), 660);
    assert.equal(bedtimeMinutes(iso(2, 1, 0)), 780);
    assert.equal(formatBedtime(660), '23:00');
    assert.equal(formatBedtime(780), '01:00');
  });

  it('volle Nacht, übliche Zeit, kaum wach = 100', () => {
    const s = sleepScore(night(10, 480, 23, 5), usual);
    assert.equal(s?.total, 100);
    assert.equal(s?.rating, 'Sehr hoch');
  });

  it('6:39 h zur üblichen Zeit liegt im oberen OK-Bereich', () => {
    const s = sleepScore(night(10, 399, 23, 10, 8), usual);
    assert.ok(s && s.total >= 80 && s.total <= 92, String(s?.total));
    assert.ok(s && s.duration < 50);
  });

  it('spät eingeschlafen kostet Punkte, früher weniger', () => {
    const late = sleepScore(night(10, 480, 1, 0), usual);
    const early = sleepScore(night(10, 480, 21, 30), usual);
    assert.ok(late && late.bedtime !== null && late.bedtime < 10);
    assert.ok(early && early.bedtime !== null && early.bedtime > late.bedtime);
  });

  it('lange wach kostet Unterbrechungs-Punkte', () => {
    const s = sleepScore(night(10, 480, 23, 0, 55), usual);
    assert.equal(s?.interruptions, 9);
  });

  it('ohne Uhrzeit und Phasen (selbst eingetragen): nur Dauer, hochgerechnet', () => {
    const s = sleepScore({ day: '2026-12-10', sleepMinutes: 470 });
    assert.equal(s?.total, 100);
    assert.equal(s?.bedtime, null);
    assert.equal(s?.interruptions, null);
  });

  it('kein Schlaf → null', () => {
    assert.equal(sleepScore({ day: '2026-12-10', sleepMinutes: null }), null);
    assert.equal(sleepScore({ day: '2026-12-10', sleepMinutes: 0 }), null);
  });

  it('übliche Zeit erst ab drei Nächten', () => {
    assert.equal(usualBedtime(usual.slice(0, 2)), null);
    assert.equal(usualBedtime(usual), 660);
  });

  it('Einstufung wie bei Apple', () => {
    assert.equal(sleepRating(40), 'Sehr niedrig');
    assert.equal(sleepRating(41), 'Niedrig');
    assert.equal(sleepRating(61), 'OK');
    assert.equal(sleepRating(81), 'Hoch');
    assert.equal(sleepRating(96), 'Sehr hoch');
  });

  it('scoreNights nimmt die Nächte davor als üblich', () => {
    const list = [...usual, night(10, 480, 1, 30)];
    const scores = scoreNights(list);
    assert.equal(scores.length, 6);
    assert.ok((scores[5]?.bedtime ?? 30) < 5);
  });
});
