import { blsDraft, blsFoodId, type BlsFood } from '../domain/bls.ts';
import { estimateToFood, type FoodLogDraft } from '../domain/coach-ai.ts';
import { withSynonyms } from '../domain/food-synonyms.ts';
import { fuzzyMatch } from '../domain/fuzzy.ts';
import type { DayNutrition } from '../domain/insight.ts';
import {
  eggPortions,
  eggSize,
  forAmount,
  formatGram,
  isEgg,
  mealScore,
  pickUsualCombo,
  relabelPortion,
  sumNutrients,
  type FoodDraft,
  type FoodUnit,
  type Meal,
  type Nutrients,
  type Per100,
} from '../domain/nutrition.ts';
import { newId, nowIso } from '../lib/id.ts';
import { LOCAL_USER_ID } from './constants.ts';
import type { Db, SqlParam } from './types.ts';

export type Food = {
  id: string;
  name: string;
  brand: string | null;
  barcode: string | null;
  per100: Per100;
  portions: { label: string; grams: number }[];
  /** g oder ml – Nährwerte gelten pro 100 dieser Einheit. */
  unit: FoodUnit;
  favorite: boolean;
  /** 'seed' = Grundnahrungsmittel, 'off' = Open Food Facts, sonst eigenes. */
  kind: 'basic' | 'off' | 'custom';
  lastAmountG: number | null;
  /** Gemerkte Portion für die gewählte Mahlzeit (nur aus `foodsForMeal`). */
  usual?: Portion;
};

/** Eine gemerkte Menge, z. B. 150 g als „1 Apfel“. */
export type Portion = { grams: number; label: string | null };

export type FoodEntry = Nutrients & {
  id: string;
  day: string;
  meal: Meal;
  foodId: string | null;
  name: string;
  amountG: number | null;
  /** Einheit der Menge (vom Lebensmittel; Schätzungen ohne Lebensmittel: g). */
  unit: FoodUnit;
  portionLabel: string | null;
  eatenAt: string;
};

type FoodRow = {
  id: string;
  name: string;
  brand: string | null;
  barcode: string | null;
  kcal_100: number;
  protein_100: number;
  carbs_100: number;
  fat_100: number;
  fiber_100: number | null;
  portions: string;
  unit: string | null;
  favorite: number;
  origin: string;
  source: string;
  last_amount: number | null;
};

const FOOD_COLUMNS = `f.id, f.name, f.brand, f.barcode, f.kcal_100, f.protein_100, f.carbs_100, f.fat_100, f.fiber_100,
  f.portions, f.unit, f.favorite, f.origin, f.source,
  (SELECT e.amount_g FROM food_entries e WHERE e.food_id = f.id AND e.deleted_at IS NULL
   ORDER BY e.eaten_at DESC LIMIT 1) AS last_amount`;

function toFood(r: FoodRow): Food {
  let portions: Food['portions'] = [];
  try {
    portions = JSON.parse(r.portions);
  } catch {
    portions = [];
  }
  const per100 = { kcal: r.kcal_100, protein: r.protein_100, carbs: r.carbs_100, fat: r.fat_100, fiber: r.fiber_100 };
  // Eier ohne gespeicherte Portionen (z. B. früher gescannt) bekommen trotzdem die Stück-Auswahl.
  if (portions.length === 0 && isEgg(r.name, per100)) portions = eggPortions(eggSize(r.name));
  return {
    id: r.id,
    name: r.name,
    brand: r.brand,
    barcode: r.barcode,
    per100,
    portions,
    unit: r.unit === 'ml' ? 'ml' : 'g',
    favorite: r.favorite === 1,
    kind: r.source === 'seed' ? 'basic' : r.origin === 'off' ? 'off' : 'custom',
    lastAmountG: r.last_amount,
  };
}

const normalize = (s: string) =>
  s.toLowerCase().replace(/ä/g, 'a').replace(/ö/g, 'o').replace(/ü/g, 'u').replace(/ß/g, 'ss');

