import { useSQLiteContext } from 'expo-sqlite';

import type { Db } from './types';

export { DEFAULT_REST_SECONDS, LOCAL_USER_ID } from './constants';
export { LATEST_VERSION, migrate } from './migrations';
export type { Db } from './types';

export const DB_NAME = 'bodyos.db';

/** Datenbank im React-Baum. expo-sqlites SQLiteDatabase erfüllt die Db-Schnittstelle. */
export function useDb(): Db {
  return useSQLiteContext();
}
