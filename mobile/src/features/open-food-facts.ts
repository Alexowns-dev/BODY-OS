import { Platform } from 'react-native';

import { barcodeVariants } from '@/domain/barcode';
import { cleanBrand, parseOffProduct, type FoodDraft } from '@/domain/nutrition';
import { cleanOffQuery, FEW_OFF_HITS, offFallbackQueries, rankOffHits } from '@/domain/off-search';
import { fetchJson } from '@/lib/fetch-json';

/**
 * Open Food Facts: freie Lebensmitteldatenbank (Barcodes, Marken). Es werden nur
 * Suchbegriffe bzw. Barcodes gesendet – keine persönlichen Daten.
 */
const HEADERS: Record<string, string> =
  Platform.OS === 'web' ? {} : { 'User-Agent': 'BODY-OS/0.1 (private Fitness-App)' };

const FIELDS = [
  'code,product_name,product_name_de,brands,nutriments',
  // Mengen und Einheit – damit Getränke in ml und mit ganzer Dose/Flasche erscheinen.
  'serving_quantity,serving_quantity_unit,serving_size,quantity,product_quantity,product_quantity_unit,nutrition_data_per,categories_tags',
].join(',');

async function getJson(url: string, signal?: AbortSignal): Promise<Record<string, unknown> | null> {
  // Mit Zeitlimit: Ohne Netz (z. B. im Keller-Gym) kommt nach 10 s eine klare Meldung statt endlosem Laden.
  const { status, json } = await fetchJson(url, { service: 'Open Food Facts', headers: HEADERS, signal });
  // 404 = Produkt unbekannt – das ist eine Antwort, kein Verbindungsproblem.
  if (status === 404) return null;
  if (status < 200 || status >= 300) throw new Error(`Open Food Facts antwortet nicht (${status}).`);
  return json;
}

const products = (list: unknown): FoodDraft[] =>
  Array.isArray(list) ? (list as Record<string, unknown>[]).map(parseOffProduct).filter((d): d is FoodDraft => d !== null) : [];

/** Schnelle Suche (für die Eingabe gedacht). Etwa die Hälfte der Treffer hat keine Nährwerte – daher 50. */
async function quickSearch(query: string, size: number, signal?: AbortSignal): Promise<FoodDraft[]> {
  const url = `https://search.openfoodfacts.org/search?q=${encodeURIComponent(query)}&langs=de&page_size=${size}&fields=${FIELDS}`;
  const json = await getJson(url, signal);
  return json ? products(json.hits) : [];
}

/**
 * Klassische Suche: findet Marke + Produkt („Milbona Skyr“) zuverlässig, ist aber langsamer, begrenzt
 * (rund 10 Anfragen pro Minute) und manchmal überlastet – deshalb nur als Ergänzung bei wenigen Treffern.
 */
async function classicSearch(query: string, signal?: AbortSignal): Promise<FoodDraft[]> {
  const url = `https://world.openfoodfacts.org/cgi/search.pl?search_terms=${encodeURIComponent(query)}&search_simple=1&action=process&json=1&page_size=40&fields=${FIELDS}`;
  const json = await getJson(url, signal);
  return json ? products(json.products) : [];
}

/**
 * Produktsuche (Marken & Fertigprodukte). Leere Liste bei keinem Treffer.
 * Findet die schnelle Suche wenig, fragt die App zusätzlich wortweise, in anderen Schreibweisen und über die
 * klassische Suche nach (siehe off-search.ts). Fehler dieser Zusatzanfragen bleiben still – es zählt die erste.
 */
export async function searchOff(query: string, signal?: AbortSignal): Promise<FoodDraft[]> {
  const clean = cleanOffQuery(query);
  if (!clean) return [];
  const first = await quickSearch(clean, 50, signal);
  if (first.length >= FEW_OFF_HITS) return rankOffHits(query, [first]);
  const quiet = (p: Promise<FoodDraft[]>) => p.catch(() => [] as FoodDraft[]);
  const more = await Promise.all([
    ...offFallbackQueries(query).map((q) => quiet(quickSearch(q, q.includes(' OR ') ? 100 : 50, signal))),
    quiet(classicSearch(clean, signal)),
  ]);
  return rankOffHits(query, [first, ...more]);
}

/** Barcode-Abfrage. `name`/`brand` auch, wenn Nährwerte fehlen – dann ist das Formular schon halb ausgefüllt. */
export type OffLookup = { draft: FoodDraft | null; name: string | null; brand: string | null };

async function lookupCode(code: string, signal?: AbortSignal): Promise<OffLookup | null> {
  const json = await getJson(`https://world.openfoodfacts.org/api/v2/product/${code}?fields=${FIELDS}`, signal);
  if (!json || json.status !== 1 || typeof json.product !== 'object' || json.product === null) return null;
  const p = json.product as Record<string, unknown>;
  const draft = parseOffProduct(p);
  const text = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, 80) : null);
  return {
    draft: draft ? { ...draft, barcode: draft.barcode ?? code } : null,
    name: draft?.name ?? text(p.product_name_de) ?? text(p.product_name),
    brand: draft?.brand ?? cleanBrand(p.brands),
  };
}

/**
 * Produkt per Barcode – unbekannt, probiert die App auch die andere US-Form desselben Codes (UPC-E/UPC-A).
 * null = in keiner Form bekannt.
 */
export async function lookupOffBarcode(barcode: string, signal?: AbortSignal): Promise<OffLookup | null> {
  const clean = barcode.replace(/\D/g, '');
  if (clean.length < 6) return null;
  const found = await lookupCode(clean, signal);
  if (found?.draft) return found;
  for (const other of barcodeVariants(clean)) {
    const alt = await lookupCode(other, signal);
    // Unter dem gescannten Code speichern – so findet ihn der nächste Scan direkt in deiner Liste.
    if (alt?.draft) return { ...alt, draft: { ...alt.draft, barcode: clean } };
    if (!found && alt) return alt;
  }
  return found;
}

/** Produkt per Barcode. null = unbekannt oder ohne Nährwerte. */
export async function fetchOffProduct(barcode: string, signal?: AbortSignal): Promise<FoodDraft | null> {
  return (await lookupOffBarcode(barcode, signal))?.draft ?? null;
}
