/**
 * Apple-Health-Daten zu Tageswerten zusammenfassen – reine Rechenlogik ohne HealthKit,
 * damit sie testbar bleibt. Schlaf zählt zu dem Tag, an dem du aufwachst.
 */

/** Werte von HKCategoryValueSleepAnalysis. */
export const SLEEP_VALUE = { inBed: 0, asleep: 1, awake: 2, core: 3, deep: 4, rem: 5 } as const;

export type SleepSample = { start: Date; end: Date; value: number };

export type Night = {
  /** Tag des Aufwachens (JJJJ-MM-TT). */
  day: string;
  asleepMin: number;
  /** Phasen nur, wenn die Watch sie gemessen hat – sonst null. */
  deepMin: number | null;
  remMin: number | null;
  coreMin: number | null;
  awakeMin: number | null;
  /** Einschlafen / Aufwachen (ISO). */
  start: string;
  end: string;
};

const HOUR = 3_600_000;

/**
 * Zu welchem Tag gehört ein Schlafabschnitt? Endet er vor 18 Uhr, zum selben Tag (Nacht oder Mittagsschlaf),
 * danach zum nächsten (Einschlafen am späten Abend).
 */
export function sleepDayOf(end: Date, dayKey: (d: Date) => string): string {
  return dayKey(new Date(end.getTime() + 6 * HOUR));
}

/** Gesamtlänge in Minuten, Überlappungen nur einmal gezählt (iPhone und Watch messen oft doppelt). */
export function unionMinutes(intervals: { start: Date; end: Date }[]): number {
  const list = intervals
    .map((i) => [i.start.getTime(), i.end.getTime()] as const)
    .filter(([a, b]) => b > a)
    .sort((x, y) => x[0] - y[0]);
  let total = 0;
  let curStart = -Infinity;
  let curEnd = -Infinity;
  for (const [a, b] of list) {
    if (a > curEnd) {
      if (curEnd > curStart) total += curEnd - curStart;
      curStart = a;
      curEnd = b;
    } else if (b > curEnd) {
      curEnd = b;
    }
  }
  if (curEnd > curStart) total += curEnd - curStart;
  return Math.round(total / 60_000);
}

/**
 * Nächte aus Schlaf-Proben: Gibt es Phasen (Watch), zählen nur die Phasen – sonst „geschlafen“ ohne Phase.
 * „Im Bett“ allein ist kein Schlaf und wird ignoriert.
 */
export function nightsFromSamples(samples: SleepSample[], dayKey: (d: Date) => string): Night[] {
  const byDay = new Map<string, SleepSample[]>();
  for (const s of samples) {
    if (!(s.end > s.start)) continue;
    const day = sleepDayOf(s.end, dayKey);
    const list = byDay.get(day);
    if (list) list.push(s);
    else byDay.set(day, [s]);
  }

  const nights: Night[] = [];
  for (const [day, list] of byDay) {
    const of = (...values: number[]) => list.filter((s) => values.includes(s.value));
    const staged = of(SLEEP_VALUE.core, SLEEP_VALUE.deep, SLEEP_VALUE.rem);
    const asleep = staged.length ? staged : of(SLEEP_VALUE.asleep);
    if (!asleep.length) continue;
    const asleepMin = unionMinutes(asleep);
    if (asleepMin <= 0) continue;
    const awake = of(SLEEP_VALUE.awake);
    nights.push({
      day,
      asleepMin,
      deepMin: staged.length ? unionMinutes(of(SLEEP_VALUE.deep)) : null,
      remMin: staged.length ? unionMinutes(of(SLEEP_VALUE.rem)) : null,
      coreMin: staged.length ? unionMinutes(of(SLEEP_VALUE.core)) : null,
      awakeMin: awake.length ? unionMinutes(awake) : null,
      start: new Date(Math.min(...asleep.map((s) => s.start.getTime()))).toISOString(),
      end: new Date(Math.max(...asleep.map((s) => s.end.getTime()))).toISOString(),
    });
  }
  return nights.sort((a, b) => a.day.localeCompare(b.day));
}

export type HealthDayValues = {
  day: string;
  steps: number | null;
  activeKcal: number | null;
  restingHr: number | null;
  hrvMs: number | null;
  sleepMinutes: number | null;
  deepMin?: number | null;
  remMin?: number | null;
  coreMin?: number | null;
  awakeMin?: number | null;
  sleepStart?: string | null;
  sleepEnd?: string | null;
};

