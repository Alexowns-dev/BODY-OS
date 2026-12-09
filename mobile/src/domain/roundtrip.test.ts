/// <reference types="node" />
/**
 * Hin-und-zurück-Tests: Was die App in ein Eingabefeld schreibt, muss beim Speichern exakt wieder als
 * derselbe Wert gelesen werden – für tausende Werte, auch an Grenzen wie 999/1000 g.
 * (So wäre z. B. „1.000 g → 1 g“ sofort aufgefallen.)
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { formatGramInput } from './nutrition.ts';
import { parseLabelReading } from './label-reading.ts';
import { formatKgInput, formatKmInput, parseDecimal, parseIntSafe } from './training.ts';
import { formatWeight } from './weight.ts';

function rng(seed: number) {
  return () => {
    seed = (seed * 1103515245 + 12345) % 2 ** 31;
    return seed / 2 ** 31;
  };
}
const rand = rng(Number(process.env.FUZZ_SEED ?? 20261209));
const between = (a: number, b: number) => a + rand() * (b - a);
const RUNS = 5000;

const roundTo = (n: number, digits: number) => Math.round(n * 10 ** digits) / 10 ** digits;

/** Alle Werte von a bis b in Schritten – plus Zufallswerte dazwischen. */
function values(a: number, b: number, step: number): number[] {
  const out: number[] = [];
  for (let v = a; v <= b + 1e-9; v += step) out.push(roundTo(v, 6));
  for (let i = 0; i < RUNS; i++) out.push(between(a, b));
  return out;
}

describe('Eingabefelder: anzeigen → wieder einlesen ergibt denselben Wert', () => {
  it('Gramm (Menge 0–5000 g, eine Nachkommastelle)', () => {
    for (const g of values(0, 5000, 0.5)) {
      const text = formatGramInput(g);
      assert.equal(parseDecimal(text), roundTo(g, 1), `${g} → „${text}“`);
    }
  });

  it('Gewicht im Training (0–1000 kg, zwei Nachkommastellen)', () => {
    for (const kg of values(0, 1000, 0.25)) {
      const text = formatKgInput(kg);
      assert.equal(parseDecimal(text), roundTo(kg, 2), `${kg} → „${text}“`);
    }
  });

  it('Distanz (Meter → km-Feld → Meter) bleibt auf den Meter genau', () => {
    for (let m = 0; m <= 100_000; m += 7) {
      const text = formatKmInput(m / 1000);
      const km = parseDecimal(text);
      assert.ok(km !== null, `${m} m → „${text}“`);
      assert.equal(Math.round(km * 1000), m, `${m} m → „${text}“`);
    }
  });

  it('Dauer (Sekunden → Minuten-Feld → Sekunden) bleibt auf die Sekunde genau', () => {
    for (let s = 0; s <= 6 * 3600; s++) {
      const min = parseDecimal(formatKgInput(s / 60));
      assert.ok(min !== null);
      assert.equal(Math.round(min * 60), s, `${s} s`);
    }
  });

  it('Wiederholungen und Sekunden (ganze Zahlen)', () => {
    for (let n = 0; n <= 100_000; n++) assert.equal(parseIntSafe(String(n)), n);
  });

  it('Körpergewicht und Zielgewicht (20–400 kg, eine Nachkommastelle)', () => {
    for (const kg of values(20, 400, 0.1)) {
      const text = formatWeight(kg);
      assert.equal(parseDecimal(text), roundTo(kg, 1), `${kg} → „${text}“`);
    }
  });

  it('Gelesene Nährwerte (Foto) landen lesbar in den Feldern von „Eigenes“', () => {
    const field = (n: number) => String(n).replace('.', ',');
    for (let i = 0; i < RUNS; i++) {
      const protein = between(0, 40);
      const carbs = between(0, 100 - protein);
      const fat = between(0, 100 - protein - carbs);
      const r = parseLabelReading({
        lesbar: true,
        kcal: between(0, 900),
        protein,
        kohlenhydrate: carbs,
        fett: fat,
        ballaststoffe: between(0, 20),
        portion: between(1, 500),
        packung: between(1, 5000),
      });
      assert.ok(r.ok);
      for (const v of [r.per100.kcal, r.per100.protein, r.per100.carbs, r.per100.fat, r.per100.fiber ?? 0, ...r.portions.map((p) => p.grams)]) {
        assert.equal(parseDecimal(field(v)), v, `${v} → „${field(v)}“`);
      }
    }
  });
});
