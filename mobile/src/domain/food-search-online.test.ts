/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { barcodeVariants, compressUpcA, expandUpcE, validGtin } from './barcode.ts';
import { blsFoods, searchBls } from './bls.ts';
import { parseFoodEstimate, estimatePrompt } from './food-estimate.ts';
import { SYNONYM_TARGETS, synonymFor, withSynonyms } from './food-synonyms.ts';
import type { FoodDraft } from './nutrition.ts';
import { cleanOffQuery, offFallbackQueries, rankOffHits } from './off-search.ts';

const draft = (name: string, brand: string | null = null, barcode: string | null = null): FoodDraft => ({
  name,
  brand,
  barcode,
  per100: { kcal: 100, protein: 5, carbs: 10, fat: 3 },
  portions: [],
  unit: 'g',
});
const names = (list: readonly FoodDraft[]) => list.map((d) => d.name);

describe('Andere Schreibweisen', () => {
  it('jedes Ziel steht so im Bundeslebensmittelschlüssel', () => {
    const all = blsFoods();
    for (const t of SYNONYM_TARGETS) assert.ok(all.some((f) => f.key.includes(t) || f.compact.includes(t)), t);
  });

  it('nur ganze Wörter – „Weckmann“ bleibt „Weckmann“', () => {
    assert.equal(synonymFor('weck'), 'brotchen');
    assert.equal(synonymFor('weckmann'), null);
    assert.equal(withSynonyms(['weckmann']), null);
    assert.deepEqual(withSynonyms(['topfen', 'mager']), ['quark', 'mager']);
  });

  it('BLS: regionale Wörter finden das Übliche', () => {
    const top = (q: string) => searchBls(q, 25).map((f) => f.name);
    assert.ok(top('Semmel').some((n) => /brötchen/i.test(n)), 'Semmel → Brötchen');
    assert.ok(top('Schrippe').some((n) => /brötchen/i.test(n)), 'Schrippe → Brötchen');
    assert.ok(top('Topfen').some((n) => /quark/i.test(n)), 'Topfen → Quark');
    assert.ok(top('Karfiol').some((n) => /blumenkohl/i.test(n)), 'Karfiol → Blumenkohl');
    assert.ok(top('Hendl').some((n) => /hähnchen/i.test(n)), 'Hendl → Hähnchen');
    assert.ok(top('Marillen').some((n) => /aprikose/i.test(n)), 'Marillen → Aprikose');
  });

  it('BLS: „Semmel“ zeigt Brötchen wie die Suche nach „Brötchen“, Semmelknödel bleiben dabei', () => {
    const semmel = searchBls('Semmel', 25).map((f) => f.name);
    assert.deepEqual(semmel.slice(0, 4), searchBls('Brötchen', 4).map((f) => f.name));
    assert.ok(semmel.includes('Semmelknödel'));
  });

  it('BLS: Wörter ohne andere Schreibweise suchen genau wie vorher', () => {
    assert.equal(withSynonyms(['brotchen']), null);
    assert.equal(withSynonyms(['haferflocken']), null);
  });
});

