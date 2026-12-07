import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  addUsage,
  AI_MODELS,
  budget,
  checkKey,
  contextText,
  costUsd,
  currentUsage,
  DEFAULT_SHARE,
  draftItem,
  estimateToFood,
  errorKind,
  FOOD_TOOL,
  FOOD_TOOL_NAME,
  foodQueries,
  formatCents,
  formatUsd,
  keyHint,
  modelLabel,
  monthKey,
  mergeProposals,
  parseFoodProposal,
  pickFoodMatch,
  pickModel,
  readReply,
  supplementsText,
  toApiMessages,
  type ChatMessage,
  type CoachSnapshot,
} from './coach-ai.ts';

describe('Modellwahl', () => {
  it('Automatisch: kurze Alltagsfragen an Haiku, Analysen an Sonnet', () => {
    assert.equal(pickModel('auto', 'Ist Skyr ein guter Snack?').key, 'haiku');
    assert.equal(pickModel('auto', 'Warum hängt mein Gewicht seit zwei Wochen?').key, 'sonnet');
    assert.equal(pickModel('auto', 'Soll ich meinen Plan ändern?').key, 'sonnet');
    assert.equal(pickModel('auto', 'x'.repeat(200)).key, 'sonnet');
  });

  it('Sparsam und Gründlich sind fest', () => {
    assert.equal(pickModel('sparsam', 'Warum stagniert mein Bankdrücken?').key, 'haiku');
    assert.equal(pickModel('gruendlich', 'Hi').key, 'opus');
    assert.equal(pickModel('gruendlich', 'Hi').effort, 'medium');
  });
});

describe('Kosten', () => {
  it('rechnet Ein- und Ausgabe-Tokens nach Modellpreis', () => {
    // Sonnet: 2 $/1M rein, 10 $/1M raus → 3000 × 2 + 800 × 10 = 14 000 / 1M = 0,014 $
    const usd = costUsd('claude-sonnet-5-5', { input_tokens: 3000, output_tokens: 800 });
    assert.ok(Math.abs(usd - 0.014) < 1e-9);
    const haiku = costUsd(AI_MODELS.haiku.id, { input_tokens: 3000, output_tokens: 800 });
    assert.ok(Math.abs(haiku - 0.0007) < 1e-9);
  });

  it('zählt Cache-Tokens mit und schätzt unbekannte Modelle teuer', () => {
    const cached = costUsd('claude-opus-5-5', {
      input_tokens: 0,
      output_tokens: 0,
      cache_creation_input_tokens: 1_000_000,
      cache_read_input_tokens: 1_000_000,
    });
    assert.ok(Math.abs(cached - 5.2) < 1e-9);
    assert.equal(
      costUsd('claude-sonnet-5', { input_tokens: 1000, output_tokens: 1000 }),
      costUsd('claude-opus-5-5', { input_tokens: 1000, output_tokens: 1000 }),
    );
  });

  it('erkennt Modelle auch mit Datums-Zusatz', () => {
    assert.equal(modelLabel('claude-haiku-5-5-20261101'), 'Haiku 5.5');
    assert.equal(modelLabel('claude-unbekannt'), 'claude-unbekannt');
  });

  it('formatiert Beträge lesbar', () => {
    assert.equal(formatUsd(0.84), '0,84 $');
    assert.equal(formatUsd(5), '5,00 $');
    assert.equal(formatUsd(0.0034), '0,0034 $');
    assert.equal(formatCents(0.014), '1,4 ct');
    assert.equal(formatCents(0.0007), '0,07 ct');
  });
});

