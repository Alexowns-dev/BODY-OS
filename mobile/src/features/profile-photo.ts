import { File, Paths } from 'expo-file-system';
import * as ImagePicker from 'expo-image-picker';
import { useSyncExternalStore } from 'react';
import { Platform } from 'react-native';

import { kv } from '@/lib/kv';

/**
 * Profilbild: ein Foto aus der Fotos-App (rund angezeigt, mittig gefüllt). Es liegt nur auf diesem iPhone
 * (Dokumente-Ordner der App), wird nirgends hochgeladen und gehört nicht zur Sicherung.
 * Im Speicher steht nur der Dateiname – der Pfad zum App-Ordner kann sich bei Updates ändern.
 * Web-Vorschau: das Bild als Daten-URL im localStorage.
 */

const KEY = 'bodyos-profile-photo';
const listeners = new Set<() => void>();
let current: string | null | undefined;

function uriOf(stored: string | null): string | null {
  if (!stored) return null;
  if (Platform.OS === 'web') return stored;
  try {
    const file = new File(Paths.document, stored);
    return file.exists ? file.uri : null;
  } catch {
    return null;
  }
}

export function getProfilePhoto(): string | null {
  if (current === undefined) current = uriOf(kv.get(KEY));
  return current;
}

function setStored(stored: string | null): void {
  const old = kv.get(KEY);
  kv.set(KEY, stored ?? '');
  if (old && old !== stored && Platform.OS !== 'web') {
    try {
      const f = new File(Paths.document, old);
      if (f.exists) f.delete();
    } catch {
      // Altes Bild bleibt liegen – nicht schlimm.
    }
  }
  current = uriOf(stored);
  listeners.forEach((l) => l());
}

/**
 * Fotos-App öffnen, speichern. false = abgebrochen.
 * Ohne Zuschneiden: Damit nutzt iOS die moderne Fotoauswahl, die sofort aufgeht – mit Zuschneiden käme der alte
 * Dialog, der bei großer Mediathek Sekunden lädt. Die runde Anzeige füllt mittig, ein Quadrat braucht es nicht.
 */
export async function pickProfilePhoto(): Promise<boolean> {
  const res = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ['images'],
    quality: 0.7,
    base64: Platform.OS === 'web',
  });
  const asset = res.canceled ? null : res.assets[0];
  if (!asset) return false;
  if (Platform.OS === 'web') {
    setStored(asset.base64 ? `data:${asset.mimeType ?? 'image/jpeg'};base64,${asset.base64}` : asset.uri);
    return true;
  }
  const bytes = await new File(asset.uri).bytes();
  const name = `profilbild-${Date.now()}.jpg`;
  const target = new File(Paths.document, name);
  target.create();
  target.write(bytes);
  setStored(name);
  return true;
}

export function removeProfilePhoto(): void {
  setStored(null);
}

/** Profilbild als Hook – „Heute“ zeigt ein neues Bild sofort. null = keins gewählt. */
export function useProfilePhoto(): string | null {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    getProfilePhoto,
  );
}