/** Lokale Suche: Favoriten und oft Gegessenes zuerst, dann Wortanfänge, dann alphabetisch. */
export async function searchFoods(db: Db, query: string, limit = 30): Promise<Food[]> {
  const rows = await db.getAllAsync<FoodRow & { uses: number }>(
    `SELECT ${FOOD_COLUMNS},
       (SELECT COUNT(*) FROM food_entries e WHERE e.food_id = f.id AND e.deleted_at IS NULL) AS uses
     FROM foods f WHERE f.user_id = ? AND f.deleted_at IS NULL`,
    [LOCAL_USER_ID],
  );
  const q = normalize(query.trim());
  const words = q.split(/\s+/).filter(Boolean);
  const rank = (typoTolerant: boolean, terms: readonly string[]) =>
    rows
      .map((r) => {
        const name = normalize(`${r.name} ${r.brand ?? ''}`);
        // Auch zusammengeschrieben: „hahnchenbrust“ findet „Hähnchen Brust, gegrillt“.
        const compact = name.replace(/[^a-z0-9]/g, '');
        const base = r.favorite * 100 + Math.min(r.uses, 50) * 2;
        if (typoTolerant) {
          const typos = fuzzyMatch(terms, name, compact);
          return typos === null ? null : { r, score: base - typos * 40 };
        }
        if (!terms.every((w) => name.includes(w) || compact.includes(w))) return null;
        const prefix = terms.some((w) => name.startsWith(w) || name.includes(` ${w}`)) ? 1 : 0;
        return { r, score: base + prefix * 10 };
      })
      .filter((x): x is { r: FoodRow & { uses: number }; score: number } => x !== null);
  let hits = rank(false, words);
  // Regionale Wörter: „Semmel“ findet auch „Brötchen“ (mit kleinem Abschlag gegenüber genauen Treffern).
  const synonyms = withSynonyms(words);
  if (synonyms) {
    const seen = new Set(hits.map((h) => h.r.id));
    for (const h of rank(false, synonyms)) if (!seen.has(h.r.id)) hits.push({ ...h, score: h.score - 5 });
  }
  // Nichts gefunden? Dann mit Tippfehlern („Jogurt“ → „Joghurt“).
  if (!hits.length && words.length) hits = rank(true, words);
  return hits
    .sort((a, b) => b.score - a.score || a.r.name.localeCompare(b.r.name, 'de'))
    .slice(0, limit)
    .map((x) => toFood(x.r));
}

/**
 * Vorschläge für eine Mahlzeit (letzte 90 Tage): was du zu dieser Mahlzeit oft isst, zuerst –
 * jeweils mit der Menge, die du dabei zuletzt genommen hast.
 */
export async function foodsForMeal(db: Db, meal: Meal, today: string, limit = 12): Promise<Food[]> {
  const since = new Date(Date.parse(`${today}T12:00:00Z`) - 90 * 86_400_000).toISOString().slice(0, 10);
  const rows = await db.getAllAsync<
    FoodRow & { uses_meal: number; uses_all: number; last_day: string; meal_amount: number | null; meal_label: string | null }
  >(
    `SELECT ${FOOD_COLUMNS}, s.uses_meal, s.uses_all, s.last_day,
       (SELECT e.amount_g FROM food_entries e WHERE e.food_id = f.id AND e.deleted_at IS NULL AND e.meal = ?
        ORDER BY e.eaten_at DESC LIMIT 1) AS meal_amount,
       (SELECT e.portion_label FROM food_entries e WHERE e.food_id = f.id AND e.deleted_at IS NULL AND e.meal = ?
        ORDER BY e.eaten_at DESC LIMIT 1) AS meal_label
     FROM foods f
     JOIN (SELECT food_id, SUM(CASE WHEN meal = ? THEN 1 ELSE 0 END) AS uses_meal, COUNT(*) AS uses_all, MAX(day) AS last_day
           FROM food_entries WHERE user_id = ? AND deleted_at IS NULL AND food_id IS NOT NULL AND day >= ?
           GROUP BY food_id) s ON s.food_id = f.id
     WHERE f.deleted_at IS NULL`,
    [meal, meal, meal, LOCAL_USER_ID, since],
  );
  const dayMs = (d: string) => Date.parse(`${d}T12:00:00Z`);
  return rows
    .map((r) => ({
      r,
      score: mealScore({
        usesMeal: r.uses_meal,
        usesAll: r.uses_all,
        daysSinceLast: Math.round((dayMs(today) - dayMs(r.last_day)) / 86_400_000),
      }),
    }))
    .sort((a, b) => b.score - a.score || b.r.last_day.localeCompare(a.r.last_day) || a.r.name.localeCompare(b.r.name, 'de'))
    .slice(0, limit)
    .map(({ r }) => {
      const food = toFood(r);
      if (r.meal_amount != null) food.usual = { grams: r.meal_amount, label: r.meal_label };
      else if (r.last_amount != null) food.usual = { grams: r.last_amount, label: null };
      return food;
    });
}

