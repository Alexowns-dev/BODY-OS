/**
 * Ernährung – reine Logik mit Tests (nutrition.test.ts).
 * Zielberechnung: Mifflin-St-Jeor-Grundumsatz × Aktivitätsfaktor, Defizit aus dem
 * gewünschten Tempo (7.700 kcal ≈ 1 kg Fett), mit Sicherheitsgrenzen.
 */

export type Sex = 'male' | 'female';
export type ActivityLevel = 'low' | 'light' | 'moderate' | 'high';

export const ACTIVITY_LEVELS: readonly { value: ActivityLevel; label: string; hint: string; factor: number }[] = [
  { value: 'low', label: 'Wenig', hint: 'Bürojob, kaum Bewegung', factor: 1.2 },
  { value: 'light', label: 'Leicht', hint: 'Etwas Gehen, 1–3× Training', factor: 1.375 },
  { value: 'moderate', label: 'Mittel', hint: '7–10k Schritte, 3–5× Training', factor: 1.55 },
  { value: 'high', label: 'Hoch', hint: 'Körperlicher Job oder täglich Sport', factor: 1.725 },
];

export const KCAL_PER_KG_FAT = 7700;

export type TargetInput = {
  sex: Sex | null;
  birthYear: number | null;
  heightCm: number | null;
  /** Aktuelles Gewicht (Trend). */
  weightKg: number | null;
  goalWeightKg: number | null;
  activity: ActivityLevel | null;
  /** Gewünschtes Tempo in kg/Woche (negativ = abnehmen). */
  weeklyRateKg: number | null;
  /** Manuelle Vorgaben überschreiben die Berechnung. */
  kcalOverride: number | null;
  proteinOverride: number | null;
  year: number;
};

export type Targets = {
  kcal: number;
  proteinG: number;
  fatG: number;
  carbsG: number;
  bmr: number;
  tdee: number;
  /** Tägliches Defizit (negativ) bzw. Überschuss. */
  adjustment: number;
  /** Wurde das Defizit aus Sicherheitsgründen begrenzt? */
  capped: boolean;
  manualKcal: boolean;
  manualProtein: boolean;
};

export type TargetResult = { ok: true; targets: Targets } | { ok: false; missing: string[] };

export function mifflinStJeor(sex: Sex, weightKg: number, heightCm: number, age: number): number {
  return 10 * weightKg + 6.25 * heightCm - 5 * age + (sex === 'male' ? 5 : -161);
}

/**
 * Bezugsgewicht für Protein: bei deutlichem Übergewicht nicht das volle Körpergewicht
 * (sonst unrealistisch hohe Mengen), sondern das Zielgewicht bzw. Gewicht bei BMI 25.
 */
export function proteinReferenceKg(weightKg: number, heightCm: number, goalWeightKg: number | null): number {
  const bmi25 = 25 * (heightCm / 100) ** 2;
  const reference = goalWeightKg ?? bmi25;
  return Math.min(weightKg, Math.max(reference, bmi25 * 0.9));
}

const round5 = (n: number) => Math.round(n / 5) * 5;

export function computeTargets(input: TargetInput): TargetResult {
  const missing: string[] = [];
  if (!input.sex) missing.push('Geschlecht');
  if (!input.birthYear) missing.push('Geburtsjahr');
  if (!input.heightCm) missing.push('Größe');
  if (!input.weightKg) missing.push('Gewicht');
  if (!input.activity) missing.push('Aktivität');
  if (missing.length > 0 || !input.sex || !input.birthYear || !input.heightCm || !input.weightKg || !input.activity) {
    return { ok: false, missing };
  }

  const age = input.year - input.birthYear;
  const bmr = mifflinStJeor(input.sex, input.weightKg, input.heightCm, age);
  const factor = ACTIVITY_LEVELS.find((a) => a.value === input.activity)!.factor;
  const tdee = bmr * factor;

  const wanted = ((input.weeklyRateKg ?? 0) * KCAL_PER_KG_FAT) / 7;
  // Höchstens 25 % unter dem Bedarf und nie unter einem Mindestwert.
  const floor = input.sex === 'male' ? 1500 : 1200;
  const maxDeficit = Math.min(tdee * 0.25, tdee - floor);
  const adjustment = wanted < 0 ? Math.max(wanted, -maxDeficit) : Math.min(wanted, 500);
  const capped = adjustment !== wanted;

  const kcal = input.kcalOverride ?? round5(tdee + adjustment);
  const refKg = proteinReferenceKg(input.weightKg, input.heightCm, input.goalWeightKg);
  const proteinG = input.proteinOverride ?? round5(refKg * 2);
  const fatG = round5(Math.max((kcal * 0.27) / 9, refKg * 0.6));
  const carbsG = Math.max(0, round5((kcal - proteinG * 4 - fatG * 9) / 4));

  return {
    ok: true,
    targets: {
      kcal,
      proteinG,
      fatG,
      carbsG,
      bmr: Math.round(bmr),
      tdee: Math.round(tdee),
      adjustment: Math.round(adjustment),
      capped,
      manualKcal: input.kcalOverride !== null,
      manualProtein: input.proteinOverride !== null,
    },
  };
}