describe('Monatslimit', () => {
  it('summiert im selben Monat und startet im neuen bei null', () => {
    const a = addUsage(null, '2026-12', 0.5);
    const b = addUsage(a, '2026-12', 0.25);
    assert.deepEqual(b, { month: '2026-12', usd: 0.75, requests: 2 });
    assert.equal(addUsage(b, '2026-12', 0.1, 0).requests, 2);
    assert.deepEqual(currentUsage(b, '2027-01'), { month: '2027-01', usd: 0, requests: 0 });
    assert.equal(monthKey(new Date(2027, 0, 1)), '2027-01');
  });

  it('warnt ab 80 % und sperrt ab 100 %', () => {
    assert.deepEqual(budget({ month: 'x', usd: 1, requests: 1 }, 5), { share: 0.2, left: 4, warn: false, blocked: false });
    assert.equal(budget({ month: 'x', usd: 4, requests: 1 }, 5).warn, true);
    const full = budget({ month: 'x', usd: 5.3, requests: 1 }, 5);
    assert.equal(full.blocked, true);
    assert.equal(full.share, 1);
    assert.equal(full.left, 0);
  });
});

describe('API-Schlüssel', () => {
  it('akzeptiert Anthropic-Schlüssel und entfernt Leerzeichen am Rand', () => {
    const r = checkKey('  sk-ant-api03-abcdefghijklmnopqrstuvwxyz_0123-XYZ\n');
    assert.equal(r.ok, true);
    if (r.ok) assert.equal(keyHint(r.key), '-XYZ');
  });

  it('lehnt Leeres und Fremdes ab', () => {
    assert.deepEqual(checkKey('   '), { ok: false, reason: 'empty' });
    assert.deepEqual(checkKey('sk-proj-abcdefghijklmnopqrstuvwxyz'), { ok: false, reason: 'format' });
    assert.deepEqual(checkKey('sk-ant-abc def ghi jkl mno pqr stu'), { ok: false, reason: 'format' });
  });
});

describe('Antworten und Fehler', () => {
  it('liest Text nach Blocktyp und erkennt Abbruch und Ablehnung', () => {
    const r = readReply({
      stop_reason: 'end_turn',
      content: [
        { type: 'thinking', thinking: '', signature: 's' },
        { type: 'text', text: 'Mehr Protein zum Frühstück.', citations: null },
      ],
    } as never);
    assert.deepEqual(r, { kind: 'ok', text: 'Mehr Protein zum Frühstück.', truncated: false, foodInputs: [], toolUses: [] });
    assert.equal(readReply({ stop_reason: 'max_tokens', content: [{ type: 'text', text: 'Abgeschn', citations: null }] } as never).kind, 'ok');
    assert.deepEqual(readReply({ stop_reason: 'refusal', content: [] } as never), { kind: 'refusal' });
    assert.deepEqual(readReply({ stop_reason: 'end_turn', content: [] } as never), { kind: 'empty' });
  });

  it('ordnet HTTP-Fehler verständlich zu', () => {
    assert.equal(errorKind(401, { error: { type: 'authentication_error' } }), 'key');
    assert.equal(errorKind(400, { error: { type: 'invalid_request_error', message: 'Your credit balance is too low' } }), 'credit');
    assert.equal(errorKind(429, null), 'rate');
    assert.equal(errorKind(529, { error: { type: 'overloaded_error' } }), 'busy');
    assert.equal(errorKind(400, { error: { type: 'invalid_request_error', message: 'bad' } }), 'other');
  });
});

