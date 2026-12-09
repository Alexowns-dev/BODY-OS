/**
 * Nährwert-Foto: Claude liest die Nährwerttabelle einer Packung ab, wenn ein Produkt in keiner Datenbank steht.
 * Hier liegt nur die reine Logik (Werkzeug-Beschreibung, Prüfung der Antwort) – mit Tests (label-reading.test.ts).
 * Die Werte landen nie ungesehen in der Liste: Sie füllen das Formular „Eigenes Lebensmittel“ vor, du bestätigst.
 */
import { formatGram, type FoodUnit, type Per100 } from './nutrition.ts';
import { jsonFormat } from './structured-output.ts';

export const LABEL_TOOL_NAME = 'naehrwerte_ablesen';

export const LABEL_SYSTEM = [
  'Du liest Nährwerttabellen von Lebensmittelverpackungen ab (deutsche bzw. EU-Kennzeichnung).',
  'Übernimm nur die Spalte pro 100 g bzw. pro 100 ml – nie die Werte pro Portion.',
  'Steht Energie nur in kJ, rechne kcal = kJ / 4,184. Bei „<0,5 g“ o. Ä. trage 0 ein.',
  'Erfinde nie Werte und rate nicht: Ist keine Nährwerttabelle zu sehen oder sind Zahlen nicht sicher lesbar, setze lesbar = false und nenne kurz den Grund.',
  'Ballaststoffe nur, wenn sie angegeben sind, sonst null. Name und Marke nur, wenn sie auf dem Foto stehen.',
  'Antworte ausschließlich im vorgegebenen JSON-Format.',
].join('\n');

export const LABEL_PROMPT = 'Lies die Nährwerte pro 100 g bzw. 100 ml von diesem Foto ab.';

const num = (description: string) => ({ type: ['number', 'null'], description });

/** Form der Antwort (als Werkzeug-Schema beschrieben, gesendet als strukturierte Antwort – siehe LABEL_FORMAT). */
export const LABEL_TOOL = {
  name: LABEL_TOOL_NAME,
  description: 'Gibt die abgelesenen Nährwerte pro 100 g bzw. 100 ml zurück – oder dass die Tabelle nicht lesbar ist.',
  input_schema: {
    type: 'object' as const,
    properties: {
      lesbar: { type: 'boolean', description: 'true nur, wenn eine Nährwerttabelle klar und sicher lesbar ist.' },
      grund: { type: ['string', 'null'], description: 'Nur bei lesbar = false: kurzer Grund, z. B. „unscharf“ oder „keine Tabelle“.' },
      name: { type: ['string', 'null'], description: 'Produktname, falls auf dem Foto zu sehen.' },
      marke: { type: ['string', 'null'], description: 'Marke, falls auf dem Foto zu sehen.' },
      bezug: { type: 'string', enum: ['100g', '100ml'], description: 'Worauf sich die Werte beziehen.' },
      kcal: num('Energie in kcal pro 100 g/ml.'),
      protein: num('Eiweiß in g pro 100 g/ml.'),
      kohlenhydrate: num('Kohlenhydrate in g pro 100 g/ml.'),
      fett: num('Fett in g pro 100 g/ml.'),
      ballaststoffe: num('Ballaststoffe in g pro 100 g/ml, null wenn nicht angegeben.'),
      portion: num('Portionsgröße in g bzw. ml, falls angegeben.'),
      packung: num('Füllmenge der Packung in g bzw. ml, falls lesbar.'),
    },
    required: ['lesbar'],
  },
};

/** Strukturierte Antwort: Claude antwortet garantiert als JSON in genau dieser Form. */
export const LABEL_FORMAT = jsonFormat(LABEL_TOOL.input_schema);

export type LabelReading =
  | {
      ok: true;
      name: string | null;
      brand: string | null;
      unit: FoodUnit;
      per100: Per100;
      portions: { label: string; grams: number }[];
      /** Hinweis, wenn die Zahlen nicht ganz zusammenpassen – nur Hinweis, nichts wird geändert. */
      warning: string | null;
    }
  | { ok: false; reason: string };

const finite = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const text = (v: unknown): string | null => (typeof v === 'string' && v.trim().length >= 2 ? v.trim().slice(0, 80) : null);
const round1 = (n: number) => Math.round(n * 10) / 10;

/** Prüft die Antwort: nur mögliche Werte, sonst lieber „nicht lesbar“ als falsche Zahlen. */
export function parseLabelReading(input: unknown): LabelReading {
  const r = (input ?? {}) as Record<string, unknown>;
  if (r.lesbar !== true) {
    return { ok: false, reason: text(r.grund) ?? 'Die Nährwerttabelle war nicht sicher lesbar.' };
  }
  const [kcal, protein, carbs, fat] = [r.kcal, r.protein, r.kohlenhydrate, r.fett].map(finite);
  if (kcal === null || protein === null || carbs === null || fat === null) {
    return { ok: false, reason: 'Nicht alle Werte (Kalorien, Eiweiß, Kohlenhydrate, Fett) waren lesbar.' };
  }
  const fiberRaw = finite(r.ballaststoffe);
  const values = [kcal, protein, carbs, fat, fiberRaw ?? 0];
  if (values.some((v) => v < 0) || kcal > 950 || Math.max(protein, carbs, fat, fiberRaw ?? 0) > 100 || protein + carbs + fat > 101) {
    return { ok: false, reason: 'Die gelesenen Werte sind so nicht möglich – vermutlich verlesen.' };
  }
  const unit: FoodUnit = r.bezug === '100ml' ? 'ml' : 'g';
  const portions: { label: string; grams: number }[] = [];
  const portion = finite(r.portion);
  const pack = finite(r.packung);
  if (portion !== null && portion > 0 && portion <= 5000) {
    portions.push({ label: `1 Portion (${formatGram(portion)} ${unit})`, grams: round1(portion) });
  }
  if (pack !== null && pack > 0 && pack <= 5000 && pack !== portion) {
    portions.push({ label: `Ganze Packung (${formatGram(pack)} ${unit})`, grams: round1(pack) });
  }
  const per100: Per100 = { kcal: Math.round(kcal), protein: round1(protein), carbs: round1(carbs), fat: round1(fat), fiber: fiberRaw === null ? null : round1(fiberRaw) };
  return { ok: true, name: text(r.name), brand: text(r.marke), unit, per100, portions, warning: energyWarning(per100) };
}

/**
 * Passen Kalorien und Makros zusammen (4/4/9, Ballaststoffe 2 kcal)? Abweichungen kommen vor (Alkohol, Zuckeralkohole),
 * deshalb nur ein Hinweis zum Nachsehen – ab 25 % bzw. mindestens 30 kcal Unterschied.
 */
export function energyWarning(p: Per100): string | null {
  const expected = p.protein * 4 + p.carbs * 4 + p.fat * 9 + (p.fiber ?? 0) * 2;
  return Math.abs(expected - p.kcal) > Math.max(30, p.kcal * 0.25)
    ? `Kalorien und Makros passen nicht ganz zusammen (gelesen ${p.kcal} kcal, aus den Makros ca. ${Math.round(expected)}). Bitte kurz mit der Packung vergleichen.`
    : null;
}
