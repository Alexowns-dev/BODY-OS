/** „Freitag, 4. Dezember“ */
export function formatDayLong(date: Date): string {
  return new Intl.DateTimeFormat('de-DE', { weekday: 'long', day: 'numeric', month: 'long' }).format(date);
}

/** „Fr., 4. Dez.“ – im laufenden Jahr ohne Jahreszahl, sonst „Mo., 12. Aug. 2024“. */
export function formatDayShort(date: Date, now: Date = new Date()): string {
  const sameYear = date.getFullYear() === now.getFullYear();
  return new Intl.DateTimeFormat('de-DE', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    ...(sameYear ? {} : { year: 'numeric' }),
  }).format(date);
}

/** „3. Dez.“ bzw. „12. Aug. 24“ in einem anderen Jahr. */
export function formatDayCompact(date: Date, now: Date = new Date()): string {
  const sameYear = date.getFullYear() === now.getFullYear();
  return new Intl.DateTimeFormat('de-DE', { day: 'numeric', month: 'short', ...(sameYear ? {} : { year: '2-digit' }) }).format(
    date,
  );
}

/** „März 2027“ */
export function formatMonthYear(date: Date): string {
  return new Intl.DateTimeFormat('de-DE', { month: 'long', year: 'numeric' }).format(date);
}

const MONTHS_SHORT = ['Jan', 'Feb', 'Mär', 'Apr', 'Mai', 'Jun', 'Jul', 'Aug', 'Sep', 'Okt', 'Nov', 'Dez'];

/** „Mär–Apr 2027“, „Dez 2026–Jan 2027“ oder „März 2027“ – kurz genug für kleine Kacheln. */
export function formatMonthRange(a: Date, b: Date): string {
  const sameMonth = a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth();
  if (sameMonth) return formatMonthYear(a);
  if (a.getFullYear() === b.getFullYear()) return `${MONTHS_SHORT[a.getMonth()]}–${MONTHS_SHORT[b.getMonth()]} ${b.getFullYear()}`;
  return `${MONTHS_SHORT[a.getMonth()]} ${a.getFullYear()}–${MONTHS_SHORT[b.getMonth()]} ${b.getFullYear()}`;
}

/** „17:05“ */
export function formatTime(date: Date): string {
  return new Intl.DateTimeFormat('de-DE', { hour: '2-digit', minute: '2-digit' }).format(date);
}

/** Lokaler Kalendertag als 'YYYY-MM-DD' (nicht UTC – ein Abendessen um 23 Uhr gehört zu heute). */
export function toDayKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/** Tag aus einem Link/Parameter – nur ein echtes Datum 'YYYY-MM-DD', sonst heute. */
export function dayParam(value: unknown, now: Date = new Date()): string {
  if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && toDayKey(fromDayKey(value)) === value) return value;
  return toDayKey(now);
}

/** 'YYYY-MM-DD' → lokales Datum (Mitternacht Ortszeit). */
export function fromDayKey(day: string): Date {
  const [y, m, d] = day.split('-').map(Number);
  return new Date(y, m - 1, d);
}