/**
 * Zuletzt genommene Menge je Mahlzeit und insgesamt – damit die Mengenauswahl gleich richtig vorbelegt ist.
 */
export async function lastPortions(db: Db, foodId: string): Promise<{ byMeal: Partial<Record<Meal, Portion>>; last: Portion | null }> {
  const rows = await db.getAllAsync<{ meal: Meal; amount_g: number | null; portion_label: string | null }>(
    `SELECT meal, amount_g, portion_label FROM food_entries
     WHERE food_id = ? AND deleted_at IS NULL AND amount_g IS NOT NULL ORDER BY eaten_at DESC LIMIT 60`,
    [foodId],
  );
  const byMeal: Partial<Record<Meal, Portion>> = {};
  for (const r of rows) {
    if (r.amount_g != null && !byMeal[r.meal]) byMeal[r.meal] = { grams: r.amount_g, label: r.portion_label };
  }
  const first = rows[0];
  return { byMeal, last: first?.amount_g != null ? { grams: first.amount_g, label: first.portion_label } : null };
}

/** Zuletzt gegessene Lebensmittel (ohne Doppelungen), neueste zuerst. */
export async function recentFoods(db: Db, limit = 15): Promise<Food[]> {
  const rows = await db.getAllAsync<FoodRow>(
    `SELECT ${FOOD_COLUMNS} FROM foods f
     JOIN (SELECT food_id, MAX(eaten_at) AS last FROM food_entries
           WHERE user_id = ? AND deleted_at IS NULL AND food_id IS NOT NULL GROUP BY food_id) r ON r.food_id = f.id
     WHERE f.deleted_at IS NULL ORDER BY r.last DESC LIMIT ?`,
    [LOCAL_USER_ID, limit],
  );
  return rows.map(toFood);
}

export async function favoriteFoods(db: Db): Promise<Food[]> {
  const rows = await db.getAllAsync<FoodRow>(
    `SELECT ${FOOD_COLUMNS} FROM foods f WHERE f.user_id = ? AND f.deleted_at IS NULL AND f.favorite = 1
     ORDER BY f.name COLLATE NOCASE`,
    [LOCAL_USER_ID],
  );
  return rows.map(toFood);
}

export async function getFood(db: Db, id: string): Promise<Food | null> {
  const row = await db.getFirstAsync<FoodRow>(`SELECT ${FOOD_COLUMNS} FROM foods f WHERE f.id = ?`, [id]);
  return row ? toFood(row) : null;
}

/**
 * Sucht ein gespeichertes Produkt per Barcode. Führende Nullen zählen nicht: Dasselbe Produkt kommt je nach
 * Scanner als UPC-A (12 Stellen) oder als EAN-13 mit vorangestellter 0 – beides ist derselbe Code.
 */
export async function findFoodByBarcode(db: Db, barcode: string): Promise<Food | null> {
  const key = barcode.replace(/\D/g, '').replace(/^0+/, '');
  if (!key) return null;
  const row = await db.getFirstAsync<FoodRow>(
    `SELECT ${FOOD_COLUMNS} FROM foods f WHERE ltrim(f.barcode, '0') = ? AND f.user_id = ? AND f.deleted_at IS NULL`,
    [key, LOCAL_USER_ID],
  );
  return row ? toFood(row) : null;
}

