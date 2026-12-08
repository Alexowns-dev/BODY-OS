/**
 * Trainingsumfang je Muskelgruppe: abgeschlossene Arbeitssätze, Hauptmuskel zählt voll,
 * mitarbeitende Muskeln halb (übliche Zählweise). Muskelnamen kommen aus dem Übungskatalog.
 */

export const MUSCLE_GROUPS = ['Brust', 'Rücken', 'Schultern', 'Bizeps', 'Trizeps', 'Quadrizeps', 'Beinbeuger', 'Gesäß', 'Waden', 'Bauch'] as const;
export type MuscleGroup = (typeof MUSCLE_GROUPS)[number];

const GROUP_OF: Record<string, MuscleGroup> = {
  Brustmuskeln: 'Brust',
  Rückenmuskeln: 'Rücken',
  Kapuzenmuskel: 'Rücken',
  Lendenmuskeln: 'Rücken',
  Schultermuskeln: 'Schultern',
  Armbeuger: 'Bizeps',
  Armstrecker: 'Trizeps',
  Quadrizeps: 'Quadrizeps',
  Oberschenkelbeuger: 'Beinbeuger',
  Gesässmuskeln: 'Gesäß',
  Wadenmuskeln: 'Waden',
  'Gerade Bauchmuskeln': 'Bauch',
  'Schräge Bauchmuskeln': 'Bauch',
};

export function muscleGroupOf(muscle: string): MuscleGroup | null {
  return GROUP_OF[muscle.trim()] ?? null;
}

/** Richtwert für Muskelaufbau: etwa so viele harte Sätze pro Muskel und Woche. */
export const SET_RANGE = { min: 10, max: 20 } as const;

export type ExerciseSets = { primary: readonly string[]; secondary: readonly string[]; sets: number; area?: string };

/** Ausdauer und Dehnen sind keine Kraftsätze – ein Laufband-Eintrag ist kein Satz für die Beine. */
const NOT_STRENGTH = new Set(['Kardio', 'Dehnen']);
export type GroupSets = { group: MuscleGroup; sets: number };

/**
 * Sätze je Muskelgruppe (ohne Kardio und Dehnen). Eine Gruppe zählt pro Übung höchstens einmal voll (z. B. zwei Rückenmuskeln
 * als Hauptmuskel = trotzdem 1 Satz Rücken); halb nur, wenn sie nicht schon Hauptmuskel ist.
 * Sortiert nach Sätzen, Gruppen ohne Sätze fehlen.
 */
export function setsPerGroup(list: readonly ExerciseSets[]): GroupSets[] {
  const total = new Map<MuscleGroup, number>();
  for (const e of list) {
    if (!(e.sets > 0) || (e.area && NOT_STRENGTH.has(e.area))) continue;
    const main = new Set(e.primary.map(muscleGroupOf).filter((g): g is MuscleGroup => g !== null));
    const helper = new Set(e.secondary.map(muscleGroupOf).filter((g): g is MuscleGroup => g !== null && !main.has(g)));
    for (const g of main) total.set(g, (total.get(g) ?? 0) + e.sets);
    for (const g of helper) total.set(g, (total.get(g) ?? 0) + e.sets / 2);
  }
  return MUSCLE_GROUPS.filter((g) => (total.get(g) ?? 0) > 0)
    .map((g) => ({ group: g, sets: Math.round((total.get(g) ?? 0) * 2) / 2 }))
    .sort((a, b) => b.sets - a.sets);
}

/** Gruppen ohne einen einzigen Satz (in Katalog-Reihenfolge). */
export function untrained(list: readonly GroupSets[]): MuscleGroup[] {
  return MUSCLE_GROUPS.filter((g) => !list.some((x) => x.group === g));
}

/** „12,5“ statt „12.5“ */
export function formatSets(n: number): string {
  return String(n).replace('.', ',');
}

/** Für das Datenpaket des Coaches – eine Zeile, ohne Bewertung. */
export function volumeText(list: readonly GroupSets[]): string | null {
  if (!list.length) return null;
  const none = untrained(list);
  return (
    `Sätze je Muskelgruppe (letzte 7 Tage, ohne Kardio/Dehnen, Hauptmuskel voll, mitarbeitend halb): ${list.map((x) => `${x.group} ${formatSets(x.sets)}`).join(', ')}` +
    (none.length ? `; ohne Satz: ${none.join(', ')}` : '') +
    '.'
  );
}
