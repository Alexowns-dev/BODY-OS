import { dailyWeights, type DayWeight } from '../domain/weight.ts';
import { toDayKey } from '../lib/date.ts';
import { newId, nowIso } from '../lib/id.ts';
import { LOCAL_USER_ID } from './constants.ts';
import type { Db } from './types.ts';

export type WeightEntry = {
  id: string;
  measuredAt: string;
  /** Lokaler Kalendertag 'YYYY-MM-DD'. */
  day: string;
  kg: number;
  source: string;
};

type Row = { id: string; measured_at: string; weight_kg: number; source: string };

function toEntry(r: Row): WeightEntry {
  return { id: r.id, measuredAt: r.measured_at, day: toDayKey(new Date(r.measured_at)), kg: r.weight_kg, source: r.source };
}

/** Alle Messungen, älteste zuerst. */
export async function listWeights(db: Db): Promise<WeightEntry[]> {
  const rows = await db.getAllAsync<Row>(
    `SELECT id, measured_at, weight_kg, source FROM body_weights
     WHERE user_id = ? AND deleted_at IS NULL ORDER BY measured_at ASC`,
    [LOCAL_USER_ID],
  );
  return rows.map(toEntry);
}

/** Nur die jüngste Messung – ohne den ganzen Verlauf zu laden. */
export async function latestWeight(db: Db): Promise<WeightEntry | null> {
  const row = await db.getFirstAsync<Row>(
    `SELECT id, measured_at, weight_kg, source FROM body_weights
     WHERE user_id = ? AND deleted_at IS NULL ORDER BY measured_at DESC LIMIT 1`,
    [LOCAL_USER_ID],
  );
  return row ? toEntry(row) : null;
}

/** Tageswerte (ein Wert pro Tag) für Trend und Diagramm. */
export function toDaily(entries: readonly WeightEntry[]): DayWeight[] {
  return dailyWeights(entries.map((e) => ({ day: e.day, kg: e.kg })));
}

export function validateKg(kg: number): void {
  if (!Number.isFinite(kg) || kg < 20 || kg > 400) throw new Error('Bitte ein Gewicht zwischen 20 und 400 kg eingeben.');
}

export async function addWeight(db: Db, kg: number, measuredAt: string = nowIso()): Promise<string> {
  validateKg(kg);
  const id = newId();
  await db.runAsync('INSERT INTO body_weights (id, user_id, measured_at, weight_kg) VALUES (?, ?, ?, ?)', [
    id,
    LOCAL_USER_ID,
    measuredAt,
    Math.round(kg * 100) / 100,
  ]);
  return id;
}

/** Löschen ist umkehrbar (Soft-Delete) und wird später synchronisiert. */
export async function deleteWeight(db: Db, id: string): Promise<void> {
  const now = nowIso();
  await db.runAsync('UPDATE body_weights SET deleted_at = ?, updated_at = ?, dirty = 1 WHERE id = ? AND user_id = ?', [
    now,
    now,
    id,
    LOCAL_USER_ID,
  ]);
}

/** Eine Messung mit ihrer Apple-Health-Kennung (falls schon eingetragen). */
export async function getWeight(db: Db, id: string): Promise<(WeightEntry & { healthUuid: string | null }) | null> {
  const r = await db.getFirstAsync<Row & { health_uuid: string | null }>(
    'SELECT id, measured_at, weight_kg, source, health_uuid FROM body_weights WHERE id = ? AND user_id = ?',
    [id, LOCAL_USER_ID],
  );
  return r ? { ...toEntry(r), healthUuid: r.health_uuid } : null;
}

export async function setWeightHealthUuid(db: Db, id: string, uuid: string): Promise<void> {
  await db.runAsync('UPDATE body_weights SET health_uuid = ? WHERE id = ? AND user_id = ?', [uuid, id, LOCAL_USER_ID]);
}

export type HealthWeight = { uuid: string; measuredAt: string; kg: number };

/**
 * Übernimmt Messungen aus Apple Health (z. B. von einer Waage). Übersprungen wird, was schon da ist:
 * dieselbe Health-Kennung (auch wenn du sie in BODY OS gelöscht hast) oder fast derselbe Wert innerhalb
 * von 15 Minuten (selbst eingetippt). Gibt die Zahl neuer Messungen zurück.
 */
export async function importHealthWeights(db: Db, list: readonly HealthWeight[]): Promise<number> {
  if (!list.length) return 0;
  const rows = await db.getAllAsync<{ measured_at: string; weight_kg: number; health_uuid: string | null; deleted_at: string | null }>(
    'SELECT measured_at, weight_kg, health_uuid, deleted_at FROM body_weights WHERE user_id = ?',
    [LOCAL_USER_ID],
  );
  const known = new Set(rows.map((r) => r.health_uuid).filter((u): u is string => !!u));
  const alive = rows.filter((r) => r.deleted_at === null).map((r) => ({ t: Date.parse(r.measured_at), kg: r.weight_kg }));
  let added = 0;
  await db.withTransactionAsync(async () => {
    for (const w of list) {
      if (known.has(w.uuid) || !Number.isFinite(w.kg) || w.kg < 20 || w.kg > 400) continue;
      const t = Date.parse(w.measuredAt);
      if (alive.some((a) => Math.abs(a.t - t) <= 15 * 60_000 && Math.abs(a.kg - w.kg) <= 0.1)) continue;
      const kg = Math.round(w.kg * 100) / 100;
      await db.runAsync(
        "INSERT INTO body_weights (id, user_id, measured_at, weight_kg, source, health_uuid) VALUES (?, ?, ?, ?, 'healthkit', ?)",
        [newId(), LOCAL_USER_ID, w.measuredAt, kg, w.uuid],
      );
      known.add(w.uuid);
      alive.push({ t, kg });
      added++;
    }
  });
  return added;
}

/** Lokaler Tag → Zeitstempel 8:00 Uhr Ortszeit (typische Morgenmessung). */
export function dayToMeasuredAt(day: string): string {
  const [y, m, d] = day.split('-').map(Number);
  return new Date(y, m - 1, d, 8, 0, 0).toISOString();
}

/**
 * Importiert Tageswerte (z. B. aus Happy Scale). Tage, für die schon ein Wert
 * existiert, werden übersprungen – ein erneuter Import erzeugt keine Doppelungen.
 */
export async function importWeights(
  db: Db,
  rows: readonly DayWeight[],
  source: 'import_happyscale' | 'manual' = 'import_happyscale',
): Promise<{ added: number; existing: number }> {
  const existingDays = new Set((await listWeights(db)).map((e) => e.day));
  let added = 0;
  let existing = 0;
  await db.withTransactionAsync(async () => {
    for (const r of rows) {
      if (existingDays.has(r.day)) {
        existing++;
        continue;
      }
      validateKg(r.kg);
      await db.runAsync(
        'INSERT INTO body_weights (id, user_id, measured_at, weight_kg, source) VALUES (?, ?, ?, ?, ?)',
        [newId(), LOCAL_USER_ID, dayToMeasuredAt(r.day), r.kg, source],
      );
      existingDays.add(r.day);
      added++;
    }
  });
  return { added, existing };
}
