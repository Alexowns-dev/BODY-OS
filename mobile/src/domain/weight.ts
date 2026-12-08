/**
 * Gewicht & Trend – reine Logik ohne Datenbank, mit Tests (weight.test.ts).
 *
 * Trend wie Happy Scale (siehe SPORTLERAKTE.md): exponentiell geglättet mit α ≈ 0,17 pro Tag.
 * Wer nicht täglich wiegt, bekommt pro Messung entsprechend mehr Gewicht (α über die Tage seit der letzten
 * Messung) – sonst hinkt der Trend bei wöchentlichem Wiegen Wochen hinterher.
 * - Fürs Diagramm: vorwärts **und** rückwärts geglättet → ruhige Linie ohne Verzögerung.
 * - Für „heute“: nur vorwärts → der Wert ändert sich nicht rückwirkend.
 * Lange Lücken werden nicht überbrückt: Nach einer Pause beginnt der Trend neu.
 */

export const TREND_ALPHA = 0.17;
/** Ab so vielen Tagen ohne Messung beginnt ein neuer Trendabschnitt. */
export const GAP_DAYS = 21;

const DAY_MS = 86_400_000;

/** Ein Tageswert (Mittel aller Messungen dieses Tages). `day` = lokaler Tag 'YYYY-MM-DD'. */
export type DayWeight = { day: string; kg: number };

export function dayToTime(day: string): number {
  const [y, m, d] = day.split('-').map(Number);
  return Date.UTC(y, m - 1, d);
}

export function daysBetween(a: string, b: string): number {
  return Math.round((dayToTime(b) - dayToTime(a)) / DAY_MS);
}

export function addDays(day: string, n: number): string {
  return new Date(dayToTime(day) + n * DAY_MS).toISOString().slice(0, 10);
}

/** Mehrere Messungen am selben Tag → ein Wert (Mittel), aufsteigend sortiert. */
export function dailyWeights(entries: readonly { day: string; kg: number }[]): DayWeight[] {
  const byDay = new Map<string, { sum: number; n: number }>();
  for (const e of entries) {
    const cur = byDay.get(e.day) ?? { sum: 0, n: 0 };
    cur.sum += e.kg;
    cur.n += 1;
    byDay.set(e.day, cur);
  }
  return [...byDay.entries()]
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([day, { sum, n }]) => ({ day, kg: sum / n }));
}

/** Zerlegt die Reihe an Lücken > GAP_DAYS in zusammenhängende Abschnitte (Indexbereiche). */
function segments(points: readonly DayWeight[]): [number, number][] {
  const out: [number, number][] = [];
  let start = 0;
  for (let i = 1; i <= points.length; i++) {
    if (i === points.length || daysBetween(points[i - 1].day, points[i].day) > GAP_DAYS) {
      if (i > start) out.push([start, i]);
      start = i;
    }
  }
  return out;
}

/**
 * Exponentielle Glättung mit Tagesbezug: Liegen zwischen zwei Messungen `g` Tage,
 * zählt die neue Messung so viel wie `g` tägliche Schritte zusammen (1 − (1 − α)^g).
 */
function ema(values: readonly number[], gaps: readonly number[], alpha: number): number[] {
  const out: number[] = [];
  for (let i = 0; i < values.length; i++) {
    if (i === 0) {
      out.push(values[0]);
      continue;
    }
    const a = 1 - (1 - alpha) ** Math.max(1, gaps[i]);
    out.push(out[i - 1] + a * (values[i] - out[i - 1]));
  }
  return out;
}

/** Tage seit der vorherigen Messung (erste: 1). */
function dayGaps(points: readonly DayWeight[]): number[] {
  return points.map((p, i) => (i === 0 ? 1 : daysBetween(points[i - 1].day, p.day)));
}

