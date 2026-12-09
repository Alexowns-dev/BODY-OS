import { completeDayFilter } from './day-completeness.ts';
import { formatKcal, KCAL_PER_KG_FAT, type Meal } from './nutrition.ts';
import { formatSigned, formatWeight } from './weight.ts';

/**
 * Langzeit-Auswertung für den Coach – rein lokal, kostenlos, aus den Rohdaten berechnet.
 * Je länger du einträgst, desto genauer werden Wochenbilanzen, echter Verbrauch und Muster.
 * Nichts davon wird gespeichert: Es wird jedes Mal frisch berechnet und passt damit immer zu den Daten
 * (auch wenn du später etwas korrigierst oder löschst).
 */

/** `meals`: Mahlzeiten mit Einträgen – damit erkennt die App vergessene Mahlzeiten (siehe day-completeness.ts). */
export type FoodDay = { day: string; kcal: number; proteinG: number; meals?: readonly Meal[] };
export type TrendPoint = { day: string; kg: number; trendKg: number };
export type SleepDay = { day: string; sleepMinutes: number | null; steps: number | null };
export type CheckinLite = { week: string; sleep: number | null; stress: number | null; hunger: number | null; motivation: number | null };

/** Unter dieser Menge gilt ein Tag als unvollständig erfasst (zählt nicht für Verbrauch und Muster). */
export { MIN_FULL_DAY_KCAL } from './day-completeness.ts';

// ---------- Kalender ----------

function ms(day: string): number {
  const [y, m, d] = day.split('-').map(Number);
  return Date.UTC(y, m - 1, d);
}

function key(t: number): string {
  return new Date(t).toISOString().slice(0, 10);
}

export function shiftDay(day: string, n: number): string {
  return key(ms(day) + n * 86_400_000);
}

export function daysBetween(a: string, b: string): number {
  return Math.round((ms(b) - ms(a)) / 86_400_000);
}

/** 0 = Montag … 6 = Sonntag */
export function weekdayMon(day: string): number {
  return (new Date(ms(day)).getUTCDay() + 6) % 7;
}

export function weekStart(day: string): string {
  return shiftDay(day, -weekdayMon(day));
}

/** ISO-Kalenderwoche als „2026-W49“. */
export function isoWeekKey(day: string): string {
  const d = new Date(ms(day));
  const thursday = new Date(d.getTime() + (3 - ((d.getUTCDay() + 6) % 7)) * 86_400_000);
  const year = thursday.getUTCFullYear();
  const week = Math.ceil(((thursday.getTime() - Date.UTC(year, 0, 1)) / 86_400_000 + 1) / 7);
  return `${year}-W${String(week).padStart(2, '0')}`;
}

const dm = (day: string) => `${day.slice(8, 10)}.${day.slice(5, 7)}.`;

// ---------- Wochenbilanzen ----------

export type WeekSummary = {
  week: string;
  from: string;
  to: string;
  /** Laufende Woche (noch nicht vorbei). */
  current: boolean;
  loggedDays: number;
  avgKcal: number | null;
  avgProteinG: number | null;
  proteinHitDays: number;
  trainings: number;
  trendStart: number | null;
  trendEnd: number | null;
  avgSleepH: number | null;
  avgSteps: number | null;
  checkin: CheckinLite | null;
};

export type WeekInput = {
  today: string;
  weeks: number;
  food: readonly FoodDay[];
  workoutDays: readonly string[];
  weights: readonly TrendPoint[];
  health: readonly SleepDay[];
  checkins: readonly CheckinLite[];
  proteinTargetG: number | null;
};

const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);

