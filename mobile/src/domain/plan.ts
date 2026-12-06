/**
 * Trainingspläne: Vorlagen-Bibliothek (nach Ziel und Trainingstagen) und frei bearbeitbare Pläne.
 * Rotation statt fester Wochentage: Wer einen Tag auslässt, macht beim nächsten Mal einfach die
 * nächste Einheit – nichts ist „verpasst“.
 *
 * `PlanDraft` ist das gemeinsame Format für Vorlage, eigenen Plan und später Coach-Vorschläge
 * (Vorschau + Bestätigung, bevor etwas überschrieben wird).
 */

import { exerciseSlug } from './exercise-catalog.ts';

export type PlanExercise = { name: string; sets: number; repMin: number; repMax: number };
export type PlanSession = { name: string; exercises: PlanExercise[] };

export type PlanGoal = 'comeback' | 'muskel' | 'kraft';
export const GOALS: Record<PlanGoal, string> = {
  comeback: 'Wiedereinstieg & Abnehmen',
  muskel: 'Muskelaufbau',
  kraft: 'Kraft',
};

export type LibraryPlan = {
  key: string;
  name: string;
  goal: PlanGoal;
  daysPerWeek: number;
  summary: string;
  sessions: PlanSession[];
};

const ex = (name: string, sets: number, repMin: number, repMax: number): PlanExercise => ({ name, sets, repMin, repMax });

// ---------- Bausteine ----------

const FULL_A: PlanSession = {
  name: 'Ganzkörper A',
  exercises: [
    ex('Beinpressen', 3, 10, 15),
    ex('Bankdrücken am Gerät Sitzend', 3, 8, 12),
    ex('Lat-Ziehen mit Breitem Griff', 3, 8, 12),
    ex('Beinbeugen am Gerät Sitzend', 2, 10, 15),
    ex('Seitwärtsheben mit Kurzhanteln', 2, 12, 15),
    ex('Crunches am Kabel Kniend', 2, 10, 15),
  ],
};
const FULL_B: PlanSession = {
  name: 'Ganzkörper B',
  exercises: [
    ex('Rumänisches Kreuzheben mit Langhantel', 3, 8, 12),
    ex('Schrägbankdrücken mit Kurzhanteln', 3, 8, 12),
    ex('Rudern am Kabel Sitzend', 3, 8, 12),
    ex('Beinstrecken am Gerät', 2, 12, 15),
    ex('Curls mit Kurzhanteln', 2, 10, 15),
    ex('Armstrecken am Kabel', 2, 10, 15),
  ],
};
const FULL_C: PlanSession = {
  name: 'Ganzkörper C',
  exercises: [
    ex('Hackenschmidt-Kniebeugen', 3, 8, 12),
    ex('Hochstemmen am Gerät', 3, 8, 12),
    ex('Rudern am Gerät', 3, 8, 12),
    ex('Flyings am Kabel Stehend', 2, 12, 15),
    ex('Face Pulls am Kabel', 2, 12, 15),
    ex('Beinheben Hängend', 2, 8, 15),
  ],
};

const UPPER_A: PlanSession = {
  name: 'Oberkörper A',
  exercises: [
    ex('Bankdrücken am Gerät Sitzend', 3, 6, 10),
    ex('Lat-Ziehen mit Breitem Griff', 3, 8, 12),
    ex('Hochstemmen am Gerät', 3, 8, 12),
    ex('Rudern am Kabel Sitzend', 3, 8, 12),
    ex('Curls mit Kurzhanteln', 2, 10, 15),
    ex('Armstrecken am Kabel', 2, 10, 15),
  ],
};
const LOWER_A: PlanSession = {
  name: 'Unterkörper A',
  exercises: [
    ex('Beinpressen', 3, 8, 12),
    ex('Beinbeugen am Gerät Sitzend', 3, 10, 15),
    ex('Beinstrecken am Gerät', 2, 12, 15),
    ex('Fersenheben an der Beinpresse', 3, 10, 15),
    ex('Crunches am Kabel Kniend', 3, 10, 15),
  ],
};
const UPPER_B: PlanSession = {
  name: 'Oberkörper B',
  exercises: [
    ex('Schrägbankdrücken mit Kurzhanteln', 3, 8, 12),
    ex('Rudern am Gerät', 3, 8, 12),
    ex('Seitwärtsheben mit Kurzhanteln', 3, 12, 15),
    ex('Lat-Ziehen mit Engem Griff', 3, 8, 12),
    ex('Face Pulls am Kabel', 2, 12, 15),
    ex('Curls in Hammerhaltung', 2, 10, 15),
  ],
};
const LOWER_B: PlanSession = {
  name: 'Unterkörper B',
  exercises: [
    ex('Rumänisches Kreuzheben mit Langhantel', 3, 8, 12),
    ex('Hackenschmidt-Kniebeugen', 3, 8, 12),
    ex('Beinbeugen am Gerät Liegend', 2, 10, 15),
    ex('Fersenheben am Gerät Sitzend', 3, 10, 15),
    ex('Beinheben Hängend', 3, 8, 15),
  ],
};

