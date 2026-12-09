/// <reference types="node" />
/**
 * Zeit-Fallen: Sommerzeit-Umstellung (März/Oktober), Mitternacht, 29. Februar und Urlaub in anderen
 * Zeitzonen. Jede Prüfung läuft in mehreren Zeitzonen – auch mit halben Stunden und ±12 h.
 */
import assert from 'node:assert/strict';
import { after, describe, it } from 'node:test';

import { dayToMeasuredAt } from '../db/weights.ts';
import { daysBetween as coachDaysBetween, isoWeekKey, shiftDay, weekStart as coachWeekStart } from '../domain/coach-insights.ts';
import { weekStart } from '../domain/comeback.ts';
import { nightsFromSamples, SLEEP_VALUE } from '../domain/health.ts';
import { monthGrid, shiftMonth } from '../domain/month-grid.ts';
import { planReminders, type ReminderSettings } from '../domain/reminders.ts';
import { addDays, daysBetween } from '../domain/weight.ts';
import { dayParam, fromDayKey, toDayKey } from './date.ts';

const ZONES = [
  'Europe/Berlin', // Zuhause: Umstellung Ende März / Ende Oktober
  'Europe/London',
  'America/New_York',
  'America/Los_Angeles',
  'Asia/Kolkata', // +5:30
  'Australia/Adelaide', // +9:30/+10:30, Südhalbkugel
  'Pacific/Auckland', // +13 im Sommer
  'Pacific/Kiritimati', // +14
  'Pacific/Pago_Pago', // −11
];
const original = process.env.TZ;
after(() => {
  if (original === undefined) delete process.env.TZ;
  else process.env.TZ = original;
});

/** Jeder Tag von 2024 bis Ende 2028 – mit zwei Schaltjahren und allen Umstellungen. */
const ALL_DAYS: string[] = (() => {
  const out: string[] = [];
  for (let d = '2024-01-01'; d <= '2028-12-31'; d = addDays(d, 1)) out.push(d);
  return out;
})();