describe('Essen eintragen', () => {
  const input = {
    meal: 'breakfast',
    day: 'heute',
    items: [
      { name: 'Banane', grams: 240, portion: '2 Bananen', kcal_per_100g: 93, protein_per_100g: 1.1, carbs_per_100g: 20, fat_per_100g: 0.2 },
      { name: ' Erdbeeren ', grams: 100.4, portion: '', kcal_per_100g: 32, protein_per_100g: 0.7, carbs_per_100g: 5.5, fat_per_100g: 0.4 },
    ],
  };

  it('liest den Werkzeug-Aufruf neben dem Text', () => {
    const r = readReply({
      stop_reason: 'tool_use',
      content: [
        { type: 'text', text: 'Gute Basis – Protein fehlt noch.', citations: null },
        { type: 'tool_use', id: 't1', name: FOOD_TOOL_NAME, input },
      ],
    } as never);
    assert.equal(r.kind, 'ok');
    if (r.kind === 'ok') assert.deepEqual(r.foodInputs, [input]);
    const onlyTool = readReply({ stop_reason: 'tool_use', content: [{ type: 'tool_use', id: 't1', name: FOOD_TOOL_NAME, input }] } as never);
    assert.equal(onlyTool.kind, 'ok');
  });

  it('prüft den Vorschlag und wirft Unplausibles raus (erfundene Testwerte)', () => {
    const p = parseFoodProposal(input);
    assert.ok(p);
    assert.equal(p.meal, 'breakfast');
    assert.deepEqual(p.items.map((i) => [i.name, i.grams, i.portion]), [
      ['Banane', 240, '2 Bananen'],
      ['Erdbeeren', 100, null],
    ]);
    const bad = parseFoodProposal({
      meal: 'snack',
      day: 'morgen',
      items: [
        { name: 'Zu viel', grams: 9000, portion: '', kcal_per_100g: 100, protein_per_100g: 1, carbs_per_100g: 1, fat_per_100g: 1 },
        { name: 'Unmöglich', grams: 100, portion: '', kcal_per_100g: 100, protein_per_100g: 60, carbs_per_100g: 60, fat_per_100g: 0 },
        { name: 'Apfel', grams: 150, portion: '1 Apfel', kcal_per_100g: 54, protein_per_100g: 0.3, carbs_per_100g: 12, fat_per_100g: 0.4 },
      ],
    });
    assert.deepEqual(bad?.items.map((i) => i.name), ['Apfel']);
    assert.equal(bad?.day, 'heute');
    assert.equal(parseFoodProposal({ meal: 'brunch', day: 'heute', items: input.items }), null);
    assert.equal(parseFoodProposal({ meal: 'lunch', day: 'heute', items: [] }), null);
    assert.equal(parseFoodProposal(null), null);
  });

  it('führt mehrere Aufrufe zu einem Vorschlag zusammen', () => {
    const a = parseFoodProposal({ ...input, items: [input.items[0]] });
    const b = parseFoodProposal({ ...input, meal: 'snack', items: [input.items[1]] });
    const m = mergeProposals([a, null, b]);
    assert.equal(m?.meal, 'breakfast');
    assert.deepEqual(m?.items.map((i) => i.name), ['Banane', 'Erdbeeren']);
    assert.equal(mergeProposals([null]), null);
  });

  it('nimmt nur eindeutige Treffer aus der eigenen Liste', () => {
    const list = [
      { id: 'chips', name: 'Bananenchips' },
      { id: 'skyr', name: 'Skyr natur' },
      { id: 'banane', name: 'Banane' },
      { id: 'huhn', name: 'Hähnchenbrust, roh' },
    ];
    assert.equal(pickFoodMatch('Banane', list), 'banane');
    assert.equal(pickFoodMatch('skyr', list), 'skyr');
    assert.equal(pickFoodMatch('Hähnchenbrust', list), 'huhn');
    assert.equal(pickFoodMatch('Bananenbrot', list), null);
    assert.equal(pickFoodMatch('Erdbeeren', list), null);
    assert.deepEqual(foodQueries('Bananen'), ['bananen', 'banane']);
    assert.deepEqual(foodQueries('Ei'), ['ei']);
  });

  it('rechnet Posten mit den Werten der eigenen Liste, sonst mit der Schätzung', () => {
    const p = parseFoodProposal(input)!;
    const own = draftItem(p.items[0], { id: 'basic_banane', label: 'Banane', per100: { kcal: 100, protein: 1, carbs: 22, fat: 0 } });
    assert.equal(own.kcal, 240);
    assert.equal(own.foodId, 'basic_banane');
    const est = draftItem(p.items[1], null);
    assert.equal(est.foodId, null);
    assert.equal(est.kcal, 32);
  });

  it('Schätzung wird zum eigenen Lebensmittel – mit Stück-Portion, auch aus älteren Vorschauen', () => {
    // Erfundene Werte wie für einen kleinen Weckmann.
    const est = draftItem({ name: 'TEST Weckmann', grams: 85, portion: '1 Stück', per100: { kcal: 320, protein: 8, carbs: 52, fat: 8 } }, null);
    const food = estimateToFood(est)!;
    assert.equal(food.name, 'TEST Weckmann');
    assert.deepEqual(food.per100, { kcal: 320, protein: 8, carbs: 52, fat: 8 });
    assert.deepEqual(food.portions, [{ label: '1 Stück (85 g)', grams: 85 }]);
    // Ältere Vorschau ohne per100: aus Menge zurückgerechnet.
    const { per100: _, ...old } = est;
    assert.deepEqual(estimateToFood(old)!.per100, { kcal: 320, protein: 8, carbs: 52, fat: 8 });
    assert.deepEqual(estimateToFood({ ...est, portion: '1 Becher (150 g)' })!.portions[0].label, '1 Becher (150 g)', 'Gramm nicht doppelt');
    assert.deepEqual(estimateToFood({ ...est, portion: null })!.portions, []);
    assert.equal(estimateToFood({ ...est, grams: 0 }), null);
  });

  it('Werkzeug ist streng beschrieben', () => {
    assert.equal(FOOD_TOOL.strict, true);
    assert.equal(FOOD_TOOL.input_schema.additionalProperties, false);
  });
});

