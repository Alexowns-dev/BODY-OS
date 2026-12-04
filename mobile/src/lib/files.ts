import * as DocumentPicker from 'expo-document-picker';
import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';

/**
 * Datei teilen über das iPhone-Teilen-Menü („In Dateien sichern“ → iCloud Drive, AirDrop, Mail …).
 * Die Datei liegt nur kurz im Cache der App; BODY OS selbst lädt nichts hoch.
 */
export async function shareTextFile(name: string, text: string, mimeType: string): Promise<void> {
  const file = new File(Paths.cache, name);
  if (file.exists) file.delete();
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
  const bytes = await new File(asset.uri).bytes();
  return { name: asset.name, bytes };
}
