import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  AGREEMENT_TOOL,
  AKTE_PER_SECTION,
  AKTE_TOOL,
  agreementOutcome,
  agreementProgress,
  agreementsText,
  akteText,
  checkinMessage,
  checkinWeek,
  comingSunday,
  parseAgreement,
  planAkteChange,
  type AkteFact,
} from './coach-memory.ts';

// Alle Werte sind erfundene Testwerte.
const fact = (id: string, text: string, byCoach = true, section: AkteFact['section'] = 'essen', at = `2026-11-0${id.length}`): AkteFact => ({
  id,
  section,
  text,
  byCoach,
  at,
});

describe('Coach-Akte', () => {
  const facts = [fact('a', 'Isst keinen Fisch.'), fact('b', 'Mag Haferflocken zum Frühstück.')];

  it('legt neu an, aber nie doppelt', () => {
    assert.deepEqual(planAkteChange(facts, { rubrik: 'gesundheit', aktion: 'neu', eintrag: 'Knie links empfindlich.', alt: '' }), {
      op: 'add',
      section: 'gesundheit',
      text: 'Knie links empfindlich.',
      dropId: null,
    });
    assert.equal(planAkteChange(facts, { rubrik: 'essen', aktion: 'neu', eintrag: 'isst keinen fisch', alt: '' }).op, 'none');
  });

  it('ersetzt und entfernt über den alten Wortlaut', () => {
    assert.deepEqual(planAkteChange(facts, { rubrik: 'essen', aktion: 'ersetzen', eintrag: 'Isst wieder Fisch.', alt: 'Isst keinen Fisch' }), {
      op: 'update',
      id: 'a',
      text: 'Isst wieder Fisch.',
    });
    assert.deepEqual(planAkteChange(facts, { rubrik: 'essen', aktion: 'entfernen', eintrag: '', alt: 'Haferflocken' }), { op: 'delete', id: 'b' });
    assert.equal(planAkteChange(facts, { rubrik: 'quatsch', aktion: 'neu', eintrag: 'x y z', alt: '' }).op, 'none');
  });

  it('wirft bei voller Rubrik den ältesten Coach-Eintrag raus, nie deine eigenen', () => {
    const full = Array.from({ length: AKTE_PER_SECTION }, (_, i) => fact(`f${i}`, `Eintrag ${i}`, i !== 0, 'essen', `2026-11-${10 + i}`));
    const op = planAkteChange(full, { rubrik: 'essen', aktion: 'neu', eintrag: 'Neu dazu', alt: '' });
    assert.deepEqual(op, { op: 'add', section: 'essen', text: 'Neu dazu', dropId: 'f1' });
    const own = full.map((f) => ({ ...f, byCoach: false }));
    assert.equal(planAkteChange(own, { rubrik: 'essen', aktion: 'neu', eintrag: 'Neu dazu', alt: '' }).op, 'none');
  });

  it('gibt die Akte nach Rubriken aus', () => {
    assert.match(akteText([]), /noch leer/);
    const text = akteText([...facts, fact('c', 'Will 10 kg abnehmen.', false, 'ziel')]);
    assert.match(text, /Ziel & Warum: Will 10 kg abnehmen\./);
    assert.match(text, /Essen: Isst keinen Fisch\. \| Mag Haferflocken/);
    assert.ok(text.indexOf('Ziel') < text.indexOf('Essen'));
  });
});

