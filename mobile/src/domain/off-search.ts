/**
 * Produktsuche in Open Food Facts: Die schnelle Suche dort findet „Milbona Skyr“ oder „Ehrmann Protein Pudding“
 * nicht (Marke und Produkt zusammen ergeben 0 Treffer). Deshalb fragt die App bei wenigen Treffern zusätzlich
 * wortweise und in anderen Schreibweisen nach und sortiert danach selbst: Was zu allen Wörtern passt, steht oben.
 * Hier liegt nur die reine Logik – mit Tests (off-search.test.ts).
 */
import { searchText } from './bls.ts';
import { withSynonyms } from './food-synonyms.ts';
import { allowedTypos, soundAlike, typosInText } from './fuzzy.ts';
import type { FoodDraft } from './nutrition.ts';

/** Unter so vielen brauchbaren Treffern sucht die App weiter. */
export const FEW_OFF_HITS = 10;

/** Zeichen, die die Suche von Open Food Facts als Befehle liest („-cola“ hieße „ohne Cola“) → Leerzeichen. */
export function cleanOffQuery(query: string): string {
  return query
    .replace(/&&|\|\||[+!(){}[\]^"~*?:\\/]/g, ' ')
    .replace(/(^|\s)-+/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Weitere Anfragen, wenn die erste wenig findet (höchstens drei):
 * „ue“ als „ü“ („Ruegenwalder“), regionale Wörter („Semmel“ → „Brötchen“), mehrere Wörter einzeln
 * („Milbona OR Skyr“ – sortiert wird danach hier) bzw. ein Wort mit Tippfehlern („Jogurt~“).
 */
export function offFallbackQueries(query: string): string[] {
  const clean = cleanOffQuery(query).toLowerCase();
  const words = clean.split(' ').filter(Boolean);
  if (!words.length) return [];
  const out: string[] = [];
  // Open Food Facts liest ä wie a, aber ue nicht wie ü.
  const folded = clean.replace(/ae/g, 'a').replace(/oe/g, 'o').replace(/ue/g, 'u');
  if (folded !== clean) out.push(folded);
  const synonyms = withSynonyms(words.map(searchText));
  if (synonyms) out.push(synonyms.join(' '));
  if (words.length >= 2) out.push(words.join(' OR '));
  else if (words[0].length >= 5) out.push(`${words[0]}~`);
  return [...new Set(out)].filter((q) => q !== clean).slice(0, 3);
}

/** Kommt das Wort im Text vor – genau, zusammengeschrieben oder mit wenigen Tippfehlern? */
function wordIn(word: string, text: string, compact: string): boolean {
  if (text.includes(word) || compact.includes(word)) return true;
  const max = allowedTypos(word);
  return max > 0 && typosInText(soundAlike(word), soundAlike(compact), max) <= max;
}

/**
 * Treffer aller Anfragen zusammenführen: doppelte raus (gleicher Barcode bzw. gleicher Name + Marke), Namen ganz
 * ohne lateinische Buchstaben raus (z. B. russische Packungen), dann nach Zahl der passenden Wörter (Name + Marke).
 * Gleich gut passende behalten die Reihenfolge der Datenbank. Treffer der Zusatzanfragen (ab der zweiten Liste)
 * müssen mindestens ein Wort enthalten („Weckmann~“ holt sonst „Dickmann's“) – passen mindestens drei zu allen
 * Wörtern, sogar alle bis auf eins. Die erste Liste bleibt vollständig: Dort passt die Datenbank selbst auf.
 */
export function rankOffHits(query: string, lists: readonly (readonly FoodDraft[])[], limit = 30): FoodDraft[] {
  const words = searchText(cleanOffQuery(query)).split(' ').filter(Boolean);
  const synonyms = withSynonyms(words);
  const seen = new Set<string>();
  const scored: { d: FoodDraft; matched: number; order: number; extra: boolean }[] = [];
  let order = 0;
  for (const [index, list] of lists.entries()) {
    for (const d of list) {
      order++;
      if (!/[a-zäöüß]/i.test(d.name)) continue;
      const key = d.barcode ? `b${d.barcode.replace(/^0+/, '')}` : `n${searchText(d.name)}|${searchText(d.brand ?? '')}`;
      if (seen.has(key)) continue;
      seen.add(key);
      const text = searchText(`${d.name} ${d.brand ?? ''}`);
      const compact = text.replace(/ /g, '');
      const matched = words.filter((w, i) => wordIn(w, text, compact) || (synonyms !== null && wordIn(synonyms[i], text, compact))).length;
      scored.push({ d, matched, order, extra: index > 0 });
    }
  }
  const full = scored.filter((s) => s.matched === words.length).length;
  const min = words.length >= 2 && full >= 3 ? words.length - 1 : 1;
  return scored
    .filter((s) => !s.extra || s.matched >= min)
    .sort((a, b) => b.matched - a.matched || a.order - b.order)
    .slice(0, limit)
    .map((s) => s.d);
}