/**
 * Einzelne Ausreißer (z. B. nach salzigem Essen oder ein Messfehler) sollen den Trend nicht verziehen:
 * Liegt ein Wert mehr als 2 kg neben seinen beiden Nachbarn, die sich untereinander einig sind
 * (≤ 1,5 kg), zählt für den Trend der Mittelwert der Nachbarn. Die echte Messung bleibt gespeichert und sichtbar.
 */
export function dampOutliers(values: readonly number[]): number[] {
  return values.map((v, i) => {
    if (i === 0 || i === values.length - 1) return v;
    const a = values[i - 1];
    const b = values[i + 1];
    const mid = (a + b) / 2;
    return Math.abs(a - b) <= 1.5 && Math.abs(v - mid) > 2 ? mid : v;
  });
}

/**
 * Wie `dampOutliers`, aber nur mit früheren Werten: Weicht ein Wert mehr als 2 kg von den beiden vorherigen ab,
 * die sich einig sind (≤ 1,5 kg), zählt deren Mittelwert. So ändert eine spätere Messung den Trend eines Tages
 * nie nachträglich. Ein echter Sprung zählt ab der zweiten Messung auf dem neuen Niveau.
 */
export function dampOutliersCausal(values: readonly number[]): number[] {
  return values.map((v, i) => {
    if (i < 2) return v;
    const a = values[i - 2];
    const b = values[i - 1];
    const mid = (a + b) / 2;
    return Math.abs(a - b) <= 1.5 && Math.abs(v - mid) > 2 ? mid : v;
  });
}

export type WeightCheck = { kind: 'typo'; suggestionKg: number } | { kind: 'jump'; diffKg: number; days: number };

/**
 * Plausibilität beim Eintragen: Tippfehler (Komma vergessen/verrutscht) oder ein ungewöhnlich großer Sprung
 * seit der letzten Messung. null = alles normal.
 */
export function checkWeight(kg: number, last: DayWeight | null, day: string): WeightCheck | null {
  if (!last) return null;
  const diff = kg - last.kg;
  if (Math.abs(diff) > 10) {
    for (const f of [10, 0.1]) {
      const fixed = Math.round(kg / f * 10) / 10;
      if (Math.abs(fixed - last.kg) <= 3) return { kind: 'typo', suggestionKg: fixed };
    }
  }
  const days = Math.max(1, daysBetween(last.day, day));
  // Über Nacht sind bis ~2 kg Wasser normal; pro weiterem Tag etwas mehr Spielraum, höchstens 8 kg.
  const limit = Math.min(8, 2 + 0.5 * (days - 1));
  return Math.abs(diff) > limit ? { kind: 'jump', diffKg: diff, days } : null;
}

/** Vorwärts-Trend (für „heute“ und Tempo). Gleiche Länge wie `points`. Nutzt nur frühere Werte –
 * ein Tag behält seinen Trend, wenn später etwas dazukommt. */
export function forwardTrend(points: readonly DayWeight[], alpha = TREND_ALPHA): number[] {
  const out: number[] = [];
  for (const [a, b] of segments(points)) {
    const seg = points.slice(a, b);
    out.push(...ema(dampOutliersCausal(seg.map((p) => p.kg)), dayGaps(seg), alpha));
  }
  return out;
}

/** Vorwärts-rückwärts geglätteter Trend (fürs Diagramm). Gleiche Länge wie `points`. */
export function smoothTrend(points: readonly DayWeight[], alpha = TREND_ALPHA): number[] {
  const out: number[] = [];
  for (const [a, b] of segments(points)) {
    const seg = points.slice(a, b);
    const gaps = dayGaps(seg);
    const forward = ema(dampOutliers(seg.map((p) => p.kg)), gaps, alpha);
    // Rückwärts: der Abstand zur jeweils späteren Messung.
    const backGaps = [1, ...gaps.slice(1).reverse()];
    out.push(...ema(forward.reverse(), backGaps, alpha).reverse());
  }
  return out;
}