const PUSH: PlanSession = {
  name: 'Drücken',
  exercises: [
    ex('Bankdrücken am Gerät Sitzend', 3, 6, 10),
    ex('Schrägbankdrücken mit Kurzhanteln', 3, 8, 12),
    ex('Hochstemmen am Gerät', 3, 8, 12),
    ex('Seitwärtsheben mit Kurzhanteln', 3, 12, 15),
    ex('Armstrecken am Kabel', 3, 10, 15),
  ],
};
const PULL: PlanSession = {
  name: 'Ziehen',
  exercises: [
    ex('Lat-Ziehen mit Breitem Griff', 3, 8, 12),
    ex('Rudern am Kabel Sitzend', 3, 8, 12),
    ex('Rudern am Gerät', 2, 8, 12),
    ex('Face Pulls am Kabel', 3, 12, 15),
    ex('Curls mit Kurzhanteln', 3, 10, 15),
  ],
};
const LEGS: PlanSession = {
  name: 'Beine',
  exercises: [
    ex('Beinpressen', 3, 8, 12),
    ex('Rumänisches Kreuzheben mit Langhantel', 3, 8, 12),
    ex('Beinbeugen am Gerät Sitzend', 3, 10, 15),
    ex('Beinstrecken am Gerät', 2, 12, 15),
    ex('Fersenheben an der Beinpresse', 3, 10, 15),
    ex('Crunches am Kabel Kniend', 3, 10, 15),
  ],
};

const rename = (s: PlanSession, name: string): PlanSession => ({ ...s, name });

const STRENGTH_A: PlanSession = {
  name: 'Kraft A',
  exercises: [
    ex('Kniebeugen mit Langhantel', 3, 5, 8),
    ex('Bankdrücken mit Langhantel', 3, 5, 8),
    ex('Rudern mit Langhantel', 3, 6, 10),
    ex('Face Pulls am Kabel', 2, 12, 15),
    ex('Crunches am Kabel Kniend', 2, 10, 15),
  ],
};
const STRENGTH_B: PlanSession = {
  name: 'Kraft B',
  exercises: [
    ex('Kreuzheben mit Langhantel', 3, 5, 8),
    ex('Hochstemmen mit Langhantel Stehend', 3, 6, 10),
    ex('Lat-Ziehen mit Breitem Griff', 3, 8, 12),
    ex('Beinbeugen am Gerät Sitzend', 2, 10, 15),
    ex('Curls mit Kurzhanteln', 2, 10, 15),
  ],
};

/** Vorlagen – bewusst wenige, aber durchdachte. Alles danach frei anpassbar. */
export const PLAN_LIBRARY: readonly LibraryPlan[] = [
  {
    key: 'full2',
    name: 'Comeback Ganzkörper',
    goal: 'comeback',
    daysPerWeek: 2,
    summary: 'Zwei Ganzkörper-Einheiten, viel an Geräten – leicht dosierbar und gelenkschonend.',
    sessions: [FULL_A, FULL_B],
  },
  {
    key: 'full3',
    name: 'Ganzkörper A/B/C',
    goal: 'comeback',
    daysPerWeek: 3,
    summary: 'Jeder Muskel 3× pro Woche – ideal, um schnell wieder reinzukommen. Hält beim Abnehmen die Muskeln, das Fett geht übers Essen.',
    sessions: [FULL_A, FULL_B, FULL_C],
  },
  {
    key: 'kraft3',
    name: 'Kraft-Basis',
    goal: 'kraft',
    daysPerWeek: 3,
    summary: 'Langhantel-Grundübungen im Wechsel A/B, wenige Wiederholungen – für alte Bestwerte.',
    sessions: [STRENGTH_A, STRENGTH_B],
  },
  {
    key: 'ul4',
    name: 'Oberkörper / Unterkörper',
    goal: 'muskel',
    daysPerWeek: 4,
    summary: 'Vier kürzere Einheiten, jeder Muskel 2× pro Woche – klassisch für Muskelaufbau.',
    sessions: [UPPER_A, LOWER_A, UPPER_B, LOWER_B],
  },
  {
    key: 'ppl5',
    name: 'Drücken / Ziehen / Beine + OK/UK',
    goal: 'muskel',
    daysPerWeek: 5,
    summary: 'Fünf Einheiten mit mehr Volumen – wenn Training fester Teil der Woche ist.',
    sessions: [PUSH, PULL, LEGS, rename(UPPER_B, 'Oberkörper'), rename(LOWER_B, 'Unterkörper')],
  },
  {
    key: 'ppl6',
    name: 'Drücken / Ziehen / Beine ×2',
    goal: 'muskel',
    daysPerWeek: 6,
    summary: 'Die Rotation läuft zweimal pro Woche durch. Nur mit gutem Schlaf und Essen sinnvoll.',
    sessions: [PUSH, PULL, LEGS],
  },
];