function validatePer100(p: Per100) {
  for (const [k, v] of Object.entries(p)) {
    if (v === null || v === undefined) continue;
    if (!Number.isFinite(v) || v < 0 || (k === 'kcal' ? v > 950 : v > 100)) {
      throw new Error('Nährwerte pro 100 g sind unplausibel. Bitte prüfen.');
    }
  }
  if (p.protein + p.carbs + p.fat > 101) throw new Error('Protein + Kohlenhydrate + Fett ergeben mehr als 100 g.');
}

/** Speichert ein Lebensmittel (Open Food Facts oder eigenes). Barcode-Produkte werden nur einmal angelegt. */
export async function saveFood(db: Db, draft: FoodDraft, origin: 'off' | 'custom' | 'label_photo'): Promise<string> {
  if (draft.name.trim().length < 2) throw new Error('Bitte einen Namen eingeben.');
  validatePer100(draft.per100);
  if (draft.barcode) {
    const existing = await findFoodByBarcode(db, draft.barcode);
    if (existing) return existing.id;
  }
  const id = newId();
  await db.runAsync(
    `INSERT INTO foods (id, user_id, name, brand, barcode, kcal_100, protein_100, carbs_100, fat_100, fiber_100, portions, unit, origin)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      id,
      LOCAL_USER_ID,
      draft.name.trim(),
      draft.brand,
      draft.barcode,
      draft.per100.kcal,
      draft.per100.protein,
      draft.per100.carbs,
      draft.per100.fat,
      draft.per100.fiber ?? null,
      JSON.stringify(draft.portions),
      draft.unit,
      origin,
    ],
  );
  return id;
}

/**
 * Lebensmittel aus dem Bundeslebensmittelschlüssel in die eigene Liste übernehmen – erst beim Antippen,
 * mit fester ID pro BLS-Code (kein Doppel, frühere Einträge bleiben verknüpft). Zählt wie ein Grundnahrungsmittel.
 */
export async function saveBlsFood(db: Db, food: BlsFood): Promise<string> {
  const draft = blsDraft(food);
  validatePer100(draft.per100);
  const id = blsFoodId(food.code);
  await db.runAsync(
    `INSERT OR IGNORE INTO foods (id, user_id, source, name, kcal_100, protein_100, carbs_100, fat_100, fiber_100, portions, unit, origin)
     VALUES (?, ?, 'seed', ?, ?, ?, ?, ?, ?, ?, ?, 'custom')`,
    [
      id,
      LOCAL_USER_ID,
      draft.name,
      draft.per100.kcal,
      draft.per100.protein,
      draft.per100.carbs,
      draft.per100.fat,
      draft.per100.fiber ?? null,
      JSON.stringify(draft.portions),
      draft.unit,
    ],
  );
  // Früher ohne Portionen gespeichert (z. B. Eier) → Stück-Portionen nachtragen, eigene bleiben unangetastet.
  if (draft.portions.length > 0) {
    await db.runAsync(`UPDATE foods SET portions = ? WHERE id = ? AND portions = '[]'`, [JSON.stringify(draft.portions), id]);
  }
  return id;
}

/** Einheit umstellen (g ↔ ml) – Portionsbezeichnungen ziehen mit. Mengen bleiben gleich (1 ml ≈ 1 g). */
export async function setFoodUnit(db: Db, foodId: string, unit: FoodUnit): Promise<void> {
  const food = await getFood(db, foodId);
  if (!food || food.unit === unit) return;
  const portions = food.portions.map((p) => ({ ...p, label: relabelPortion(p.label, unit) }));
  await db.runAsync('UPDATE foods SET unit = ?, portions = ?, updated_at = ?, dirty = 1 WHERE id = ?', [
    unit,
    JSON.stringify(portions),
    nowIso(),
    foodId,
  ]);
}

/**
 * Bereits gespeichertes Barcode-Produkt mit frischen Open-Food-Facts-Daten auffrischen –
 * nur Einheit und Portionen, und nur, wenn es bisher in g lief und jetzt als Getränk erkannt wird.
 */
export async function refreshFoodUnit(db: Db, foodId: string, draft: FoodDraft): Promise<boolean> {
  const food = await getFood(db, foodId);
  if (!food || food.kind !== 'off' || food.unit !== 'g' || draft.unit !== 'ml') return false;
  await db.runAsync('UPDATE foods SET unit = ?, portions = ?, updated_at = ?, dirty = 1 WHERE id = ?', [
    'ml',
    JSON.stringify(draft.portions),
    nowIso(),
    foodId,
  ]);
  return true;
}

export async function setFavorite(db: Db, foodId: string, favorite: boolean): Promise<void> {
  await db.runAsync('UPDATE foods SET favorite = ?, updated_at = ?, dirty = 1 WHERE id = ?', [
    favorite ? 1 : 0,
    nowIso(),
    foodId,
  ]);
}

// ---------- Einträge ----------

type EntryRow = {
  id: string;
  day: string;
  meal: Meal;
  food_id: string | null;
  name: string;
  amount_g: number | null;
  unit: string | null;
  portion_label: string | null;
  kcal: number;
  protein_g: number;
  carbs_g: number;
  fat_g: number;
  fiber_g: number | null;
  eaten_at: string;
};

const toEntry = (r: EntryRow): FoodEntry => ({
  id: r.id,
  day: r.day,
  meal: r.meal,
  foodId: r.food_id,
  name: r.name,
  amountG: r.amount_g,
  unit: r.unit === 'ml' ? 'ml' : 'g',
  portionLabel: r.portion_label,
  kcal: r.kcal,
  proteinG: r.protein_g,
  carbsG: r.carbs_g,
  fatG: r.fat_g,
  fiberG: r.fiber_g ?? 0,
  eatenAt: r.eaten_at,
});

export async function listEntries(db: Db, day: string): Promise<FoodEntry[]> {
  const rows = await db.getAllAsync<EntryRow>(
    `SELECT e.id, e.day, e.meal, e.food_id, e.name, e.amount_g, f.unit, e.portion_label, e.kcal, e.protein_g, e.carbs_g, e.fat_g,
       e.fiber_g, e.eaten_at
     FROM food_entries e LEFT JOIN foods f ON f.id = e.food_id
     WHERE e.user_id = ? AND e.day = ? AND e.deleted_at IS NULL ORDER BY e.eaten_at`,
    [LOCAL_USER_ID, day],
  );
  return rows.map(toEntry);
}

/** Erster Tag mit einem Eintrag (oder null). */
export async function firstFoodDay(db: Db): Promise<string | null> {
  const row = await db.getFirstAsync<{ day: string | null }>(
    'SELECT MIN(day) AS day FROM food_entries WHERE user_id = ? AND deleted_at IS NULL',
    [LOCAL_USER_ID],
  );
  return row?.day ?? null;
}

export async function dayTotals(db: Db, day: string): Promise<Nutrients> {
  return sumNutrients(await listEntries(db, day));
}

/** Eintrag aus einem Lebensmittel: Nährwerte werden als Snapshot gespeichert. */
export async function addFoodEntry(
  db: Db,
  opts: { foodId: string; grams: number; meal: Meal; day: string; portionLabel?: string | null; eatenAt?: string },
): Promise<string> {
  if (!(opts.grams > 0) || opts.grams > 5000) throw new Error('Bitte eine Menge zwischen 1 und 5000 g eingeben.');
  const food = await getFood(db, opts.foodId);
  if (!food) throw new Error('Lebensmittel nicht gefunden.');
  const n = forAmount(food.per100, opts.grams);
  const id = newId();
  await db.runAsync(
    `INSERT INTO food_entries (id, user_id, eaten_at, day, meal, food_id, name, amount_g, portion_label, kcal, protein_g, carbs_g, fat_g, fiber_g)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      id,
      LOCAL_USER_ID,
      opts.eatenAt ?? nowIso(),
      opts.day,
      opts.meal,
      food.id,
      food.brand ? `${food.name} (${food.brand})` : food.name,
      opts.grams,
      opts.portionLabel ?? null,
      n.kcal,
      n.proteinG,
      n.carbsG,
      n.fatG,
      food.per100.fiber == null ? null : n.fiberG,
    ],
  );
  return id;
}