describe('Online-Suche (Open Food Facts)', () => {
  it('Befehlszeichen werden zu Leerzeichen – „-cola“ hieße sonst „ohne Cola“', () => {
    assert.equal(cleanOffQuery('-cola'), 'cola');
    assert.equal(cleanOffQuery('Coca-Cola'), 'Coca-Cola');
    assert.equal(cleanOffQuery('Dr. Oetker: Pizza (Salami)'), 'Dr. Oetker Pizza Salami');
    assert.equal(cleanOffQuery('  M&M\'s  '), "M&M's");
    assert.equal(cleanOffQuery('a && b || c'), 'a b c');
  });

  it('Zusatzanfragen: ue als ü, regional, wortweise oder mit Tippfehlern', () => {
    assert.deepEqual(offFallbackQueries('Milbona Skyr'), ['milbona OR skyr']);
    assert.deepEqual(offFallbackQueries('Ruegenwalder Muehle'), ['rugenwalder muhle', 'ruegenwalder OR muehle']);
    assert.deepEqual(offFallbackQueries('Semmel'), ['brotchen', 'semmel~']);
    assert.deepEqual(offFallbackQueries('Jogurt'), ['joghurt', 'jogurt~']);
    assert.deepEqual(offFallbackQueries('Reis'), []);
    assert.deepEqual(offFallbackQueries('   '), []);
    assert.ok(offFallbackQueries('a b c d e f').length <= 3);
  });

  it('Marke + Produkt: was zu allen Wörtern passt, steht oben', () => {
    const first: FoodDraft[] = [];
    const orQuery = [
      draft('Energy Milk Vanilla', 'Emmi'),
      draft('High Protein Pudding Grieß', 'Milsani'),
      draft('High Protein Pudding Schoko', 'Ehrmann'),
      draft('Pudding Vanille', 'Ehrmann'),
      draft('High Protein Pudding Vanille', 'Ehrmann'),
      draft('Protein Pudding Karamell', 'Ehrmann'),
      draft('High Protein Pudding Pistazie', 'Ehrmann'),
    ];
    const out = names(rankOffHits('Ehrmann High Protein Pudding', [first, orQuery]));
    assert.deepEqual(out.slice(0, 3), ['High Protein Pudding Schoko', 'High Protein Pudding Vanille', 'High Protein Pudding Pistazie']);
    // Drei passen ganz – wem mehr als ein Wort fehlt, fliegt raus.
    assert.ok(!out.includes('Energy Milk Vanilla'));
    assert.ok(!out.includes('Pudding Vanille'));
    assert.ok(out.includes('Protein Pudding Karamell'));
  });

  it('doppelte raus (Barcode mit/ohne führende Null, gleicher Name + Marke), fremde Schrift raus', () => {
    const out = rankOffHits('milka', [
      [draft('Milka Alpenmilch', 'Milka', '7622210449283'), draft('Шоколад Молочный', 'Milka', '4600000000001')],
      [draft('Milka Alpenmilch', 'Milka', '07622210449283'), draft('Milka Nuss', 'Milka'), draft('milka nuss', 'MILKA')],
    ]);
    assert.deepEqual(names(out), ['Milka Alpenmilch', 'Milka Nuss']);
  });

  it('Zusatzanfragen ohne passendes Wort fliegen raus, die erste Anfrage bleibt vollständig', () => {
    const out = names(
      rankOffHits('Weckmann', [
        [draft('Almighurt Kirsche', 'Ehrmann')],
        [draft('Weckmann (Hefeteiggebäck)', 'Globus'), draft("Super Dickmann's", 'Storck')],
      ]),
    );
    assert.deepEqual(out, ['Weckmann (Hefeteiggebäck)', 'Almighurt Kirsche']);
  });

  it('gleich gut passende behalten die Reihenfolge der Datenbank', () => {
    const list = ['Skyr Natur', 'Skyr Vanille', 'Skyr Heidelbeere'].map((n) => draft(n, 'Milbona'));
    assert.deepEqual(names(rankOffHits('skyr', [list])), ['Skyr Natur', 'Skyr Vanille', 'Skyr Heidelbeere']);
  });

  it('Tippfehler und regionale Wörter zählen als Treffer', () => {
    const out = rankOffHits('Jogurt Erdbeere', [[draft('Erdbeer Drink'), draft('Joghurt Erdbeere', 'Zott'), draft('Joghurt Natur')]]);
    assert.equal(out[0].name, 'Joghurt Erdbeere');
    assert.equal(rankOffHits('Semmel', [[draft('Kaiserbrötchen'), draft('Toastbrot')]])[0].name, 'Kaiserbrötchen');
  });

  it('Grenze: höchstens limit Treffer', () => {
    const many = Array.from({ length: 80 }, (_, i) => draft(`Skyr ${i}`, null, String(4000000000000 + i)));
    assert.equal(rankOffHits('skyr', [many]).length, 30);
  });
});

