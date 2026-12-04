import { Platform } from 'react-native';

/**
 * Kleiner synchroner Schlüssel-Wert-Speicher für App-Einstellungen (nicht für Gesundheitsdaten –
 * die liegen in SQLite). iPhone: expo-sqlite/kv-store, Web-Vorschau: localStorage.
 */
export const kv = {
  get(key: string): string | null {
    try {
      if (Platform.OS === 'web') return typeof localStorage === 'undefined' ? null : localStorage.getItem(key);
      return nativeStore().getItemSync(key);
    } catch {
      return null;
    }
  },
  set(key: string, value: string): void {
    try {
      if (Platform.OS === 'web') localStorage.setItem(key, value);
      else nativeStore().setItemSync(key, value);
    } catch {
      // Nicht kritisch.
    }
  },
};

function nativeStore() {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  return (require('expo-sqlite/kv-store') as typeof import('expo-sqlite/kv-store')).Storage;
}
