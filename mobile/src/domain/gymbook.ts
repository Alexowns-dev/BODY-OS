/**
 * GymBook-Export (GymBook-Logs-*.csv) lesen.
 * Format: UTF-16, Komma-getrennt, Datum „TT.MM.JJ“, Zahlen deutsch („60,00 kg“, „15 Wiederholungen“).
 * Reine Funktionen – die Datenbank-Seite liegt in db/import-gymbook.ts.
 */

import { AREAS, type Area } from './exercise-catalog.ts';

export type GymBookSet = {
  exercise: string;
  area: Area | null;
  setType: 'work' | 'warmup' | 'cooldown';
  reps: number | null;
  durationS: number | null;
  weightKg: number | null;
  distanceM: number | null;
  /** In GymBook als „ausgelassen“ markiert (wird trotzdem importiert, siehe PROJEKT.md). */
  skipped: boolean;
  note: string | null;
  /** Lokale Zeit „YYYY-MM-DDTHH:MM“. */
  at: string;
};

export type GymBookWorkout = {
  /** Lokaler Tag „YYYY-MM-DD“. */
  day: string;
  title: string | null;
  sets: GymBookSet[];
};

/** Einfacher CSV-Parser mit Anführungszeichen ("" = "). */
export function parseCsv(text: string, sep = ','): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else quoted = false;
      } else field += c;
    } else if (c === '"') quoted = true;
    else if (c === sep) {
      row.push(field);
      field = '';
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(field);
      if (row.some((f) => f !== '')) rows.push(row);
      row = [];
      field = '';
    } else field += c;
  }
  row.push(field);
  if (row.some((f) => f !== '')) rows.push(row);
  return rows;
}

const HEADER = ['Datum', 'Training', 'Zeit', 'Übung', 'Bereich'];

/** „60,00 kg“ → 60; „1,5“ → 1.5; leer → null. Alle Leerzeichenarten (auch schmale) werden ignoriert. */
function number(s: string): number | null {
  const m = s.replace(/[\s  ]/g, ' ').match(/-?\d+(?:[.,]\d+)?/);
  return m ? Number(m[0].replace(',', '.')) : null;
}

function parseDay(s: string): string | null {
  const m = s.trim().match(/^(\d{1,2})\.(\d{1,2})\.(\d{2}|\d{4})$/);
  if (!m) return null;
  const year = m[3].length === 2 ? 2000 + Number(m[3]) : Number(m[3]);
  return `${year}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
}

function setType(s: string): GymBookSet['setType'] {
  if (/aufw/i.test(s)) return 'warmup';
  if (/abk/i.test(s)) return 'cooldown';
  return 'work';
}

export type ParseResult = { workouts: GymBookWorkout[]; skippedRows: number };

/** Liest die Logs-Datei. Wirft eine verständliche Meldung, wenn es keine GymBook-Logs sind. */
export function parseGymBookLogs(text: string): ParseResult {
  const rows = parseCsv(text.replace(/^﻿/, ''));
  const head = rows[0]?.map((h) => h.trim()) ?? [];
  if (!HEADER.every((h, i) => head[i] === h)) {
    throw new Error('Das ist keine GymBook-Trainingsdatei. Bitte „GymBook-Logs-….csv“ wählen.');
  }
  const col = (name: string) => head.findIndex((h) => h.startsWith(name));
  const iType = col('Satz');
  const iAmount = col('Wiederholungen');
  const iLoad = col('Gewicht');
  const iNote = col('Notizen');
  const iSkip = col('Ausgelassen');

  const byKey = new Map<string, GymBookWorkout>();
  let skippedRows = 0;
  for (const r of rows.slice(1)) {
    const day = parseDay(r[0] ?? '');
    const exercise = (r[3] ?? '').trim();
    if (!day || !exercise) {
      skippedRows++;
      continue;
    }
    const time = /^\d{1,2}:\d{2}$/.test((r[2] ?? '').trim()) ? r[2].trim().padStart(5, '0') : '12:00';
    const title = (r[1] ?? '').trim() || null;
    const amount = r[iAmount] ?? '';
    const load = r[iLoad] ?? '';
    const amountN = number(amount);
    const loadN = number(load);
    const isMinutes = /minute/i.test(amount);
    const isTime = isMinutes || /sekunde/i.test(amount);
    const isKm = /km/i.test(load);
    const area = (r[4] ?? '').trim();

    const key = `${day}|${title ?? ''}`;
    let w = byKey.get(key);
    if (!w) {
      w = { day, title, sets: [] };
      byKey.set(key, w);
    }
    w.sets.push({
      exercise,
      area: (AREAS as readonly string[]).includes(area) ? (area as Area) : null,
      setType: setType(r[iType] ?? ''),
      reps: isTime ? null : amountN,
      durationS: isTime && amountN !== null ? Math.round(amountN * (isMinutes ? 60 : 1)) : null,
      weightKg: isKm ? null : loadN,
      distanceM: isKm && loadN !== null ? Math.round(loadN * 1000) : null,
      skipped: /^ja$/i.test((r[iSkip] ?? '').trim()),
      note: (r[iNote] ?? '').trim() || null,
      at: `${day}T${time}`,
    });
  }

  const workouts = [...byKey.values()]
    .map((w) => ({ ...w, sets: [...w.sets].sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : 0)) }))
    .sort((a, b) => (a.day < b.day ? -1 : 1));
  return { workouts, skippedRows };
}
