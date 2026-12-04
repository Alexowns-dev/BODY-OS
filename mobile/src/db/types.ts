export type SqlParam = string | number | null;

/**
 * Teilmenge von expo-sqlites SQLiteDatabase, die alle Repositories nutzen.
 * Der Node-Testadapter (test-db.ts) implementiert dieselbe Schnittstelle.
 */
export interface Db {
  execAsync(sql: string): Promise<void>;
  runAsync(sql: string, params: SqlParam[]): Promise<{ changes: number; lastInsertRowId: number }>;
  getFirstAsync<T>(sql: string, params: SqlParam[]): Promise<T | null>;
  getAllAsync<T>(sql: string, params: SqlParam[]): Promise<T[]>;
  withTransactionAsync(task: () => Promise<void>): Promise<void>;
}
