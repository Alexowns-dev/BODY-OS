import * as DocumentPicker from 'expo-document-picker';
import { Directory, File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';

/** Geteilte Dateien (Sicherung, CSV) liegen in einem eigenen Ordner im Cache – so lassen sie sich vollständig entfernen. */
function shareDir(): Directory {
  return new Directory(Paths.cache, 'teilen');
}

/**
 * Entfernt früher geteilte Dateien (sie enthalten deine Daten). Läuft beim App-Start und vor jedem neuen Teilen –
 * nicht direkt nach dem Teilen, weil AirDrop oder Mail die Datei dann womöglich noch lesen.
 */
export function clearSharedFiles(): void {
  try {
    const dir = shareDir();
    if (dir.exists) dir.delete();
    // Ältere App-Versionen legten die Dateien direkt in den Cache.
    for (const item of Paths.cache.list()) {
      if (item instanceof File && /^BODY-OS-.+\.(json|csv)$/.test(item.name)) item.delete();
    }
  } catch {
    // Aufräumen ist nie kritisch.
  }
}

/**
 * Datei teilen über das iPhone-Teilen-Menü („In Dateien sichern“ → iCloud Drive, AirDrop, Mail …).
 * Die Datei liegt nur bis zum nächsten Teilen bzw. App-Start im Cache der App; BODY OS selbst lädt nichts hoch.
 */
export async function shareTextFile(name: string, text: string, mimeType: string): Promise<void> {
  clearSharedFiles();
  const dir = shareDir();
  dir.create({ intermediates: true, idempotent: true });
  const file = new File(dir, name);
  file.create();
  await file.write(text);
  if (!(await Sharing.isAvailableAsync())) throw new Error('Teilen ist auf diesem Gerät nicht verfügbar.');
  await Sharing.shareAsync(file.uri, {
    mimeType,
    UTI: mimeType === 'application/json' ? 'public.json' : 'public.comma-separated-values-text',
    dialogTitle: name,
  });
}

/** Datei auswählen (Dateien-App, iCloud Drive …). null = abgebrochen. */
export async function pickFile(types: string[] = ['*/*']): Promise<{ name: string; bytes: Uint8Array } | null> {
  const res = await DocumentPicker.getDocumentAsync({ type: types, copyToCacheDirectory: true, multiple: false });
  if (res.canceled || !res.assets[0]) return null;
  const asset = res.assets[0];
  const copy = new File(asset.uri);
  const bytes = await copy.bytes();
  // Die Kopie im Cache wird nicht mehr gebraucht – gelesen ist gelesen.
  try {
    copy.delete();
  } catch {
    // Nicht kritisch.
  }
  return { name: asset.name, bytes };
}
