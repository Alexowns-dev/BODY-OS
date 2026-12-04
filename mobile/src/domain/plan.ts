/**
 * Trainingsplan aus „N× pro Woche“. Rotation statt fester Wochentage:
 * Wer einen Tag auslässt, macht beim nächsten Mal einfach die nächste Einheit – nichts ist „verpasst“.
 *
 * Comeback-tauglich: viele Geräte/Kabel (gelenkschonend, leicht dosierbar), Grundübungen zuerst,
 * Wiederholungsbereiche für doppelte Progression (erst Wdh. steigern, dann Gewicht).
 */

export type PlanExercise = { name: string; sets: number; repMin: number; repMax: number };
export type PlanSession = { name: string; exercises: PlanExercise[] };
export type Plan = { key: string; name: string; sessions: PlanSession[] };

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

/** Plan passend zu den Trainingstagen pro Woche (1–7). */
export function planFor(trainingDays: number): Plan {
  const d = Math.max(1, Math.min(7, Math.round(trainingDays)));
  if (d <= 1) return { key: 'full1', name: 'Ganzkörper', sessions: [rename(FULL_A, 'Ganzkörper')] };
  if (d === 2) return { key: 'full2', name: 'Ganzkörper A/B', sessions: [FULL_A, FULL_B] };
  if (d === 3) return { key: 'full3', name: 'Ganzkörper A/B/C', sessions: [FULL_A, FULL_B, FULL_C] };
  if (d === 4) return { key: 'ul4', name: 'Oberkörper / Unterkörper', sessions: [UPPER_A, LOWER_A, UPPER_B, LOWER_B] };
  if (d === 5) {
    return {
      key: 'ppl5',
      name: 'Drücken / Ziehen / Beine + OK/UK',
      sessions: [PUSH, PULL, LEGS, rename(UPPER_B, 'Oberkörper'), rename(LOWER_B, 'Unterkörper')],
    };
  }
  // 6× (oder 7×): Drücken/Ziehen/Beine läuft zweimal pro Woche durch.
  return { key: 'ppl6', name: 'Drücken / Ziehen / Beine ×2', sessions: [PUSH, PULL, LEGS] };
}

/** Nächste Einheit in der Rotation. Ohne bisherige Plan-Einheit: die erste. */
export function nextSlot(lastSlot: number | null, count: number): number {
  if (count <= 0) return 0;
  if (lastSlot === null || lastSlot < 0) return 0;
  return (lastSlot + 1) % count;
}

/** Grobe Dauer: ~2,5 Min pro Satz inkl. Pause, plus 5 Min Aufwärmen. Auf 5 Min gerundet. */
export function estimateMinutes(s: PlanSession): number {
  const sets = s.exercises.reduce((n, e) => n + e.sets, 0);
  return Math.round((sets * 2.5 + 5) / 5) * 5;
}
