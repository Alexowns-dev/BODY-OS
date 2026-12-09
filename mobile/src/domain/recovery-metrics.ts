/** Was die Kachel „Erholung“ zeigt – frei wählbar, höchstens drei, in dieser Reihenfolge. */

export const RECOVERY_METRICS = ['score', 'sleep', 'bedtime', 'wake', 'restingHr', 'hrv'] as const;
export type RecoveryMetric = (typeof RECOVERY_METRICS)[number];

export const RECOVERY_LABEL: Record<RecoveryMetric, string> = {
  score: 'Schlafwert',
  sleep: 'Schlaf',
  bedtime: 'Eingeschlafen',
  wake: 'Aufgewacht',
  restingHr: 'Ruhepuls',
  hrv: 'HRV',
};

export const RECOVERY_MAX = 3;
export const RECOVERY_DEFAULT: RecoveryMetric[] = ['score', 'sleep', 'bedtime'];
/** So sah die Kachel am Anfang aus. */
export const RECOVERY_CLASSIC: RecoveryMetric[] = ['sleep', 'restingHr', 'hrv'];

/** Gespeicherte Auswahl säubern: nur Bekanntes, keine Doppelten, 1–3 Werte – sonst die Grundeinstellung. */
export function normalizeRecovery(raw: unknown): RecoveryMetric[] {
  if (!Array.isArray(raw)) return [...RECOVERY_DEFAULT];
  const list = raw.filter((v, i): v is RecoveryMetric => RECOVERY_METRICS.includes(v) && raw.indexOf(v) === i).slice(0, RECOVERY_MAX);
  return list.length ? list : [...RECOVERY_DEFAULT];
}

/** Antippen in der Auswahl: an/aus. Der letzte bleibt, ein vierter ersetzt den zuletzt gewählten. */
export function toggleRecovery(list: RecoveryMetric[], m: RecoveryMetric): RecoveryMetric[] {
  if (list.includes(m)) return list.length > 1 ? list.filter((x) => x !== m) : list;
  if (list.length < RECOVERY_MAX) return [...list, m];
  return [...list.slice(0, RECOVERY_MAX - 1), m];
}
