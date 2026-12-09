/**
 * Strukturierte Antworten von Claude (`output_config.format`): Die Antwort ist garantiert JSON nach diesem Schema.
 * Ersetzt die erzwungene Werkzeug-Nutzung (`tool_choice: tool`), die Sonnet 5.5 mit HTTP 400 ablehnt.
 * Die API verlangt `additionalProperties: false`; „Zahl oder nichts“ steht als anyOf, alle Felder sind Pflicht
 * (fehlende Werte kommen als null) – so liest der Parser immer dieselbe Form.
 */

type Prop = { type: string | readonly string[]; description?: string; enum?: readonly string[] };
type ObjectSchema = { type: 'object'; properties: Record<string, Prop>; required?: readonly string[] };

export type JsonSchemaFormat = { type: 'json_schema'; schema: Record<string, unknown> };

/** Werkzeug-Schema (type: ['number', 'null'] …) → Schema für strukturierte Antworten. */
export function jsonFormat(schema: ObjectSchema): JsonSchemaFormat {
  const properties: Record<string, unknown> = {};
  for (const [key, p] of Object.entries(schema.properties)) {
    const types = typeof p.type === 'string' ? [p.type] : [...p.type];
    const base = { ...(p.description ? { description: p.description } : {}) };
    const one = (t: string) => (t === 'string' && p.enum ? { type: t, enum: [...p.enum] } : { type: t });
    properties[key] = types.length === 1 ? { ...base, ...one(types[0]) } : { ...base, anyOf: types.map(one) };
  }
  return {
    type: 'json_schema',
    schema: { type: 'object', properties, required: Object.keys(schema.properties), additionalProperties: false },
  };
}

/** Text der Antwort → Objekt; null, wenn es kein JSON-Objekt ist. */
export function parseJsonObject(text: string): Record<string, unknown> | null {
  try {
    const v: unknown = JSON.parse(text);
    return v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}