describe('Vereinbarungen', () => {
  const today = '2026-12-02'; // Mittwoch

  it('liest Vorschläge und begrenzt Ziel und Datum', () => {
    assert.equal(comingSunday(today), '2026-12-06');
    assert.equal(comingSunday('2026-12-06'), '2026-12-06');
    const a = parseAgreement({ text: 'An 5 Tagen Protein schaffen', messgroesse: 'protein_tage', ziel: 9, bis: '2026-12-06' }, today);
    assert.deepEqual(a, { text: 'An 5 Tagen Protein schaffen', metric: 'protein_tage', target: 5, startDay: today, dueDay: '2026-12-06', status: 'open' });
    const far = parseAgreement({ text: 'Spazieren gehen', messgroesse: 'keine', ziel: 0, bis: '2027-06-01' }, today);
    assert.equal(far?.dueDay, '2026-12-06');
    assert.equal(far?.target, null);
    assert.equal(parseAgreement({ text: 'x', messgroesse: 'keine', ziel: 0, bis: '' }, today), null);
    assert.equal(parseAgreement({ text: 'Drei Trainings', messgroesse: 'trainings', ziel: 0, bis: '2026-12-06' }, today), null);
  });

  it('zählt den Fortschritt und wertet nach Ablauf', () => {
    const a = { metric: 'protein_tage' as const, target: 2, startDay: '2026-11-30', dueDay: '2026-12-06' };
    const days = [
      { day: '2026-11-29', kcal: 2000, proteinG: 200 },
      { day: '2026-11-30', kcal: 2000, proteinG: 150 },
      { day: '2026-12-01', kcal: 2000, proteinG: 100 },
    ];
    const targets = { kcal: 2000, proteinG: 160 };
    assert.equal(agreementProgress(a, days, [], targets), 1);
    assert.equal(agreementProgress({ ...a, metric: 'eintrag_tage' }, days, [], targets), 2);
    assert.equal(agreementProgress({ ...a, metric: 'trainings' }, days, ['2026-12-01', '2026-12-01', '2026-11-20'], targets), 1);
    assert.equal(agreementProgress({ ...a, metric: 'kalorien_tage' }, days, [], targets), 2);
    assert.equal(agreementProgress(a, days, [], null), null);

    assert.equal(agreementOutcome(a, 1, '2026-12-03'), 'active');
    assert.equal(agreementOutcome(a, 2, '2026-12-03'), 'done');
    assert.equal(agreementOutcome(a, 1, '2026-12-07'), 'missed');
    assert.equal(agreementOutcome({ ...a, metric: 'keine', target: null }, null, '2026-12-07'), 'ask');
  });

  it('beschreibt sie für den Coach', () => {
    assert.match(agreementsText([]), /keine/);
    const text = agreementsText([
      { text: 'An 5 Tagen Protein', metric: 'protein_tage', target: 5, progress: 3, dueDay: '2026-12-06', status: 'active' },
    ]);
    assert.match(text, /An 5 Tagen Protein \(3\/5 Tage mit Protein-Ziel\) – bis 2026-12-06, läuft/);
  });
});

describe('Wochen-Check-in', () => {
  it('ist von Sonntag bis Dienstag fällig und wertet die Woche bis Sonntag aus', () => {
    assert.deepEqual(checkinWeek('2026-12-06'), { week: '2026-W49', sunday: '2026-12-06', due: true });
    assert.deepEqual(checkinWeek('2026-12-08'), { week: '2026-W49', sunday: '2026-12-06', due: true });
    assert.equal(checkinWeek('2026-12-09').due, false);
    assert.equal(checkinWeek('2026-12-05').due, false);
    assert.equal(checkinWeek('2026-12-05').week, '2026-W48');
  });

  it('formuliert die Nachricht an den Coach', () => {
    const msg = checkinMessage({ week: '2026-W49', day: '2026-12-06', sleep: 3, stress: 4, hunger: 2, motivation: 4, note: ' Viel Arbeit ' });
    assert.equal(msg, 'Wochen-Check-in KW 49: Schlaf 3/5, Stress 4/5, Hunger 2/5, Motivation 4/5. Notiz: Viel Arbeit');
    // Alles freiwillig: ohne Einschätzung, mit gemessenem Schlaf statt Frage.
    const lean = checkinMessage(
      { week: '2026-W49', day: '2026-12-06', sleep: null, stress: null, hunger: null, motivation: 4, note: null },
      'Schlaf laut Daten: Ø 7:10 an 5 Nächten',
    );
    assert.equal(lean, 'Wochen-Check-in KW 49: Motivation 4/5. Schlaf laut Daten: Ø 7:10 an 5 Nächten.');
    const empty = checkinMessage({ week: '2026-W49', day: '2026-12-06', sleep: null, stress: null, hunger: null, motivation: null, note: 'Urlaub' });
    assert.equal(empty, 'Wochen-Check-in KW 49: ohne Einschätzung. Notiz: Urlaub');
  });
});

describe('Werkzeuge', () => {
  it('sind streng beschrieben', () => {
    for (const t of [AKTE_TOOL, AGREEMENT_TOOL]) {
      assert.equal(t.strict, true);
      assert.equal(t.input_schema.additionalProperties, false);
    }
  });
});
