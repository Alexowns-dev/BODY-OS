import { formatKcal, MEALS, type Meal } from './nutrition.ts';
import { formatSigned } from './weight.ts';

/**
 * Kurze Wochenanalyse für die Coach-Kachel auf „Heute“.
 *
 * Die Ringe zeigen schon, wo der Tag steht – hier steht deshalb nie eine Tageszahl,
 * sondern ein Muster aus den letzten sieben Tagen: das eine, was gerade am meisten bringt.
 * Regelbasiert und kostenlos – läuft auch ohne KI-Coach. Ton: fordernd, aber fair.
 */

export type DayNutrition = {
  day: string;
  kcal: number;
  proteinG: number;
  meals: Partial<Record<Meal, { kcal: number; proteinG: number }>>;
};

export type InsightInput = {
  /** Abgeschlossene Tage der letzten Woche (ohne heute), nur vollständig eingetragene (siehe day-completeness.ts). */
  days: DayNutrition[];
  targets: { kcal: number; proteinG: number } | null;
  /** Gewichtstrend in kg/Woche (negativ = Abnahme), null = zu wenig Messungen. */
  weightPerWeekKg: number | null;
  /** Geplantes Tempo in kg/Woche (negativ = abnehmen). */
  targetRateKg: number | null;
};

export type InsightKind = 'start' | 'pace' | 'protein' | 'kcal' | 'weekend' | 'praise' | 'steady';
export type Insight = { kind: InsightKind; text: string };

/** Ab so vielen eingetragenen Tagen lohnt sich ein Muster. */
const MIN_DAYS = 3;

const MEAL_TIP: Record<Exclude<Meal, 'snack'>, string> = {
  breakfast: 'Skyr, Quark oder Eier heben das schnell',
  lunch: 'eine Handvoll Hähnchen, Fisch oder Linsen dazu macht viel aus',
  dinner: 'eine Portion mageres Fleisch, Fisch oder Tofu dazu macht viel aus',
};

const mealLabel = (m: Meal) => MEALS.find((x) => x.value === m)?.label ?? m;
const avg = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
const rate = (kg: number) => `${formatSigned(kg)} kg`;

/** Samstag oder Sonntag? (Tages-Schlüssel YYYY-MM-DD, unabhängig von der Zeitzone) */
function isWeekend(day: string): boolean {
  const [y, m, d] = day.split('-').map(Number);
  const wd = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  return wd === 0 || wd === 6;
}

/** Durchschnitt pro Mahlzeit über die Tage, an denen sie gegessen wurde (nur regelmäßige Mahlzeiten). */
function mealAverages(days: DayNutrition[]) {
  return MEALS.map(({ value }) => {
    const hits = days.map((d) => d.meals[value]).filter((x) => x !== undefined);
    return {
      meal: value,
      share: hits.length / days.length,
      kcal: hits.length ? avg(hits.map((h) => h.kcal)) : 0,
      proteinG: hits.length ? avg(hits.map((h) => h.proteinG)) : 0,
    };
  }).filter((m) => m.share >= 0.5);
}

function paceInsight(i: InsightInput, diffKcal: number): Insight | null {
  const actual = i.weightPerWeekKg;
  const plan = i.targetRateKg;
  if (actual === null || plan === null) return null;
  const vs = `(${rate(actual)} statt ${rate(plan)} pro Woche)`;
  if (plan < 0 && actual > plan + 0.3) {
    return diffKcal > 150
      ? { kind: 'pace', text: `Im Wochenschnitt ${formatKcal(diffKcal)} kcal über dem Ziel – darum sinkt das Gewicht langsamer als geplant ${vs}.` }
      : {
          kind: 'pace',
          text: `Die Kalorien passen im Schnitt, das Gewicht sinkt trotzdem langsamer als geplant ${vs}. Oft fehlen Kleinigkeiten in den Einträgen – Öl, Getränke, Bissen zwischendurch.`,
        };
  }
  if (plan < 0 && actual < plan - 0.4) {
    return { kind: 'pace', text: `Du nimmst schneller ab als geplant ${vs}. Etwas mehr essen schützt Muskeln und Training.` };
  }
  if (plan > 0 && actual < plan - 0.2) {
    return diffKcal < -150
      ? { kind: 'pace', text: `Das Gewicht steigt langsamer als geplant ${vs} – im Schnitt fehlen ${formatKcal(-diffKcal)} kcal zum Ziel.` }
      : { kind: 'pace', text: `Das Gewicht steigt langsamer als geplant ${vs}. Ein zusätzlicher Snack am Tag bringt es in die Spur.` };
  }
  return null;
}

