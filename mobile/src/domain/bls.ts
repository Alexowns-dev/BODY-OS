/**
 * Bundeslebensmittelschlüssel (BLS) 4.0 – rund 7.100 Lebensmittel und Gerichte, fest in der App (offline, ohne Anfrage).
 * Quelle: Max Rubner-Institut, Lizenz CC BY 4.0 – der Hinweis steht in der Suche.
 * Gesucht wird im Arbeitsspeicher; erst beim Antippen wird ein Lebensmittel in deine Liste übernommen.
 */
import { BLS_DATA } from './bls-data.ts';
import { withSynonyms } from './food-synonyms.ts';
import { allowedTypos, fuzzyMatch, soundAlike, typosInText } from './fuzzy.ts';
import { eggPortions, isEgg, type FoodDraft, type FoodUnit, type Per100 } from './nutrition.ts';

export const BLS_SOURCE = 'Bundeslebensmittelschlüssel 4.0, Max Rubner-Institut (CC BY 4.0)';

export type BlsFood = {
  code: string;
  name: string;
  per100: Per100;
  unit: FoodUnit;
  /** Für die Suche: klein, ohne Umlaute, Satzzeichen als Leerzeichen. */
  key: string;
  /** Wie `key`, aber ohne Leerzeichen – so findet „Haferflocken“ auch „Hafer Flocken“. */
  compact: string;
  /** Name bis zum ersten Komma, kompakt – „Hähnchen Brust, ohne Haut, roh“ → „hahnchenbrust“. */
  head: string;
};

/** ID in der eigenen Liste – fest pro BLS-Code, damit ein Lebensmittel nie doppelt angelegt wird. */
export const blsFoodId = (code: string) => `bls_${code}`;

/** Klein, ä→a usw. (wie die lokale Suche), alles außer Buchstaben/Ziffern wird zu einem Leerzeichen. */
export function searchText(s: string): string {
  return s
    .toLowerCase()
    .replace(/ä/g, 'a')
    .replace(/ö/g, 'o')
    .replace(/ü/g, 'u')
    .replace(/ß/g, 'ss')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

let foods: BlsFood[] | null = null;

/** Alle Einträge – beim ersten Zugriff einmal aus der eingebauten Tabelle gelesen. */
export function blsFoods(): readonly BlsFood[] {
  if (foods) return foods;
  foods = BLS_DATA.split('\n').map((line) => {
    const [code, name, kcal, protein, carbs, fat, fiber, unit] = line.split('|');
    const key = searchText(name);
    return {
      code,
      name,
      per100: { kcal: Number(kcal), protein: Number(protein), carbs: Number(carbs), fat: Number(fat), fiber: fiber === '' ? null : Number(fiber) },
      unit: unit === 'ml' ? 'ml' : 'g',
      key,
      compact: key.replace(/ /g, ''),
      head: searchText(name.split(',')[0]).replace(/ /g, ''),
    };
  });
  return foods;
}

/** Exakte Treffer (alle Wörter kommen vor) mit Rang – Kern der Suche. */
function exactHits(words: readonly string[]): { food: BlsFood; score: number }[] {
  const joined = words.join('');
  const hits: { food: BlsFood; score: number }[] = [];
  for (const food of blsFoods()) {
    if (!words.every((w) => food.key.includes(w) || food.compact.includes(w))) continue;
    let score = 0;
    if (food.head === joined) score += 60;
    else if (food.key.split(' ')[0] === words[0]) score += 35;
    else if (food.key.startsWith(words[0]) || food.compact.startsWith(joined)) score += 20;
    for (const w of words) if (food.key.startsWith(w) || food.key.includes(` ${w}`)) score += 8;
    score -= food.key.length * 0.25;
    hits.push({ food, score });
  }
  return hits;
}

/**
 * Suche: Alle Wörter müssen vorkommen. Ganz vorne steht, was genau so heißt („Hafer Flocken“ bei „Haferflocken“),
 * dann Namen, die mit dem Suchwort als eigenem Wort beginnen („Reis gekocht“ vor „Reiswaffel“),
 * dann Treffer am Wortanfang – und kurze, schlichte Namen vor langen Gerichten.
 * Regionale Wörter suchen zusätzlich mit dem üblichen („Semmel“ → auch „Brötchen“, siehe food-synonyms.ts).
 * Findet das nichts, verzeiht die Suche Tippfehler (siehe fuzzy.ts).
 */
export function searchBls(query: string, limit = 25): BlsFood[] {
  let words = searchText(query).split(' ').filter(Boolean);
  if (!words.length || words.join('').length < 2) return [];
  let hits = exactHits(words);
  const synonyms = withSynonyms(words);
  if (synonyms) {
    const seen = new Set(hits.map((h) => h.food.code));
    for (const h of exactHits(synonyms)) if (!seen.has(h.food.code)) hits.push({ food: h.food, score: h.score - 5 });
  }
  // „Kaese“, „Muesli“, „Broetchen“: ae/oe/ue als ä/ö/ü lesen – nur wenn die Suche so nichts findet.
  if (!hits.length && words.some((w) => /ae|oe|ue/.test(w))) {
    const spelled = words.map((w) => w.replace(/ae/g, 'a').replace(/oe/g, 'o').replace(/ue/g, 'u'));
    const again = exactHits(spelled);
    if (again.length) {
      hits = again;
      words = spelled;
    }
  }
  const joined = words.join('');
  // Nichts gefunden? Dann mit Tippfehlern („Jogurt“ → „Joghurt“): wenige Fehler zuerst, dann kurze Namen.
  if (!hits.length) {
    const alikeJoined = soundAlike(joined);
    const maxJoined = allowedTypos(joined);
    for (const food of blsFoods()) {
      const typos = fuzzyMatch(words, food.key, food.compact);
      if (typos === null) continue;
      // Reihenfolge wie bei der exakten Suche: Name fast genau so → erstes Wort fast genau so → Name beginnt so.
      // „Jogurt“ zeigt also „Joghurt mild“ vor „Joghurteis“.
      const first = soundAlike(food.key.split(' ')[0]);
      const close = (s: string) => Math.abs(s.length - alikeJoined.length) <= maxJoined && typosInText(alikeJoined, s, maxJoined) <= maxJoined;
      let score = -typos * 40 - food.key.length * 0.25;
      if (close(soundAlike(food.head))) score += 60;
      else if (close(first)) score += 35;
      else if (typosInText(alikeJoined, first.slice(0, alikeJoined.length + maxJoined), maxJoined) <= maxJoined) score += 20;
      hits.push({ food, score });
    }
  }
  return hits
    .sort((a, b) => b.score - a.score || a.food.name.localeCompare(b.food.name, 'de'))
    .slice(0, limit)
    .map((h) => h.food);
}

/** Als Entwurf für die eigene Liste – ohne Portionen (BLS kennt nur 100 g), Start also bei 100 g/ml. */
export function blsDraft(food: BlsFood): FoodDraft {
  // Eier in Stück (Größe M), sonst gibt es im BLS keine Portionen – die Menge kommt dann aus „Zuletzt“ oder 100 g.
  const portions = isEgg(food.name, food.per100) ? eggPortions('M') : [];
  return { name: food.name, brand: null, barcode: null, per100: { ...food.per100 }, portions, unit: food.unit };
}