export type UsualMeal = {
  items: { foodId: string; name: string; grams: number; portionLabel: string | null; kcal: number }[];
  kcal: number;
  /** An so vielen Tagen der letzten 30 gegessen. */
  days: number;
};

/** Die übliche Kombination für eine Mahlzeit (letzte 30 Tage), jeweils mit der zuletzt gegessenen Menge. */
export async function usualMeal(db: Db, meal: Meal, today: string): Promise<UsualMeal | null> {
  const since = new Date(Date.parse(`${today}T12:00:00Z`) - 30 * 86_400_000).toISOString().slice(0, 10);
  const rows = await db.getAllAsync<{ day: string; food_id: string; name: string; amount_g: number; portion_label: string | null; kcal: number }>(
    `SELECT day, food_id, name, amount_g, portion_label, kcal FROM food_entries
     WHERE user_id = ? AND meal = ? AND deleted_at IS NULL AND food_id IS NOT NULL AND amount_g IS NOT NULL
       AND day >= ? AND day < ?
     ORDER BY eaten_at DESC`,
    [LOCAL_USER_ID, meal, since, today],
  );
  const byDay = new Map<string, string[]>();
  for (const r of rows) byDay.set(r.day, [...(byDay.get(r.day) ?? []), r.food_id]);
  const combo = pickUsualCombo([...byDay].map(([day, foodIds]) => ({ day, foodIds })));
  if (!combo) return null;
  // Neueste Zeile je Lebensmittel = zuletzt gegessene Menge.
  const items = combo.foodIds.map((id) => {
    const r = rows.find((x) => x.food_id === id)!;
    return { foodId: id, name: r.name, grams: r.amount_g, portionLabel: r.portion_label, kcal: r.kcal };
  });
  return { items, kcal: items.reduce((n, x) => n + x.kcal, 0), days: combo.days };
}

