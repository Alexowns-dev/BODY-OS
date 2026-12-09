import { Platform } from 'react-native';

import { parseOffProduct, type FoodDraft } from '@/domain/nutrition';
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

/** Produktsuche (Marken & Fertigprodukte). Leere Liste bei keinem Treffer. */
export async function searchOff(query: string, signal?: AbortSignal): Promise<FoodDraft[]> {
  const url = `https://search.openfoodfacts.org/search?q=${encodeURIComponent(query)}&langs=de&page_size=25&fields=${FIELDS}`;
  const json = await getJson(url, signal);
  if (!json) return [];
  const hits = Array.isArray(json.hits) ? (json.hits as Record<string, unknown>[]) : [];
  return hits.map(parseOffProduct).filter((d): d is FoodDraft => d !== null);
}

/** Produkt per Barcode. null = unbekannt oder ohne Nährwerte. */
export async function fetchOffProduct(barcode: string, signal?: AbortSignal): Promise<FoodDraft | null> {
  const clean = barcode.replace(/\D/g, '');
  if (clean.length < 6) return null;
  const json = await getJson(`https://world.openfoodfacts.org/api/v2/product/${clean}?fields=${FIELDS}`, signal);
  if (!json || json.status !== 1 || typeof json.product !== 'object' || json.product === null) return null;
  const draft = parseOffProduct(json.product as Record<string, unknown>);
  return draft ? { ...draft, barcode: draft.barcode ?? clean } : null;
}
