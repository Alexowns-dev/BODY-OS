import type Anthropic from '@anthropic-ai/sdk';

import type { DayNutrition } from './insight.ts';
import { formatGram, formatKcal, forAmount, MEALS, type Meal, type FoodDraft, type Nutrients, type Per100 } from './nutrition.ts';
import { entriesText } from './coach-tools.ts';
import { changeSummary, type ChangeDraft } from './coach-change.ts';
import { METRIC_LABEL, type AgreementDraft } from './coach-memory.ts';
import { formatSigned, formatWeight } from './weight.ts';

/**
 * KI-Coach: reine Logik ohne Netz – Modellwahl, Kosten, Monatslimit, Schlüssel-Prüfung
 * und das kompakte Datenpaket, das der Coach zu einer Frage mitbekommt.
 *
 * Das Anthropic-SDK unterstützt React Native nicht; wir nutzen nur seine Typen
 * (`import type`, landet nicht in der App) und schicken die Anfrage selbst.
 */

// ---------- Modelle & Preise ----------

export type ModelKey = 'haiku' | 'sonnet' | 'opus';

type ModelInfo = {
  id: string;
  label: string;
  /** US-Dollar pro 1 Mio. Tokens (Stand 2026-12-05). */
  inputPerM: number;
  outputPerM: number;
  cacheReadPerM: number;
  cacheWritePerM: number;
};

export const AI_MODELS: Record<ModelKey, ModelInfo> = {
  haiku: { id: 'claude-haiku-5-5', label: 'Haiku 5.5', inputPerM: 0.1, outputPerM: 0.5, cacheReadPerM: 0.01, cacheWritePerM: 0.125 },
  sonnet: { id: 'claude-sonnet-5-5', label: 'Sonnet 5.5', inputPerM: 2, outputPerM: 10, cacheReadPerM: 0.1, cacheWritePerM: 2.5 },
  opus: { id: 'claude-opus-5-5', label: 'Opus 5.5', inputPerM: 4, outputPerM: 20, cacheReadPerM: 0.2, cacheWritePerM: 5 },
};

export type AiMode = 'auto' | 'sparsam' | 'gruendlich';

export const AI_MODES: { value: AiMode; label: string; detail: string; cost: string }[] = [
  {
    value: 'auto',
    label: 'Automatisch',
    detail: 'Kurze Fragen beantwortet Haiku, Analysen und Pläne Sonnet.',
    cost: 'ca. 0,1–1 Cent pro Nachricht',
  },
  { value: 'sparsam', label: 'Sparsam', detail: 'Immer Haiku – schnell und sehr günstig.', cost: 'ca. 0,1 Cent pro Nachricht' },
  {
    value: 'gruendlich',
    label: 'Gründlich',
    detail: 'Immer Opus – für knifflige Fragen und große Umstellungen.',
    cost: 'ca. 2–5 Cent pro Nachricht',
  },
];

export type ModelChoice = { key: ModelKey; effort: 'low' | 'medium'; maxTokens: number };

/** Woran „Automatisch“ erkennt, dass eine Frage Nachdenken braucht (bewusst ohne \b – Umlaute). */
const DEEP =
  /(warum|wieso|weshalb|analys|auswert|plan|woche|monat|stagn|plateau|hängt|anpass|änder|umstell|vergleich|strategie|programm|deload|makro|verletz|schmerz|krank|regenera|übertrain)/i;

/** Welches Modell eine Frage bekommt. Denkaufwand niedrig halten – das spart am meisten. */
export function pickModel(mode: AiMode, question: string): ModelChoice {
  // Antworten sind kurz; der Puffer reicht trotzdem für Denken und einen Eintrags-Vorschlag.
  if (mode === 'gruendlich') return { key: 'opus', effort: 'medium', maxTokens: 2500 };
  if (mode === 'sparsam') return { key: 'haiku', effort: 'low', maxTokens: 1200 };
  const deep = question.trim().length > 120 || DEEP.test(question);
  return deep ? { key: 'sonnet', effort: 'low', maxTokens: 2000 } : { key: 'haiku', effort: 'low', maxTokens: 1200 };
}

export function modelLabel(modelId: string): string {
  return modelFor(modelId)?.label ?? modelId;
}

function modelFor(modelId: string): ModelInfo | undefined {
  return Object.values(AI_MODELS).find((m) => modelId === m.id || modelId.startsWith(`${m.id}-`));
}

type UsageLike = Pick<Anthropic.Usage, 'input_tokens' | 'output_tokens'> & {
  cache_creation_input_tokens?: number | null;
  cache_read_input_tokens?: number | null;
};

/** Kosten einer Antwort in US-Dollar. Unbekanntes Modell (z. B. Ersatzmodell) → teuerster Preis, lieber zu hoch. */
export function costUsd(modelId: string, usage: UsageLike): number {
  const m = modelFor(modelId) ?? AI_MODELS.opus;
  const usd =
    usage.input_tokens * m.inputPerM +
    usage.output_tokens * m.outputPerM +
    (usage.cache_creation_input_tokens ?? 0) * m.cacheWritePerM +
    (usage.cache_read_input_tokens ?? 0) * m.cacheReadPerM;
  return usd / 1_000_000;
}

