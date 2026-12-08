import type Anthropic from '@anthropic-ai/sdk';

import { daysBetween, shiftDay } from './coach-insights.ts';

/**
 * Änderungs-Vorschläge des Coaches (Protein-Ziel, Übung im Plan tauschen) – als reine Logik.
 * Der Coach schlägt vor, die App zeigt eine Vorschau, du bestätigst. Damit nicht ständig etwas
 * umgestellt wird, gilt je Art eine Sperrfrist – außer du fragst selbst nach einer Änderung.
 */

export type ChangeKind = 'protein' | 'swap';

/** Nach einem Vorschlag (angenommen oder nicht) so lange keinen neuen derselben Art von sich aus. */
export const CHANGE_COOLDOWN_DAYS = 14;

/**
 * Du bittest selbst um eine Änderung – dann gilt keine Sperrfrist. Dafür braucht es beides: ein Wort fürs Ändern
 * und ein Thema, das hier geändert werden kann (Protein-Ziel, Plan, eine Übung). „Wie senke ich meinen
 * Körperfettanteil?“ oder „Was esse ich statt Chips?“ sind keine Änderungswünsche.
 */
const CHANGE_WORD =
  /(änder|anpass|umstell|tausch|ersetz|erhöh|senk|reduzier|statt|weglass|rausnehm|zwickt|schmerz|tut weh|tun weh|mag [a-zäöüß ]*nicht|andere)/i;
const CHANGE_TOPIC =
  /(protein|ziel|plan|übung|einheit|drücken|ziehen|heben|beugen|strecken|curls?\b|rudern|dips|presse|kniebeug|klimmz|fly|crunch)/i;

export function asksForChange(question: string): boolean {
  return CHANGE_WORD.test(question) && CHANGE_TOPIC.test(question);
}

export const CHANGE_TOOL: Anthropic.Tool = {
  name: 'aenderung_vorschlagen',
  description:
    'Schlägt genau eine Änderung vor, die der Nutzer per Vorschau bestätigt: ein neues Protein-Ziel oder eine Übung im aktiven Plan tauschen. ' +
    'Nur wenn es wirklich etwas bringt: der Nutzer bittet darum, oder die Daten zeigen es über mindestens zwei Wochen deutlich ' +
    '(z. B. Übung schmerzt oder steht seit Wochen still, Protein-Ziel passt nicht mehr zum Gewicht oder Ziel). Nie wegen eines einzelnen Tages, ' +
    'nie mehrere Änderungen auf einmal. Das Kalorienziel änderst du hier nicht – dafür gibt es den gemessenen Verbrauch in der Coach-Zentrale.',
  strict: true,
  input_schema: {
    type: 'object',
    additionalProperties: false,
    properties: {
      art: { type: 'string', enum: ['protein_ziel', 'uebung_tauschen'] },
      begruendung: { type: 'string', description: 'Ein kurzer Satz mit dem Grund aus den Daten, z. B. „Bankdrücken steht seit 4 Wochen bei 80 kg“.' },
      protein_g: { type: 'number', description: 'Nur bei protein_ziel: neues Tagesziel in Gramm; sonst 0.' },
      alt: { type: 'string', description: 'Nur bei uebung_tauschen: Name der Übung im Plan, genau wie unter „Plan“; sonst leer.' },
      neu: { type: 'string', description: 'Nur bei uebung_tauschen: Name der neuen Übung aus der Übungsliste der App; sonst leer.' },
    },
    required: ['art', 'begruendung', 'protein_g', 'alt', 'neu'],
  },
};

export type ChangeStatus = 'open' | 'accepted' | 'declined';

export type ChangeDraft =
  | { kind: 'protein'; fromG: number; toG: number; reason: string; status: ChangeStatus }
  | {
      kind: 'swap';
      planId: string;
      fromId: string;
      fromName: string;
      toId: string;
      toName: string;
      /** Einheiten, in denen die Übung steht – dort wird getauscht. */
      sessions: string[];
      reason: string;
      status: ChangeStatus;
    };

/** Wann zuletzt ein Vorschlag je Art kam (Tag 'YYYY-MM-DD'). */
export type ChangeLog = Partial<Record<ChangeKind, string>>;

/** Tage, bis wieder ein Vorschlag dieser Art kommen darf (0 = jetzt erlaubt). */
export function cooldownLeft(log: ChangeLog, kind: ChangeKind, today: string): number {
  const last = log[kind];
  if (!last) return 0;
  return Math.max(0, CHANGE_COOLDOWN_DAYS - daysBetween(last, today));
}

export function nextAllowedDay(log: ChangeLog, kind: ChangeKind, today: string): string {
  return shiftDay(today, cooldownLeft(log, kind, today));
}

const clean = (v: unknown, max: number) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '');

/** Vergleichbarer Name: klein, ohne Satzzeichen, ß → ss. */
export function nameKey(name: string): string {
  return name
    .toLowerCase()
    .replace(/ß/g, 'ss')
    .replace(/[^a-z0-9äöü]+/g, ' ')
    .trim();
}

/** Findet einen Eintrag nach Name: genau, sonst eindeutig enthalten. null bei keinem oder mehreren Treffern. */
export function findByName<T extends { name: string }>(list: readonly T[], name: string): T | null {
  const k = nameKey(name);
  if (!k) return null;
  const exact = list.filter((x) => nameKey(x.name) === k);
  if (exact.length) return exact[0];
  const part = list.filter((x) => nameKey(x.name).includes(k) || k.includes(nameKey(x.name)));
  return part.length === 1 ? part[0] : null;
}