/** Neueste Woche zuerst; Wochen ganz ohne Daten werden ausgelassen. */
export function weeklySummaries(i: WeekInput): WeekSummary[] {
  const out: WeekSummary[] = [];
  const thisWeek = weekStart(i.today);
  const isComplete = completeDayFilter(i.food);
  for (let w = 0; w < i.weeks; w++) {
    const from = shiftDay(thisWeek, -7 * w);
    const to = shiftDay(from, 6);
    const inWeek = (d: string) => d >= from && d <= to;
    const food = i.food.filter((d) => inWeek(d.day) && d.kcal > 0);
    const full = food.filter(isComplete);
    const trainings = i.workoutDays.filter(inWeek).length;
    const weights = i.weights.filter((p) => inWeek(p.day));
    const health = i.health.filter((h) => inWeek(h.day));
    const sleep = health.map((h) => h.sleepMinutes).filter((v): v is number => v !== null && v > 0);
    const steps = health.map((h) => h.steps).filter((v): v is number => v !== null && v > 0);
    const checkin = i.checkins.find((c) => c.week === isoWeekKey(to)) ?? null;
    if (!food.length && !trainings && !weights.length && !sleep.length && !checkin) continue;
    out.push({
      week: isoWeekKey(from),
      from,
      to,
      current: from === thisWeek,
      loggedDays: food.length,
      avgKcal: avg(full.map((d) => d.kcal)),
      avgProteinG: avg(full.map((d) => d.proteinG)),
      proteinHitDays: i.proteinTargetG ? food.filter((d) => d.proteinG >= i.proteinTargetG! * 0.9).length : 0,
      trainings,
      trendStart: weights[0]?.trendKg ?? null,
      trendEnd: weights.at(-1)?.trendKg ?? null,
      avgSleepH: sleep.length ? avg(sleep)! / 60 : null,
      avgSteps: avg(steps),
      checkin,
    });
  }
  return out;
}

export function checkinShort(c: CheckinLite): string {
  const parts = [
    c.sleep ? `Schlaf ${c.sleep}/5` : null,
    c.stress ? `Stress ${c.stress}/5` : null,
    c.hunger ? `Hunger ${c.hunger}/5` : null,
    c.motivation ? `Motivation ${c.motivation}/5` : null,
  ].filter(Boolean);
  return parts.join(', ');
}

export function formatWeek(s: WeekSummary, proteinTargetG: number | null): string {
  const parts = [`${s.week.slice(5).replace('W', 'KW ')} (${dm(s.from)}–${dm(s.to)}${s.current ? ', läuft' : ''})`];
  parts.push(`${s.loggedDays}/7 Tage Essen erfasst`);
  if (s.avgKcal !== null) parts.push(`Ø ${formatKcal(s.avgKcal)} kcal`);
  if (s.avgProteinG !== null) parts.push(`Ø ${Math.round(s.avgProteinG)} g Protein${proteinTargetG ? ` (Ziel an ${s.proteinHitDays} Tagen)` : ''}`);
  parts.push(`${s.trainings} Training${s.trainings === 1 ? '' : 's'}`);
  if (s.trendStart !== null && s.trendEnd !== null) {
    parts.push(`Trend ${formatWeight(s.trendStart)}→${formatWeight(s.trendEnd)} kg (${formatSigned(s.trendEnd - s.trendStart)})`);
  }
  if (s.avgSleepH !== null) parts.push(`Schlaf Ø ${formatWeight(s.avgSleepH)} h`);
  if (s.avgSteps !== null) parts.push(`Ø ${formatKcal(s.avgSteps)} Schritte`);
  if (s.checkin) parts.push(`Check-in: ${checkinShort(s.checkin)}`);
  return parts.join(', ');
}

// ---------- Echter Verbrauch ----------

export type TdeeEstimate =
  | { ok: true; kcal: number; loggedDays: number; windowDays: number; trendChangeKg: number; confidence: 'mittel' | 'hoch' }
  | { ok: false; reason: string };

/**
 * Tatsächlicher Tagesverbrauch aus deinen Daten (wie MacroFactor & Co.):
 * Ø gegessen − Veränderung des Gewichtstrends × 7700 kcal/kg ÷ Tage.
 * Vergessene Mahlzeiten erkennt completeDayFilter() – leichte, aber echte Tage zählen mit.
 * Braucht mindestens 14 vollständig erfasste Tage und Messungen über mindestens 14 Tage im 28-Tage-Fenster
 * bis gestern. Heute zählt nicht (der Tag ist noch nicht vorbei).
 */
