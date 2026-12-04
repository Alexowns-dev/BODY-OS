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