export type WeightStats = {
  latest: DayWeight;
  /** Aktueller Trendwert (vorwärts). */
  trendKg: number;
  /** Trend-Veränderung pro Woche (negativ = abnehmen); null bei zu wenig Daten. */
  perWeekKg: number | null;
  /** Dasselbe in % des Körpergewichts. */
  perWeekPct: number | null;
  /** Über wie viele Tage das Tempo berechnet wurde. */
  rateWindowDays: number;
  /** Trend-Veränderung seit dem ersten Wert. */
  totalChangeKg: number;
  first: DayWeight;
};

/** Mindestabstand, ab dem ein Tempo sinnvoll ist. */
const MIN_RATE_DAYS = 7;

/**
 * Kennzahlen aus der Reihe. Das Tempo nutzt den Trend der letzten `windowDays`
 * (innerhalb des aktuellen Abschnitts), damit Tagesschwankungen nicht täuschen.
 */
export function weightStats(points: readonly DayWeight[], windowDays = 28): WeightStats | null {
  if (points.length === 0) return null;
  const trend = forwardTrend(points);
  const lastIdx = points.length - 1;
  const latest = points[lastIdx];
  const trendKg = trend[lastIdx];

  // Start des aktuellen Abschnitts finden (keine Rate über Lücken hinweg).
  let segStart = lastIdx;
  while (segStart > 0 && daysBetween(points[segStart - 1].day, points[segStart].day) <= GAP_DAYS) segStart--;

  const fromDay = addDays(latest.day, -windowDays);
  let ref = segStart;
  for (let i = segStart; i <= lastIdx; i++) {
    if (points[i].day >= fromDay) {
      ref = i;
      break;
    }
  }
  const span = daysBetween(points[ref].day, latest.day);
  const perWeekKg = span >= MIN_RATE_DAYS ? ((trendKg - trend[ref]) / span) * 7 : null;

  return {
    latest,
    trendKg,
    perWeekKg,
    perWeekPct: perWeekKg === null ? null : (perWeekKg / trendKg) * 100,
    rateWindowDays: span,
    totalChangeKg: trendKg - points[0].kg,
    first: points[0],
  };
}

/**
 * Voraussichtliches Zieldatum beim aktuellen Tempo.
 * null, wenn kein Tempo bekannt ist oder es vom Ziel wegführt.
 */
export function goalEta(
  trendKg: number,
  goalKg: number,
  perWeekKg: number | null,
  today: string,
): { day: string; weeks: number } | null {
  if (perWeekKg === null || Math.abs(perWeekKg) < 0.01) return null;
  const remaining = goalKg - trendKg;
  if (Math.abs(remaining) < 0.05) return { day: today, weeks: 0 };
  if (Math.sign(remaining) !== Math.sign(perWeekKg)) return null;
  const weeks = remaining / perWeekKg;
  if (weeks > 520) return null; // > 10 Jahre: keine sinnvolle Aussage
  return { day: addDays(today, Math.round(weeks * 7)), weeks };
}

/**
 * Zieldatum als ehrliche Spanne: frühestens beim aktuellen Tempo, spätestens bei drei Vierteln davon –
 * zum Ziel hin wird das Tempo meist langsamer.
 */
export function goalEtaRange(
  trendKg: number,
  goalKg: number,
  perWeekKg: number | null,
  today: string,
): { early: string; late: string; weeks: number } | null {
  const eta = goalEta(trendKg, goalKg, perWeekKg, today);
  if (!eta) return null;
  if (eta.weeks === 0) return { early: eta.day, late: eta.day, weeks: 0 };
  const lateWeeks = eta.weeks / 0.75;
  return { early: eta.day, late: addDays(today, Math.round(Math.min(lateWeeks, 520) * 7)), weeks: eta.weeks };
}

/** Ab dieser Abweichung vom Trend lohnt ein Satz zur Einordnung. */
const NOTE_KG = 0.7;
/** Die Messung davor darf höchstens so alt sein – sonst ist der Trend kein Maßstab für „heute“. */
const NOTE_MAX_GAP_DAYS = 7;
/** So viele Messungen braucht der aktuelle Abschnitt, damit der Trend verlässlich ist. */
const NOTE_MIN_POINTS = 6;

