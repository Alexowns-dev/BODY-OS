/// <reference types="node" />
/**
 * Datenbank über alle Versionen: Für JEDE frühere App-Version wird eine Datenbank mit Daten gefüllt und dann
 *  1. auf den neuesten Stand gebracht – nichts darf verloren gehen oder sich verändern,
 *  2. als Sicherung der alten Version in eine neue App wiederhergestellt – Ergebnis muss identisch sein,
 *  3. neu gesichert und wiederhergestellt – exakt gleiche Daten.
 */
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { describe, it } from 'node:test';

import { BACKUP_TABLES, createBackup, createRescueBackup, parseBackup, restoreBackup, type Backup } from './backup.ts';
import { LATEST_VERSION, migrate, migrations, type MigratableDb } from './migrations.ts';
import { createTestDb } from './test-db.ts';
import type { Db, SqlParam } from './types.ts';

/** Echtes SQLite hinter der Db-Schnittstelle – ohne automatische Migration. */
function rawDb(): Db & MigratableDb & { raw: DatabaseSync } {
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
  return db;
}

/** Datenbank genau so, wie Version `v` der App sie hinterlassen hätte. */
function dbAtVersion(v: number) {
  const db = rawDb();
  db.raw.exec('PRAGMA foreign_keys = ON;');
  for (let i = 0; i < v; i++) db.raw.exec(`BEGIN; ${migrations[i]} PRAGMA user_version = ${i + 1}; COMMIT;`);
  return db;
}

/** Typische Nutzerdaten – nur mit Spalten, die es schon in Version 1 gab. */
const USER_DATA = `
INSERT INTO profile (id, user_id, display_name, birth_year, sex, height_cm, goal_weight_kg) VALUES ('p1', 'local', 'TEST', 1990, 'male', 182, 85);
INSERT INTO body_weights (id, user_id, measured_at, weight_kg, body_fat_pct, note) VALUES
  ('w1', 'local', '2026-11-01T07:00:00.000Z', 92.4, NULL, NULL),
  ('w2', 'local', '2026-11-02T07:00:00.000Z', 92.15, 21.5, 'Notiz mit „Anführungszeichen“; und Semikolon'),
  ('w3', 'local', '2026-11-03T07:00:00.000Z', 91.9, NULL, NULL);
INSERT INTO exercises (id, user_id, name, area, tracking, weight_step_kg) VALUES ('ex_test', 'local', 'TEST Übung', 'chest', 'weight_reps', 1.25);
INSERT INTO workouts (id, user_id, title, started_at, ended_at) VALUES ('wo1', 'local', 'TEST Training', '2026-11-02T17:00:00.000Z', '2026-11-02T18:05:00.000Z');
INSERT INTO workout_sets (id, user_id, workout_id, exercise_id, exercise_position, set_index, weight_kg, reps, completed, performed_at) VALUES
  ('s1', 'local', 'wo1', 'ex_test', 0, 0, 62.5, 8, 1, '2026-11-02T17:10:00.000Z'),
  ('s2', 'local', 'wo1', 'ex_test', 0, 1, 62.5, 7, 1, '2026-11-02T17:14:00.000Z');
INSERT INTO foods (id, user_id, name, brand, barcode, kcal_100, protein_100, carbs_100, fat_100, fiber_100, portions, origin) VALUES
  ('f1', 'local', 'TEST Müsli', 'Marke', '4000000000000', 370, 10, 60, 7, 8, '[{"label":"1 Schale","grams":60}]', 'off');
INSERT INTO food_entries (id, user_id, eaten_at, day, meal, food_id, name, amount_g, kcal, protein_g, carbs_g, fat_g) VALUES
  ('e1', 'local', '2026-11-02T06:30:00.000Z', '2026-11-02', 'breakfast', 'f1', 'TEST Müsli', 1000, 3700, 100, 600, 70),
  ('e2', 'local', '2026-11-02T19:00:00.000Z', '2026-11-02', 'dinner', NULL, 'TEST Schnell', NULL, 650, 30, 0, 0);
INSERT INTO health_daily (id, user_id, day, steps, sleep_minutes, active_kcal, resting_hr) VALUES ('h1', 'local', '2026-11-02', 9512, 431, 512.5, 58);
INSERT INTO coach_memory (id, user_id, kind, content) VALUES ('m1', 'local', 'goal', 'TEST Ziel');
`;

