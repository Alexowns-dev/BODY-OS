import { useSQLiteContext } from 'expo-sqlite';

export { LATEST_VERSION, migrate } from './migrations';

export const DB_NAME = 'bodyos.db';

/**
 * Lokale Nutzerkennung bis zur Anmeldung (Schritt 4). Beim ersten Login werden
 * alle Zeilen mit dieser ID der echten Supabase-User-ID zugeordnet.
 */
export const LOCAL_USER_ID = 'local';

export const useDb = useSQLiteContext;