// ---------- Nährwerte ----------

export type Per100 = { kcal: number; protein: number; carbs: number; fat: number };
export type Nutrients = { kcal: number; proteinG: number; carbsG: number; fatG: number };

export const ZERO: Nutrients = { kcal: 0, proteinG: 0, carbsG: 0, fatG: 0 };

/** Nährwerte für eine Menge in Gramm. */
export function forAmount(per100: Per100, grams: number): Nutrients {
  const f = grams / 100;
  return {
    kcal: Math.round(per100.kcal * f),
    proteinG: Math.round(per100.protein * f * 10) / 10,
    carbsG: Math.round(per100.carbs * f * 10) / 10,
    fatG: Math.round(per100.fat * f * 10) / 10,
  };
}

export function sumNutrients(items: readonly Nutrients[]): Nutrients {
  return items.reduce(
    (acc, n) => ({
      kcal: acc.kcal + n.kcal,
      proteinG: acc.proteinG + n.proteinG,
      carbsG: acc.carbsG + n.carbsG,
      fatG: acc.fatG + n.fatG,
    }),
    ZERO,
  );
}

export type Meal = 'breakfast' | 'lunch' | 'dinner' | 'snack';
export const MEALS: readonly { value: Meal; label: string }[] = [
  { value: 'breakfast', label: 'Frühstück' },
  { value: 'lunch', label: 'Mittagessen' },
  { value: 'dinner', label: 'Abendessen' },
  { value: 'snack', label: 'Snacks' },
];

/** Passende Mahlzeit zur Uhrzeit – spart einen Tap. */
export function mealForHour(hour: number): Meal {
  if (hour < 10) return 'breakfast';
  if (hour < 15) return 'lunch';
  if (hour < 17) return 'snack';
  if (hour < 22) return 'dinner';
  return 'snack';
}

// ---------- Open Food Facts ----------

export type FoodDraft = {
  name: string;
  brand: string | null;
  barcode: string | null;
  per100: Per100;
  portions: { label: string; grams: number }[];
};

type OffNutriments = Record<string, number | string | undefined>;

function num(v: unknown): number | null {
  const n = typeof v === 'string' ? Number(v.replace(',', '.')) : typeof v === 'number' ? v : NaN;
  return Number.isFinite(n) && n >= 0 ? n : null;
}

/** „xx:gut-und-gunstig“ → „Gut Und Gunstig“; Strings bleiben, wie sie sind. */
function cleanBrand(brands: unknown): string | null {
  const first = Array.isArray(brands) ? brands[0] : typeof brands === 'string' ? brands.split(',')[0] : null;
  if (typeof first !== 'string' || first.trim() === '') return null;
  const raw = first.replace(/^[a-z]{2}:/, '').trim();
  return raw.includes('-') && raw === raw.toLowerCase()
    ? raw
        .split('-')
        .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
        .join(' ')
    : raw;
}

/**
 * Produkt aus Open Food Facts (Suche oder Barcode) → Entwurf.
 * null, wenn Name oder Kalorien fehlen – lieber nichts als falsche Werte.
 */
export function parseOffProduct(p: Record<string, unknown>): FoodDraft | null {
  const name = [p.product_name_de, p.product_name, p.generic_name_de].find(
    (v): v is string => typeof v === 'string' && v.trim() !== '',
  );
  const n = (p.nutriments ?? {}) as OffNutriments;
  let kcal = num(n['energy-kcal_100g']);
  if (kcal === null) {
    const kj = num(n['energy-kj_100g']) ?? num(n['energy_100g']);
    kcal = kj === null ? null : Math.round(kj / 4.184);
  }
  if (!name || kcal === null) return null;

  const serving = num(p.serving_quantity);
  const portions = serving && serving > 0 && serving < 2000 ? [{ label: `1 Portion (${Math.round(serving)} g)`, grams: serving }] : [];
  return {
    name: name.trim(),
    brand: cleanBrand(p.brands),
    barcode: typeof p.code === 'string' && p.code !== '' ? p.code : null,
    per100: {
      kcal,
      protein: num(n['proteins_100g']) ?? 0,
      carbs: num(n['carbohydrates_100g']) ?? 0,
      fat: num(n['fat_100g']) ?? 0,
    },
    portions,
  };
}

const oneDecimal = new Intl.NumberFormat('de-DE', { maximumFractionDigits: 1 });

/** 12.34 → „12,3“ */
export function formatGram(g: number): string {
  return oneDecimal.format(g);
}

/** 1234 → „1.234“ */
export function formatKcal(kcal: number): string {
  return Math.round(kcal).toLocaleString('de-DE');
}
