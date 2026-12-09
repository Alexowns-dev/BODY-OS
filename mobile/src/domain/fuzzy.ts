/**
 * Tippfehler verzeihen: „Jogurt“ findet „Joghurt“, „Brokoli“ findet „Brokkoli“, „Kaese“ findet „Käse“.
 * Greift nur, wenn die normale Suche nichts findet – exakte Treffer bleiben also genau wie bisher.
 * Texte kommen schon vereinfacht an (klein, ä→a usw.).
 */

/** Wie viele Tippfehler ein Suchwort haben darf: kurze Wörter keine (sonst wird aus „Reis“ schnell „Eis“). */
export function allowedTypos(word: string): number {
  if (word.length >= 9) return 2;
  if (word.length >= 5) return 1;
  return 0;
}

/**
 * Kleinste Zahl an Tippfehlern (Buchstabe fehlt, zu viel, falsch oder vertauscht), mit der `word` irgendwo in
 * `text` vorkommt – z. B. „jogurt“ in „fruchtjoghurt“ = 1. Über `max` hinaus wird nicht weiter gezählt: max + 1.
 */
export function typosInText(word: string, text: string, max: number): number {
  const m = word.length;
  const n = text.length;
  if (m === 0) return 0;
  if (m - max > n) return max + 1;
  // Schneller Vorfilter: Jeder Tippfehler zerstört höchstens drei Buchstabenpaare des Suchworts.
  // Kommen zu wenige Paare im Text vor, kann es kein Treffer sein – die teure Rechnung entfällt.
  const needed = m - 1 - 3 * max;
  if (needed > 0) {
    let found = 0;
    for (let i = 0; i < m - 1 && found < needed; i++) if (text.includes(word.slice(i, i + 2))) found++;
    if (found < needed) return max + 1;
  }
  // Drei Zeilen, immer wieder verwendet (schnell, auch bei 7.000 Lebensmitteln pro Tastendruck).
  // Zeile 0 ist überall 0, weil der Treffer an jeder Stelle des Textes beginnen darf.
  let prev2 = new Int32Array(n + 1);
  let prev = new Int32Array(n + 1);
  let cur = new Int32Array(n + 1);
  for (let i = 1; i <= m; i++) {
    cur[0] = i;
    let rowMin = i;
    const wc = word.charCodeAt(i - 1);
    const wp = i > 1 ? word.charCodeAt(i - 2) : -1;
    for (let j = 1; j <= n; j++) {
      const tc = text.charCodeAt(j - 1);
      let v = prev[j - 1] + (wc === tc ? 0 : 1);
      if (prev[j] + 1 < v) v = prev[j] + 1;
      if (cur[j - 1] + 1 < v) v = cur[j - 1] + 1;
      if (j > 1 && wp === tc && wc === text.charCodeAt(j - 2) && prev2[j - 2] + 1 < v) v = prev2[j - 2] + 1;
      cur[j] = v;
      if (v < rowMin) rowMin = v;
    }
    if (rowMin > max) return max + 1;
    const t = prev2;
    prev2 = prev;
    prev = cur;
    cur = t;
  }
  let best = max + 1;
  for (let j = 0; j <= n; j++) if (prev[j] < best) best = prev[j];
  return best;
}

/**
 * Gleich klingende Schreibweisen angleichen: „Broccoli“ = „Brokkoli“, „Photo“ = „Foto“, „Thunfisch“ ≈ „Tunfisch“.
 * „ch“ bleibt unangetastet (Milch, Kirsche).
 */
export function soundAlike(s: string): string {
  return s.replace(/ph/g, 'f').replace(/th/g, 't').replace(/c(?!h)/g, 'k');
}

/**
 * Passen alle Suchwörter – jedes exakt oder mit wenigen Tippfehlern? Ergebnis: Summe der Tippfehler, sonst null.
 * `key` = Name mit Leerzeichen, `compact` = ohne Leerzeichen.
 */
const alikeCache = new Map<string, string>();

export function fuzzyMatch(words: readonly string[], key: string, compact: string): number | null {
  let typos = 0;
  let alike: string | null = null;
  for (const w of words) {
    if (key.includes(w) || compact.includes(w)) continue;
    const max = allowedTypos(w);
    if (max === 0) return null;
    if (alike === null) {
      alike = alikeCache.get(compact) ?? soundAlike(compact);
      if (alikeCache.size < 20_000) alikeCache.set(compact, alike);
    }
    const t = typosInText(soundAlike(w), alike, max);
    if (t > max) return null;
    typos += t;
  }
  return typos;
}
