import type Anthropic from '@anthropic-ai/sdk';

import { checkinShort, isoWeekKey, shiftDay, weekdayMon, type CheckinLite } from './coach-insights.ts';

/**
 * Was der Coach langfristig über dich weiß – als reine Logik:
 * Coach-Akte (feste Rubriken, begrenzt, Neues ersetzt Altes), Vereinbarungen mit Messgröße
 * und der wöchentliche Check-in.
 */

// ---------- Coach-Akte ----------

export type AkteSection = 'ziel' | 'training' | 'gesundheit' | 'essen' | 'alltag' | 'motivation' | 'sonstiges';

export const AKTE_SECTIONS: readonly { value: AkteSection; label: string; hint: string }[] = [
  { value: 'ziel', label: 'Ziel & Warum', hint: 'Wohin du willst und warum es dir wichtig ist' },
  { value: 'training', label: 'Training', hint: 'Erfahrung, frühere Bestwerte, Studio, Geräte, Vorlieben' },
  { value: 'gesundheit', label: 'Gesundheit', hint: 'Verletzungen, Beschwerden, Einschränkungen' },
  { value: 'essen', label: 'Essen', hint: 'Was du magst, nicht isst oder verträgst, Gewohnheiten' },
  { value: 'alltag', label: 'Alltag', hint: 'Arbeit, Zeiten, Familie, was dazwischenkommt' },
  { value: 'motivation', label: 'Motivation', hint: 'Was dich antreibt und was dich ausbremst' },
  { value: 'sonstiges', label: 'Sonstiges', hint: 'Alles andere, was wichtig ist' },
];

export type AkteFact = { id: string; section: AkteSection; text: string; byCoach: boolean; at: string };

export const AKTE_PER_SECTION = 8;
export const AKTE_MAX = 40;
const FACT_CHARS = 160;

export const AKTE_TOOL: Anthropic.Tool = {
  name: 'akte_aktualisieren',
  description:
    'Pflegt die Coach-Akte: dauerhafte Fakten über den Nutzer in festen Rubriken. Nutze es, sobald der Nutzer etwas ' +
    'Dauerhaftes erzählt (Ziel und Beweggrund, Trainingserfahrung und frühere Bestwerte, Verletzungen, Essensvorlieben, ' +
    'Alltag und Zeiten, was ihn motiviert). Hat sich etwas geändert, ersetze den alten Eintrag statt einen neuen anzulegen. ' +
    'Keine Tageswerte und nichts, was die App ohnehin misst (Gewicht, Kalorien, Trainings). Keine Namen.',
  strict: true,
  input_schema: {
    type: 'object',
    additionalProperties: false,
    properties: {
      rubrik: { type: 'string', enum: AKTE_SECTIONS.map((s) => s.value) },
      aktion: { type: 'string', enum: ['neu', 'ersetzen', 'entfernen'] },
      eintrag: { type: 'string', description: 'Ein kurzer Satz in der dritten Person, z. B. „Isst keinen Fisch.“ Bei „entfernen“ leer.' },
      alt: { type: 'string', description: 'Bei „ersetzen“/„entfernen“: der bisherige Eintrag wörtlich aus der Akte. Bei „neu“ leer.' },
    },
    required: ['rubrik', 'aktion', 'eintrag', 'alt'],
  },
};

