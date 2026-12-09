import type { Meal } from './nutrition.ts';

/**
 * Welche Tage sind vollständig eingetragen? Nur diese zählen für Verbrauch, Wochenschnitt und Muster –
 * ein vergessenes Abendessen soll keinen falschen Trend und keine falsche Prognose erzeugen.
 *
 * Schlau statt starr: Ein leichter Tag (z. B. 1600 statt üblicher 2200 kcal) ist ein echter Tag und zählt.
 * Ausgeschlossen wird ein Tag nur, wenn BEIDES zutrifft:
 *  - deutlich weniger als an deinen üblichen Tagen (unter 65 % deines Medians) und
 *  - eine Hauptmahlzeit fehlt, die du sonst fast immer einträgst.
 * Dazu kommen Tage unter 800 kcal (da fehlt praktisch immer etwas). Tage ganz ohne Einträge zählen ohnehin nicht.
 *
 * Dein Muster lernt die App aus den Tagen selbst (mindestens 7 Vergleichstage) – wer nie frühstückt,
 * dem „fehlt“ auch kein Frühstück. Snacks zählen dabei nicht als Hinweis, die sind von Natur aus unregelmäßig.
 */

/** Unter dieser Menge gilt ein Tag immer als unvollständig erfasst. */
export const MIN_FULL_DAY_KCAL = 800;
/** Ab diesem Anteil am üblichen Tag ist ein Tag in jedem Fall vollständig – auch ohne alle Mahlzeiten. */
export const LIGHT_DAY_SHARE = 0.65;
/** Eine Hauptmahlzeit ist „üblich“, wenn sie an mindestens so vielen der Vergleichstage eingetragen ist. */
export const USUAL_MEAL_SHARE = 0.6;
/** Erst ab so vielen Vergleichstagen ist dein Muster bekannt – vorher gilt nur die 800-kcal-Grenze. */
export const MIN_REFERENCE_DAYS = 7;

const MAIN_MEALS: readonly Meal[] = ['breakfast', 'lunch', 'dinner'];

export type LoggedDay = {
  day: string;
  kcal: number;
  /** Mahlzeiten mit Einträgen an diesem Tag – ohne diese Angabe gilt nur die 800-kcal-Grenze. */
  meals?: readonly Meal[];
};

function median(xs: number[]): number {
  const s = [...xs].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}

/** Die Tage (als 'YYYY-MM-DD'), die als vollständig eingetragen gelten. */
export function completeDays(days: readonly LoggedDay[]): Set<string> {
  const aboveFloor = days.filter((d) => Number.isFinite(d.kcal) && d.kcal >= MIN_FULL_DAY_KCAL);
  const complete = new Set(aboveFloor.map((d) => d.day));
  const reference = aboveFloor.filter((d) => d.meals !== undefined);
  if (reference.length < MIN_REFERENCE_DAYS) return complete;

  const usualKcal = median(reference.map((d) => d.kcal));
  const usualMeals = MAIN_MEALS.filter((m) => reference.filter((d) => d.meals!.includes(m)).length / reference.length >= USUAL_MEAL_SHARE);
  if (usualMeals.length === 0) return complete;

  for (const d of reference) {
    if (d.kcal >= usualKcal * LIGHT_DAY_SHARE) continue;
    if (usualMeals.some((m) => !d.meals!.includes(m))) complete.delete(d.day);
  }
  return complete;
}

/**
 * Prüffunktion für einzelne Tageswerte: vollständig UND über 800 kcal – so bleibt das bisherige Verhalten exakt
 * erhalten, wenn keine Mahlzeit-Angaben da sind.
 */
export function completeDayFilter(days: readonly LoggedDay[]): (d: { day: string; kcal: number }) => boolean {
  const complete = completeDays(days);
  return (d) => d.kcal >= MIN_FULL_DAY_KCAL && complete.has(d.day);
}
