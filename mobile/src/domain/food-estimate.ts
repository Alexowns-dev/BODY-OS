/**
 * KI-Schätzung aus der Suche: Steht etwas in keiner Datenbank („Weckmann“), schätzt Claude typische Nährwerte
 * pro 100 g. Es geht nur der Suchbegriff raus – keine deiner Daten. Die Werte landen nie ungesehen in der Liste:
 * Sie füllen das Formular „Eigenes Lebensmittel“ vor (wie beim Nährwert-Foto), du prüfst und speicherst.
 * Hier liegt nur die reine Logik – mit Tests (food-estimate.test.ts).
 */
import { parseLabelReading, type LabelReading } from './label-reading.ts';
import { jsonFormat } from './structured-output.ts';

export const ESTIMATE_TOOL_NAME = 'naehrwerte_schaetzen';

export const ESTIMATE_SYSTEM = [
  'Du schätzt typische Nährwerte von Lebensmitteln und Gerichten, wie sie in Deutschland üblich sind.',
  'Gib Durchschnittswerte pro 100 g an (bei Getränken pro 100 ml) – keine Werte pro Portion.',
  'Bei Marken oder Fertigprodukten nimm Werte vergleichbarer Produkte, wenn du das genaue nicht kennst.',
  'Ist der Begriff kein Lebensmittel oder zu unklar für eine sinnvolle Schätzung, setze bekannt = false und nenne kurz den Grund.',
  'Name: so, wie man ihn in einer Lebensmittelliste schreibt (Großschreibung, ohne Mengenangabe).',
  'Portion: eine übliche Menge in g bzw. ml (z. B. ein Stück, ein Teller), sonst null.',
  'Antworte ausschließlich im vorgegebenen JSON-Format.',
].join('\n');

/** Der Suchbegriff, gekürzt und ohne Zeilenumbrüche – mehr geht nicht raus. */
export function estimatePrompt(term: string): string {
  const clean = term.replace(/\s+/g, ' ').trim().slice(0, 80);
  return `Schätze die typischen Nährwerte für: „${clean}“`;
}

const num = (description: string) => ({ type: ['number', 'null'], description });

export const ESTIMATE_TOOL = {
  name: ESTIMATE_TOOL_NAME,
  description: 'Gibt geschätzte typische Nährwerte pro 100 g bzw. 100 ml zurück – oder dass keine sinnvolle Schätzung möglich ist.',
  input_schema: {
    type: 'object' as const,
    properties: {
      bekannt: { type: 'boolean', description: 'true, wenn eine sinnvolle Schätzung möglich ist.' },
      grund: { type: ['string', 'null'], description: 'Nur bei bekannt = false: kurzer Grund.' },
      name: { type: ['string', 'null'], description: 'Name des Lebensmittels für die Liste.' },
      bezug: { type: 'string', enum: ['100g', '100ml'], description: 'Worauf sich die Werte beziehen.' },
      kcal: num('Energie in kcal pro 100 g/ml.'),
      protein: num('Eiweiß in g pro 100 g/ml.'),
      kohlenhydrate: num('Kohlenhydrate in g pro 100 g/ml.'),
      fett: num('Fett in g pro 100 g/ml.'),
      ballaststoffe: num('Ballaststoffe in g pro 100 g/ml, null wenn unklar.'),
      portion: num('Übliche Portion in g bzw. ml, null wenn es keine typische gibt.'),
    },
    required: ['bekannt'],
  },
};

/** Strukturierte Antwort: Claude antwortet garantiert als JSON in genau dieser Form. */
export const ESTIMATE_FORMAT = jsonFormat(ESTIMATE_TOOL.input_schema);

/**
 * Prüft die Antwort wie beim Nährwert-Foto (nur mögliche Werte) – Ergebnis hat dieselbe Form, damit das Formular
 * sie genauso vorausfüllt. Name fehlt → der Suchbegriff.
 */
export function parseFoodEstimate(input: unknown, term: string): LabelReading {
  const r = (input ?? {}) as Record<string, unknown>;
  if (r.bekannt !== true) {
    const why = typeof r.grund === 'string' && r.grund.trim() ? r.grund.trim().slice(0, 120) : 'Dazu gibt es keine verlässliche Schätzung.';
    return { ok: false, reason: why };
  }
  const read = parseLabelReading({ ...r, lesbar: true, marke: null, packung: null });
  if (!read.ok) return { ok: false, reason: 'Die geschätzten Werte passen nicht zusammen. Versuch einen genaueren Begriff.' };
  const name = read.name ?? (term.trim().slice(0, 80) || null);
  // Portion steht schon als „1 Portion (x g)“ drin – so wie das Formular sie erwartet.
  const portions = read.portions.filter((p) => p.grams > 0 && p.grams <= 2000);
  // Der Hinweis „Kalorien und Makros passen nicht“ ist fürs Ablesen gedacht (vergleiche mit der Packung) –
  // bei einer Schätzung gibt es keine Packung zum Vergleichen; Alkohol erklärt solche Abweichungen ohnehin oft.
  return { ...read, name, portions, warning: null };
}

/** Kurzer Text fürs Formular, damit klar ist, woher die Zahlen kommen. */
export function estimateNote(unit: 'g' | 'ml'): string {
  return `Typische Werte pro 100 ${unit} – grob, aber besser als nichts. Hast du die Packung, nimm lieber deren Werte.`;
}
