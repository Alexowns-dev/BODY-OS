/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { aiErrorText } from './coach-ai.ts';
import { ESTIMATE_FORMAT, parseFoodEstimate } from './food-estimate.ts';
import { LABEL_FORMAT, parseLabelReading } from './label-reading.ts';
import { jsonFormat, parseJsonObject } from './structured-output.ts';

/** Prüft rekursiv, dass nur Schlüsselwörter vorkommen, die strukturierte Antworten erlauben. */
function assertSupported(node: unknown, path = '$'): void {
  if (!node || typeof node !== 'object') return;
  const o = node as Record<string, unknown>;
  for (const bad of ['minimum', 'maximum', 'minLength', 'maxLength', 'multipleOf', 'pattern']) assert.ok(!(bad in o), `${path}.${bad}`);
  if (Array.isArray(o.type)) assert.fail(`${path}: type als Liste – dafür anyOf`);
  if (o.type === 'object') {
    assert.equal(o.additionalProperties, false, `${path}: additionalProperties`);
    assert.deepEqual([...(o.required as string[])].sort(), Object.keys(o.properties as object).sort(), `${path}: required`);
  }
  for (const [k, v] of Object.entries(o)) {
    if (Array.isArray(v)) v.forEach((x, i) => assertSupported(x, `${path}.${k}[${i}]`));
    else assertSupported(v, `${path}.${k}`);
  }
}

describe('Strukturierte Antworten (Nährwert-Foto, KI-Schätzung)', () => {
  it('Schemas halten sich an die Regeln der API', () => {
    for (const f of [LABEL_FORMAT, ESTIMATE_FORMAT]) {
      assert.equal(f.type, 'json_schema');
      assertSupported(f.schema);
    }
  });

  it('„Zahl oder nichts“ wird anyOf, Auswahl bleibt erhalten', () => {
    const f = jsonFormat({
      type: 'object',
      properties: {
        kcal: { type: ['number', 'null'], description: 'kcal' },
        bezug: { type: 'string', enum: ['100g', '100ml'] },
        ok: { type: 'boolean' },
      },
      required: ['ok'],
    });
    assert.deepEqual(f.schema, {
      type: 'object',
      properties: {
        kcal: { description: 'kcal', anyOf: [{ type: 'number' }, { type: 'null' }] },
        bezug: { type: 'string', enum: ['100g', '100ml'] },
        ok: { type: 'boolean' },
      },
      required: ['kcal', 'bezug', 'ok'],
      additionalProperties: false,
    });
  });

  it('JSON-Text der Antwort → Prüfung wie bisher', () => {
    const label = parseJsonObject(
      '{"lesbar":true,"grund":null,"name":"Skyr","marke":null,"bezug":"100g","kcal":63,"protein":11,"kohlenhydrate":4,"fett":0.2,"ballaststoffe":null,"portion":150,"packung":450}',
    );
    assert.ok(label);
    const read = parseLabelReading(label);
    assert.ok(read.ok);
    const est = parseJsonObject(
      '{"bekannt":true,"grund":null,"name":"Salzwedeler Baumkuchen","bezug":"100g","kcal":430,"protein":6,"kohlenhydrate":50,"fett":22,"ballaststoffe":1.5,"portion":50}',
    );
    const r = parseFoodEstimate(est, 'Salzwedeler');
    assert.ok(r.ok);
    if (r.ok) assert.equal(r.name, 'Salzwedeler Baumkuchen');
  });

  it('kein JSON-Objekt → null', () => {
    assert.equal(parseJsonObject(''), null);
    assert.equal(parseJsonObject('Hier sind die Werte: …'), null);
    assert.equal(parseJsonObject('[1,2]'), null);
    assert.equal(parseJsonObject('null'), null);
  });

  it('Fehlermeldung: unbekannte Fehler mit technischem Hinweis, bekannte ohne', () => {
    assert.equal(aiErrorText('other', 'HTTP 400 invalid_request_error'), 'Das hat nicht geklappt. Versuch es noch mal. (HTTP 400 invalid_request_error)');
    assert.equal(aiErrorText('other'), 'Das hat nicht geklappt. Versuch es noch mal.');
    assert.equal(aiErrorText('network', 'x'), 'Keine Verbindung. Prüf dein Internet und versuch es noch mal.');
  });
});
