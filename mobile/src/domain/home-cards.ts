/**
 * Karten auf „Heute“: welche angezeigt werden und in welcher Reihenfolge.
 * Die Ringe oben gehören nicht dazu (die passt du unter „Ringe anpassen“ an),
 * und ein laufendes Training steht immer ganz oben – das soll man nie wegräumen können.
 */
export const HOME_CARDS = ['coach', 'training', 'weight', 'comeback', 'meals', 'supplements', 'lastWorkout', 'recovery'] as const;
export type HomeCard = (typeof HOME_CARDS)[number];

/** So sieht „Heute“ aus, bis du etwas änderst – genau wie bisher. */
export const DEFAULT_HOME: readonly HomeCard[] = ['coach', 'training', 'weight', 'comeback'];

export function isHomeCard(v: unknown): v is HomeCard {
  return typeof v === 'string' && (HOME_CARDS as readonly string[]).includes(v);
}

/** Gespeicherte Liste bereinigen: Unbekanntes und Doppeltes raus. Leer ist erlaubt (alles entfernt). */
export function normalizeHome(raw: unknown): HomeCard[] {
  if (!Array.isArray(raw)) return [...DEFAULT_HOME];
  const out: HomeCard[] = [];
  for (const v of raw) if (isHomeCard(v) && !out.includes(v)) out.push(v);
  return out;
}

/** Karten, die gerade nicht angezeigt werden – in fester Reihenfolge zum Hinzufügen. */
export function hiddenCards(shown: readonly HomeCard[]): HomeCard[] {
  return HOME_CARDS.filter((c) => !shown.includes(c));
}

/** Eine Karte von Position `from` nach `to` verschieben (Positionen werden auf die Liste begrenzt). */
export function moveCard(list: readonly HomeCard[], from: number, to: number): HomeCard[] {
  const out = [...list];
  if (from < 0 || from >= out.length) return out;
  const target = Math.max(0, Math.min(out.length - 1, to));
  const [card] = out.splice(from, 1);
  out.splice(target, 0, card);
  return out;
}

/** Reihenfolge aus den Positionen beim Ziehen (Karte → Platz) – Lücken oder Unsinn ergeben die alte Liste. */
export function orderFromPositions(list: readonly HomeCard[], positions: Record<string, number>): HomeCard[] {
  const sorted = [...list].sort((a, b) => (positions[a] ?? 0) - (positions[b] ?? 0));
  const valid = sorted.every((c, i) => positions[c] === i);
  return valid ? sorted : [...list];
}
