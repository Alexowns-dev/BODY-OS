/**
 * Regionale und andere Schreibweisen für dieselbe Sache („Semmel“ = „Brötchen“, „Topfen“ = „Quark“).
 * Bewusst kurz und nur Eindeutiges: Jedes Ziel steht so im Bundeslebensmittelschlüssel (geprüft in den Tests),
 * mehrdeutige Wörter fehlen absichtlich (Berliner „Pfannkuchen“ ist dort ein Krapfen, sonst ein Eierkuchen).
 * Schreibweise wie in der Suche: klein, ä→a, ö→o, ü→u, ß→ss.
 */
const GROUPS: readonly (readonly [target: string, variants: readonly string[]])[] = [
  ['brotchen', ['semmel', 'semmeln', 'schrippe', 'schrippen', 'weck', 'weckle', 'wecken', 'weckli', 'rundstuck', 'rundstucke', 'schrippchen']],
  ['hahnchen', ['hendl', 'huhnchen', 'broiler', 'poulet', 'chicken']],
  ['quark', ['topfen']],
  ['tomate', ['paradeiser', 'paradeisser']],
  ['kartoffel', ['erdapfel', 'grumbeere', 'potato']],
  ['blumenkohl', ['karfiol']],
  ['aprikose', ['marille', 'marillen']],
  ['sahne', ['obers', 'schlagobers', 'schlagrahm']],
  ['hackfleisch', ['gehacktes', 'faschiertes', 'faschierte', 'hack']],
  ['frikadelle', ['bulette', 'buletten', 'fleischpflanzerl', 'fleischkuchle', 'fleischklops', 'fleischlaberl', 'frikadellen']],
  ['berliner', ['kreppel', 'krappen']],
  ['pfannkuchen', ['palatschinke', 'palatschinken', 'crepe', 'crepes']],
  ['karotte', ['mohrrube', 'mohrruben', 'ruebli', 'rubli']],
  ['rotkohl', ['blaukraut', 'rotkraut']],
  ['pilze', ['schwammerl', 'schwammerln']],
  ['pommes', ['fritten', 'fritte', 'pommesfrites']],
  ['orange', ['apfelsine', 'apfelsinen']],
  ['johannisbeere', ['ribisel', 'ribiseln']],
  ['pute', ['truthahn', 'turkey']],
  ['joghurt', ['yoghurt', 'yogurt', 'jogurt']],
  ['brezel', ['brezn', 'brezen', 'bretzel', 'brezl']],
  ['mais', ['kukuruz']],
  ['musli', ['muesli']],
];

const TO_TARGET = new Map<string, string>(GROUPS.flatMap(([target, variants]) => variants.filter((v) => v !== target).map((v) => [v, target] as const)));

/** Alle Ziele – für den Test, dass jedes im BLS vorkommt. */
export const SYNONYM_TARGETS: readonly string[] = GROUPS.map(([t]) => t);

/** Das übliche Wort für ein Suchwort, sonst null. Nur ganze Wörter: „Weckmann“ wird nicht zu „Brötchenmann“. */
export function synonymFor(word: string): string | null {
  return TO_TARGET.get(word) ?? null;
}

/**
 * Suchwörter mit üblichen Wörtern statt regionaler („semmel“ → „brotchen“). null, wenn kein Wort eine
 * andere Schreibweise hat.
 */
export function withSynonyms(words: readonly string[]): string[] | null {
  let changed = false;
  const out = words.map((w) => {
    const t = synonymFor(w);
    if (t) changed = true;
    return t ?? w;
  });
  return changed ? out : null;
}
