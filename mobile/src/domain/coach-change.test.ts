/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { applySwap, asksForChange, changeRulesText, cooldownLeft, findByName, parseProteinChange, parseSwap } from './coach-change.ts';

const plan = {
  id: 'p1',
  sessions: [
    { name: 'Ganzkörper A', exercises: [{ exerciseId: 'ex_bank', name: 'Bankdrücken am Gerät Sitzend' }, { exerciseId: 'ex_lat', name: 'Lat-Ziehen mit Breitem Griff' }] },
    { name: 'Ganzkörper B', exercises: [{ exerciseId: 'ex_bank', name: 'Bankdrücken am Gerät Sitzend' }, { exerciseId: 'ex_rud', name: 'Rudern am Kabel Sitzend' }] },
  ],
};
const catalog = [
  { id: 'ex_bank', name: 'Bankdrücken am Gerät Sitzend', area: 'Brust' },
  { id: 'ex_schraeg', name: 'Schrägbankdrücken mit Kurzhanteln', area: 'Brust' },
  { id: 'ex_dips', name: 'Dips', area: 'Brust' },
  { id: 'ex_lat', name: 'Lat-Ziehen mit Breitem Griff', area: 'Rücken' },
  { id: 'ex_rud', name: 'Rudern am Kabel Sitzend', area: 'Rücken' },
];

describe('Coach-Änderungen', () => {
  it('Sperrfrist: 14 Tage nach einem Vorschlag derselben Art', () => {
    assert.equal(cooldownLeft({}, 'protein', '2026-12-08'), 0);
    assert.equal(cooldownLeft({ protein: '2026-12-01' }, 'protein', '2026-12-08'), 7);
    assert.equal(cooldownLeft({ protein: '2026-11-24' }, 'protein', '2026-12-08'), 0);
    assert.equal(cooldownLeft({ protein: '2026-12-07' }, 'swap', '2026-12-08'), 0, 'andere Art bleibt frei');
    assert.match(changeRulesText({ swap: '2026-12-05' }, '2026-12-08', false), /Übungstausch erst ab 2026-12-19/);
    assert.match(changeRulesText({ swap: '2026-12-05' }, '2026-12-08', true), /fragt selbst/);
  });

  it('erkennt, wenn du selbst eine Änderung willst – nicht bei normalen Fragen', () => {
    assert.ok(asksForChange('Kannst du mein Protein-Ziel erhöhen?'));
    assert.ok(asksForChange('Bankdrücken zwickt in der Schulter, was statt dessen?'));
    assert.ok(asksForChange('Tausch bitte die Dips aus'));
    assert.ok(!asksForChange('Wie viel Protein fehlt mir heute noch?'));
    assert.ok(!asksForChange('Wie lief mein Training diese Woche?'));
    assert.ok(asksForChange('Nimm stattdessen Dips'));
    assert.ok(asksForChange('Kannst du den Plan anpassen?'));
    assert.ok(!asksForChange('Wie senke ich meinen Körperfettanteil?'));
    assert.ok(!asksForChange('Was esse ich statt Chips?'));
    assert.ok(!asksForChange('Ich will mein Gewicht reduzieren'));
  });

  it('Protein: Bereich je kg, spürbare Änderung, auf 5 g gerundet', () => {
    const ok = parseProteinChange({ begruendung: 'Gewicht gesunken', protein_g: 173 }, 150, 80);
    assert.ok(typeof ok !== 'string');
    assert.deepEqual(ok.kind === 'protein' && [ok.fromG, ok.toG], [150, 175]);
    assert.equal(typeof parseProteinChange({ begruendung: 'x', protein_g: 155 }, 150, 80), 'string', 'zu kleine Änderung');
    assert.equal(typeof parseProteinChange({ begruendung: 'x', protein_g: 260 }, 150, 80), 'string', 'über 2,5 g/kg');
    assert.equal(typeof parseProteinChange({ begruendung: 'x', protein_g: 70 }, 150, 80), 'string', 'unter 1,2 g/kg');
    assert.equal(typeof parseProteinChange({ begruendung: '', protein_g: 175 }, 150, 80), 'string', 'ohne Begründung');
    assert.equal(typeof parseProteinChange({ begruendung: 'x', protein_g: 175 }, null, 80), 'string', 'ohne Ziel');
  });

  it('Übungstausch: nur echte Übungen aus Plan und Liste, in allen Einheiten', () => {
    const r = parseSwap({ begruendung: 'Schulter zwickt', alt: 'bankdrücken am gerät sitzend', neu: 'Schrägbankdrücken mit Kurzhanteln' }, plan, catalog);
    assert.ok(typeof r !== 'string' && r.kind === 'swap');
    assert.deepEqual(r.sessions, ['Ganzkörper A', 'Ganzkörper B']);
    assert.equal(r.toId, 'ex_schraeg');
    assert.equal(typeof parseSwap({ begruendung: 'x', alt: 'Kniebeugen', neu: 'Dips' }, plan, catalog), 'string', 'nicht im Plan');
    const unknown = parseSwap({ begruendung: 'x', alt: 'Bankdrücken am Gerät Sitzend', neu: 'Fantasieübung' }, plan, catalog);
    assert.ok(typeof unknown === 'string' && unknown.includes('Dips') && !unknown.includes('Rudern'), 'schlägt Übungen derselben Region vor');
    assert.equal(typeof parseSwap({ begruendung: 'x', alt: 'Bankdrücken am Gerät Sitzend', neu: 'Lat-Ziehen mit Breitem Griff' }, plan, catalog), 'string', 'neue steht in derselben Einheit schon drin');
    assert.equal(typeof parseSwap({ begruendung: 'x', alt: 'Lat-Ziehen mit Breitem Griff', neu: 'Rudern am Kabel Sitzend' }, plan, catalog), 'object', 'andere Einheit ist in Ordnung');
    assert.equal(typeof parseSwap({ begruendung: 'x', alt: 'Dips', neu: 'Dips' }, plan, catalog), 'string');
    assert.equal(typeof parseSwap({ begruendung: 'x', alt: 'Dips', neu: 'Dips' }, null, catalog), 'string', 'kein Plan');
  });

  it('Tausch behält Sätze und Wiederholungen', () => {
    const draft = { name: 'P', sessions: [{ name: 'A', exercises: [{ exerciseId: 'ex_bank', name: 'Bank', sets: 4, repMin: 6, repMax: 8 }, { exerciseId: 'ex_lat', name: 'Lat', sets: 3, repMin: 8, repMax: 12 }] }] };
    const out = applySwap(draft, 'ex_bank', { id: 'ex_dips', name: 'Dips' });
    assert.deepEqual(out.sessions[0].exercises[0], { exerciseId: 'ex_dips', name: 'Dips', sets: 4, repMin: 6, repMax: 8 });
    assert.equal(out.sessions[0].exercises[1].exerciseId, 'ex_lat');
    assert.equal(draft.sessions[0].exercises[0].exerciseId, 'ex_bank', 'Original unverändert');
  });

  it('Namenssuche: genau vor enthalten, mehrdeutig = nichts', () => {
    assert.equal(findByName(catalog, 'Dips')?.id, 'ex_dips');
    assert.equal(findByName(catalog, 'Schrägbank')?.id, 'ex_schraeg');
    assert.equal(findByName(catalog, 'drücken'), null);
  });
});
