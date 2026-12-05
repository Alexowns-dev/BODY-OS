import { formatKcal } from './nutrition.ts';
import { formatSigned } from './weight.ts';

/** 15 → „15“, 14.56 → „14,6“ (ohne „,0“ im Fließtext). */
const kg = (n: number) => new Intl.NumberFormat('de-DE', { maximumFractionDigits: 1 }).format(n);

/**
 * Tagesbrief des Coaches – regelbasiert, bis der KI-Coach (Schritt 6) übernimmt.
 * Ton: fordernd, aber fair. Fehlende Einträge werden eingeordnet, nie vorgeworfen.
 */
export type BriefInput = {
  hour: number;
  /** 0 = Montag … 6 = Sonntag */
  weekday: number;
  name: string | null;
  weight: { trendKg: number; perWeekKg: number | null; daysSinceLast: number } | null;
  goalWeightKg: number | null;
  /** Gewünschtes Tempo kg/Woche (negativ = abnehmen). */
  targetRateKg: number | null;
  food: { kcal: number; proteinG: number; entries: number };
  targets: { kcal: number; proteinG: number } | null;
  trainedToday: boolean;
  workoutsThisWeek: number;
  trainingDays: number | null;
  /** Tage seit dem letzten Training, null = noch nie. */
  daysSinceWorkout: number | null;
  /** Nächste Einheit aus dem Plan, z. B. „Ganzkörper B“. */
  nextSession?: string | null;
};

export type BriefLine = { kind: 'training' | 'food' | 'weight'; text: string };
export type Brief = { greeting: string; lines: BriefLine[] };

export function greeting(hour: number, name: string | null): string {
  const base = hour < 5 ? 'Späte Runde' : hour < 11 ? 'Guten Morgen' : hour < 17 ? 'Hallo' : 'Guten Abend';
  return name ? `${base}, ${name}.` : `${base}.`;
}

function trainingLine(i: BriefInput): string | null {
  if (i.trainedToday) return 'Training ist erledigt – genau so baut man ein Comeback.';
  const next = i.nextSession ?? null;
  if (i.daysSinceWorkout === null) {
    return `Heute ist ein guter Tag für ${next ?? 'Einheit 1'}. Leicht anfangen ist völlig okay – Hauptsache, du fängst an.`;
  }
  const due = next ? `Heute wäre ${next} dran.` : 'Heute wäre ein guter Tag.';
  const goal = i.trainingDays;
  if (goal !== null) {
    if (i.workoutsThisWeek >= goal) return `Wochenziel erreicht (${i.workoutsThisWeek}/${goal}). Heute zählt Erholung genauso.`;
    const remaining = goal - i.workoutsThisWeek;
    const daysLeft = 7 - i.weekday; // inklusive heute
    // Mit einem Ruhetag zwischen den Einheiten wird es knapp → heute trainieren.
    if (remaining * 2 - 1 >= daysLeft) {
      return remaining === 1
        ? `Eine Einheit fehlt noch diese Woche – ${next ? `${next} heute` : 'heute trainieren'} hält den Plan.`
        : `Noch ${remaining} Einheiten bis Sonntag – ${next ? `${next} heute` : 'heute trainieren'} hält die Woche im Plan.`;
    }
    if (i.daysSinceWorkout >= 3) return `Letztes Training vor ${i.daysSinceWorkout} Tagen. ${due}`;
    return `${i.workoutsThisWeek} von ${goal} Einheiten diese Woche – du liegst im Plan.`;
  }
  if (i.daysSinceWorkout >= 3) return `Letztes Training vor ${i.daysSinceWorkout} Tagen. ${due}`;
  return null;
}

function foodLine(i: BriefInput): string | null {
  const { food, targets, hour } = i;
  if (food.entries === 0) {
    if (hour < 11) return null;
    if (hour >= 20)
      return 'Heute ist beim Essen nichts eingetragen. Kein Problem – grob nachtragen, was du noch weißt, reicht völlig.';
    return 'Beim Essen ist heute noch nichts eingetragen. Schätzen reicht – Hauptsache, der Tag ist nicht leer.';
  }
  if (!targets) return `Bisher ${formatKcal(food.kcal)} kcal und ${Math.round(food.proteinG)} g Protein.`;
  const leftKcal = Math.round(targets.kcal - food.kcal);
  const leftProtein = Math.round(targets.proteinG - food.proteinG);
  if (leftKcal < -150) return `${formatKcal(-leftKcal)} kcal über dem Ziel. Kein Drama – morgen einfach wieder im Rahmen.`;
  if (leftProtein > 20) {
    const tip = hour >= 15 ? 'mach das Abendessen eiweißreich' : 'setz bei jeder Mahlzeit auf Eiweiß';
    if (leftKcal < leftProtein * 4)
      return `Noch ${leftProtein} g Protein, aber kaum Kalorien übrig – jetzt mageres Eiweiß wie Skyr oder Hähnchen.`;
    return `Noch ${leftProtein} g Protein offen – ${tip}.`;
  }
  return 'Protein sitzt. Der Rest des Tages ist Spielraum – sauber.';
}

function weightLine(i: BriefInput): string | null {
  const w = i.weight;
  if (!w) return 'Wieg dich morgen früh – nach ein paar Messungen siehst du deinen echten Trend.';
  if (w.daysSinceLast >= 4) return `Letzte Messung vor ${w.daysSinceLast} Tagen. Morgen früh kurz wiegen hält den Trend genau.`;
  const toGo = i.goalWeightKg !== null ? w.trendKg - i.goalWeightKg : null;
  const rest =
    toGo !== null && Math.abs(toGo) >= 0.5 ? ` Noch ${kg(Math.abs(toGo))} kg bis zum Ziel (${kg(i.goalWeightKg!)} kg).` : '';
  const target = i.targetRateKg;
  if (w.perWeekKg === null || target === null || target >= 0) {
    return toGo !== null && Math.abs(toGo) < 0.5 ? 'Du bist am Zielgewicht. Jetzt geht es ums Halten.' : rest.trim() || null;
  }
  const rate = w.perWeekKg;
  const r = `Trend ${formatSigned(rate)} kg/Woche`;
  if (rate <= target * 1.5) return `${r} – schneller als geplant. Achte aufs Protein, damit Fett geht und kein Muskel.`;
  if (rate <= target * 0.6) return `${r} – im Plan.${rest}`;
  if (rate > 0.1) return `${r} – leicht steigend. Kein Grund zur Panik, aber schau auf die Kalorien der letzten Tage.`;
  return `${r} – etwas langsamer als geplant. Wasser schwankt; entscheidend sind die nächsten zwei Wochen.`;
}

export function dailyBrief(i: BriefInput): Brief {
  const t = trainingLine(i);
  const f = foodLine(i);
  const w = weightLine(i);
  const all: (BriefLine | null)[] = [
    t ? { kind: 'training', text: t } : null,
    f ? { kind: 'food', text: f } : null,
    w ? { kind: 'weight', text: w } : null,
  ];
  const [tl, fl, wl] = all;
  const ordered = i.hour < 11 ? [wl, tl, fl] : [tl, fl, wl];
  return { greeting: greeting(i.hour, i.name), lines: ordered.filter((l): l is BriefLine => l !== null).slice(0, 3) };
}
