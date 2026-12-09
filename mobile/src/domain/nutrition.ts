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
  carbsOverride?: number | null;
  fatOverride?: number | null;
  fiberOverride?: number | null;
  /** Gemessener Verbrauch (aus Essen + Gewichtstrend, von dir übernommen) statt Formel. */
  tdeeOverride?: number | null;
  year: number;
};

export type Targets = {
  kcal: number;
  proteinG: number;
  fatG: number;
  carbsG: number;
  /** Ballaststoffe: 14 g pro 1000 kcal (DGE-Richtwert ≈ 30 g), außer manuell. */
  fiberG: number;
  /** Vorschlag ohne manuelle Werte – für „Vorschlag übernehmen“ und die Regler. */
  suggested: { kcal: number; proteinG: number; carbsG: number; fatG: number; fiberG: number };
  /** Kalorien aus den Makros (4/4/9) minus Kalorienziel; ≠ 0 nur bei manuellen Makros. */
  macroDiff: number;
  bmr: number;
  tdee: number;
  /** Verbrauch ist gemessen (nicht per Formel geschätzt). */
  measuredTdee: boolean;
  /** Tägliches Defizit (negativ) bzw. Überschuss. */
  adjustment: number;
  /** Wurde das Defizit aus Sicherheitsgründen begrenzt? */
  capped: boolean;
  manualKcal: boolean;
  manualProtein: boolean;
  manualCarbs: boolean;
  manualFat: boolean;
  manualFiber: boolean;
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

/**
 * Startverteilung: Protein 2 g/kg Bezugsgewicht, Fett 27 % (mind. 0,6 g/kg), Rest Kohlenhydrate.
 * Ein Vorschlag – manuelle Werte haben immer Vorrang.
 */
export function suggestMacros(kcal: number, refKg: number, proteinG = round5(refKg * 2)) {
  const fatG = round5(Math.max((kcal * 0.27) / 9, refKg * 0.6));
  const carbsG = Math.max(0, round5((kcal - proteinG * 4 - fatG * 9) / 4));
  return { proteinG, fatG, carbsG };
}

export function suggestFiber(kcal: number): number {
  return Math.max(20, round5((kcal / 1000) * 14));
}

/** Anteil an den Kalorien in Prozent (Protein/KH 4 kcal/g, Fett 9 kcal/g). */
export function kcalShare(grams: number, kcalPerGram: 4 | 9, kcal: number): number {
  return kcal > 0 ? Math.round(((grams * kcalPerGram) / kcal) * 100) : 0;
}

/**
 * Plausible Angaben für die Formel – ein halb getipptes „199“ statt „1990“ soll in der Vorschau kein unsinniges
 * Ziel ergeben. Weit genug, dass alles, was das Profil speichern lässt (Jahrgang 1920–2015), hier durchgeht.
 */
export const PLAUSIBLE = { ageMin: 10, ageMax: 110, heightMin: 100, heightMax: 250 } as const;

/** Liegt das Geburtsjahr in einem sinnvollen Bereich (10 bis 110 Jahre alt)? */
export function plausibleBirthYear(birthYear: number, year: number): boolean {
  const age = year - birthYear;
  return Number.isInteger(birthYear) && age >= PLAUSIBLE.ageMin && age <= PLAUSIBLE.ageMax;
}

export function plausibleHeight(cm: number): boolean {
  return cm >= PLAUSIBLE.heightMin && cm <= PLAUSIBLE.heightMax;
}

export function computeTargets(input: TargetInput): TargetResult {
  const missing: string[] = [];
  if (!input.sex) missing.push('Geschlecht');
  if (!input.birthYear || !plausibleBirthYear(input.birthYear, input.year)) missing.push('Geburtsjahr');
  if (!input.heightCm || !plausibleHeight(input.heightCm)) missing.push('Größe');
  if (!input.weightKg) missing.push('Gewicht');
  if (!input.activity) missing.push('Aktivität');
  if (missing.length > 0 || !input.sex || !input.birthYear || !input.heightCm || !input.weightKg || !input.activity) {
    return { ok: false, missing };
  }

  const age = input.year - input.birthYear;
  const bmr = mifflinStJeor(input.sex, input.weightKg, input.heightCm, age);
  const factor = ACTIVITY_LEVELS.find((a) => a.value === input.activity)!.factor;
  const tdee = input.tdeeOverride ?? bmr * factor;

  const wanted = ((input.weeklyRateKg ?? 0) * KCAL_PER_KG_FAT) / 7;
  // Höchstens 25 % unter dem Bedarf und nie unter einem Mindestwert. Liegt der Bedarf selbst schon darunter
  // (z. B. sehr niedrig gemessen), gibt es kein Defizit – aber auch keinen Überschuss, wenn du abnehmen willst.
  const floor = input.sex === 'male' ? 1500 : 1200;
  const maxDeficit = Math.max(0, Math.min(tdee * 0.25, tdee - floor));
  const adjustment = wanted < 0 ? Math.max(wanted, -maxDeficit) : Math.min(wanted, 500);
  const capped = adjustment !== wanted;

  const autoKcal = round5(tdee + adjustment);
  const kcal = input.kcalOverride ?? autoKcal;
  const refKg = proteinReferenceKg(input.weightKg, input.heightCm, input.goalWeightKg);
  const split = suggestMacros(kcal, refKg);
  const proteinG = input.proteinOverride ?? split.proteinG;
  const fatG = input.fatOverride ?? suggestMacros(kcal, refKg, proteinG).fatG;
  // Kohlenhydrate füllen den Rest – außer du hast sie selbst festgelegt.
  const carbsG = input.carbsOverride ?? Math.max(0, round5((kcal - proteinG * 4 - fatG * 9) / 4));
  const fiberG = input.fiberOverride ?? suggestFiber(kcal);
  const auto = suggestMacros(autoKcal, refKg);

  return {
    ok: true,
    targets: {
      kcal,
      proteinG,
      fatG,
      carbsG,
      fiberG,
      suggested: { kcal: autoKcal, ...auto, fiberG: suggestFiber(autoKcal) },
      macroDiff: Math.round(proteinG * 4 + carbsG * 4 + fatG * 9 - kcal),
      bmr: Math.round(bmr),
      tdee: Math.round(tdee),
      measuredTdee: input.tdeeOverride != null,
      adjustment: Math.round(adjustment) || 0, // nie „−0“
      capped,
      manualKcal: input.kcalOverride !== null,
      manualProtein: input.proteinOverride !== null,
      manualCarbs: input.carbsOverride != null,
      manualFat: input.fatOverride != null,
      manualFiber: input.fiberOverride != null,
    },
  };
}

// ---------- Nährwerte ----------

export type Per100 = { kcal: number; protein: number; carbs: number; fat: number; fiber?: number | null };
export type Nutrients = { kcal: number; proteinG: number; carbsG: number; fatG: number; fiberG: number };

export const ZERO: Nutrients = { kcal: 0, proteinG: 0, carbsG: 0, fatG: 0, fiberG: 0 };

/** Nährwerte für eine Menge in Gramm. */
export function forAmount(per100: Per100, grams: number): Nutrients {
  const f = grams / 100;
  return {
    kcal: Math.round(per100.kcal * f),
    proteinG: Math.round(per100.protein * f * 10) / 10,
    carbsG: Math.round(per100.carbs * f * 10) / 10,
    fatG: Math.round(per100.fat * f * 10) / 10,
    fiberG: Math.round((per100.fiber ?? 0) * f * 10) / 10,
  };
}

export function sumNutrients(items: readonly Nutrients[]): Nutrients {
  return items.reduce(
    (acc, n) => ({
      kcal: acc.kcal + n.kcal,
      proteinG: acc.proteinG + n.proteinG,
      carbsG: acc.carbsG + n.carbsG,
      fatG: acc.fatG + n.fatG,
      fiberG: acc.fiberG + (n.fiberG ?? 0),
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
/**
 * Wie gut passt ein Lebensmittel zur gewählten Mahlzeit? Oft zu genau dieser Mahlzeit gegessen zählt am meisten,
 * dann insgesamt oft, dann kürzlich. So stehen morgens Haferflocken oben und abends das übliche Abendessen.
 */
export function mealScore(s: { usesMeal: number; usesAll: number; daysSinceLast: number }): number {
  const recency = s.daysSinceLast <= 2 ? 2 : s.daysSinceLast <= 7 ? 1 : 0;
  return Math.min(s.usesMeal, 30) * 3 + Math.min(s.usesAll, 30) + recency;
}

/**
 * „Übliche Mahlzeit“: dieselbe Kombination aus mindestens zwei Lebensmitteln, an mindestens
 * `minDays` Tagen zur gleichen Mahlzeit gegessen. Gibt die häufigste zurück (bei Gleichstand die jüngste).
 */
export function pickUsualCombo(days: { day: string; foodIds: string[] }[], minDays = 3): { foodIds: string[]; days: number } | null {
  const counts = new Map<string, { n: number; last: string }>();
  for (const d of days) {
    const ids = [...new Set(d.foodIds)].sort();
    if (ids.length < 2) continue;
    const sig = ids.join('|');
    const c = counts.get(sig) ?? { n: 0, last: '' };
    counts.set(sig, { n: c.n + 1, last: d.day > c.last ? d.day : c.last });
  }
  let best: { sig: string; n: number; last: string } | null = null;
  for (const [sig, c] of counts) {
    if (c.n < minDays) continue;
    if (!best || c.n > best.n || (c.n === best.n && c.last > best.last)) best = { sig, ...c };
  }
  return best ? { foodIds: best.sig.split('|'), days: best.n } : null;
}

export function mealForHour(hour: number): Meal {
  if (hour < 10) return 'breakfast';
  if (hour < 15) return 'lunch';
  if (hour < 17) return 'snack';
  if (hour < 22) return 'dinner';
  return 'snack';
}

// ---------- Open Food Facts ----------

/** Mengeneinheit eines Lebensmittels. Getränke in ml; Nährwerte gelten dann pro 100 ml (1 ml ≈ 1 g). */
export type FoodUnit = 'g' | 'ml';

export type FoodDraft = {
  name: string;
  brand: string | null;
  barcode: string | null;
  per100: Per100;
  portions: { label: string; grams: number }[];
  unit: FoodUnit;
};

/** 250, 'ml' → „250 ml“ */
export function formatAmount(value: number, unit: FoodUnit): string {
  return `${formatGram(value)} ${unit}`;
}

/** Größte ganze Packung (fest), die noch als Startmenge taugt – z. B. Joghurtbecher oder Riegel. */
const WHOLE_PACK_DEFAULT_MAX_G = 250;

/**
 * Startmenge beim Eintragen: die erste Portion – aber nie eine große ganze Packung (z. B. 400-g-Glas Nutella
 * = über 2.000 kcal mit einem schnellen Tipp). Getränke bis 0,5 l bleiben (Dose/Flasche trinkt man meist ganz).
 * null = keine passende Portion → 100 g/ml.
 */
export function defaultPortion<P extends { label: string; grams: number }>(portions: readonly P[], unit: FoodUnit): P | null {
  return portions.find((p) => !(unit === 'g' && p.label.startsWith('Ganze Packung') && p.grams > WHOLE_PACK_DEFAULT_MAX_G)) ?? null;
}

/** Passt die Einheit in einer Portionsbezeichnung an: „1 Portion (125 g)“ → „1 Portion (125 ml)“. */
export function relabelPortion(label: string, unit: FoodUnit): string {
  return label.replace(/\((\d[\d.,]*)\s*(g|ml)\)$/, `($1 ${unit})`);
}

/** Einheit aus einer Angabe wie „ml“, „250 ml“, „0,5 l“, „330ml“ – null, wenn unklar. */
function unitFrom(v: unknown, requireNumber: boolean): FoodUnit | null {
  if (typeof v !== 'string') return null;
  const s = v.trim().toLowerCase();
  if (requireNumber ? /\d\s*(ml|cl|dl|l)\b/.test(s) : /^(ml|cl|dl|l)\b/.test(s)) return 'ml';
  if (requireNumber ? /\d\s*(g|kg|mg)\b/.test(s) : /^(g|kg|mg)\b/.test(s)) return 'g';
  return null;
}

/** Getränk? Erst die Mengenangaben, dann die Nährwert-Basis, zuletzt die Kategorie. */
function offUnit(p: Record<string, unknown>): FoodUnit {
  const cats = Array.isArray(p.categories_tags) ? (p.categories_tags as unknown[]) : [];
  return (
    unitFrom(p.serving_quantity_unit, false) ??
    unitFrom(p.product_quantity_unit, false) ??
    unitFrom(p.serving_size, true) ??
    unitFrom(p.quantity, true) ??
    (p.nutrition_data_per === '100ml' ? 'ml' : null) ??
    (cats.includes('en:beverages') && !cats.includes('en:plant-based-foods') ? 'ml' : 'g')
  );
}

type OffNutriments = Record<string, number | string | undefined>;

function num(v: unknown): number | null {
  const n = typeof v === 'string' ? Number(v.replace(',', '.')) : typeof v === 'number' ? v : NaN;
  return Number.isFinite(n) && n >= 0 ? n : null;
}

/** „xx:gut-und-gunstig“ → „Gut Und Gunstig“; Strings bleiben, wie sie sind. */
export function cleanBrand(brands: unknown): string | null {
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
 * null, wenn Name oder Kalorien fehlen oder die Werte unmöglich sind – lieber nichts als falsche Werte.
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
  const protein = num(n['proteins_100g']) ?? 0;
  const carbs = num(n['carbohydrates_100g']) ?? 0;
  const fat = num(n['fat_100g']) ?? 0;
  // Offene Datenbank, offene Fehler: kJ als kcal eingetragen oder Werte über 100 g pro 100 g.
  // Lieber „nicht gefunden“ (dann selbst anlegen) als falsche Zahlen im Tagebuch.
  if (kcal > 950 || protein > 100 || carbs > 100 || fat > 100 || protein + carbs + fat > 101) return null;

  const unit = offUnit(p);
  const ok = (v: number | null): v is number => v !== null && v > 0 && v <= 2000;
  const serving = num(p.serving_quantity);
  const pack = num(p.product_quantity);
  let portions: FoodDraft['portions'] = [];
  // „Portion“ so groß wie die Packung (z. B. 400 g Hack) ist in Wahrheit die ganze Packung – dann auch so nennen,
  // damit sie nicht als Startmenge vorgewählt wird.
  const servingIsPack = ok(serving) && ok(pack) && Math.abs(pack - serving) < 1;
  if (ok(serving) && !servingIsPack) portions.push({ label: `1 Portion (${formatGram(serving)} ${unit})`, grams: serving });
  if (ok(pack)) {
    const whole = { label: `Ganze Packung (${formatGram(pack)} ${unit})`, grams: pack };
    // Dose oder kleine Flasche trinkt man meist ganz – dann zuerst anbieten.
    if (unit === 'ml' && pack <= 500) portions.unshift(whole);
    else portions.push(whole);
  }
  const per100: Per100 = {
    kcal,
    protein,
    carbs,
    fat,
    // Ballaststoffe nur, wenn plausibel – sonst lieber unbekannt.
    fiber: (() => {
      const f = num(n['fiber_100g']);
      return f !== null && f <= 100 ? f : null;
    })(),
  };
  // Eier zählt man in Stück – Packungsangaben („10 Stück“) helfen da nicht.
  if (isEgg(name, per100)) portions = eggPortions(eggSize(`${name} ${typeof p.quantity === 'string' ? p.quantity : ''}`));
  return {
    name: name.trim(),
    brand: cleanBrand(p.brands),
    barcode: typeof p.code === 'string' && p.code !== '' ? p.code : null,
    per100,
    portions,
    unit,
  };
}

// ---------- Eier ----------

/**
 * Essbarer Anteil eines Eis ohne Schale je Gewichtsklasse (Mitte der EU-Klasse, Schale ca. 11 %).
 * S unter 53 g, M 53–63 g, L 63–73 g, XL ab 73 g – jeweils mit Schale.
 */
export const EGG_GRAMS = { S: 43, M: 51, L: 60, XL: 69 } as const;
export type EggSize = keyof typeof EGG_GRAMS;

/** Ganzes Hühnerei (roh, gekocht, Packung Eier)? Name plus Nährwerte – so fallen Eiernudeln, Eiklar & Co. raus. */
export function isEgg(name: string, per100: Per100): boolean {
  const words = name.toLowerCase().split(/[^a-zäöüß]+/);
  const eggWord = words.some((w) => w === 'ei' || w === 'eier' || w === 'hühnerei' || w === 'vollei' || (w.endsWith('eier') && !w.startsWith('wachtel')));
  return eggWord && per100.kcal >= 120 && per100.kcal <= 200 && per100.protein >= 10 && per100.protein <= 16 && per100.carbs <= 3;
}

/** Gewichtsklasse aus Name oder Packungsangabe („Eier Freiland M“, „10 Stück, Gr. L“) – sonst M. */
export function eggSize(text: string): EggSize {
  const m = /(?:^|[^A-Za-z])(XL|L|M|S)(?![A-Za-z])/.exec(text);
  return (m?.[1] as EggSize | undefined) ?? 'M';
}

export function eggPortions(size: EggSize): FoodDraft['portions'] {
  const g = EGG_GRAMS[size];
  return [
    { label: `1 Ei (${size})`, grams: g },
    { label: `2 Eier (${size})`, grams: g * 2 },
    { label: `3 Eier (${size})`, grams: g * 3 },
  ];
}

const oneDecimal = new Intl.NumberFormat('de-DE', { maximumFractionDigits: 1 });
const inputDecimal = new Intl.NumberFormat('de-DE', { maximumFractionDigits: 1, useGrouping: false });

/** 12.34 → „12,3“ */
export function formatGram(g: number): string {
  return oneDecimal.format(g);
}

/**
 * Für Eingabefelder: ohne Tausenderpunkt (1000 → „1000“, 62.5 → „62,5“). Sonst liest die Eingabe
 * „1.000“ später als 1 g.
 */
export function formatGramInput(g: number): string {
  return inputDecimal.format(g);
}

/** 1234 → „1.234“ */
export function formatKcal(kcal: number): string {
  return Math.round(kcal).toLocaleString('de-DE');
}
