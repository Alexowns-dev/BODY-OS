import { LATEST_VERSION, restoreFixes } from './migrations.ts';
import type { Db, SqlParam } from './types.ts';

/**
 * Datensicherung als eine JSON-Datei: alle Tabellen, alle Zeilen (auch gelöschte, damit der
 * spätere Sync-Stand stimmt). Die Datei bleibt beim Nutzer – sie wird nirgendwohin gesendet.
 */

/** Reihenfolge = Abhängigkeiten (Eltern vor Kindern). */
export const BACKUP_TABLES = [
  'profile',
  'body_weights',
  'body_measurements',
  'progress_photos',
  'exercises',
  'training_plans',
  'workout_templates',
  'template_exercises',
  'workouts',
  'workout_sets',
  'workout_health',
  'strength_references',
  'foods',
  'food_entries',
  'daily_targets',
  'health_daily',
  'coach_memory',
  'coach_conversations',
  'coach_messages',
  'coach_agreements',
  'coach_checkins',
  'supplements',
  'supplement_intakes',
  'import_batches',
] as const;

type Row = Record<string, SqlParam>;

export type Backup = {
  app: 'BODY OS';
  format: 1;
  dbVersion: number;
  exportedAt: string;
  tables: Partial<Record<(typeof BACKUP_TABLES)[number], Row[]>>;
  /** App-Einstellungen (Ringe, Erinnerungen, KI-Modus …) – nie der KI-Schlüssel. Fehlt in älteren Sicherungen. */
  settings?: Record<string, unknown>;
};

export type BackupSummary = { weights: number; workouts: number; foodEntries: number; exportedAt: string };

export async function createBackup(db: Db, now = new Date(), settings?: Record<string, unknown>): Promise<Backup> {
  const tables: Backup['tables'] = {};
  for (const t of BACKUP_TABLES) tables[t] = await db.getAllAsync<Row>(`SELECT * FROM ${t}`, []);
  const b: Backup = { app: 'BODY OS', format: 1, dbVersion: LATEST_VERSION, exportedAt: now.toISOString(), tables };
  if (settings) b.settings = settings;
  return b;
}

/**
 * Notfall-Sicherung für den Fehlerbildschirm: nimmt alles, was die Datenbank gerade enthält – auch wenn ein
 * Update nicht durchlief und Tabellen fehlen. Die Datei trägt den echten Stand der Datenbank, damit eine
 * (spätere) App-Version sie richtig einspielt.
 */
export async function createRescueBackup(db: Db, now = new Date(), settings?: Record<string, unknown>): Promise<Backup> {
  const version = (await db.getFirstAsync<{ user_version: number }>('PRAGMA user_version', []))?.user_version ?? 0;
  const existing = new Set(
    (await db.getAllAsync<{ name: string }>("SELECT name FROM sqlite_master WHERE type = 'table'", [])).map((r) => r.name),
  );
  const tables: Backup['tables'] = {};
  for (const t of BACKUP_TABLES) {
    if (existing.has(t)) tables[t] = await db.getAllAsync<Row>(`SELECT * FROM ${t}`, []);
  }
  const b: Backup = { app: 'BODY OS', format: 1, dbVersion: version, exportedAt: now.toISOString(), tables };
  if (settings) b.settings = settings;
  return b;
}

/** Prüft eine eingelesene Datei. Wirft eine verständliche Meldung, wenn sie nicht passt. */
export function parseBackup(text: string): Backup {
  let data: unknown;
  try {
    data = JSON.parse(text.replace(/^﻿/, ''));
  } catch {
    throw new Error('Die Datei ist keine BODY-OS-Sicherung (kein gültiges JSON).');
  }
  const b = data as Partial<Backup>;
  if (!b || b.app !== 'BODY OS' || b.format !== 1 || typeof b.tables !== 'object' || b.tables === null) {
    throw new Error('Die Datei ist keine BODY-OS-Sicherung.');
  }
  if (typeof b.dbVersion !== 'number' || b.dbVersion > LATEST_VERSION) {
    throw new Error('Die Sicherung stammt aus einer neueren App-Version. Bitte zuerst die App aktualisieren.');
  }
  for (const [name, rows] of Object.entries(b.tables)) {
    if (!(BACKUP_TABLES as readonly string[]).includes(name) || !Array.isArray(rows)) {
      throw new Error(`Unbekannter Inhalt in der Sicherung: ${name}`);
    }
  }
  if (b.settings !== undefined && (typeof b.settings !== 'object' || b.settings === null || Array.isArray(b.settings))) {
    throw new Error('Die Einstellungen in der Sicherung sind beschädigt.');
  }
  return b as Backup;
}

export function summarizeBackup(b: Backup): BackupSummary {
  const alive = (rows: Row[] | undefined) =>
    (rows ?? []).filter((r) => r.deleted_at === null || r.deleted_at === undefined).length;
  return {
    weights: alive(b.tables.body_weights),
    workouts: alive(b.tables.workouts),
    foodEntries: alive(b.tables.food_entries),
    exportedAt: b.exportedAt,
  };
}

/** Anzahl der Einträge (ohne gelöschte) – für die Übersicht. */
export async function dataCounts(db: Db): Promise<Omit<BackupSummary, 'exportedAt'>> {
  const n = async (t: string, extra = '') =>
    (await db.getFirstAsync<{ n: number }>(`SELECT COUNT(*) AS n FROM ${t} WHERE deleted_at IS NULL${extra}`, []))?.n ?? 0;
  return {
    weights: await n('body_weights'),
    workouts: await n('workouts', ' AND ended_at IS NOT NULL'),
    foodEntries: await n('food_entries'),
  };
}

/**
 * Ersetzt ALLE lokalen Daten durch die Sicherung – in einer Transaktion: Klappt etwas nicht,
 * bleibt alles wie vorher. Ältere Sicherungen funktionieren: fehlende Spalten bekommen Standardwerte,
 * und die Datenkorrekturen späterer App-Versionen werden nachgeholt.
 */
export async function restoreBackup(db: Db, b: Backup): Promise<void> {
  await db.withTransactionAsync(async () => {
    await db.execAsync('PRAGMA defer_foreign_keys = ON;');
    for (const t of [...BACKUP_TABLES].reverse()) await db.runAsync(`DELETE FROM ${t}`, []);
    for (const t of BACKUP_TABLES) {
      const rows = b.tables[t];
      if (!rows?.length) continue;
      const info = await db.getAllAsync<{ name: string }>(`PRAGMA table_info(${t})`, []);
      const known = new Set(info.map((c) => c.name));
      for (const row of rows) {
        const cols = Object.keys(row).filter((c) => known.has(c));
        if (cols.length === 0) continue;
        await db.runAsync(
          `INSERT INTO ${t} (${cols.join(', ')}) VALUES (${cols.map(() => '?').join(', ')})`,
          cols.map((c) => row[c] ?? null),
        );
      }
    }
    for (const fix of restoreFixes(b.dbVersion)) await db.execAsync(fix);
  });
}

/** „BODY-OS-Sicherung-2026-12-04.json“ */
export function backupFileName(now = new Date()): string {
  const d = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  return `BODY-OS-Sicherung-${d}.json`;
}
