import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { decodeText } from './text-decode.ts';

const le = (s: string, bom = true) => {
  const b = Buffer.from(s, 'utf16le');
  return new Uint8Array(bom ? Buffer.concat([Buffer.from([0xff, 0xfe]), b]) : b);
};

describe('decodeText', () => {
  it('liest UTF-16 LE mit und ohne BOM', () => {
    assert.equal(decodeText(le('Übung;Gewicht\nBankdrücken;100')), 'Übung;Gewicht\nBankdrücken;100');
    assert.equal(decodeText(le('Datum;Übung;Wdh', false)), 'Datum;Übung;Wdh');
  });
  it('liest UTF-8 (mit BOM, Umlaute, Emoji)', () => {
    assert.equal(decodeText(new Uint8Array(Buffer.from('﻿Grüße 💪', 'utf8'))), 'Grüße 💪');
    assert.equal(decodeText(new Uint8Array(Buffer.from('a;b', 'utf8'))), 'a;b');
  });
});