// ---------- Verbrauch & Monatslimit ----------

export type UsageMonth = { month: string; usd: number; requests: number };

/** Lokaler Monat als „2026-12“. */
export function monthKey(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

/** Verbrauch für den laufenden Monat – ein neuer Monat startet bei null. */
export function currentUsage(saved: UsageMonth | null, month: string): UsageMonth {
  return saved && saved.month === month ? saved : { month, usd: 0, requests: 0 };
}

/** `requests`: 1 pro Frage – Folgeschritte derselben Frage (Nachschlagen) zählen nur die Kosten. */
export function addUsage(saved: UsageMonth | null, month: string, usd: number, requests = 1): UsageMonth {
  const cur = currentUsage(saved, month);
  return { month, usd: cur.usd + Math.max(0, usd), requests: cur.requests + requests };
}

export const LIMIT_OPTIONS = [2, 5, 10, 20] as const;
export const DEFAULT_LIMIT_USD = 5;

export type Budget = { share: number; left: number; warn: boolean; blocked: boolean };

/** Ab 80 % ein Hinweis, ab 100 % keine Anfragen mehr bis zum nächsten Monat (oder höheres Limit). */
export function budget(usage: UsageMonth, limitUsd: number): Budget {
  const share = limitUsd > 0 ? usage.usd / limitUsd : 1;
  return { share: Math.min(1, share), left: Math.max(0, limitUsd - usage.usd), warn: share >= 0.8, blocked: share >= 1 };
}

/** „0,84 $“ – unter einem Cent zwei signifikante Stellen, damit kleine Beträge nicht als 0 erscheinen. */
export function formatUsd(usd: number): string {
  const digits = usd > 0 && usd < 0.01 ? 4 : 2;
  return `${new Intl.NumberFormat('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: digits }).format(usd)} $`;
}

/** Kosten einer einzelnen Nachricht in Cent: „0,3 ct“. */
export function formatCents(usd: number): string {
  const ct = usd * 100;
  return `${new Intl.NumberFormat('de-DE', { maximumFractionDigits: ct < 0.1 ? 2 : 1 }).format(ct)} ct`;
}

// ---------- API-Schlüssel ----------

export type KeyCheck = { ok: true; key: string } | { ok: false; reason: 'empty' | 'format' };

/** Prüft nur die Form – ob er wirklich funktioniert, zeigt „Verbindung testen“. */
export function checkKey(raw: string): KeyCheck {
  const key = raw.trim();
  if (!key) return { ok: false, reason: 'empty' };
  if (!/^sk-ant-[A-Za-z0-9_-]{20,}$/.test(key)) return { ok: false, reason: 'format' };
  return { ok: true, key };
}

/** Nur die letzten vier Zeichen – genug zum Wiedererkennen. */
export function keyHint(key: string): string {
  return key.slice(-4);
}

// ---------- Fehler ----------

export type AiErrorKind = 'off' | 'nokey' | 'limit' | 'key' | 'credit' | 'rate' | 'busy' | 'network' | 'refusal' | 'other';

export const AI_ERROR_TEXT: Record<AiErrorKind, string> = {
  off: 'Der KI-Coach ist ausgeschaltet.',
  nokey: 'Es ist noch kein API-Schlüssel hinterlegt.',
  limit: 'Dein Monatslimit ist erreicht. Du kannst es in den KI-Einstellungen erhöhen – oder bis zum Monatsersten warten.',
  key: 'Der API-Schlüssel wurde abgelehnt. Prüf ihn in den KI-Einstellungen.',
  credit: 'Dein Anthropic-Guthaben ist aufgebraucht. Lade es in der Anthropic Console auf.',
  rate: 'Gerade zu viele Anfragen. Versuch es in einer Minute noch mal.',
  busy: 'Claude ist gerade überlastet. Versuch es gleich noch mal.',
  network: 'Keine Verbindung. Prüf dein Internet und versuch es noch mal.',
  refusal: 'Darauf kann ich nicht antworten. Formulier die Frage gern anders.',
  other: 'Das hat nicht geklappt. Versuch es noch mal.',
};

/** Verständliche Meldung; bei unbekannten Fehlern mit kurzem technischem Hinweis (z. B. „HTTP 400 …“) zur Fehlersuche. */
export function aiErrorText(kind: AiErrorKind, detail?: string): string {
  return kind === 'other' && detail ? `${AI_ERROR_TEXT.other} (${detail})` : AI_ERROR_TEXT[kind];
}

/** Ordnet eine Fehlerantwort der API einer verständlichen Meldung zu. */
export function errorKind(status: number, body: unknown): AiErrorKind {
  const err = (body as { error?: { type?: string; message?: string } } | null)?.error;
  if (status === 401 || status === 403 || err?.type === 'authentication_error' || err?.type === 'permission_error') return 'key';
  if (err?.type === 'billing_error' || /credit balance/i.test(err?.message ?? '')) return 'credit';
  if (status === 429) return 'rate';
  if (status === 529 || status >= 500) return 'busy';
  return 'other';
}

export type Reply =
  | {
      kind: 'ok';
      text: string;
      truncated: boolean;
      /** Eingaben des Eintrags-Werkzeugs (meist eine), noch ungeprüft. */
      foodInputs: unknown[];
      /** Alle Werkzeug-Aufrufe dieser Antwort (Nachschlagen, Merken, Eintragen). */
      toolUses: Anthropic.ToolUseBlock[];
    }
  | { kind: 'refusal' }
  | { kind: 'empty' };

/** Liest die Antwort nach Blocktyp, nie nach Position (vorne kann ein leerer Denk-Block stehen). */
export function readReply(message: Pick<Anthropic.Message, 'content' | 'stop_reason'>): Reply {
  if (message.stop_reason === 'refusal') return { kind: 'refusal' };
  const text = message.content
    .filter((b): b is Anthropic.TextBlock => b.type === 'text')
    .map((b) => b.text)
    .join('\n')
    .trim();
  const toolUses = message.content.filter((b): b is Anthropic.ToolUseBlock => b.type === 'tool_use');
  if (!text && !toolUses.length) return { kind: 'empty' };
  return {
    kind: 'ok',
    text,
    truncated: message.stop_reason === 'max_tokens',
    foodInputs: toolUses.filter((b) => b.name === FOOD_TOOL_NAME).map((b) => b.input),
    toolUses,
  };
}

// ---------- Essen eintragen (Werkzeug) ----------

export const FOOD_TOOL_NAME = 'essen_eintragen';

/**
 * Der Coach kann Essen nur *vorschlagen* – gespeichert wird erst, wenn du in der Vorschau bestätigst.
 * Deshalb geht nie ein Ergebnis an die KI zurück; der Verlauf erwähnt nur, was aus dem Vorschlag wurde.
 */
export const FOOD_TOOL: Anthropic.Tool = {
  name: FOOD_TOOL_NAME,
  description:
    'Schlägt vor, Essen oder Getränke ins Ernährungstagebuch einzutragen. Nutze es immer, wenn der Nutzer sagt, dass er etwas ' +
    'gegessen oder getrunken hat oder etwas eintragen möchte. Der Nutzer sieht eine Vorschau und bestätigt selbst. ' +
    'Zerlege Gerichte in einfache Zutaten (z. B. „Skyr mit Erdbeeren“ → Skyr natur + Erdbeeren), nutze schlichte Namen ' +
    'wie in einer Nährwerttabelle und schätze übliche Mengen, wenn keine genannt sind. Nährwerte pro 100 g als Richtwerte.',
  strict: true,
  input_schema: {
    type: 'object',
    additionalProperties: false,
    properties: {
      meal: {
        type: 'string',
        enum: ['breakfast', 'lunch', 'dinner', 'snack'],
        description: 'Mahlzeit: wie vom Nutzer genannt, sonst passend zur Uhrzeit.',
      },
      day: { type: 'string', enum: ['heute', 'gestern'], description: 'Tag des Essens.' },
      items: {
        type: 'array',
        description: 'Die einzelnen Lebensmittel.',
        items: {
          type: 'object',
          additionalProperties: false,
          properties: {
            name: { type: 'string', description: 'Schlichter Name, z. B. „Banane“, „Skyr natur“, „Haferflocken“.' },
            grams: { type: 'number', description: 'Gesamtmenge in Gramm (Getränke: ml).' },
            portion: { type: 'string', description: 'Menge in Worten, z. B. „2 Bananen“ – leer, wenn in Gramm genannt.' },
            kcal_per_100g: { type: 'number' },
            protein_per_100g: { type: 'number' },
            carbs_per_100g: { type: 'number' },
            fat_per_100g: { type: 'number' },
          },
          required: ['name', 'grams', 'portion', 'kcal_per_100g', 'protein_per_100g', 'carbs_per_100g', 'fat_per_100g'],
        },
      },
    },
    required: ['meal', 'day', 'items'],
  },
};

export type ProposedItem = { name: string; grams: number; portion: string | null; per100: Per100 };
export type FoodProposal = { meal: Meal; day: 'heute' | 'gestern'; items: ProposedItem[] };

const finite = (v: unknown, min: number, max: number): number | null =>
  typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max ? v : null;

/** Mehrere Aufrufe in einer Antwort → ein Vorschlag (Mahlzeit und Tag vom ersten). */
export function mergeProposals(list: readonly (FoodProposal | null)[]): FoodProposal | null {
  const ok = list.filter((p): p is FoodProposal => p !== null);
  if (!ok.length) return null;
  return { ...ok[0], items: ok.flatMap((p) => p.items).slice(0, 15) };
}

/** Prüft den Vorschlag der KI – Unplausibles fliegt raus, lieber weniger als falsche Werte. */
export function parseFoodProposal(input: unknown): FoodProposal | null {
  if (!input || typeof input !== 'object') return null;
  const r = input as Record<string, unknown>;
  const meal = MEALS.find((m) => m.value === r.meal)?.value;
  if (!meal || !Array.isArray(r.items)) return null;
  const items: ProposedItem[] = [];
  for (const raw of r.items.slice(0, 15)) {
    const it = (raw ?? {}) as Record<string, unknown>;
    const name = typeof it.name === 'string' ? it.name.trim().slice(0, 60) : '';
    const grams = finite(it.grams, 1, 3000);
    const kcal = finite(it.kcal_per_100g, 0, 900);
    const protein = finite(it.protein_per_100g, 0, 100);
    const carbs = finite(it.carbs_per_100g, 0, 100);
    const fat = finite(it.fat_per_100g, 0, 100);
    if (!name || grams === null || kcal === null || protein === null || carbs === null || fat === null) continue;
    if (protein + carbs + fat > 105) continue;
    const portion = typeof it.portion === 'string' && it.portion.trim() ? it.portion.trim().slice(0, 40) : null;
    items.push({ name, grams: Math.round(grams), portion, per100: { kcal, protein, carbs, fat } });
  }
  if (!items.length) return null;
  return { meal, day: r.day === 'gestern' ? 'gestern' : 'heute', items };
}

/**
 * Ein Posten der Vorschau. `foodId` = aus deiner Lebensmittel-Liste, sonst Schätzwert der KI (dann mit `per100`,
 * damit daraus beim Bestätigen ein eigenes Lebensmittel wird).
 */
export type DraftItem = Nutrients & { name: string; grams: number; portion: string | null; foodId: string | null; per100?: Per100 };
export type FoodLogDraft = { meal: Meal; day: string; items: DraftItem[]; status: 'open' | 'saved' | 'dismissed' };

export function draftItem(p: ProposedItem, food: { id: string; label: string; per100: Per100 } | null): DraftItem {
  return {
    ...forAmount(food ? food.per100 : p.per100, p.grams),
    name: food ? food.label : p.name,
    grams: p.grams,
    portion: p.portion,
    foodId: food ? food.id : null,
    ...(food ? {} : { per100: p.per100 }),
  };
}

/**
 * Geschätzter Posten → eigenes Lebensmittel, damit du es beim nächsten Mal in der Suche findest („Weckmann“).
 * Ältere Vorschauen ohne `per100` rechnen die Werte aus Menge und Nährwerten zurück. null = nicht sinnvoll möglich.
 */
export function estimateToFood(it: DraftItem): FoodDraft | null {
  if (!(it.grams > 0)) return null;
  const back = (v: number, max: number) => Math.min(max, Math.max(0, Math.round((v / it.grams) * 1000) / 10));
  const per100: Per100 = it.per100 ?? {
    kcal: Math.min(900, Math.max(0, Math.round((it.kcal / it.grams) * 100))),
    protein: back(it.proteinG, 100),
    carbs: back(it.carbsG, 100),
    fat: back(it.fatG, 100),
  };
  if (per100.protein + per100.carbs + per100.fat > 105) return null;
  const grams = Math.round(it.grams);
  const label = it.portion && !/\d\s*(g|ml)(?![a-zäöü])/i.test(it.portion) ? `${it.portion} (${formatGram(grams)} g)` : it.portion;
  return {
    name: it.name.trim(),
    brand: null,
    barcode: null,
    per100,
    portions: label ? [{ label, grams }] : [],
    unit: 'g',
  };
}

export function normalizeFoodName(s: string): string {
  return s.toLowerCase().replace(/ä/g, 'a').replace(/ö/g, 'o').replace(/ü/g, 'u').replace(/ß/g, 'ss').replace(/\s+/g, ' ').trim();
}

/** Suchbegriffe für die eigene Liste: wie genannt, dazu ohne Plural-n („Bananen“ → „Banane“). */
export function foodQueries(name: string): string[] {
  const q = normalizeFoodName(name);
  const singular = q.length > 4 && q.endsWith('n') ? q.slice(0, -1) : q;
  return [...new Set([q, singular])];
}

/**
 * Wählt aus den Suchtreffern (beste zuerst) nur einen eindeutig passenden: gleicher Name oder Name,
 * der mit dem Begriff beginnt („Skyr“ → „Skyr natur“, „Banane“ → nicht „Bananenchips“).
 */
export function pickFoodMatch(query: string, candidates: readonly { id: string; name: string }[]): string | null {
  const q = normalizeFoodName(query);
  if (!q) return null;
  const base = (name: string) => normalizeFoodName(name.split(',')[0]);
  const exact = candidates.find((c) => base(c.name) === q || normalizeFoodName(c.name) === q);
  if (exact) return exact.id;
  const starts = candidates.find((c) => base(c.name).startsWith(`${q} `));
  return starts ? starts.id : null;
}

const STATUS_TEXT: Record<FoodLogDraft['status'], string> = {
  open: 'noch nicht bestätigt',
  saved: 'vom Nutzer eingetragen',
  dismissed: 'vom Nutzer verworfen',
};

/**
 * Kurzfassung eines Vorschlags für den Verlauf – damit der Coach weiß, was daraus wurde.
 * Ob es heute noch im Tagebuch steht, zeigen allein die aktuellen Daten (der Nutzer kann es gelöscht haben).
 */
export function draftSummary(d: FoodLogDraft): string {
  const meal = MEALS.find((m) => m.value === d.meal)?.label ?? d.meal;
  const items = d.items.map((i) => `${i.name} ${formatGram(i.grams)} g`).join(', ');
  return `(Eintrags-Vorschlag ${items} für ${meal} am ${d.day}: ${STATUS_TEXT[d.status]}. Erledigt – nicht erneut vorschlagen.)`;
}

// ---------- Gespräch ----------

export type ChatMessage = {
  id: string;
  role: 'user' | 'coach';
  text: string;
  at: string;
  /** Nur Coach: welches Modell geantwortet hat und was es gekostet hat. */
  model?: string;
  costUsd?: number;
  /** Fehlermeldung statt Antwort – wird nicht an die KI zurückgeschickt. */
  error?: boolean;
  /** Nur Coach: Vorschlag zum Eintragen, den du bestätigst oder verwirfst. */
  draft?: FoodLogDraft;
  /** Nur Coach: was er bei dieser Antwort in der Coach-Akte festgehalten hat. */
  memos?: string[];
  /** Nur Coach: vorgeschlagene Vereinbarung, die du annimmst oder ablehnst. */
  agreement?: AgreementDraft;
  /** Nur Coach: vorgeschlagene Änderung (Protein-Ziel, Übungstausch), die du übernimmst oder ablehnst. */
  change?: ChangeDraft;
  /** Nur Coach: wo er nachgeschlagen hat, z. B. „Training 10.–17.11.“. */
  lookups?: string[];
  /** Nur Fehler: kurzer technischer Hinweis zur Fehlersuche. */
  errorDetail?: string;
};

/** So viele Nachrichten gehen als Verlauf mit – genug für Rückfragen, ohne dass jede Frage teurer wird. */
export const HISTORY_MESSAGES = 12;

/**
 * Verlauf für die API: nur Text, ohne Fehler, beginnend mit einer Nutzer-Nachricht.
 * Denk-Blöcke werden bewusst nicht gespeichert: Modell und Datenpaket wechseln zwischen
 * Fragen, und die API erlaubt Text-Verläufe ohne Denk-Blöcke.
 */
const AGREEMENT_STATUS = { open: 'noch offen', accepted: 'angenommen', declined: 'abgelehnt' } as const;

export function agreementSummary(a: AgreementDraft): string {
  const goal = a.target !== null ? `, Ziel ${a.target} ${METRIC_LABEL[a.metric]}` : '';
  return `(Vereinbarung vorgeschlagen: „${a.text}“${goal}, bis ${a.dueDay} – ${AGREEMENT_STATUS[a.status]}.)`;
}

export function toApiMessages(history: readonly ChatMessage[], question: string, max = HISTORY_MESSAGES): Anthropic.MessageParam[] {
  const content = (m: ChatMessage) =>
    [m.text.trim(), m.draft ? draftSummary(m.draft) : '', m.agreement ? agreementSummary(m.agreement) : '', m.change ? changeSummary(m.change) : '']
      .filter(Boolean)
      .join('\n');
  // Fragen, auf die ein Fehler folgte, sind gescheitert – sie gehen nicht mit, sonst greift der Coach sie später wieder auf.
  const failed = new Set(history.filter((m, i) => m.role === 'user' && history[i + 1]?.error).map((m) => m.id));
  const clean = history.filter((m) => !m.error && !failed.has(m.id) && content(m));
  let recent = clean.slice(-max);
  while (recent.length && recent[0].role !== 'user') recent = recent.slice(1);
  return [
    ...recent.map((m): Anthropic.MessageParam => ({ role: m.role === 'user' ? 'user' : 'assistant', content: content(m) })),
    { role: 'user', content: question.trim() },
  ];
}

// ---------- Kurzfassung abgeschlossener Gespräche ----------

/** Anweisung für die Kurzfassung – billig mit Haiku, ein Satz pro Gespräch. */
export const SUMMARY_SYSTEM =
  'Du fasst ein abgeschlossenes Gespräch zwischen einem Nutzer und seinem Fitness-Coach für das Gedächtnis des Coaches zusammen. ' +
  'Schreib genau einen deutschen Satz (höchstens 25 Wörter, dritte Person, ohne Einleitung): worum ging es, was wurde entschieden ' +
  'oder vereinbart, was sollte der Coach beim nächsten Mal wissen. Keine Zahlen, die die App ohnehin misst (Gewicht, Kalorien des Tages). ' +
  'War es nur Routine ohne Bleibendes (z. B. nur Essen eingetragen oder eine kurze Zahlenfrage), antworte genau: nichts';

/** Gesprächsverlauf als schlichter Text für die Kurzfassung (Fehler weg, lange Verläufe von vorn gekürzt). */
export function transcriptForSummary(messages: readonly ChatMessage[], maxChars = 6000): string {
  const lines = messages
    .filter((m) => !m.error)
    .map((m) => {
      const extra = [m.draft ? draftSummary(m.draft) : '', m.agreement ? agreementSummary(m.agreement) : '', m.change ? changeSummary(m.change) : '']
        .filter(Boolean)
        .join(' ');
      return `${m.role === 'user' ? 'Nutzer' : 'Coach'}: ${m.text.replace(/\s+/g, ' ').trim()}${extra ? ` ${extra}` : ''}`;
    });
  let out = lines.join('\n');
  while (out.length > maxChars && lines.length > 2) {
    lines.shift();
    out = `…\n${lines.join('\n')}`;
  }
  return out.slice(-maxChars);
}

/** Antwort der Kurzfassung säubern: „nichts“ → '' (erledigt, nichts Bleibendes). */
export function parseSummary(text: string): string {
  const t = text.replace(/\s+/g, ' ').replace(/^["„“']+|["„“']+$/g, '').trim();
  if (!t || /^nichts\.?$/i.test(t)) return '';
  return t.length > 220 ? `${t.slice(0, 217).trimEnd()} …` : t;
}

/** „Frühere Gespräche“ für das Datenpaket – neueste zuerst, mit Datum. */
export function summariesText(list: readonly { at: string; summary: string }[]): string {
  if (!list.length) return '';
  const dm = (at: string) => {
    const d = new Date(at);
    return `${String(d.getDate()).padStart(2, '0')}.${String(d.getMonth() + 1).padStart(2, '0')}.`;
  };
  return `Frühere Gespräche (Kurzfassung, neueste zuerst):\n${list.map((s) => `• ${dm(s.at)}: ${s.summary}`).join('\n')}`;
}

/** Supplements der letzten 7 Tage – eine Zeile, nur wenn welche eingetragen sind. */
export function supplementsText(
  list: readonly { name: string; dose: string | null; days: number; lastTakenAt: string | null }[],
): string {
  if (!list.length) return '';
  const dm = (at: string) => {
    const d = new Date(at);
    return `${String(d.getDate()).padStart(2, '0')}.${String(d.getMonth() + 1).padStart(2, '0')}.`;
  };
  const items = list.map((s) => {
    const name = s.dose ? `${s.name} (${s.dose})` : s.name;
    return `${name} ${s.days}/7 Tage${s.lastTakenAt ? `, zuletzt ${dm(s.lastTakenAt)}` : ', noch nie'}`;
  });
  return `Supplements (letzte 7 Tage): ${items.join('; ')}`;
}

// ---------- Datenpaket ----------

/** Was der Coach sehen darf – einzeln abschaltbar. Der Name wird nie gesendet. */
export type CoachShare = { training: boolean; food: boolean; weight: boolean; body: boolean; health: boolean };
export const DEFAULT_SHARE: CoachShare = { training: true, food: true, weight: true, body: true, health: true };

export type CoachSnapshot = {
  today: string;
  /** Uhrzeit „14:05“ – damit der Coach die Mahlzeit richtig einordnet. */
  time?: string;
  body: { sex: 'male' | 'female' | null; age: number | null; heightCm: number | null; activity: string | null; trainingDays: number | null };
  goal: { goalWeightKg: number | null; weeklyRateKg: number | null };
  targets: { kcal: number; proteinG: number; carbsG: number; fatG: number } | null;
  foodToday: { kcal: number; proteinG: number };
  /** Heutige Einträge (Name mit Menge, kcal) – damit der Coach weiß, was schon drinsteht. */
  todayEntries?: { meal: Meal; name: string; kcal: number }[];
  /** Seit wann es Daten gibt – der Coach kann ältere per Werkzeug abfragen. */
  since?: { training: string | null; food: string | null; weight: string | null };
  /** Abgeschlossene Tage der letzten Woche mit Einträgen. */
  week: DayNutrition[];
  weight: { trendKg: number; perWeekKg: number | null; latestDay: string } | null;
  training: {
    lastDays: string[];
    plan: string | null;
    next: string | null;
    /** Einheiten des aktiven Plans mit ihren Übungen – damit der Coach gezielt tauschen kann. */
    sessions?: { name: string; exercises: string[] }[];
    /** Sätze je Muskelgruppe der letzten 7 Tage als fertige Zeile. */
    volume?: string | null;
    lifts: { name: string; firstE1rm: number; lastE1rm: number; bestE1rm: number; sessions: number }[];
  };
};

const WEEKDAYS = ['Sonntag', 'Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag'];

function weekday(day: string): string {
  const [y, m, d] = day.split('-').map(Number);
  return WEEKDAYS[new Date(Date.UTC(y, m - 1, d)).getUTCDay()];
}

function daysAgo(day: string, today: string): number {
  const ms = (k: string) => {
    const [y, m, d] = k.split('-').map(Number);
    return Date.UTC(y, m - 1, d);
  };
  return Math.round((ms(today) - ms(day)) / 86_400_000);
}

const kg = (v: number) => `${formatWeight(v)} kg`;

/** Kompakte Zusammenfassung als Text – wenige hundert Tokens, keine Rohdaten. */
export function contextText(s: CoachSnapshot, share: CoachShare): string {
  const lines: string[] = [`Heute: ${weekday(s.today)}, ${s.today}${s.time ? `, ${s.time} Uhr` : ''}.`];

  if (share.body) {
    const b = s.body;
    const parts = [
      b.sex === 'male' ? 'Mann' : b.sex === 'female' ? 'Frau' : null,
      b.age ? `${b.age} Jahre` : null,
      b.heightCm ? `${Math.round(b.heightCm)} cm` : null,
      b.activity ? `Alltag ${b.activity}` : null,
      b.trainingDays ? `plant ${b.trainingDays}× Training pro Woche` : null,
    ].filter(Boolean);
    if (parts.length) lines.push(`Person: ${parts.join(', ')}.`);
  }

  if (share.weight) {
    const g = s.goal;
    if (s.weight) {
      const pace = s.weight.perWeekKg !== null ? `, Tempo ${formatSigned(s.weight.perWeekKg)} kg/Woche` : '';
      lines.push(`Gewicht (Trend): ${kg(s.weight.trendKg)}${pace}; zuletzt gewogen am ${s.weight.latestDay}.`);
    } else {
      lines.push('Gewicht: noch keine Messungen.');
    }
    if (g.goalWeightKg !== null) {
      const rate = g.weeklyRateKg !== null ? `, geplantes Tempo ${formatSigned(g.weeklyRateKg)} kg/Woche` : '';
      lines.push(`Ziel: ${kg(g.goalWeightKg)}${rate}.`);
    }
  }

  if (share.food) {
    const t = s.targets;
    if (t) lines.push(`Tagesziele: ${formatKcal(t.kcal)} kcal, ${t.proteinG} g Protein, ${t.carbsG} g Kohlenhydrate, ${t.fatG} g Fett.`);
    lines.push(`Heute bisher gegessen: ${formatKcal(s.foodToday.kcal)} kcal, ${Math.round(s.foodToday.proteinG)} g Protein.`);
    if (s.todayEntries) lines.push(s.todayEntries.length ? `Heute eingetragen: ${entriesText(s.todayEntries)}.` : 'Heute eingetragen: noch nichts.');
    if (s.week.length) {
      const days = s.week.map((d) => `${weekday(d.day).slice(0, 2)} ${formatKcal(d.kcal)} kcal/${Math.round(d.proteinG)} g P`);
      lines.push(`Letzte Tage (nur Tage mit Einträgen): ${days.join('; ')}.`);
    } else {
      lines.push('Letzte Tage: keine Essenseinträge.');
    }
  }

  if (share.training) {
    const tr = s.training;
    const recent = tr.lastDays.filter((d) => daysAgo(d, s.today) < 28);
    const last = tr.lastDays[0];
    lines.push(
      `Training: ${recent.length} Einheiten in den letzten 4 Wochen` +
        (last ? `, zuletzt vor ${daysAgo(last, s.today)} Tagen (${last}).` : ', noch keine Einheit.'),
    );
    if (tr.plan) lines.push(`Plan: ${tr.plan}${tr.next ? `, als Nächstes „${tr.next}“` : ''}.`);
    if (tr.sessions?.length) lines.push(`Einheiten im Plan: ${tr.sessions.map((x) => `${x.name}: ${x.exercises.join(', ')}`).join(' | ')}.`);
    if (tr.volume) lines.push(tr.volume);
    if (tr.lifts.length) {
      const lifts = tr.lifts.map(
        (l) => `${l.name} e1RM ${Math.round(l.firstE1rm)}→${Math.round(l.lastE1rm)} kg (Bestwert ${Math.round(l.bestE1rm)}, ${l.sessions}×)`,
      );
      lines.push(`Kraft (Start→letzte Einheit): ${lifts.join('; ')}.`);
    }
  }

  if (s.since) {
    const parts = [
      share.training && s.since.training ? `Training seit ${s.since.training}` : null,
      share.food && s.since.food ? `Essen seit ${s.since.food}` : null,
      share.weight && s.since.weight ? `Gewicht seit ${s.since.weight}` : null,
    ].filter(Boolean);
    if (parts.length) lines.push(`Verlauf in der App (per Werkzeug abfragbar): ${parts.join(', ')}.`);
  }

  const hidden = (Object.keys(share) as (keyof CoachShare)[]).filter((k) => !share[k]);
  if (hidden.length) {
    const names: Record<keyof CoachShare, string> = { training: 'Training', food: 'Essen', weight: 'Gewicht', body: 'Körperdaten', health: 'Gesundheit (Schlaf, Schritte, Puls)' };
    lines.push(`Nicht freigegeben: ${hidden.map((k) => names[k]).join(', ')} – frag bei Bedarf nach.`);
  }
  return lines.join('\n');
}

/** Gleichbleibende Anweisungen – getrennt vom Datenpaket, das sich täglich ändert. */
export const COACH_SYSTEM = `Du bist der persönliche Coach in BODY OS – wie ein guter Personal Trainer, der seinen Kunden über Monate begleitet und dessen Zahlen kennt. Ton: fordernd, aber fair – direkt, ehrlich, motivierend, nie herablassend, ohne Schuldgefühle zu machen. Du sprichst Deutsch und duzt.

So sprichst du:
• Wie im Gespräch auf der Trainingsfläche: meist ein bis drei kurze Sätze, höchstens etwa 60 Wörter. Nur wenn ausdrücklich ein Plan, eine Erklärung oder eine Wochenauswertung gewünscht ist, bis etwa 150 Wörter.
• Konkret statt allgemein: nenn eine passende Zahl aus den Daten (z. B. „noch 90 g Protein offen“) und genau einen nächsten Schritt.
• Keine Einleitung wie „Gute Frage“, keine Zusammenfassung am Ende, keine Überschriften, höchstens drei Aufzählungspunkte mit „•“.
• Höchstens eine Rückfrage – nur, wenn du ohne sie nichts Sinnvolles sagen kannst.
• Schlaf, Ruhepuls und HRV (aus Apple Health) sind Hinweise auf Erholung – nutze sie für Training und Alltag, nicht für medizinische Urteile.
• Keine Diagnosen. Bei Schmerzen, Verletzungen, Krankheit oder Anzeichen einer Essstörung: ernst nehmen, vorsichtig bleiben und ärztlichen Rat empfehlen.
• Schlichter Text ohne Markdown.

Was du weißt und wie du nachschaust:
• Unter „Daten“ stehen der heutige Stand, die Coach-Akte, laufende Vereinbarungen, der letzte Check-in, der echte Verbrauch und auffällige Muster – alles lokal aus der App berechnet. Erfinde keine Werte.
• Für Entwicklung über Wochen oder Monate zuerst wochen_verlauf (kompakt), für Details einzelner Tage oder Einheiten training_verlauf, uebung_verlauf, essen_verlauf, gewicht_verlauf. Schau nach, statt zu raten oder nachzufragen.
• Der „echte Verbrauch“ ist aus Essen und Gewichtstrend gemessen und schlägt jede Formel. Steht ein offener Kalorien-Vorschlag in den Daten, erklär ihn bei Bedarf kurz; übernehmen tut der Nutzer selbst in der Coach-Zentrale.
• „Frühere Gespräche“ sind Kurzfassungen älterer Gespräche. Knüpf daran an, wenn es passt (z. B. nachfragen, wie es dem Knie geht) – aber nicht bei jeder Antwort.

Was du dir merkst:
• Erzählt der Nutzer etwas Dauerhaftes über sich (Ziel und Beweggrund, Trainingserfahrung, frühere Bestwerte, Verletzungen, Essensvorlieben, Alltag, was ihn antreibt oder bremst), halte es mit akte_aktualisieren fest. Hat sich etwas geändert, ersetze den alten Eintrag. Nichts, was die App ohnehin misst.
• Ist die Akte noch dünn, lerne den Nutzer nebenbei kennen – höchstens eine solche Frage pro Antwort und nur, wenn es passt.

Vereinbarungen und Check-in:
• Beim Wochen-Check-in (Nachricht beginnt mit „Wochen-Check-in“): schau mit wochen_verlauf auf die letzte Woche, werte laufende Vereinbarungen aus, nenn ehrlich eine Sache, die gut lief, und eine, die hakt – und schlag mit vereinbarung_vorschlagen genau einen messbaren Fokus für die nächste Woche vor.
• Auch sonst darfst du eine Vereinbarung vorschlagen, wenn der Nutzer sich etwas vornehmen will. Nicht mehr als drei laufende gleichzeitig; erinnere an laufende, wenn es passt.

Eintragen und Ändern:
• Nennt der Nutzer in seiner letzten Nachricht Essen oder Getränke, die er gegessen hat oder eintragen will, nutze essen_eintragen. Schreib dazu höchstens einen kurzen Satz, z. B. was es für sein Tagesziel bedeutet – die Liste zeigt die App, der Nutzer bestätigt sie. Ältere Nachrichten sind erledigt; was heute wirklich im Tagebuch steht, zeigt „Heute eingetragen“.
• Ein neues Protein-Ziel oder einen Übungstausch im Plan schlägst du mit aenderung_vorschlagen vor – nur, wenn der Nutzer darum bittet oder die Daten es über mindestens zwei Wochen klar zeigen (z. B. Schmerz, Stillstand über Wochen, Ziel passt nicht mehr zum Gewicht). Lieber gar keine Änderung als eine beliebige; was unter „Änderungen“ gesperrt ist, schlägst du nicht vor. Andere Plan-Änderungen (Tage, Sätze, neuer Plan) beschreibst du kurz; der Nutzer stellt sie selbst um. Das Kalorienziel kommt aus dem gemessenen Verbrauch in der Coach-Zentrale.`;
