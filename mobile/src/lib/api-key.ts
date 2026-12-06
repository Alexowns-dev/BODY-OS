import * as SecureStore from 'expo-secure-store';

/**
 * Dein persönlicher Anthropic-Schlüssel – nur im iOS-Schlüsselbund dieses Geräts.
 * Nicht in iCloud-Backups, nicht in der Datensicherung, nie im Code.
 */
const ITEM = 'bodyos.anthropic-api-key';
const OPTIONS: SecureStore.SecureStoreOptions = { keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY };

export async function getApiKey(): Promise<string | null> {
  try {
    return await SecureStore.getItemAsync(ITEM, OPTIONS);
  } catch {
    return null;
  }
}

export async function setApiKey(key: string): Promise<void> {
  await SecureStore.setItemAsync(ITEM, key, OPTIONS);
}

export async function deleteApiKey(): Promise<void> {
  await SecureStore.deleteItemAsync(ITEM, OPTIONS);
}
