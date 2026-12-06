import { newId, nowIso } from '../lib/id.ts';
import { LOCAL_USER_ID } from './constants.ts';
import type { Db } from './types.ts';

/**
 * Supplements: einmal anlegen (z. B. „D3 + K2“, „1 Tropfen“), dann pro Tag abhaken.
 * Jede Einnahme wird mit Uhrzeit gespeichert – so siehst du immer, wann du es zuletzt genommen hast.
 */
export type Supplement = {
  id: string;
  name: string;
  dose: string | null;
  /** Letzte Einnahme überhaupt (ISO-Zeit) oder null. */
  lastTakenAt: string | null;
  /** Einnahme am gefragten Tag (ISO-Zeit) oder null. */
  takenOnDay: string | null;
};

type Row = { id: string; name: string; dose: string | null; last_taken: string | null; taken_on_day: string | null };

export async function listSupplements(db: Db, day: string): Promise<Supplement[]> {
  const rows = await db.getAllAsync<Row>(
    `SELECT s.id, s.name, s.dose,
       (SELECT MAX(i.taken_at) FROM supplement_intakes i WHERE i.supplement_id = s.id AND i.deleted_at IS NULL) AS last_taken,
       (SELECT MAX(i.taken_at) FROM supplement_intakes i WHERE i.supplement_id = s.id AND i.day = ? AND i.deleted_at IS NULL) AS taken_on_day
     FROM supplements s WHERE s.user_id = ? AND s.deleted_at IS NULL ORDER BY s.position, s.created_at`,
    [day, LOCAL_USER_ID],
  );
  return rows.map((r) => ({ id: r.id, name: r.name, dose: r.dose, lastTakenAt: r.last_taken, takenOnDay: r.taken_on_day }));
}

function clean(name: string, dose: string | null): { name: string; dose: string | null } {
  const n = name.trim();
  if (n.length < 2) throw new Error('Bitte einen Namen eingeben.');
  if (n.length > 60) throw new Error('Name ist zu lang.');
  const d = dose?.trim() ?? '';
  return { name: n, dose: d === '' ? null : d.slice(0, 40) };
}

export async function addSupplement(db: Db, name: string, dose: string | null): Promise<string> {
  const v = clean(name, dose);
  const id = newId();
  const pos = await db.getFirstAsync<{ n: number | null }>(
    'SELECT MAX(position) AS n FROM supplements WHERE user_id = ? AND deleted_at IS NULL',
    [LOCAL_USER_ID],
  );
  await db.runAsync('INSERT INTO supplements (id, user_id, name, dose, position) VALUES (?, ?, ?, ?, ?)', [
    id,
    LOCAL_USER_ID,
    v.name,
    v.dose,
    (pos?.n ?? -1) + 1,
  ]);
  return id;
}

export async function updateSupplement(db: Db, id: string, name: string, dose: string | null): Promise<void> {
  const v = clean(name, dose);
  await db.runAsync('UPDATE supplements SET name = ?, dose = ?, updated_at = ?, dirty = 1 WHERE id = ?', [v.name, v.dose, nowIso(), id]);
}

/** Entfernt das Supplement aus der Liste; frühere Einnahmen bleiben im Verlauf. */
export async function deleteSupplement(db: Db, id: string): Promise<void> {
  const now = nowIso();
  await db.runAsync('UPDATE supplements SET deleted_at = ?, updated_at = ?, dirty = 1 WHERE id = ?', [now, now, id]);
}

/** Einnahme an einem Tag festhalten – heute mit Uhrzeit, für andere Tage mittags. Doppelt am selben Tag zählt nicht. */
export async function takeSupplement(db: Db, id: string, day: string, at: Date = new Date()): Promise<void> {
  const existing = await db.getFirstAsync<{ id: string }>(
    'SELECT id FROM supplement_intakes WHERE supplement_id = ? AND day = ? AND deleted_at IS NULL',
    [id, day],
  );
  if (existing) return;
  const localDay = `${at.getFullYear()}-${String(at.getMonth() + 1).padStart(2, '0')}-${String(at.getDate()).padStart(2, '0')}`;
  const [y, m, d] = day.split('-').map(Number);
  const takenAt = localDay === day ? at.toISOString() : new Date(y, m - 1, d, 12).toISOString();
  await db.runAsync('INSERT INTO supplement_intakes (id, user_id, supplement_id, day, taken_at) VALUES (?, ?, ?, ?, ?)', [
    newId(),
    LOCAL_USER_ID,
    id,
    day,
    takenAt,
  ]);
}

/** Abhaken rückgängig machen (alle Einnahmen dieses Tages). */
export async function untakeSupplement(db: Db, id: string, day: string): Promise<void> {
  const now = nowIso();
  await db.runAsync(
    'UPDATE supplement_intakes SET deleted_at = ?, updated_at = ?, dirty = 1 WHERE supplement_id = ? AND day = ? AND deleted_at IS NULL',
    [now, now, id, day],
  );
}

/** Für Coach und Auswertungen: je Supplement, an wie vielen der Tage von–bis es genommen wurde. */
export async function supplementDays(
  db: Db,
  fromDay: string,
  toDay: string,
): Promise<{ name: string; dose: string | null; days: number; lastTakenAt: string | null }[]> {
  return db.getAllAsync(
    `SELECT s.name, s.dose,
       (SELECT COUNT(DISTINCT i.day) FROM supplement_intakes i
        WHERE i.supplement_id = s.id AND i.deleted_at IS NULL AND i.day BETWEEN ? AND ?) AS days,
       (SELECT MAX(i.taken_at) FROM supplement_intakes i WHERE i.supplement_id = s.id AND i.deleted_at IS NULL) AS lastTakenAt
     FROM supplements s WHERE s.user_id = ? AND s.deleted_at IS NULL ORDER BY s.position, s.created_at`,
    [fromDay, toDay, LOCAL_USER_ID],
  );
}
