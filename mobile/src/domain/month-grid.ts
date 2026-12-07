/**
 * Monatskalender als reine Logik (Tage als 'YYYY-MM-DD', Wochen beginnen am Montag) – für die Tagesübersicht im Essen-Tab.
 */

/** '2026-12-07' → '2026-12' */
export function monthOf(day: string): string {
  return day.slice(0, 7);
}

/** '2026-12', +1 → '2027-01' */
export function shiftMonth(month: string, delta: number): string {
  const [y, m] = month.split('-').map(Number);
  const total = y * 12 + (m - 1) + delta;
  return `${Math.floor(total / 12)}-${String((total % 12) + 1).padStart(2, '0')}`;
}

/** Erster Tag des Monats und erster Tag des Folgemonats (für Abfragen „von … bis vor …“). */
export function monthRange(month: string): { from: string; to: string } {
  return { from: `${month}-01`, to: `${shiftMonth(month, 1)}-01` };
}

/** Wochenzeilen Mo–So; Felder außerhalb des Monats sind null. */
export function monthGrid(month: string): (string | null)[][] {
  const [y, m] = month.split('-').map(Number);
  const days = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const lead = (new Date(Date.UTC(y, m - 1, 1)).getUTCDay() + 6) % 7; // Montag = 0
  const cells: (string | null)[] = Array.from({ length: lead }, () => null);
  for (let d = 1; d <= days; d++) cells.push(`${month}-${String(d).padStart(2, '0')}`);
  while (cells.length % 7 !== 0) cells.push(null);
  const weeks: (string | null)[][] = [];
  for (let i = 0; i < cells.length; i += 7) weeks.push(cells.slice(i, i + 7));
  return weeks;
}

/** Ø kcal der Tage mit Einträgen – Tage ohne Eintrag zählen nicht als 0. null = nichts eingetragen. */
export function averageKcal(days: readonly { kcal: number }[]): number | null {
  const logged = days.filter((d) => d.kcal > 0);
  return logged.length ? Math.round(logged.reduce((s, d) => s + d.kcal, 0) / logged.length) : null;
}