export function estimateTdee(food: readonly FoodDay[], weights: readonly TrendPoint[], today: string): TdeeEstimate {
  const end = shiftDay(today, -1);
  const start = shiftDay(end, -27);
  const isComplete = completeDayFilter(food);
  const full = food.filter((d) => d.day >= start && d.day <= end && isComplete(d));
  if (full.length < 14) return { ok: false, reason: `noch zu wenig vollständig erfasste Tage (${full.length} von mindestens 14 in den letzten 4 Wochen)` };
  const inWindow = weights.filter((p) => p.day >= start && p.day <= end);
  if (inWindow.length < 4) return { ok: false, reason: `noch zu wenige Gewichtsmessungen (${inWindow.length} in den letzten 4 Wochen, mindestens 4)` };
  const first = inWindow[0];
  const last = inWindow[inWindow.length - 1];
  const span = daysBetween(first.day, last.day);
  if (span < 14) return { ok: false, reason: 'Messungen decken noch keine zwei Wochen ab' };
  const intake = avg(full.map((d) => d.kcal))!;
  const change = last.trendKg - first.trendKg;
  const kcal = Math.round((intake - (change * KCAL_PER_KG_FAT) / span) / 10) * 10;
  if (kcal < 1200 || kcal > 6000) return { ok: false, reason: 'Ergebnis unplausibel – vermutlich fehlen Einträge' };
  return {
    ok: true,
    kcal,
    loggedDays: full.length,
    windowDays: 28,
    trendChangeKg: change,
    confidence: full.length >= 24 && inWindow.length >= 8 ? 'hoch' : 'mittel',
  };
}

export function tdeeText(t: TdeeEstimate, targetKcal: number | null): string {
  if (!t.ok) return `Echter Verbrauch: ${t.reason}.`;
  const vs = targetKcal ? `; aktuelles Kalorienziel ${formatKcal(targetKcal)} kcal` : '';
  return (
    `Echter Verbrauch (aus Essen und Gewichtstrend, ${t.loggedDays} Tage, Sicherheit ${t.confidence}): ` +
    `ca. ${formatKcal(t.kcal)} kcal/Tag; Trend ${formatSigned(t.trendChangeKg)} kg in 4 Wochen${vs}.`
  );
}

// ---------- Kalorienziel nachjustieren ----------

/** Erst ab dieser Abweichung lohnt ein Vorschlag; pro Schritt höchstens so viel – lieber in Etappen. */
export const CALIBRATE_MIN_KCAL = 100;
export const CALIBRATE_MAX_STEP = 250;

/**
 * Neuer Verbrauchswert für die Zielberechnung, wenn der gemessene deutlich vom bisherigen abweicht.
 * Geht pro Schritt die Hälfte des Unterschieds, höchstens 250 kcal: Jede Messung schwankt (Wasser,
 * vergessene Einträge) – in halben Schritten mitteln sich die Wochen, statt dem Rauschen hinterherzulaufen.
 * Simuliert über ein Jahr (long-run.test.ts): nach etwa 3 Wochen eingelernt, danach deutlich ruhiger.
 */
export function calibratedTdee(estimate: TdeeEstimate, currentTdee: number): number | null {
  if (!estimate.ok) return null;
  const diff = estimate.kcal - currentTdee;
  if (Math.abs(diff) < CALIBRATE_MIN_KCAL) return null;
  const step = Math.max(-CALIBRATE_MAX_STEP, Math.min(CALIBRATE_MAX_STEP, diff / 2));
  // Auf 10 runden – aber nie über die versprochene Schrittgröße hinaus.
  const rounded = Math.round((currentTdee + step) / 10) * 10;
  return Math.max(currentTdee - CALIBRATE_MAX_STEP, Math.min(currentTdee + CALIBRATE_MAX_STEP, rounded));
}

export type CalorieSuggestion = {
  fromKcal: number;
  toKcal: number;
  /** Gemessener Verbrauch laut Daten und der Wert, mit dem künftig gerechnet wird. */
  measuredKcal: number;
  currentTdee: number;
  newTdee: number;
  /** Bisherige Grundlage: Formel oder früher übernommene Messung. */
  basis: 'formel' | 'messung';
  /** Ersetzt ein von dir fest eingetragenes Kalorienziel. */
  replacesManual: boolean;
  trendChangeKg: number;
  loggedDays: number;
};

export function calorieSuggestionText(s: CalorieSuggestion): string {
  const was = s.basis === 'formel' ? 'geschätzt waren' : 'zuletzt angesetzt waren';
  const capped = s.newTdee !== s.measuredKcal ? ` Ich gehe in Etappen vor (je die Hälfte des Unterschieds, höchstens ${CALIBRATE_MAX_STEP} kcal pro Woche).` : '';
  return (
    `Gemessen verbrauchst du ca. ${formatKcal(s.measuredKcal)} kcal am Tag (${s.loggedDays} Tage Essen, Trend ${formatSigned(s.trendChangeKg)} kg in 4 Wochen) – ` +
    `${was} ${formatKcal(s.currentTdee)} kcal.${capped}`
  );
}

// ---------- Muster ----------

export type LiftHistory = { name: string; sessions: { day: string; e1rm: number }[] };

