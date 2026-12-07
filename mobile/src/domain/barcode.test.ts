/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { gtinFromCode, validGtin } from './barcode.ts';

// Nummer vom Hackfleisch (steht so auf der Packung und in Open Food Facts).
const EAN = '4306528137263';

describe('Produktnummer aus Codes', () => {
  it('Prüfziffer', () => {
    assert.ok(validGtin(EAN));
    assert.ok(validGtin('4000417025005'));
    assert.ok(validGtin('96385074'), 'EAN-8');
    assert.ok(!validGtin('4306528137264'));
    assert.ok(!validGtin('12345'));
  });

  it('normale Strichcodes bleiben, wie sie sind', () => {
    assert.equal(gtinFromCode(EAN), EAN);
    assert.equal(gtinFromCode(` ${EAN}\n`), EAN);
    assert.equal(gtinFromCode('0' + EAN), EAN, 'GTIN-14 mit führender 0');
    assert.equal(gtinFromCode('4306528137264'), null, 'falsche Prüfziffer');
  });

  it('GS1-Datamatrix: Produktnummer vor Charge und Datum', () => {
    assert.equal(gtinFromCode(`]d201${'0' + EAN}10575992521726120 7`), EAN);
    assert.equal(gtinFromCode(`01${'0' + EAN}\u001d1057599252\u001d17261209`), EAN);
    assert.equal(gtinFromCode(`\u001d01${'0' + EAN}3103000400`), EAN);
    assert.equal(gtinFromCode(`(01)${'0' + EAN}(10)57599252`), EAN);
  });

  it('GS1-QR als Web-Link', () => {
    assert.equal(gtinFromCode(`https://id.example.com/01/0${EAN}/10/57599252?17=261209`), EAN);
    assert.equal(gtinFromCode(`HTTPS://EXAMPLE.COM/01/0${EAN}`), EAN);
    assert.equal(gtinFromCode(`https://example.com/p?gtin=${EAN}&x=1`), EAN);
  });

  it('Codes ohne Produktnummer → null (statt Ziffern zusammenzuwürfeln)', () => {
    assert.equal(gtinFromCode('https://www.herkunft-deutschland.de/info?id=123456789'), null);
    assert.equal(gtinFromCode('https://example.com/01/12345'), null);
    assert.equal(gtinFromCode('WIFI:S:test;;'), null);
    assert.equal(gtinFromCode(''), null);
  });
});