/** Übliche Mahlzeit in einem Rutsch eintragen. */
export async function addUsualMeal(db: Db, usual: UsualMeal, day: string, meal: Meal): Promise<number> {
  await db.withTransactionAsync(async () => {
    for (const x of usual.items) await addFoodEntry(db, { foodId: x.foodId, grams: x.grams, meal, day, portionLabel: x.portionLabel });
  });
  return usual.items.length;
}

/** Schnelleintrag nur mit Kalorien (und optional Protein) – wenn es schnell gehen muss. */
export async function addQuickEntry(
  db: Db,
  opts: { name: string; kcal: number; proteinG?: number | null; meal: Meal; day: string },
): Promise<string> {
  if (!(opts.kcal > 0) || opts.kcal > 5000) throw new Error('Bitte Kalorien zwischen 1 und 5000 eingeben.');
  if (opts.proteinG != null && (opts.proteinG < 0 || opts.proteinG > 300)) throw new Error('Protein unplausibel.');
  const id = newId();
  await db.runAsync(
    `INSERT INTO food_entries (id, user_id, eaten_at, day, meal, name, kcal, protein_g, confidence)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'estimated')`,
    [id, LOCAL_USER_ID, nowIso(), opts.day, opts.meal, opts.name.trim() || 'Schnelleintrag', Math.round(opts.kcal), opts.proteinG ?? 0],
  );
  return id;
}

/**
 * Lebensmittel aus einer Coach-Vorschau speichern – gibt es schon ein eigenes mit genau dem Namen, wird es wiederverwendet.
 * Ergebnis: Id und ob es neu angelegt wurde.
 */
export async function saveCoachFood(db: Db, draft: FoodDraft): Promise<{ id: string; created: boolean }> {
  const key = normalize(draft.name.trim());
  const same = (await searchFoods(db, draft.name, 10)).find((f) => f.kind === 'custom' && !f.brand && normalize(f.name.trim()) === key);
  return same ? { id: same.id, created: false } : { id: await saveFood(db, draft, 'custom'), created: true };
}

/**
 * Coach-Einträge von früher („geschätzt“, ohne Lebensmittel dahinter) → echtes Lebensmittel und normaler Eintrag
 * mit Grammzahl, damit sie in der Suche auftauchen. Menge und Werte stehen noch in der bestätigten Vorschau im Chat.
 * Läuft beim App-Start, mehrfach aufrufbar. Ergebnis: Zahl der umgewandelten Einträge.
 */
