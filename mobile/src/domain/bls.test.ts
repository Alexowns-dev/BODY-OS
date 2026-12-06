/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { blsDraft, blsFoods, searchBls, searchText } from './bls.ts';

describe('Bundeslebensmittelschlüssel', () => {
  it('bringt über 7.000 Lebensmittel mit – alle mit plausiblen Nährwerten', () => {
    const all = blsFoods();
    assert.ok(all.length > 7000, `nur ${all.length}`);
    assert.equal(new Set(all.map((f) => f.code)).size, all.length, 'Codes doppelt');
    for (const f of all) {
      const { kcal, protein, carbs, fat, fiber } = f.per100;
      assert.ok(kcal >= 0 && kcal <= 950, `${f.name}: ${kcal} kcal`);
      assert.ok(protein + carbs + fat <= 101, `${f.name}: Makros über 100 g`);
      assert.ok(fiber == null || (fiber >= 0 && fiber <= 100), `${f.name}: Ballaststoffe`);
      assert.ok(f.name.length >= 2);
    }
    assert.ok(!all.some((f) => /Beikost|Säugling/.test(f.name)), 'Babynahrung gehört nicht rein');
  });

  it('findet das Naheliegende zuerst', () => {
    const top = (q: string) => searchBls(q, 3).map((f) => f.name);
    assert.equal(top('haferflocken')[0], 'Hafer Flocken');
    assert.match(top('hähnchenbrust')[0], /^Hähnchen Brust/);
    assert.match(top('hahnchenbrust')[0], /^Hähnchen Brust/, 'ohne Umlaut');
    assert.match(top('apfel')[0], /^Apfel /);
    assert.match(top('reis gekocht')[0], /^Reis .*gekocht/);
    assert.match(top('thunfisch')[0], /^Thunfisch/);
  });

  it('alle Wörter müssen passen, Reihenfolge egal', () => {
    const hits = searchBls('gekocht kartoffeln', 10);
    assert.ok(hits.length > 0);
    assert.ok(hits.every((f) => /kartoffel/i.test(f.name) && /gekocht/i.test(f.name)));
    assert.deepEqual(searchBls('xyzunbekannt'), []);
    assert.deepEqual(searchBls('a'), [], 'ein Buchstabe ist zu wenig');
    assert.ok(searchBls('reis', 5).length === 5, 'Grenze greift');
  });

  it('Getränke in ml, Schokolade & Pulver in g', () => {
    const unit = (name: string) => blsFoods().find((f) => f.name === name)?.unit;
    assert.equal(unit('Apfelsaft'), 'ml');
    assert.equal(unit('Vollmilch frisch, 3,5 % Fett, pasteurisiert'), 'ml');
    assert.equal(unit('Colagetränk koffeinhaltig'), 'ml');
    assert.equal(unit('Milchschokolade'), 'g');
    assert.equal(unit('Vollmilchpulver'), 'g');
    assert.equal(unit('Hähnchenbrustfilet im eigenen Saft, Konserve'), 'g');
  });

  it('Entwurf: Werte pro 100, ohne Portionen und ohne Barcode', () => {
    const oats = searchBls('haferflocken', 1)[0];
    const d = blsDraft(oats);
    assert.equal(d.name, 'Hafer Flocken');
    assert.deepEqual(d.portions, []);
    assert.equal(d.barcode, null);
    assert.ok(d.per100.kcal > 300 && d.per100.kcal < 400);
    d.per100.kcal = 1;
    assert.notEqual(oats.per100.kcal, 1, 'Entwurf ist eine Kopie');
  });

  it('Suchtext: Umlaute, Satzzeichen', () => {
    assert.equal(searchText('Hähnchen-Brust, roh (Öko)'), 'hahnchen brust roh oko');
  });
});