export type HealthAverages = {
  days: number;
  sleepMin: number | null;
  steps: number | null;
  restingHr: number | null;
  hrvMs: number | null;
  activeKcal: number | null;
};

/** Mittelwerte – nur über Tage, an denen es den Wert gibt (fehlende Tage zählen nicht als 0). */
export function healthAverages(days: HealthDayValues[]): HealthAverages {
  const avg = (pick: (d: HealthDayValues) => number | null | undefined) => {
    const v = days.map(pick).filter((x): x is number => typeof x === 'number' && Number.isFinite(x));
    return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null;
  };
  return {
    days: days.length,
    sleepMin: avg((d) => d.sleepMinutes),
    steps: avg((d) => d.steps),
    restingHr: avg((d) => d.restingHr),
    hrvMs: avg((d) => d.hrvMs),
    activeKcal: avg((d) => d.activeKcal),
  };
}

/** 452 → „7:32“ */
export function formatSleep(min: number): string {
  const m = Math.round(min);
  return `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}`;
}

/** Eine Zeile je Tag für den Coach: „03.12. Schlaf 7:12 (Tief 0:58, REM 1:31), 8.412 Schritte, Ruhepuls 61, HRV 48 ms“. */
export function healthDayLine(d: HealthDayValues): string | null {
  const parts: string[] = [];
  if (d.sleepMinutes != null) {
    const st = [d.deepMin != null ? `Tief ${formatSleep(d.deepMin)}` : null, d.remMin != null ? `REM ${formatSleep(d.remMin)}` : null]
      .filter(Boolean)
      .join(', ');
    parts.push(`Schlaf ${formatSleep(d.sleepMinutes)}${st ? ` (${st})` : ''}`);
  }
  if (d.steps != null) parts.push(`${Math.round(d.steps).toLocaleString('de-DE')} Schritte`);
  if (d.activeKcal != null) parts.push(`${Math.round(d.activeKcal)} aktive kcal`);
  if (d.restingHr != null) parts.push(`Ruhepuls ${Math.round(d.restingHr)}`);
  if (d.hrvMs != null) parts.push(`HRV ${Math.round(d.hrvMs)} ms`);
  if (!parts.length) return null;
  const [, mo, da] = d.day.split('-');
  return `${da}.${mo}. ${parts.join(', ')}`;
}

/**
 * Kurzfassung für den Coach: letzte 7 Tage im Schnitt gegen die 4 Wochen davor, plus letzte Nacht.
 * `days` aufsteigend, der letzte Eintrag ist heute.
 */
export function healthSummaryText(days: HealthDayValues[], today: string): string | null {
  const sorted = [...days].sort((a, b) => a.day.localeCompare(b.day));
  const cut = (n: number) => shiftDay(today, -n);
  const week = sorted.filter((d) => d.day > cut(7));
  const before = sorted.filter((d) => d.day <= cut(7) && d.day > cut(35));
  const w = healthAverages(week);
  const b = healthAverages(before);
  const parts: string[] = [];
  const cmp = (now: number | null, then: number | null, fmt: (n: number) => string) =>
    now == null ? null : then == null ? fmt(now) : `${fmt(now)} (vorher ${fmt(then)})`;
  const sleep = cmp(w.sleepMin, b.sleepMin, (n) => `${formatSleep(n)} h`);
  if (sleep) parts.push(`Schlaf Ø ${sleep}`);
  const steps = cmp(w.steps, b.steps, (n) => Math.round(n).toLocaleString('de-DE'));
  if (steps) parts.push(`Schritte Ø ${steps}`);
  const hr = cmp(w.restingHr, b.restingHr, (n) => String(Math.round(n)));
  if (hr) parts.push(`Ruhepuls Ø ${hr}`);
  const hrv = cmp(w.hrvMs, b.hrvMs, (n) => `${Math.round(n)} ms`);
  if (hrv) parts.push(`HRV Ø ${hrv}`);
  if (!parts.length) return null;
  const last = sorted.filter((d) => d.sleepMinutes != null).at(-1);
  const lastLine = last && last.day >= cut(1) ? healthDayLine({ ...last, steps: null, activeKcal: null, restingHr: null, hrvMs: null }) : null;
  return `Gesundheit (7 Tage, in Klammern die 4 Wochen davor): ${parts.join(', ')}.${lastLine ? ` Letzte Nacht: ${lastLine.replace(/^\S+ /, '')}.` : ''}`;
}

function shiftDay(day: string, delta: number): string {
  const [y, m, d] = day.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + delta));
  return dt.toISOString().slice(0, 10);
}