const norm = (s: string) =>
  s
    .toLowerCase()
    .replace(/[.!?„“"]+/g, '')
    .replace(/\s+/g, ' ')
    .trim();

export type AkteOp =
  | { op: 'add'; section: AkteSection; text: string; dropId: string | null }
  | { op: 'update'; id: string; text: string }
  | { op: 'delete'; id: string }
  | { op: 'none'; reason: string };

/**
 * Was eine Änderung der KI konkret bedeutet. Nie doppelt; ist eine Rubrik voll, fliegt der älteste
 * vom Coach angelegte Eintrag raus – deine eigenen Einträge bleiben immer.
 */
export function planAkteChange(facts: readonly AkteFact[], input: unknown): AkteOp {
  const r = (input ?? {}) as Record<string, unknown>;
  const section = AKTE_SECTIONS.find((s) => s.value === r.rubrik)?.value;
  if (!section) return { op: 'none', reason: 'unbekannte Rubrik' };
  const text = typeof r.eintrag === 'string' ? r.eintrag.replace(/\s+/g, ' ').trim().slice(0, FACT_CHARS) : '';
  const old = typeof r.alt === 'string' ? norm(r.alt) : '';
  const find = () =>
    old
      ? (facts.find((f) => norm(f.text) === old) ??
        facts.find((f) => f.section === section && (norm(f.text).includes(old) || old.includes(norm(f.text)))))
      : undefined;

  if (r.aktion === 'entfernen') {
    const hit = find();
    return hit ? { op: 'delete', id: hit.id } : { op: 'none', reason: 'Eintrag nicht gefunden' };
  }
  if (text.length < 3) return { op: 'none', reason: 'Eintrag leer' };
  if (facts.some((f) => norm(f.text) === norm(text))) return { op: 'none', reason: 'steht schon in der Akte' };
  if (r.aktion === 'ersetzen') {
    const hit = find();
    if (hit) return { op: 'update', id: hit.id, text };
  }
  const inSection = facts.filter((f) => f.section === section);
  const full = inSection.length >= AKTE_PER_SECTION || facts.length >= AKTE_MAX;
  if (!full) return { op: 'add', section, text, dropId: null };
  const pool = inSection.length >= AKTE_PER_SECTION ? inSection : facts;
  const oldest = [...pool].filter((f) => f.byCoach).sort((a, b) => a.at.localeCompare(b.at))[0];
  return oldest ? { op: 'add', section, text, dropId: oldest.id } : { op: 'none', reason: 'Rubrik voll mit eigenen Einträgen' };
}

/** Die Akte als kompakter Text – geht bei jeder Frage mit (begrenzt auf AKTE_MAX kurze Einträge). */
export function akteText(facts: readonly AkteFact[]): string {
  if (!facts.length) return 'Coach-Akte: noch leer – lerne den Nutzer kennen und halte Dauerhaftes mit akte_aktualisieren fest.';
  const lines = AKTE_SECTIONS.map((s) => {
    const list = facts.filter((f) => f.section === s.value);
    return list.length ? `${s.label}: ${list.map((f) => f.text).join(' | ')}` : null;
  }).filter(Boolean);
  return `Coach-Akte (dauerhaftes Wissen über den Nutzer):\n${lines.join('\n')}`;
}

// ---------- Vereinbarungen ----------

export type AgreementMetric = 'protein_tage' | 'kalorien_tage' | 'trainings' | 'eintrag_tage' | 'keine';

export const METRIC_LABEL: Record<AgreementMetric, string> = {
  protein_tage: 'Tage mit Protein-Ziel',
  kalorien_tage: 'Tage im Kalorienziel (±10 %)',
  trainings: 'Trainings',
  eintrag_tage: 'Tage mit Essen erfasst',
  keine: '',
};

export const AGREEMENT_TOOL: Anthropic.Tool = {
  name: 'vereinbarung_vorschlagen',
  description:
    'Schlägt eine konkrete Vereinbarung für die nächsten Tage vor – einen Fokus, kein Bündel. Nutze es beim Wochen-Check-in ' +
    'oder wenn der Nutzer sich etwas vornehmen will. Wenn möglich messbar machen (die App zählt dann automatisch mit). ' +
    'Der Nutzer nimmt sie an oder lehnt ab. Höchstens drei aktive Vereinbarungen gleichzeitig.',
  strict: true,
  input_schema: {
    type: 'object',
    additionalProperties: false,
    properties: {
      text: { type: 'string', description: 'Kurz und konkret, z. B. „An 5 Tagen das Protein-Ziel schaffen“.' },
      messgroesse: { type: 'string', enum: ['protein_tage', 'kalorien_tage', 'trainings', 'eintrag_tage', 'keine'] },
      ziel: { type: 'number', description: 'Zielanzahl (z. B. 5 Tage oder 3 Trainings); 0 bei „keine“.' },
      bis: { type: 'string', format: 'date', description: 'Letzter Tag (JJJJ-MM-TT), meist der kommende Sonntag.' },
    },
    required: ['text', 'messgroesse', 'ziel', 'bis'],
  },
};

export type AgreementDraft = {
  text: string;
  metric: AgreementMetric;
  target: number | null;
  startDay: string;
  dueDay: string;
  status: 'open' | 'accepted' | 'declined';
};

/** Nächster Sonntag (heute, wenn Sonntag). */
export function comingSunday(today: string): string {
  return shiftDay(today, 6 - weekdayMon(today));
}

export function parseAgreement(input: unknown, today: string): AgreementDraft | null {
  const r = (input ?? {}) as Record<string, unknown>;
  const text = typeof r.text === 'string' ? r.text.replace(/\s+/g, ' ').trim().slice(0, 120) : '';
  if (text.length < 3) return null;
  const metric = (['protein_tage', 'kalorien_tage', 'trainings', 'eintrag_tage', 'keine'] as const).find((m) => m === r.messgroesse) ?? 'keine';
  let due = typeof r.bis === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(r.bis) ? r.bis : comingSunday(today);
  if (due < today || due > shiftDay(today, 28)) due = comingSunday(today);
  const days = Math.round((Date.parse(`${due}T12:00:00Z`) - Date.parse(`${today}T12:00:00Z`)) / 86_400_000) + 1;
  let target: number | null = null;
  if (metric !== 'keine') {
    const t = typeof r.ziel === 'number' && Number.isFinite(r.ziel) ? Math.round(r.ziel) : 0;
    if (t < 1) return null;
    target = Math.min(t, days);
  }
  return { text, metric, target, startDay: today, dueDay: due, status: 'open' };
}

export type ProgressDay = { day: string; kcal: number; proteinG: number };

/** Stand einer messbaren Vereinbarung – aus den Tagebuch- und Trainingsdaten gezählt. */
export function agreementProgress(
  a: { metric: AgreementMetric; startDay: string; dueDay: string },
  days: readonly ProgressDay[],
  workoutDays: readonly string[],
  targets: { kcal: number; proteinG: number } | null,
): number | null {
  const inRange = (d: string) => d >= a.startDay && d <= a.dueDay;
  const food = days.filter((d) => inRange(d.day) && d.kcal > 0);
  switch (a.metric) {
    case 'eintrag_tage':
      return food.length;
    case 'trainings':
      return new Set(workoutDays.filter(inRange)).size;
    case 'protein_tage':
      return targets ? food.filter((d) => d.proteinG >= targets.proteinG * 0.9).length : null;
    case 'kalorien_tage':
      return targets ? food.filter((d) => Math.abs(d.kcal - targets.kcal) <= targets.kcal * 0.1).length : null;
    default:
      return null;
  }
}

/** Nach Ablauf: messbare automatisch werten, offene („keine“) fragt die App dich. */
export function agreementOutcome(
  a: { metric: AgreementMetric; target: number | null; dueDay: string },
  progress: number | null,
  today: string,
): 'active' | 'done' | 'missed' | 'ask' {
  if (progress !== null && a.target !== null && progress >= a.target) return 'done';
  if (today <= a.dueDay) return 'active';
  if (a.metric === 'keine' || progress === null || a.target === null) return 'ask';
  return 'missed';
}

export type AgreementView = {
  text: string;
  metric: AgreementMetric;
  target: number | null;
  progress: number | null;
  dueDay: string;
  status: 'active' | 'done' | 'missed' | 'cancelled';
};

const STATUS_DE = { active: 'läuft', done: 'geschafft', missed: 'nicht geschafft', cancelled: 'abgebrochen' } as const;

export function agreementsText(list: readonly AgreementView[]): string {
  if (!list.length) return 'Vereinbarungen: keine.';
  const line = (a: AgreementView) =>
    `• ${a.text}${a.target !== null ? ` (${a.progress ?? 0}/${a.target} ${METRIC_LABEL[a.metric]})` : ''} – bis ${a.dueDay}, ${STATUS_DE[a.status]}`;
  return `Vereinbarungen (aktuelle und zuletzt abgeschlossene):\n${list.map(line).join('\n')}`;
}

// ---------- Wochen-Check-in ----------

export type Checkin = CheckinLite & { day: string; note: string | null };

export type CheckinKey = 'sleep' | 'stress' | 'hunger' | 'motivation';

/**
 * Die Fragen, wichtigste zuerst. Jede ist freiwillig. Schlaf fragt der Check-in nur, wenn die App für die
 * Woche keine Schlafdaten hat (Apple Health oder selbst eingetragen) – was gemessen ist, wird nicht erfragt.
 */
export const CHECKIN_QUESTIONS: readonly { key: CheckinKey; label: string; words: readonly [string, string, string, string, string] }[] = [
  { key: 'motivation', label: 'Motivation', words: ['im Keller', 'eher wenig', 'okay', 'gut', 'voll da'] },
  { key: 'stress', label: 'Stress', words: ['entspannt', 'wenig', 'mittel', 'hoch', 'sehr hoch'] },
  { key: 'hunger', label: 'Hunger', words: ['kaum', 'wenig', 'normal', 'oft', 'ständig'] },
  { key: 'sleep', label: 'Schlaf', words: ['schlecht', 'mäßig', 'okay', 'gut', 'super'] },
];

/** Ab so vielen Nächten mit Schlafdaten in der Woche fragt der Check-in nicht nach Schlaf. */
export const CHECKIN_SLEEP_NIGHTS = 3;

/**
 * Welche Woche der Check-in auswertet: sonntags die laufende, montags und dienstags die vergangene.
 * Mittwoch bis Samstag ist kein Check-in fällig.
 */
export function checkinWeek(today: string): { week: string; sunday: string; due: boolean } {
  const wd = weekdayMon(today);
  const sunday = wd === 6 ? today : shiftDay(today, -(wd + 1));
  return { week: isoWeekKey(sunday), sunday, due: wd === 6 || wd <= 1 };
}

/** Nachricht an den Coach. `measured` = gemessene Ergänzung, z. B. der Schlaf der Woche aus den Daten. */
export function checkinMessage(c: Checkin, measured?: string | null): string {
  const scores = checkinShort(c);
  const parts = [`Wochen-Check-in ${c.week.slice(5).replace('W', 'KW ')}: ${scores || 'ohne Einschätzung'}.`];
  if (measured) parts.push(`${measured}.`);
  if (c.note?.trim()) parts.push(`Notiz: ${c.note.trim()}`);
  return parts.join(' ');
}

export function lastCheckinText(c: Checkin | null): string {
  return c ? `Letzter Check-in (${c.week.slice(5).replace('W', 'KW ')}): ${checkinShort(c)}${c.note ? `; Notiz: „${c.note}“` : ''}.` : 'Check-ins: noch keiner.';
}
