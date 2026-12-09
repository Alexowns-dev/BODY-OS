/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { searchBls } from './bls.ts';
import { allowedTypos, fuzzyMatch, soundAlike, typosInText } from './fuzzy.ts';

describe('Tippfehler zählen', () => {
  it('fehlender, falscher, zusätzlicher und vertauschter Buchstabe = je 1', () => {
    assert.equal(typosInText('jogurt', 'joghurt', 2), 1);
    assert.equal(typosInText('joghurt', 'joghurt', 2), 0);
    assert.equal(typosInText('joghurd', 'joghurt', 2), 1);
    assert.equal(typosInText('joghhurt', 'joghurt', 2), 1);
    assert.equal(typosInText('johgurt', 'joghurt', 2), 1);
    assert.equal(typosInText('jogurt', 'fruchtjoghurtnatur', 2), 1, 'auch mitten im Wort');
  });

  it('zählt nicht über die Grenze hinaus', () => {
    assert.equal(typosInText('banane', 'xyzxyz', 1), 2);
    assert.equal(typosInText('', 'egal', 1), 0);
  });

  it('gleich klingende Schreibweisen', () => {
    assert.equal(soundAlike('broccoli'), 'brokkoli');
    assert.equal(soundAlike('milch'), 'milch');
    assert.equal(soundAlike('kirsche'), 'kirsche');
    assert.equal(soundAlike('thunfisch'), 'tunfisch');
  });

  it('kurze Wörter bekommen keine Toleranz', () => {
    assert.equal(allowedTypos('reis'), 0);
    assert.equal(allowedTypos('jogurt'), 1);
    assert.equal(allowedTypos('mozarella'), 2);
    assert.equal(fuzzyMatch(['res'], 'reis', 'reis'), null);
  });
});

describe('Suche verzeiht Tippfehler', () => {
  const first = (q: string) => searchBls(q, 5).map((f) => f.name.toLowerCase());

  for (const [typo, expected] of [
    ['Jogurt', 'joghurt'],
    ['Brokkoli', 'broccoli'],
    ['Brokoli', 'broccoli'],
    ['Spagetti', 'spaghetti'],
    ['Mozarella', 'mozzarella'],
    ['Kaese', 'käse'],
    ['Tunfisch', 'thunfisch'],
    ['Hänchenbrust', 'hähnchen'],
  ] as const) {
    it(`„${typo}“ findet ${expected}`, () => {
      const hits = first(typo);
      assert.ok(hits.length > 0, `nichts für ${typo}`);
      assert.ok(hits.some((h) => h.includes(expected)), `${typo}: ${hits.join(' | ')}`);
    });
  }

  it('exakte Treffer bleiben unverändert (keine Tippfehler-Treffer dazwischen)', () => {
    for (const q of ['reis', 'haferflocken', 'joghurt', 'apfel']) {
      for (const f of searchBls(q, 25)) assert.ok(f.key.includes(q) || f.compact.includes(q), `${q}: ${f.name}`);
    }
  });

  it('ae/oe/ue werden als ä/ö/ü gelesen', () => {
    assert.ok(first('Kaese')[0].startsWith('käse'));
    assert.ok(first('Muesli')[0].startsWith('müsli'));
    assert.ok(first('Broetchen')[0].startsWith('brötchen'));
  });

  it('Unsinn bleibt leer', () => {
    assert.deepEqual(searchBls('xyzunbekannt'), []);
    assert.deepEqual(searchBls('qqqqqq'), []);
  });
});