export async function adoptCoachEstimates(db: Db): Promise<number> {
  const rows = await db.getAllAsync<{ id: string; meta: string }>(
    `SELECT id, meta FROM coach_messages WHERE user_id = ? AND deleted_at IS NULL AND meta LIKE '%"draft"%'`,
    [LOCAL_USER_ID],
  );
  let done = 0;
  for (const row of rows) {
    let meta: { draft?: FoodLogDraft } & Record<string, unknown>;
    try {
      meta = JSON.parse(row.meta);
    } catch {
      continue;
    }
    const d = meta.draft;
    if (!d || d.status !== 'saved' || !Array.isArray(d.items)) continue;
    let changed = false;
    for (const it of d.items) {
      if (it.foodId || !(it.grams > 0)) continue;
      const food = estimateToFood(it);
      if (!food) continue;
      const oldName = `${it.name} (${it.portion ?? `${formatGram(it.grams)} g`})`;
      const entry = await db.getFirstAsync<{ id: string }>(
        `SELECT id FROM food_entries WHERE user_id = ? AND deleted_at IS NULL AND food_id IS NULL AND day = ? AND name = ? LIMIT 1`,
        [LOCAL_USER_ID, d.day, oldName],
      );
      if (!entry) continue;
      const saved = await saveCoachFood(db, food);
      const f = await getFood(db, saved.id);
      if (!f) continue;
      const n = forAmount(f.per100, it.grams);
      await db.runAsync(
        `UPDATE food_entries SET food_id = ?, name = ?, amount_g = ?, portion_label = ?, kcal = ?, protein_g = ?, carbs_g = ?, fat_g = ?,
           fiber_g = ?, confidence = 'exact', updated_at = ?, dirty = 1 WHERE id = ?`,
        [
          f.id,
          f.name,
          it.grams,
          saved.created ? (food.portions[0]?.label ?? null) : null,
          n.kcal,
          n.proteinG,
          n.carbsG,
          n.fatG,
          f.per100.fiber == null ? null : n.fiberG,
          nowIso(),
          entry.id,
        ],
      );
      it.foodId = f.id;
      changed = true;
      done++;
    }
    if (changed) {
      await db.runAsync(`UPDATE coach_messages SET meta = ?, updated_at = ?, dirty = 1 WHERE id = ?`, [JSON.stringify(meta), nowIso(), row.id]);
    }
  }
  return done;
}

/**
 * Geschätzter Eintrag mit allen Makros (z. B. vom Coach, wenn das Lebensmittel nicht in deiner Liste ist).
 * Ohne Menge gespeichert – die Werte gelten für die genannte Portion und sind als „geschätzt“ markiert.
 */
export async function addEstimatedEntry(
  db: Db,
  opts: { name: string; kcal: number; proteinG: number; carbsG: number; fatG: number; meal: Meal; day: string },
): Promise<string> {
  if (!(opts.kcal >= 0) || opts.kcal > 5000) throw new Error('Kalorien unplausibel.');
  const id = newId();
  const g = (v: number) => Math.max(0, Math.round(v * 10) / 10);
  await db.runAsync(
    `INSERT INTO food_entries (id, user_id, eaten_at, day, meal, name, kcal, protein_g, carbs_g, fat_g, confidence)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'estimated')`,
    [id, LOCAL_USER_ID, nowIso(), opts.day, opts.meal, opts.name.trim() || 'Eintrag', Math.round(opts.kcal), g(opts.proteinG), g(opts.carbsG), g(opts.fatG)],
  );
  return id;
}