describe('Verlauf', () => {
  const msg = (role: ChatMessage['role'], text: string, extra: Partial<ChatMessage> = {}): ChatMessage => ({
    id: Math.random().toString(36),
    role,
    text,
    at: '2026-12-05T10:00:00Z',
    ...extra,
  });

  it('schickt nur Text ohne Fehler und gescheiterte Fragen, beginnt mit dem Nutzer und hängt die Frage an', () => {
    const history = [
      msg('coach', 'Hallo!'),
      msg('user', 'Frage 1'),
      msg('coach', 'Antwort 1'),
      msg('user', 'Frage 2'),
      msg('coach', 'Keine Verbindung.', { error: true }),
    ];
    const out = toApiMessages(history, '  Frage 3 ');
    assert.deepEqual(
      out.map((m) => [m.role, m.content]),
      [
        ['user', 'Frage 1'],
        ['assistant', 'Antwort 1'],
        ['user', 'Frage 3'],
      ],
    );
  });

  it('erwähnt Eintrags-Vorschläge mit ihrem Ergebnis', () => {
    const history = [
      msg('user', 'Zwei Bananen gegessen'),
      msg('coach', '', {
        draft: {
          meal: 'breakfast',
          day: '2026-12-05',
          status: 'saved',
          items: [{ name: 'Banane', grams: 240, portion: '2 Bananen', foodId: 'basic_banane', kcal: 223, proteinG: 2.6, carbsG: 48, fatG: 0.5, fiberG: 0 }],
        },
      }),
    ];
    const out = toApiMessages(history, 'Und jetzt?');
    assert.equal(out[1].role, 'assistant');
    assert.equal(
      out[1].content,
      '(Eintrags-Vorschlag Banane 240 g für Frühstück am 2026-12-05: vom Nutzer eingetragen. Erledigt – nicht erneut vorschlagen.)',
    );
  });

  it('lässt gescheiterte Fragen weg, damit sie später nicht wieder aufgegriffen werden', () => {
    const history = [
      msg('user', 'Big Mac eintragen'),
      msg('coach', 'Das hat nicht geklappt.', { error: true }),
      msg('user', 'Wie lief die Woche?'),
      msg('coach', 'Gut.'),
    ];
    assert.deepEqual(
      toApiMessages(history, 'Und heute?').map((m) => m.content),
      ['Wie lief die Woche?', 'Gut.', 'Und heute?'],
    );
  });

  it('begrenzt die Länge des Verlaufs', () => {
    const long = Array.from({ length: 40 }, (_, i) => msg(i % 2 ? 'coach' : 'user', `m${i}`));
    const out = toApiMessages(long, 'neu', 6);
    assert.ok(out.length <= 7);
    assert.equal(out[0].role, 'user');
    assert.equal(out.at(-1)?.content, 'neu');
  });
});