/**
 * Protein-Ziel prüfen: sinnvoller Bereich je kg Bezugsgewicht (1,2–2,5 g), spürbare Änderung (≥ 10 g),
 * auf 5 g gerundet. Gibt den Entwurf oder einen Grund zurück, warum nicht.
 */
export function parseProteinChange(
  input: unknown,
  currentG: number | null,
  refKg: number | null,
): ChangeDraft | string {
  const r = (input ?? {}) as Record<string, unknown>;
  const reason = clean(r.begruendung, 160);
  if (!reason) return 'Begründung fehlt.';
  if (currentG === null) return 'Noch kein Protein-Ziel berechnet (Profil unvollständig).';
  const raw = typeof r.protein_g === 'number' && Number.isFinite(r.protein_g) ? r.protein_g : 0;
  const toG = Math.round(raw / 5) * 5;
  const [min, max] = refKg ? [Math.round(refKg * 1.2), Math.round(refKg * 2.5)] : [50, 300];
  if (toG < min || toG > max) return `Protein-Ziel ${toG} g liegt außerhalb von ${min}–${max} g.`;
  if (Math.abs(toG - currentG) < 10) return `Kaum Unterschied zu jetzt (${currentG} g) – keine Änderung nötig.`;
  return { kind: 'protein', fromG: currentG, toG, reason, status: 'open' };
}

export type PlanForSwap = {
  id: string;
  sessions: readonly { name: string; exercises: readonly { exerciseId: string; name: string }[] }[];
};

/** Übungstausch prüfen: alte Übung muss im Plan stehen, neue in der Übungsliste, und beide verschieden sein. */
export function parseSwap(
  input: unknown,
  plan: PlanForSwap | null,
  catalog: readonly { id: string; name: string; area?: string }[],
): ChangeDraft | string {
  const r = (input ?? {}) as Record<string, unknown>;
  const reason = clean(r.begruendung, 160);
  if (!reason) return 'Begründung fehlt.';
  if (!plan) return 'Es ist kein Plan aktiv.';
  const inPlan = plan.sessions.flatMap((s) => s.exercises.map((e) => ({ id: e.exerciseId, name: e.name })));
  const from = findByName(inPlan, clean(r.alt, 80));
  if (!from) return `„${clean(r.alt, 80)}“ steht nicht im Plan.`;
  const to = findByName(catalog, clean(r.neu, 80));
  if (!to) {
    // Hilfe für den nächsten Versuch: Übungen derselben Körperregion aus der App.
    const area = catalog.find((c) => c.id === from.id)?.area;
    const same = area ? catalog.filter((c) => c.area === area && c.id !== from.id).map((c) => c.name).slice(0, 15) : [];
    return `„${clean(r.neu, 80)}“ gibt es nicht in der Übungsliste.${same.length ? ` Zur Auswahl: ${same.join(', ')}.` : ''}`;
  }
  if (to.id === from.id) return 'Alte und neue Übung sind gleich.';
  const sessions = plan.sessions.filter((s) => s.exercises.some((e) => e.exerciseId === from.id)).map((s) => s.name);
  if (plan.sessions.some((s) => s.exercises.some((e) => e.exerciseId === to.id) && s.exercises.some((e) => e.exerciseId === from.id)))
    return `„${to.name}“ steht in derselben Einheit schon drin.`;
  return { kind: 'swap', planId: plan.id, fromId: from.id, fromName: from.name, toId: to.id, toName: to.name, sessions, reason, status: 'open' };
}

/** Tauscht im Plan-Entwurf die Übung – Sätze und Wiederholungen bleiben. */
export function applySwap<D extends { sessions: { exercises: { exerciseId: string; name: string }[] }[] }>(
  draft: D,
  fromId: string,
  to: { id: string; name: string },
): D {
  return {
    ...draft,
    sessions: draft.sessions.map((s) => ({
      ...s,
      exercises: s.exercises.map((e) => (e.exerciseId === fromId ? { ...e, exerciseId: to.id, name: to.name } : e)),
    })),
  };
}

const STATUS = { open: 'noch offen', accepted: 'übernommen', declined: 'abgelehnt' } as const;

/** Kurzfassung für den Verlauf – damit der Coach weiß, was aus dem Vorschlag wurde. */
export function changeSummary(c: ChangeDraft): string {
  const what = c.kind === 'protein' ? `Protein-Ziel ${c.fromG} → ${c.toG} g` : `${c.fromName} → ${c.toName} im Plan`;
  return `(Änderung vorgeschlagen: ${what} – ${STATUS[c.status]}. Nicht erneut vorschlagen.)`;
}

/** Hinweis im Datenpaket: was gerade (nicht) vorgeschlagen werden darf. */
export function changeRulesText(log: ChangeLog, today: string, asked: boolean): string {
  if (asked) return 'Änderungen: Der Nutzer fragt selbst nach einer Änderung – ein Vorschlag mit aenderung_vorschlagen ist möglich, wenn er passt.';
  const parts = (['protein', 'swap'] as const).map((k) => {
    const left = cooldownLeft(log, k, today);
    const label = k === 'protein' ? 'Protein-Ziel' : 'Übungstausch';
    return left > 0 ? `${label} erst ab ${nextAllowedDay(log, k, today)}` : `${label} möglich, aber nur bei klarem Anlass`;
  });
  return `Änderungen von dir aus: ${parts.join('; ')}.`;
}
