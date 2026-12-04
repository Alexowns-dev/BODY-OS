import * as DocumentPicker from 'expo-document-picker';
import { File } from 'expo-file-system';
import { Platform } from 'react-native';

import type { Db } from '@/db';
import { importWeights } from '@/db/weights';
import { parseWeightCsv } from '@/domain/weight';

export type ImportResult = { added: number; existing: number; skipped: number };

/**
 * Gewichts-CSV auswählen (z. B. Happy-Scale-Export aus Dateien/iCloud) und importieren.
 * null = abgebrochen. Fehler kommen als verständliche Meldung.
 */
export async function pickAndImportWeights(db: Db): Promise<ImportResult | null> {
  const result = await DocumentPicker.getDocumentAsync({
    type: ['text/csv', 'text/comma-separated-values', 'text/plain', 'public.comma-separated-values-text'],
    copyToCacheDirectory: true,
  });
  if (result.canceled || result.assets.length === 0) return null;
  const asset = result.assets[0];

  const text =
    Platform.OS === 'web' && asset.file ? await asset.file.text() : await new File(asset.uri).text();

  const { rows, skipped } = parseWeightCsv(text);
  if (rows.length === 0) throw new Error('In der Datei wurden keine Gewichtswerte gefunden.');
  const { added, existing } = await importWeights(db, rows);
  return { added, existing, skipped };
}

export function describeImport(r: ImportResult): string {
  const parts = [`${r.added} ${r.added === 1 ? 'Messung' : 'Messungen'} importiert`];
  if (r.existing > 0) parts.push(`${r.existing} schon vorhanden`);
  if (r.skipped > 0) parts.push(`${r.skipped} Zeilen unlesbar`);
  return `${parts.join(' · ')}.`;
}
