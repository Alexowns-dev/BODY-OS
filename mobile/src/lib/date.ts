/** „Freitag, 4. Dezember“ */
export function formatDayLong(date: Date): string {
  return new Intl.DateTimeFormat('de-DE', { weekday: 'long', day: 'numeric', month: 'long' }).format(date);
}

/** Lokaler Kalendertag als 'YYYY-MM-DD' (nicht UTC – ein Abendessen um 23 Uhr gehört zu heute). */
export function toDayKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}