/**
 * Ordnet die heutige Messung ein, wenn sie deutlich vom Trend abweicht – fast immer Wasser
 * (Salz, Kohlenhydrate, hartes Training, Verdauung), nicht Fett. Nimmt Druck raus.
 * Nur für eine Messung von heute oder gestern, mit einer Messung in der Woche davor und genug Verlauf im
 * aktuellen Abschnitt. Nach einer Pause (z. B. zwei Monate nicht gewogen) sagt ein Unterschied nichts über Wasser.
 */
export function weightNote(points: readonly DayWeight[], today: string): string | null {
  if (points.length < NOTE_MIN_POINTS) return null;
  const latest = points[points.length - 1];
  if (daysBetween(latest.day, today) > 1) return null;
  if (daysBetween(points[points.length - 2].day, latest.day) > NOTE_MAX_GAP_DAYS) return null;
  const [segStart] = segments(points).at(-1) ?? [0];
  if (points.length - segStart < NOTE_MIN_POINTS) return null;
  const trend = forwardTrend(points);
  const before = trend[trend.length - 2];
  const diff = latest.kg - before;
  if (Math.abs(diff) < Math.max(NOTE_KG, before * 0.007)) return null;
  const when = latest.day === today ? 'Heute' : 'Gestern';
  return diff > 0
    ? `${when} ${formatSigned(diff)} kg über deinem Trend – meist Wasser (Salz, Kohlenhydrate, hartes Training). Ein einzelner Tag sagt wenig, der Trend zählt.`
    : `${when} ${formatSigned(diff)} kg unter deinem Trend – schön, aber meist Wasser. Der Trend zeigt, was wirklich passiert.`;
}

/**
 * Nach einer längeren Wiege-Pause (> GAP_DAYS) beginnt der Trend neu. Solange der neue Abschnitt kurz ist,
 * sagt das ehrlich ein Satz – statt Sprünge zu deuten, die über Wochen entstanden sind.
 */
export function weightPauseNote(points: readonly DayWeight[]): string | null {
  const segs = segments(points);
  if (segs.length < 2) return null;
  const [start, end] = segs[segs.length - 1];
  if (end - start >= NOTE_MIN_POINTS) return null;
  const weeks = Math.round(daysBetween(points[start - 1].day, points[start].day) / 7);
  const first = end - start === 1;
  return `${first ? 'Erste Messung' : 'Neu gestartet'} nach ${weeks} Wochen Pause – der Trend baut sich ab hier neu auf und wird mit jeder Messung genauer.`;
}

export type PaceRating = { label: string; tone: 'good' | 'warn' | 'neutral' };

/** Ehrliche Einordnung des Tempos beim Abnehmen (in % Körpergewicht pro Woche). */
export function ratePace(perWeekPct: number | null): PaceRating | null {
  if (perWeekPct === null) return null;
  if (perWeekPct <= -1.2) return { label: 'Sehr schnell – Muskeln schützen, Protein hoch halten', tone: 'warn' };
  if (perWeekPct <= -0.5) return { label: 'Starkes Tempo, realistisch haltbar', tone: 'good' };
  if (perWeekPct <= -0.15) return { label: 'Ruhiges Tempo – geht in die richtige Richtung', tone: 'good' };
  if (perWeekPct < 0.15) return { label: 'Seitwärts – Trend aktuell flach', tone: 'neutral' };
  return { label: 'Trend steigt', tone: 'warn' };
}

export function bmi(kg: number, heightCm: number): number {
  const m = heightCm / 100;
  return kg / (m * m);
}

export type Range = '1M' | '3M' | '6M' | '1J' | 'Alle';
export const RANGES: readonly Range[] = ['1M', '3M', '6M', '1J', 'Alle'];
const RANGE_DAYS: Record<Range, number | null> = { '1M': 30, '3M': 91, '6M': 182, '1J': 365, Alle: null };

