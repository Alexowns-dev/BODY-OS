/// <reference types="node" />
// Nur für Tests: echtes SQLite (node:sqlite) hinter der Db-Schnittstelle.
import { DatabaseSync } from 'node:sqlite';

import { migrate, type MigratableDb } from './migrations.ts';
import type { Db, SqlParam } from './types.ts';

export async function createTestDb(): Promise<Db & { raw: DatabaseSync }> {
  const raw = new DatabaseSync(':memory:');
  const db: Db & MigratableDb & { raw: DatabaseSync } = {
    raw,
    async execAsync(sql) {
      raw.exec(sql);
    },
    async runAsync(sql, params: SqlParam[] = []) {
      const r = raw.prepare(sql).run(...params);
      return { changes: Number(r.changes), lastInsertRowId: Number(r.lastInsertRowid) };
    },
    async getFirstAsync<T>(sql: string, params: SqlParam[] = []) {
      return (raw.prepare(sql).get(...params) as T | undefined) ?? null;
    },
    async getAllAsync<T>(sql: string, params: SqlParam[] = []) {
      return raw.prepare(sql).all(...params) as T[];
    },
    async withTransactionAsync(task) {
      raw.exec('BEGIN');
      try {
        await task();
        raw.exec('COMMIT');
      } catch (e) {
        raw.exec('ROLLBACK');
        throw e;
      }
    },
  };
  await migrate(db);
  return db;
}