describe('Datenpaket', () => {
  const snap: CoachSnapshot = {
    today: '2026-12-05',
    body: { sex: 'male', age: 34, heightCm: 182, activity: 'leicht aktiv', trainingDays: 3 },
    goal: { goalWeightKg: 85, weeklyRateKg: -0.5 },
    targets: { kcal: 2300, proteinG: 160, carbsG: 240, fatG: 70 },
    foodToday: { kcal: 850, proteinG: 52 },
    week: [{ day: '2026-12-04', kcal: 2410, proteinG: 120, meals: {} }],
    weight: { trendKg: 92.4, perWeekKg: -0.3, latestDay: '2026-12-05' },
    training: {
      lastDays: ['2026-12-03', '2026-11-30', '2026-10-01'],
      plan: 'Ganzkörper 3×',
      next: 'Ganzkörper B',
      lifts: [{ name: 'Bankdrücken', firstE1rm: 80, lastE1rm: 92.5, bestE1rm: 95, sessions: 14 }],
    },
  };

  it('fasst alles kompakt zusammen (erfundene Testwerte)', () => {
    const text = contextText(snap, DEFAULT_SHARE);
    assert.match(text, /Heute: Samstag, 2026-12-05/);
    assert.match(contextText({ ...snap, time: '07:30' }, DEFAULT_SHARE), /Heute: Samstag, 2026-12-05, 07:30 Uhr\./);
    const more = contextText(
      {
        ...snap,
        todayEntries: [{ meal: 'snack', name: 'Banane 240 g', kcal: 223 }],
        since: { training: '2019-03-01', food: '2026-12-01', weight: null },
      },
      { ...DEFAULT_SHARE, food: true, training: true },
    );
    assert.match(more, /Heute eingetragen: Snacks: Banane 240 g \(223 kcal\)\./);
    assert.match(more, /per Werkzeug abfragbar\): Training seit 2019-03-01, Essen seit 2026-12-01\./);
    assert.match(text, /Mann, 34 Jahre, 182 cm/);
    assert.match(text, /92,4 kg, Tempo −0,3 kg\/Woche/);
    assert.match(text, /Fr 2\.410 kcal\/120 g P/);
    assert.match(text, /2 Einheiten in den letzten 4 Wochen, zuletzt vor 2 Tagen/);
    assert.match(text, /Bankdrücken e1RM 80→93 kg/);
    assert.ok(text.length < 1500);
  });

  it('lässt abgeschaltete Bereiche weg und sagt das dem Coach', () => {
    const text = contextText(snap, { ...DEFAULT_SHARE, weight: false, body: false });
    assert.doesNotMatch(text, /92,4|182 cm|Ziel:/);
    assert.match(text, /Nicht freigegeben: Gewicht, Körperdaten/);
  });
});

describe('Supplements im Datenpaket', () => {
  it('fasst Tage und letzte Einnahme zusammen, leer ohne Einträge', () => {
    assert.equal(supplementsText([]), '');
    const text = supplementsText([
      { name: 'TEST: Vitamin D3', dose: '1 Kapsel', days: 5, lastTakenAt: new Date(2026, 11, 4, 8, 0).toISOString() },
      { name: 'TEST: Magnesium', dose: null, days: 0, lastTakenAt: null },
    ]);
    assert.equal(text, 'Supplements (letzte 7 Tage): TEST: Vitamin D3 (1 Kapsel) 5/7 Tage, zuletzt 04.12.; TEST: Magnesium 0/7 Tage, noch nie');
  });
});
