/// <reference types="node" />
// Läuft mit dem Node-Testrunner (npm test) gegen echtes SQLite (node:sqlite).
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { describe, it } from 'node:test';

import { LATEST_VERSION, migrate, migrations, type MigratableDb } from './migrations.ts';

function nodeDb(): MigratableDb & { raw: DatabaseSync } {
  const raw = new DatabaseSync(':memory:');
  return {
    raw,
    async execAsync(sql) {
      raw.exec(sql);
    },
    async getFirstAsync<T>(sql: string) {
      return (raw.prepare(sql).get() as T | undefined) ?? null;
    },
  };
}

const userVersion = (db: DatabaseSync) =>
  (db.prepare('PRAGMA user_version').get() as { user_version: number }).user_version;

describe('migrate', () => {
  it('legt alle Tabellen an und setzt die Version', async () => {
    const db = nodeDb();
    const version = await migrate(db);
    assert.equal(version, LATEST_VERSION);
    assert.equal(userVersion(db.raw), LATEST_VERSION);

    const tables = (
      db.raw.prepare("SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name").all() as {
        name: string;
      }[]
    ).map((t) => t.name);
    for (const t of ['profile', 'body_weights', 'exercises', 'workouts', 'workout_sets', 'foods', 'food_entries', 'strength_references', 'coach_memory']) {
      assert.ok(tables.includes(t), `Tabelle ${t} fehlt`);
    }
  });

  it('ist idempotent (zweiter Lauf ändert nichts)', async () => {
    const db = nodeDb();
    await migrate(db);
    assert.equal(await migrate(db), LATEST_VERSION);
  });

  it('verweigert eine Datenbank aus einer neueren App-Version', async () => {
    const db = nodeDb();
    db.raw.exec(`PRAGMA user_version = ${LATEST_VERSION + 1}`);
    await assert.rejects(() => migrate(db), /neuer als diese App/);
  });

  it('erzwingt Datenregeln (CHECK und Fremdschlüssel)', async () => {
    const db = nodeDb();
    await migrate(db);
    // Unmögliches Körpergewicht
    assert.throws(() =>
      db.raw.exec("INSERT INTO body_weights (id, user_id, measured_at, weight_kg) VALUES ('w1', 'u', '2026-12-04', -5)"),
    );
    // Satz ohne existierendes Training
    assert.throws(() =>
      db.raw.exec(
        "INSERT INTO workout_sets (id, user_id, workout_id, exercise_id, exercise_position, set_index) VALUES ('s1', 'u', 'fehlt', 'fehlt', 0, 0)",
      ),
    );
    // Gültiger Eintrag bekommt Sync-Standardwerte
    db.raw.exec("INSERT INTO body_weights (id, user_id, measured_at, weight_kg) VALUES ('w2', 'u', '2026-12-04', 120)");
    const row = db.raw.prepare("SELECT source, dirty, created_at FROM body_weights WHERE id = 'w2'").get() as {
      source: string;
      dirty: number;
      created_at: string;
    };
    assert.equal(row.source, 'manual');
    assert.equal(row.dirty, 1);
    assert.match(row.created_at, /^\d{4}-\d{2}-\d{2}T/);
  });

  it('rollt eine fehlerhafte Migration vollständig zurück', async () => {
    const db = nodeDb();
    const failing: MigratableDb = {
      ...db,
      async execAsync(sql) {
        if (sql.startsWith('BEGIN')) {
          db.raw.exec('BEGIN; CREATE TABLE halb (x INTEGER);');
          throw new Error('Absichtlicher Fehler');
        }
        db.raw.exec(sql);
      },
    };
    await assert.rejects(() => migrate(failing), /Absichtlicher Fehler/);
    assert.equal(userVersion(db.raw), 0);
    const leftover = db.raw.prepare("SELECT name FROM sqlite_master WHERE name = 'halb'").get();
    assert.equal(leftover, undefined);
  });
  it('v5 übernimmt den automatischen Plan aus v4 und Ballaststoffe bestehender Einträge', async () => {
    const db = nodeDb();
    db.raw.exec('PRAGMA foreign_keys = ON;');
    for (let v = 0; v < 4; v++) db.raw.exec(`BEGIN; ${migrations[v]} PRAGMA user_version = ${v + 1}; COMMIT;`);
    db.raw.exec(`
      INSERT INTO profile (id, user_id, training_days) VALUES ('p', 'local', 3);
      INSERT INTO workout_templates (id, user_id, name, notes, plan_key, plan_slot) VALUES ('t1', 'local', 'Ganzkörper A', 'Ganzkörper A/B/C', 'full3', 0);
      INSERT INTO workout_templates (id, user_id, name, notes, plan_key, plan_slot, deleted_at) VALUES ('t0', 'local', 'Alt', 'Alt', 'full2', 0, '2026-01-01');
      INSERT INTO foods (id, user_id, name, kcal_100, fiber_100) VALUES ('f', 'local', 'Haferflocken', 370, 10);
      INSERT INTO food_entries (id, user_id, eaten_at, day, meal, food_id, name, amount_g, kcal) VALUES ('e', 'local', 'x', '2026-12-04', 'breakfast', 'f', 'Hafer', 55, 200);
    `);
    assert.equal(await migrate(db), LATEST_VERSION);
    const plans = db.raw.prepare('SELECT id, name, days_per_week, active FROM training_plans').all();
    assert.deepEqual(plans.map((p) => ({ ...p })), [{ id: 'plan_full3', name: 'Ganzkörper A/B/C', days_per_week: 3, active: 1 }]);
    const t = db.raw.prepare("SELECT plan_id FROM workout_templates WHERE id = 't1'").get() as { plan_id: string };
    assert.equal(t.plan_id, 'plan_full3');
    const e = db.raw.prepare("SELECT fiber_g FROM food_entries WHERE id = 'e'").get() as { fiber_g: number };
    assert.equal(e.fiber_g, 5.5);
  });
});