export type PatternInput = {
  today: string;
  food: readonly FoodDay[];
  workoutDays: readonly string[];
  health: readonly SleepDay[];
  lifts: readonly LiftHistory[];
  proteinTargetG: number | null;
  plannedTrainingDays: number | null;
};

/** Auffälligkeiten, die ein Trainer ansprechen würde – Gutes wie Schwieriges, höchstens fünf. */
export function findPatterns(i: PatternInput): string[] {
  const out: string[] = [];
  const since = (n: number) => shiftDay(i.today, -n);
  const yesterday = since(1);
  const isComplete = completeDayFilter(i.food);
  const full = (from: string) => i.food.filter((d) => d.day >= from && d.day <= yesterday && isComplete(d));

  // Erfassung lückenhaft? Zuerst – sonst sind die anderen Aussagen unsicher.
  const logged7 = i.food.filter((d) => d.day >= since(7) && d.day <= yesterday && d.kcal > 0).length;
  const everLogged = i.food.some((d) => d.kcal > 0);
  if (everLogged && logged7 <= 3) out.push(`Essen nur an ${logged7} der letzten 7 Tage erfasst – Auswertungen dazu sind unsicher.`);

  // Wochenende vs. unter der Woche (8 Wochen).
  const last8 = full(since(56));
  const weekend = last8.filter((d) => weekdayMon(d.day) >= 5).map((d) => d.kcal);
  const weekdays = last8.filter((d) => weekdayMon(d.day) < 5).map((d) => d.kcal);
  if (weekend.length >= 3 && weekdays.length >= 6) {
    const diff = avg(weekend)! - avg(weekdays)!;
    if (Math.abs(diff) >= 300) {
      out.push(
        `Am Wochenende isst du im Schnitt ${formatKcal(Math.abs(Math.round(diff / 10) * 10))} kcal ${diff > 0 ? 'mehr' : 'weniger'} als unter der Woche (8 Wochen).`,
      );
    }
  }

  // Protein (14 Tage).
  if (i.proteinTargetG) {
    const days = full(since(14));
    if (days.length >= 5) {
      const hit = days.filter((d) => d.proteinG >= i.proteinTargetG! * 0.9).length;
      if (hit / days.length < 0.5) out.push(`Protein-Ziel nur an ${hit} von ${days.length} erfassten Tagen erreicht (14 Tage).`);
      else if (hit / days.length >= 0.8) out.push(`Protein sitzt: Ziel an ${hit} von ${days.length} erfassten Tagen erreicht (14 Tage).`);
    }
  }

  // Trainingsfrequenz (4 Wochen) gegenüber Plan.
  if (i.plannedTrainingDays) {
    const n = i.workoutDays.filter((d) => d >= since(28) && d <= i.today).length;
    const perWeek = n / 4;
    if (n > 0 || i.workoutDays.length > 0) {
      const ratio = perWeek / i.plannedTrainingDays;
      if (ratio < 0.75 || ratio >= 1) {
        out.push(`Im Schnitt ${formatWeight(perWeek)} Trainings pro Woche in den letzten 4 Wochen (geplant: ${i.plannedTrainingDays}).`);
      }
    }
  }

  // Kraft: Stagnation oder klarer Fortschritt.
  for (const l of i.lifts) {
    const s = l.sessions;
    if (s.length < 5) continue;
    const before = Math.max(...s.slice(0, -4).map((x) => x.e1rm));
    const recent = s.slice(-4);
    const best = Math.max(...recent.map((x) => x.e1rm));
    if (best <= before) out.push(`${l.name}: seit 4 Einheiten kein neuer Bestwert (bester e1RM ${Math.round(before)} kg).`);
    else if (best - s[s.length - 5].e1rm >= 5) out.push(`${l.name}: +${Math.round(best - s[s.length - 5].e1rm)} kg e1RM in den letzten 4 Einheiten.`);
    if (out.length >= 6) break;
  }

  // Schlaf (14 Tage).
  const sleep = i.health
    .filter((h) => h.day >= since(14) && h.sleepMinutes)
    .map((h) => h.sleepMinutes!)
    .filter((m) => m > 0);
  if (sleep.length >= 5) {
    const h = avg(sleep)! / 60;
    if (h < 6.5) out.push(`Schlaf im Schnitt nur ${formatWeight(h)} h (14 Tage) – bremst Regeneration und erhöht den Hunger.`);
  }

  return out.slice(0, 5);
}
