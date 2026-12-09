import * as DocumentPicker from 'expo-document-picker';

/** Web-Vorschau: nichts aufzuräumen – Downloads landen im Browser. */
export function clearSharedFiles(): void {}

/** Web-Vorschau: Datei als Download speichern. */
export async function shareTextFile(name: string, text: string, mimeType: string): Promise<void> {
  const url = URL.createObjectURL(new Blob([text], { type: mimeType }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function pickFile(types: string[] = ['*/*']): Promise<{ name: string; bytes: Uint8Array } | null> {
  const res = await DocumentPicker.getDocumentAsync({ type: types, multiple: false });
  if (res.canceled || !res.assets[0]) return null;
  const asset = res.assets[0];
  const buf = asset.file ? await asset.file.arrayBuffer() : await (await fetch(asset.uri)).arrayBuffer();
  return { name: asset.name, bytes: new Uint8Array(buf) };
}