function proteinInsight(i: InsightInput, avgProtein: number, target: number): Insight | null {
  if (avgProtein >= target * 0.85) return null;
  const head = `Protein liegt im Wochenschnitt bei ${Math.round(avgProtein)} von ${Math.round(target)} g.`;
  const main = mealAverages(i.days).filter((m): m is typeof m & { meal: Exclude<Meal, 'snack'> } => m.meal !== 'snack');
  const weakest = main.sort((a, b) => a.proteinG - b.proteinG)[0];
  if (weakest && weakest.proteinG < 20) {
    return {
      kind: 'protein',
      text: `${head} Die größte Lücke ist das ${mealLabel(weakest.meal)} mit rund ${Math.round(weakest.proteinG)} g – ${MEAL_TIP[weakest.meal]}.`,
    };
  }
  return { kind: 'protein', text: `${head} Ein eiweißreicher Snack am Tag – Skyr, Quark oder ein Shake – schließt die Lücke.` };
}

function kcalInsight(i: InsightInput, diffKcal: number): Insight | null {
  if (diffKcal > 200) {
    const biggest = mealAverages(i.days).sort((a, b) => b.kcal - a.kcal)[0];
    const where = biggest
      ? ` Den größten Hebel hat ${biggest.meal === 'snack' ? 'das Naschen zwischendurch' : `das ${mealLabel(biggest.meal)}`} mit rund ${formatKcal(biggest.kcal)} kcal.`
      : '';
    return { kind: 'kcal', text: `Im Wochenschnitt ${formatKcal(diffKcal)} kcal über dem Ziel.${where}` };
  }
  if (diffKcal < -400) {
    return {
      kind: 'kcal',
      text: `Im Wochenschnitt ${formatKcal(-diffKcal)} kcal unter dem Ziel. Wenn das stimmt: etwas mehr essen hilft Training und Erholung. Wenn Einträge fehlen: grob nachtragen reicht.`,
    };
  }
  return null;
}

function weekendInsight(i: InsightInput): Insight | null {
  const weekend = i.days.filter((d) => isWeekend(d.day));
  const weekday = i.days.filter((d) => !isWeekend(d.day));
  if (weekend.length === 0 || weekday.length < 2) return null;
  const diff = avg(weekend.map((d) => d.kcal)) - avg(weekday.map((d) => d.kcal));
  if (diff < 400) return null;
  return {
    kind: 'weekend',
    text: `Am Wochenende isst du im Schnitt ${formatKcal(Math.round(diff / 50) * 50)} kcal mehr als unter der Woche. Völlig okay – wenn du es einplanst, passt die Woche trotzdem.`,
  };
}

export function weeklyInsight(i: InsightInput): Insight {
  if (i.days.length < MIN_DAYS) {
    return {
      kind: 'start',
      text:
        i.days.length === 0
          ? 'Sobald ein paar Tage eingetragen sind, zeige ich dir hier Muster – etwa welche Mahlzeit dir Protein kostet oder warum die Waage hängt.'
          : 'Für eine Wochenanalyse fehlen noch ein paar vollständig eingetragene Tage. Grob schätzen reicht völlig.',
    };
  }
  const avgKcal = avg(i.days.map((d) => d.kcal));
  const avgProtein = avg(i.days.map((d) => d.proteinG));
  if (!i.targets) {
    return {
      kind: 'steady',
      text: `Im Wochenschnitt ${formatKcal(avgKcal)} kcal und ${Math.round(avgProtein)} g Protein. Mit Zielen im Profil sage ich dir, wo es hakt.`,
    };
  }
  const diffKcal = Math.round(avgKcal - i.targets.kcal);
  // Reihenfolge = Wirkung: erst was das Ziel bremst, dann Muskeln, dann Muster.
  const found =
    paceInsight(i, diffKcal) ??
    proteinInsight(i, avgProtein, i.targets.proteinG) ??
    kcalInsight(i, diffKcal) ??
    weekendInsight(i);
  if (found) return found;
  if (avgProtein >= i.targets.proteinG * 0.95 && Math.abs(diffKcal) <= 150) {
    const onPlan = i.weightPerWeekKg !== null && i.targetRateKg !== null ? ' Und das Gewicht folgt dem Plan.' : '';
    return { kind: 'praise', text: `Starke Woche: Kalorien und Protein liegen im Schnitt genau im Ziel.${onPlan} Genau so weiter.` };
  }
  return {
    kind: 'steady',
    text: `Solide Woche – im Schnitt ${formatKcal(avgKcal)} kcal und ${Math.round(avgProtein)} g Protein, nah an deinen Zielen.`,
  };
}