/** Tabelleninhalt ohne Zeitstempel, die beim Anlegen „jetzt“ bekommen, sortiert nach id. */
function tablesOf(b: Backup): Record<string, unknown[]> {
  const out: Record<string, unknown[]> = {};
  for (const t of BACKUP_TABLES) {
    out[t] = (b.tables[t] ?? [])
      .map((r) => {
        const { created_at: _c, updated_at: _u, ...rest } = r;
        return rest;
      })
      .sort((a, z) => String(a.id).localeCompare(String(z.id)));
  }
  return out;
}

const rowsOf = (db: Db & { raw: DatabaseSync }, sql: string) => db.raw.prepare(sql).all().map((r) => ({ ...r }));

/** Die Nutzerdaten (wie eingegeben) – müssen nach jedem Schritt unverändert da sein. */
function userSnapshot(db: Db & { raw: DatabaseSync }) {
  return {
    weights: rowsOf(db, 'SELECT id, measured_at, weight_kg, body_fat_pct, note FROM body_weights ORDER BY id'),
    sets: rowsOf(db, 'SELECT id, workout_id, exercise_id, weight_kg, reps, completed FROM workout_sets ORDER BY id'),
    workouts: rowsOf(db, 'SELECT id, title, started_at, ended_at FROM workouts ORDER BY id'),
    foods: rowsOf(db, "SELECT id, name, brand, barcode, kcal_100, protein_100, portions FROM foods WHERE source <> 'seed' ORDER BY id"),
    entries: rowsOf(db, 'SELECT id, day, meal, food_id, name, amount_g, kcal, protein_g FROM food_entries ORDER BY id'),
    health: rowsOf(db, 'SELECT id, day, steps, sleep_minutes, active_kcal, resting_hr FROM health_daily ORDER BY id'),
    profile: rowsOf(db, 'SELECT id, display_name, birth_year, sex, height_cm, goal_weight_kg FROM profile ORDER BY id'),
    memory: rowsOf(db, 'SELECT id, kind, content FROM coach_memory ORDER BY id'),
  };
}

const NOW = new Date('2026-12-09T10:00:00.000Z');

describe('Datenbank über alle Versionen', () => {
  for (let v = 1; v <= LATEST_VERSION; v++) {
    it(`Version ${v} → ${LATEST_VERSION}: Update, alte Sicherung und neue Sicherung ergeben dieselben Daten`, async () => {
      // Alte App: Datenbank mit Daten.
      const old = dbAtVersion(v);
      old.raw.exec(USER_DATA);
      const before = userSnapshot(old);
      // Sicherung, wie die alte App sie gemacht hätte (die Notfall-Sicherung liest jede Version).
      const oldBackup = parseBackup(JSON.stringify(await createRescueBackup(old, NOW)));
      assert.equal(oldBackup.dbVersion, v);

      // 1. App-Update: Migration auf den neuesten Stand.
      assert.equal(await migrate(old), LATEST_VERSION);
      assert.deepEqual(userSnapshot(old), before, 'Update hat Nutzerdaten verändert');
      const fk = old.raw.prepare('PRAGMA foreign_key_check').all();
      assert.deepEqual(fk, [], 'Verweise ins Leere nach dem Update');

      // 2. Alte Sicherung in einer frischen, neuen App wiederherstellen.
      const fresh = await createTestDb();
      await restoreBackup(fresh, oldBackup);
      assert.deepEqual(userSnapshot(fresh as Db & { raw: DatabaseSync }), before, 'Wiederherstellung hat Nutzerdaten verändert');
      assert.deepEqual(
        tablesOf(await createBackup(fresh, NOW)),
        tablesOf(await createBackup(old, NOW)),
        'Alte Sicherung wiederhergestellt ≠ Datenbank nach dem Update',
      );

      // 3. Neue Sicherung → wiederherstellen → identisch.
      const backup = await createBackup(old, NOW);
      const again = await createTestDb();
      await restoreBackup(again, parseBackup(JSON.stringify(backup)));
      assert.deepEqual(tablesOf(await createBackup(again, NOW)), tablesOf(backup));
      // Zweimal wiederherstellen ändert nichts (Korrekturen dürfen mehrfach laufen).
      await restoreBackup(again, parseBackup(JSON.stringify(backup)));
      assert.deepEqual(tablesOf(await createBackup(again, NOW)), tablesOf(backup));
    });
  }
});
