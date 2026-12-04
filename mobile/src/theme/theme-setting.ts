import { Appearance, Platform } from 'react-native';

export type ThemePref = 'dark' | 'light' | 'system';
const KEY = 'bodyos-theme';

const isPref = (v: unknown): v is ThemePref => v === 'dark' || v === 'light' || v === 'system';

function storage(): { get(): string | null; set(v: string): void } {
  if (Platform.OS === 'web') {
    return {
      get: () => (typeof localStorage === 'undefined' ? null : localStorage.getItem(KEY)),
      set: (v) => localStorage.setItem(KEY, v),
    };
  }
  // Kleiner Schlüssel-Wert-Speicher von expo-sqlite – synchron, damit das Design schon vor dem ersten Bild steht.
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { Storage } = require('expo-sqlite/kv-store') as typeof import('expo-sqlite/kv-store');
  return { get: () => Storage.getItemSync(KEY), set: (v) => Storage.setItemSync(KEY, v) };
}

/** Gewähltes Design; Standard ist Dunkel (die Marke). */
export function getThemePref(): ThemePref {
  try {
    const v = storage().get();
    return isPref(v) ? v : 'dark';
  } catch {
    return 'dark';
  }
}

/** Design anwenden: iPhone sofort, Browser-Vorschau lädt neu. */
export function applyThemePref(pref: ThemePref): void {
  if (Platform.OS === 'web') return;
  Appearance.setColorScheme(pref === 'system' ? 'unspecified' : pref);
}

export function setThemePref(pref: ThemePref): void {
  try {
    storage().set(pref);
  } catch {
    // Speichern ist nicht kritisch – das Design gilt dann bis zum nächsten Start.
  }
  if (Platform.OS === 'web') {
    window.location.reload();
    return;
  }
  applyThemePref(pref);
}