/** Erster Tag des Zeitraums (inklusive), bezogen auf `today`; null = alles. */
export function rangeStart(range: Range, today: string): string | null {
  const days = RANGE_DAYS[range];
  return days === null ? null : addDays(today, -days);
}

// ---------- CSV-Import (Happy Scale & ähnliche Exporte) ----------

export type CsvImport = { rows: DayWeight[]; skipped: number };

function splitCsvLine(line: string, sep: string): string[] {
  const out: string[] = [];
  let cur = '';
  let quoted = false;
  for (const ch of line) {
    if (ch === '"') quoted = !quoted;
    else if (ch === sep && !quoted) {
      out.push(cur);
      cur = '';
    } else cur += ch;
  }
  out.push(cur);
  return out.map((s) => s.trim());
}

/** 'YYYY-MM-DD', 'DD.MM.YYYY' oder ISO-Zeitstempel → 'YYYY-MM-DD'. */
function parseDay(raw: string): string | null {
  const iso = /^(\d{4})-(\d{2})-(\d{2})/.exec(raw);
  if (iso) return `${iso[1]}-${iso[2]}-${iso[3]}`;
  const de = /^(\d{1,2})\.(\d{1,2})\.(\d{4})/.exec(raw);
  if (de) return `${de[3]}-${de[2].padStart(2, '0')}-${de[1].padStart(2, '0')}`;
  return null;
}

function parseKg(raw: string): number | null {
  const n = Number(raw.replace(',', '.'));
  return Number.isFinite(n) && n > 20 && n < 400 ? n : null;
}

const DATE_HEADERS = ['datum', 'date', 'day', 'tag'];
const WEIGHT_HEADERS = ['aufgezeichnet', 'gewicht', 'weight', 'recorded', 'kg', 'weight (kg)'];

/**
 * Liest eine Gewichts-CSV (Happy Scale: „Datum,Aufgezeichnet,Gleitender Durchschnitt“).
 * Nur der gemessene Wert wird übernommen – den Trend berechnet BODY OS selbst.
 */
export function parseWeightCsv(text: string): CsvImport {
  const lines = text.replace(/^﻿/, '').split(/\r?\n/).filter((l) => l.trim() !== '');
  if (lines.length === 0) throw new Error('Die Datei ist leer.');
  const sep = lines[0].includes(';') && !lines[0].includes(',') ? ';' : ',';
  const header = splitCsvLine(lines[0], sep).map((h) => h.toLowerCase());
  const dateCol = header.findIndex((h) => DATE_HEADERS.includes(h));
  const weightCol = header.findIndex((h) => WEIGHT_HEADERS.includes(h));
  if (dateCol < 0 || weightCol < 0) {
    throw new Error('Spalten für Datum und Gewicht nicht gefunden. Erwartet z. B. „Datum,Aufgezeichnet“ (Happy Scale).');
  }

  const raw: DayWeight[] = [];
  let skipped = 0;
  for (const line of lines.slice(1)) {
    const cells = splitCsvLine(line, sep);
    const day = parseDay(cells[dateCol] ?? '');
    const kg = parseKg(cells[weightCol] ?? '');
    if (day && kg !== null) raw.push({ day, kg });
    else skipped++;
  }
  return { rows: dailyWeights(raw), skipped };
}

// ---------- Anzeige ----------

const oneDecimal = new Intl.NumberFormat('de-DE', { minimumFractionDigits: 1, maximumFractionDigits: 1 });

/** 118.35 → „118,4“ */
export function formatWeight(kg: number): string {
  return oneDecimal.format(kg);
}

/** −0.42 → „−0,4“, 0.3 → „+0,3“ (echtes Minuszeichen). */
export function formatSigned(kg: number): string {
  const v = Math.round(kg * 10) / 10;
  if (v === 0) return '±0,0';
  return `${v > 0 ? '+' : '−'}${oneDecimal.format(Math.abs(v))}`;
}