/** Passende Vorlagen zuerst: gleiche Trainingstage, dann die nächstliegenden. */
export function recommendPlans(trainingDays: number | null): LibraryPlan[] {
  const d = trainingDays ?? 3;
  return [...PLAN_LIBRARY].sort((a, b) => Math.abs(a.daysPerWeek - d) - Math.abs(b.daysPerWeek - d));
}

// ---------- Entwürfe (eigene Pläne, Vorlagen, Coach-Vorschläge) ----------

export type DraftExercise = { exerciseId: string; name: string; sets: number; repMin: number; repMax: number };
export type DraftSession = { templateId?: string; name: string; exercises: DraftExercise[] };
export type PlanDraft = {
  name: string;
  daysPerWeek: number;
  goal: PlanGoal | null;
  /** Vorlage, aus der der Plan stammt (null = selbst erstellt). */
  templateKey: string | null;
  sessions: DraftSession[];
};

export function draftFromLibrary(p: LibraryPlan): PlanDraft {
  return {
    name: p.name,
    daysPerWeek: p.daysPerWeek,
    goal: p.goal,
    templateKey: p.key,
    sessions: p.sessions.map((s) => ({
      name: s.name,
      exercises: s.exercises.map((e) => ({ exerciseId: exerciseSlug(e.name), ...e })),
    })),
  };
}

export function emptyDraft(daysPerWeek = 3): PlanDraft {
  return { name: 'Mein Plan', daysPerWeek, goal: null, templateKey: null, sessions: [{ name: 'Tag A', exercises: [] }] };
}

/** Nächster freier Name „Tag B“, „Tag C“ … */
export function nextSessionName(d: PlanDraft): string {
  for (let i = 0; i < 26; i++) {
    const name = `Tag ${String.fromCharCode(65 + i)}`;
    if (!d.sessions.some((s) => s.name === name)) return name;
  }
  return `Tag ${d.sessions.length + 1}`;
}

/** Prüft einen Entwurf. null = in Ordnung, sonst eine verständliche Meldung. */
export function validateDraft(d: PlanDraft): string | null {
  if (!d.name.trim()) return 'Bitte gib dem Plan einen Namen.';
  if (d.daysPerWeek < 1 || d.daysPerWeek > 7) return 'Trainingstage: 1 bis 7 pro Woche.';
  if (d.sessions.length === 0) return 'Ein Plan braucht mindestens eine Einheit.';
  if (d.sessions.length > 7) return 'Höchstens 7 Einheiten pro Plan.';
  for (const s of d.sessions) {
    if (!s.name.trim()) return 'Jede Einheit braucht einen Namen.';
    if (s.exercises.length === 0) return `„${s.name}“ hat noch keine Übung.`;
    for (const e of s.exercises) {
      if (e.sets < 1 || e.sets > 10) return `${e.name}: 1 bis 10 Sätze.`;
      if (e.repMin < 1 || e.repMax > 50 || e.repMin > e.repMax) return `${e.name}: Wiederholungen prüfen.`;
    }
  }
  return null;
}

/** Nächste Einheit in der Rotation. Ohne bisherige Plan-Einheit: die erste. */
export function nextSlot(lastSlot: number | null, count: number): number {
  if (count <= 0) return 0;
  if (lastSlot === null || lastSlot < 0) return 0;
  return (lastSlot + 1) % count;
}

/** Grobe Dauer: ~2,5 Min pro Satz inkl. Pause, plus 5 Min Aufwärmen. Auf 5 Min gerundet. */
export function estimateMinutes(totalSets: number): number {
  return Math.round((totalSets * 2.5 + 5) / 5) * 5;
}

/** „3 × 8–12“ */
export function formatScheme(e: { sets: number; repMin: number; repMax: number }): string {
  return `${e.sets} × ${e.repMin === e.repMax ? e.repMin : `${e.repMin}–${e.repMax}`}`;
}