describe('Barcode: kurze und lange US-Form', () => {
  it('UPC-E ↔ UPC-A (Beispiel aus Open Food Facts: dieselbe Cola unter beiden Codes)', () => {
    assert.equal(expandUpcE('04963406'), '049000006346');
    assert.equal(compressUpcA('049000006346'), '04963406');
    assert.equal(compressUpcA('0049000006346'), '04963406');
    assert.deepEqual(barcodeVariants('04963406'), ['049000006346']);
  });

  it('alle Muster hin und zurück', () => {
    // Letzte Ziffer der Mitte 0–9 deckt alle vier Regeln ab; Prüfziffer passend berechnet.
    for (const mid of ['123450', '123451', '123452', '123453', '123454', '123455', '123459']) {
      const body = `0${mid}`;
      const check = [...'0123456789'].find((c) => expandUpcE(`${body}${c}`) !== null);
      assert.ok(check, mid);
      const e = `${body}${check}`;
      const a = expandUpcE(e)!;
      assert.ok(validGtin(a));
      assert.equal(compressUpcA(a), e, mid);
    }
  });

  it('deutsche EAN-13 und EAN-8 bleiben ohne Variante', () => {
    assert.deepEqual(barcodeVariants('4306528137263'), []);
    assert.deepEqual(barcodeVariants('3017620422003'), []);
    assert.deepEqual(barcodeVariants('40084107'), []);
    assert.equal(expandUpcE('12345678'), null);
  });
});

describe('KI-Schätzung aus der Suche', () => {
  it('nur der Suchbegriff, gekürzt, ohne Zeilenumbrüche', () => {
    assert.equal(estimatePrompt('  Weck\nmann  '), 'Schätze die typischen Nährwerte für: „Weck mann“');
    assert.ok(estimatePrompt('x'.repeat(500)).length < 140);
  });

  it('gültige Schätzung → Formular-Werte mit Portion', () => {
    const r = parseFoodEstimate(
      { bekannt: true, name: 'Weckmann', bezug: '100g', kcal: 330, protein: 7.5, kohlenhydrate: 55, fett: 8, ballaststoffe: 2, portion: 90 },
      'weckmann',
    );
    assert.ok(r.ok);
    if (!r.ok) return;
    assert.equal(r.name, 'Weckmann');
    assert.equal(r.brand, null);
    assert.equal(r.unit, 'g');
    assert.deepEqual(r.per100, { kcal: 330, protein: 7.5, carbs: 55, fat: 8, fiber: 2 });
    assert.deepEqual(r.portions, [{ label: '1 Portion (90 g)', grams: 90 }]);
    assert.equal(r.warning, null);
  });

  it('ohne Namen → Suchbegriff; Getränk in ml; Bier ohne Makro-Warnung', () => {
    const r = parseFoodEstimate({ bekannt: true, name: null, bezug: '100ml', kcal: 43, protein: 0.5, kohlenhydrate: 3, fett: 0, portion: 500 }, 'Pils');
    assert.ok(r.ok);
    if (!r.ok) return;
    assert.equal(r.name, 'Pils');
    assert.equal(r.unit, 'ml');
    assert.equal(r.warning, null);
  });

  it('unbekannt oder unmögliche Werte → keine Zahlen', () => {
    const a = parseFoodEstimate({ bekannt: false, grund: 'Kein Lebensmittel.' }, 'Auto');
    assert.deepEqual(a, { ok: false, reason: 'Kein Lebensmittel.' });
    assert.equal(parseFoodEstimate({}, 'x').ok, false);
    assert.equal(parseFoodEstimate({ bekannt: true, kcal: 2000, protein: 1, kohlenhydrate: 1, fett: 1 }, 'x').ok, false);
    assert.equal(parseFoodEstimate({ bekannt: true, kcal: 300, protein: 60, kohlenhydrate: 60, fett: 10 }, 'x').ok, false);
    assert.equal(parseFoodEstimate({ bekannt: true, kcal: 300, protein: null, kohlenhydrate: 10, fett: 1 }, 'x').ok, false);
  });
});