for (const zone of ZONES) {
  describe(`Zeit-Fallen in ${zone}`, () => {
    // Zeitzone erst setzen, wenn die Tests dieser Gruppe laufen (Node liest TZ bei jeder Änderung neu).
    const inZone = (fn: () => void) => () => {
      process.env.TZ = zone;
      fn();
    };

    it(
      'Tag → Datum → Tag ergibt immer denselben Tag, auch am Umstellungstag',
      inZone(() => {
        for (const day of ALL_DAYS) {
          assert.equal(toDayKey(fromDayKey(day)), day, day);
          assert.equal(dayParam(day, new Date(2026, 0, 1)), day, day);
        }
      }),
    );

    it(
      'Jede Uhrzeit eines Tages gehört zu genau diesem Tag (0:00, 0:30, 2:30, 23:59)',
      inZone(() => {
        for (const day of ALL_DAYS) {
          const [y, m, d] = day.split('-').map(Number);
          for (const [h, min] of [
            [0, 0],
            [0, 30],
            [2, 30],
            [12, 0],
            [23, 59],
          ]) {
            assert.equal(toDayKey(new Date(y, m - 1, d, h, min)), day, `${day} ${h}:${min}`);
          }
        }
      }),
    );

    it(
      'Tage zählen und weiterblättern: kein Tag doppelt, keiner fehlt',
      inZone(() => {
        for (let i = 1; i < ALL_DAYS.length; i++) {
          const [a, b] = [ALL_DAYS[i - 1], ALL_DAYS[i]];
          assert.equal(addDays(a, 1), b);
          assert.equal(shiftDay(a, 1), b);
          assert.equal(daysBetween(a, b), 1);
          assert.equal(coachDaysBetween(a, b), 1);
          // Über lokale Mitternacht gerechnet (so rechnet z. B. die Supplement-Kachel): 23/25-h-Tage → trotzdem 1.
          assert.equal(Math.round((fromDayKey(b).getTime() - fromDayKey(a).getTime()) / 86_400_000), 1, `${a}→${b}`);
        }
        assert.equal(daysBetween('2024-01-01', '2028-12-31'), ALL_DAYS.length - 1);
      }),
    );

    it(
      'Morgen-Gewicht (8 Uhr) landet am richtigen Tag',
      inZone(() => {
        for (const day of ALL_DAYS) assert.equal(toDayKey(new Date(dayToMeasuredAt(day))), day, day);
      }),
    );

    it(
      'Wochen beginnen immer am Montag, Monate haben die richtige Länge',
      inZone(() => {
        for (const day of ALL_DAYS) {
          const mon = weekStart(day);
          assert.equal(mon, coachWeekStart(day), day);
          assert.equal(fromDayKey(mon).getDay(), 1, `${day} → ${mon}`);
          assert.ok(daysBetween(mon, day) >= 0 && daysBetween(mon, day) <= 6);
          assert.equal(isoWeekKey(day), isoWeekKey(mon), day);
        }
        for (let month = '2024-01'; month <= '2028-12'; month = shiftMonth(month, 1)) {
          const cells = monthGrid(month).flat().filter((c): c is string => c !== null);
          assert.equal(cells[0], `${month}-01`);
          assert.equal(addDays(cells.at(-1)!, 1).slice(0, 7), shiftMonth(month, 1), month);
          for (const c of cells) assert.equal(c.slice(0, 7), month);
        }
        assert.equal(monthGrid('2028-02').flat().filter(Boolean).length, 29, 'Schaltjahr');
        assert.equal(monthGrid('2027-02').flat().filter(Boolean).length, 28);
      }),
    );

    it(
      'Erinnerungen über die Umstellung: jeden Tag genau eine, zur eingestellten Ortszeit',
      inZone(() => {
        const settings: ReminderSettings = { weigh: { on: true, time: '07:30' }, food: { on: true, time: '20:00' } };
        // Je eine Woche vor der Frühjahrs- und Herbst-Umstellung (Europa, USA, Südhalbkugel).
        for (const start of [
          new Date(2026, 2, 25, 6),
          new Date(2026, 9, 21, 6),
          new Date(2026, 2, 5, 6),
          new Date(2026, 9, 30, 6),
          new Date(2026, 3, 1, 6),
        ]) {
          const plan = planReminders(settings, start, { weighedToday: false, foodLoggedEnough: false });
          for (const kind of ['weigh', 'food'] as const) {
            const list = plan.filter((r) => r.kind === kind);
            assert.equal(list.length, 7, `${kind} ab ${start.toString()}`);
            const days = list.map((r) => toDayKey(r.at));
            assert.equal(new Set(days).size, 7, 'kein Tag doppelt');
            for (let i = 1; i < days.length; i++) assert.equal(daysBetween(days[i - 1], days[i]), 1);
            for (const r of list) assert.equal(`${r.at.getHours()}:${r.at.getMinutes()}`, kind === 'weigh' ? '7:30' : '20:0');
            assert.equal(new Set(list.map((r) => r.id)).size, 7, 'IDs eindeutig');
          }
        }
      }),
    );

    it(
      'Schlaf in der Umstellungsnacht zählt die echte Dauer und gehört zum Aufwach-Tag',
      inZone(() => {
        for (const [y, mo, d] of [
          [2026, 2, 29],
          [2026, 9, 25],
          [2026, 2, 8],
          [2026, 10, 1],
          [2026, 3, 5],
        ]) {
          const start = new Date(y, mo, d - 1, 23, 0);
          const end = new Date(start.getTime() + 8 * 3_600_000); // echte 8 h, egal was die Uhr anzeigt
          const [night] = nightsFromSamples([{ start, end, value: SLEEP_VALUE.core }], toDayKey);
          assert.equal(night.asleepMin, 480);
          assert.equal(night.day, toDayKey(end));
        }
      }),
    );
  });
}
