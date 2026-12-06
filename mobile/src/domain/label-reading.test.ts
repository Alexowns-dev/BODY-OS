/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { energyWarning, LABEL_TOOL, parseLabelReading } from './label-reading.ts';

// Erfundene Testwerte (wie von einer Müsliriegel-Packung).
const BAR = { lesbar: true, name: 'TEST Riegel', marke: 'TEST', bezug: '100g', kcal: 412, protein: 20, kohlenhydrate: 48, fett: 14, ballaststoffe: 6, portion: 40, packung: 40 };

describe('Nährwert-Foto', () => {
  it('übernimmt lesbare Werte pro 100 g mit Portion', () => {
    const r = parseLabelReading(BAR);
    assert.ok(r.ok);
    assert.equal(r.name, 'TEST Riegel');
    assert.equal(r.unit, 'g');
    assert.deepEqual(r.per100, { kcal: 412, protein: 20, carbs: 48, fat: 14, fiber: 6 });
    assert.deepEqual(r.portions, [{ label: '1 Portion (40 g)', grams: 40 }], 'Packung = Portion nicht doppelt');
    assert.equal(r.warning, null);
  });

  it('Getränk in ml, Packung als zweite Portion, Ballaststoffe fehlen', () => {
    const r = parseLabelReading({ lesbar: true, bezug: '100ml', kcal: 42, protein: 0, kohlenhydrate: 10.6, fett: 0, ballaststoffe: null, portion: 250, packung: 500, name: null });
    assert.ok(r.ok);
    assert.equal(r.unit, 'ml');
    assert.equal(r.per100.fiber, null);
    assert.deepEqual(r.portions.map((p) => p.label), ['1 Portion (250 ml)', 'Ganze Packung (500 ml)']);
    assert.equal(r.name, null);
  });

  it('nicht lesbar oder unvollständig → kein Eintrag, sondern Grund', () => {
    const a = parseLabelReading({ lesbar: false, grund: 'unscharf' });
    assert.deepEqual(a, { ok: false, reason: 'unscharf' });
    const b = parseLabelReading({ ...BAR, fett: null });
    assert.equal(b.ok, false);
    assert.equal(parseLabelReading(null).ok, false);
    assert.equal(parseLabelReading({ ...BAR, lesbar: 'ja' }).ok, false, 'nur echtes true zählt');
  });

  it('verwirft unmögliche Werte', () => {
    assert.equal(parseLabelReading({ ...BAR, kcal: 1700 }).ok, false, 'kJ statt kcal');
    assert.equal(parseLabelReading({ ...BAR, protein: 80, kohlenhydrate: 40 }).ok, false);
    assert.equal(parseLabelReading({ ...BAR, fett: -1 }).ok, false);
    assert.equal(parseLabelReading({ ...BAR, ballaststoffe: 120 }).ok, false);
    assert.equal(parseLabelReading({ ...BAR, kcal: Number.NaN }).ok, false);
  });

  it('unsinnige Portionen werden ignoriert, Werte gerundet', () => {
    const r = parseLabelReading({ ...BAR, portion: 0, packung: 99999, protein: 20.04, kcal: 411.6 });
    assert.ok(r.ok);
    assert.deepEqual(r.portions, []);
    assert.equal(r.per100.protein, 20);
    assert.equal(r.per100.kcal, 412);
  });

  it('Hinweis, wenn Kalorien und Makros nicht zusammenpassen', () => {
    assert.equal(energyWarning({ kcal: 412, protein: 20, carbs: 48, fat: 14, fiber: 6 }), null);
    assert.match(energyWarning({ kcal: 120, protein: 20, carbs: 48, fat: 14 }) ?? '', /nicht ganz zusammen/);
    assert.equal(energyWarning({ kcal: 0, protein: 0, carbs: 0, fat: 0 }), null, 'Wasser');
    const r = parseLabelReading({ ...BAR, kcal: 200 });
    assert.ok(r.ok && r.warning);
  });

  it('Werkzeug verlangt mindestens „lesbar“', () => {
    assert.deepEqual(LABEL_TOOL.input_schema.required, ['lesbar']);
  });
});