/** Menge ändern: Nährwerte werden aus dem Lebensmittel neu berechnet. */
export async function updateEntryAmount(db: Db, entryId: string, grams: number): Promise<void> {
  if (!(grams > 0) || grams > 5000) throw new Error('Bitte eine Menge zwischen 1 und 5000 g eingeben.');
  const row = await db.getFirstAsync<{ food_id: string | null }>('SELECT food_id FROM food_entries WHERE id = ?', [entryId]);
  if (!row?.food_id) throw new Error('Schnelleinträge haben keine Menge.');
  const food = await getFood(db, row.food_id);
  if (!food) throw new Error('Lebensmittel nicht gefunden.');
  const n = forAmount(food.per100, grams);
  await db.runAsync(
    `UPDATE food_entries SET amount_g = ?, portion_label = NULL, kcal = ?, protein_g = ?, carbs_g = ?, fat_g = ?,
       fiber_g = ?, updated_at = ?, dirty = 1 WHERE id = ?`,
    [grams, n.kcal, n.proteinG, n.carbsG, n.fatG, food.per100.fiber == null ? null : n.fiberG, nowIso(), entryId],
  );
}

export async function moveEntry(db: Db, entryId: string, meal: Meal): Promise<void> {
  await db.runAsync('UPDATE food_entries SET meal = ?, updated_at = ?, dirty = 1 WHERE id = ?', [meal, nowIso(), entryId]);
}

/** Rückgängig nach dem Löschen: Der Eintrag ist wieder da – genau wie vorher. */
export async function restoreEntry(db: Db, entryId: string): Promise<void> {
  await db.runAsync('UPDATE food_entries SET deleted_at = NULL, updated_at = ?, dirty = 1 WHERE id = ?', [nowIso(), entryId]);
}

export async function deleteEntry(db: Db, entryId: string): Promise<void> {
  const now = nowIso();
  await db.runAsync('UPDATE food_entries SET deleted_at = ?, updated_at = ?, dirty = 1 WHERE id = ?', [now, now, entryId]);
}

/** Mahlzeit von einem anderen Tag übernehmen (z. B. „Frühstück wie gestern“). */
export async function copyMeal(db: Db, fromDay: string, toDay: string, meal: Meal): Promise<number> {
  const source = (await listEntries(db, fromDay)).filter((e) => e.meal === meal);
  await db.withTransactionAsync(async () => {
    for (const e of source) {
      const params: SqlParam[] = [
        newId(),
        LOCAL_USER_ID,
        nowIso(),
        toDay,
        meal,
        e.foodId,
        e.name,
        e.amountG,
        e.portionLabel,
        e.kcal,
        e.proteinG,
        e.carbsG,
        e.fatG,
        e.fiberG,
      ];
      await db.runAsync(
        `INSERT INTO food_entries (id, user_id, eaten_at, day, meal, food_id, name, amount_g, portion_label, kcal, protein_g, carbs_g, fat_g, fiber_g)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        params,
      );
    }
  });
  return source.length;
}

/** An wie vielen der letzten `days` Tage wurde etwas eingetragen? (für die Tages-Checkliste) */
export async function loggedDays(db: Db, fromDay: string): Promise<Set<string>> {
  const rows = await db.getAllAsync<{ day: string }>(
    'SELECT DISTINCT day FROM food_entries WHERE user_id = ? AND day >= ? AND deleted_at IS NULL',
    [LOCAL_USER_ID, fromDay],
  );
  return new Set(rows.map((r) => r.day));
}

/** Tagessummen je Mahlzeit im Zeitraum [fromDay, toDay) – Grundlage für die Wochenanalyse des Coaches. */
export async function nutritionByDay(db: Db, fromDay: string, toDay: string): Promise<DayNutrition[]> {
  const rows = await db.getAllAsync<{ day: string; meal: Meal; kcal: number; protein_g: number }>(
    `SELECT day, meal, SUM(kcal) AS kcal, SUM(protein_g) AS protein_g FROM food_entries
     WHERE user_id = ? AND day >= ? AND day < ? AND deleted_at IS NULL GROUP BY day, meal ORDER BY day`,
    [LOCAL_USER_ID, fromDay, toDay],
  );
  const days = new Map<string, DayNutrition>();
  for (const r of rows) {
    const d = days.get(r.day) ?? { day: r.day, kcal: 0, proteinG: 0, meals: {} };
    d.kcal += r.kcal;
    d.proteinG += r.protein_g;
    d.meals[r.meal] = { kcal: r.kcal, proteinG: r.protein_g };
    days.set(r.day, d);
  }
  return [...days.values()];
}
