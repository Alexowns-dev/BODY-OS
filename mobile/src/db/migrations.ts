/**
 * Lokale SQLite-Migrationen. Reihenfolge = Versionsnummer (PRAGMA user_version).
 * Regeln:
 *  - Bestehende Migrationen NIE ändern, nur neue anhängen.
 *  - Jede Tabelle hat die Sync-Spalten aus SYNC_COLUMNS (Abgleich mit Supabase in Schritt 4).
 *  - Datumswerte als ISO-8601-Text (UTC), Tage als 'YYYY-MM-DD'.
 *  - Gewichte in kg, Strecken in m, Dauer in s, Nährwerte pro 100 g.
 *
 * Diese Datei ist bewusst frei von Expo-Imports, damit sie in Node getestet werden kann.
 */

import { EXERCISE_CATALOG, exerciseSlug } from '../domain/exercise-catalog.ts';
import { BASIC_FOODS } from '../domain/food-catalog.ts';
import { LOCAL_USER_ID } from './constants.ts';

const SYNC_COLUMNS = `
  id TEXT PRIMARY KEY NOT NULL,
  user_id TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  deleted_at TEXT,
  source TEXT NOT NULL DEFAULT 'manual'
    CHECK (source IN ('manual', 'import_gymbook', 'import_happyscale', 'healthkit', 'ai', 'seed')),
  dirty INTEGER NOT NULL DEFAULT 1 CHECK (dirty IN (0, 1))`;

const v1 = `
CREATE TABLE profile (
  ${SYNC_COLUMNS},
  display_name TEXT,
  birth_year INTEGER CHECK (birth_year BETWEEN 1900 AND 2100),
  sex TEXT CHECK (sex IN ('male', 'female')),
  height_cm REAL CHECK (height_cm > 0),
  goal_weight_kg REAL CHECK (goal_weight_kg > 0),
  comeback_start_day TEXT,
  comeback_weeks INTEGER NOT NULL DEFAULT 12,
  coach_tone TEXT NOT NULL DEFAULT 'demanding_fair',
  onboarding_done INTEGER NOT NULL DEFAULT 0 CHECK (onboarding_done IN (0, 1))
);

CREATE TABLE body_weights (
  ${SYNC_COLUMNS},
  measured_at TEXT NOT NULL,
  weight_kg REAL NOT NULL CHECK (weight_kg > 0 AND weight_kg < 500),
  body_fat_pct REAL CHECK (body_fat_pct > 0 AND body_fat_pct < 80),
  note TEXT
);
CREATE INDEX idx_body_weights_time ON body_weights (user_id, measured_at);

CREATE TABLE body_measurements (
  ${SYNC_COLUMNS},
  measured_at TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('waist', 'hips', 'chest', 'arm', 'thigh', 'neck', 'calf')),
  value_cm REAL NOT NULL CHECK (value_cm > 0)
);
CREATE INDEX idx_body_measurements_time ON body_measurements (user_id, kind, measured_at);

CREATE TABLE progress_photos (
  ${SYNC_COLUMNS},
  taken_at TEXT NOT NULL,
  pose TEXT CHECK (pose IN ('front', 'side', 'back', 'other')),
  local_uri TEXT,
  remote_path TEXT
);

CREATE TABLE exercises (
  ${SYNC_COLUMNS},
  name TEXT NOT NULL,
  area TEXT NOT NULL,
  primary_muscles TEXT NOT NULL DEFAULT '[]',
  secondary_muscles TEXT NOT NULL DEFAULT '[]',
  equipment TEXT,
  tracking TEXT NOT NULL DEFAULT 'weight_reps'
    CHECK (tracking IN ('weight_reps', 'reps', 'time', 'distance_time', 'weight_time')),
  weight_step_kg REAL NOT NULL DEFAULT 2.5,
  notes TEXT
);
CREATE UNIQUE INDEX idx_exercises_name ON exercises (user_id, name) WHERE deleted_at IS NULL;

CREATE TABLE workout_templates (
  ${SYNC_COLUMNS},
  name TEXT NOT NULL,
  notes TEXT,
  position INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE template_exercises (
  ${SYNC_COLUMNS},
  template_id TEXT NOT NULL REFERENCES workout_templates (id),
  exercise_id TEXT NOT NULL REFERENCES exercises (id),
  position INTEGER NOT NULL,
  superset_group INTEGER,
  sets INTEGER NOT NULL DEFAULT 3 CHECK (sets > 0),
  rep_min INTEGER,
  rep_max INTEGER,
  rir_target INTEGER CHECK (rir_target BETWEEN 0 AND 5),
  rest_seconds INTEGER NOT NULL DEFAULT 120,
  CHECK (rep_min IS NULL OR rep_max IS NULL OR rep_min <= rep_max)
);
CREATE INDEX idx_template_exercises ON template_exercises (template_id, position);

CREATE TABLE workouts (
  ${SYNC_COLUMNS},
  template_id TEXT REFERENCES workout_templates (id),
  title TEXT,
  started_at TEXT NOT NULL,
  ended_at TEXT,
  notes TEXT
);
CREATE INDEX idx_workouts_time ON workouts (user_id, started_at);

CREATE TABLE workout_sets (
  ${SYNC_COLUMNS},
  workout_id TEXT NOT NULL REFERENCES workouts (id),
  exercise_id TEXT NOT NULL REFERENCES exercises (id),
  exercise_position INTEGER NOT NULL,
  set_index INTEGER NOT NULL,
  set_type TEXT NOT NULL DEFAULT 'work' CHECK (set_type IN ('work', 'warmup', 'cooldown')),
  superset_group INTEGER,
  weight_kg REAL CHECK (weight_kg >= 0),
  reps INTEGER CHECK (reps >= 0),
  duration_s INTEGER CHECK (duration_s >= 0),
  distance_m REAL CHECK (distance_m >= 0),
  rir INTEGER CHECK (rir BETWEEN 0 AND 10),
  rpe REAL CHECK (rpe BETWEEN 1 AND 10),
  completed INTEGER NOT NULL DEFAULT 0 CHECK (completed IN (0, 1)),
  skipped INTEGER NOT NULL DEFAULT 0 CHECK (skipped IN (0, 1)),
  performed_at TEXT,
  note TEXT
);
CREATE INDEX idx_workout_sets_workout ON workout_sets (workout_id, exercise_position, set_index);
CREATE INDEX idx_workout_sets_exercise ON workout_sets (user_id, exercise_id, performed_at);

-- Kraftniveaus fürs Comeback: Höchststand (z. B. 2019) und letzter Stand (z. B. GymBook).
CREATE TABLE strength_references (
  ${SYNC_COLUMNS},
  exercise_id TEXT NOT NULL REFERENCES exercises (id),
  level TEXT NOT NULL CHECK (level IN ('peak', 'last')),
  weight_kg REAL NOT NULL CHECK (weight_kg > 0),
  reps INTEGER NOT NULL CHECK (reps > 0),
  achieved_on TEXT,
  note TEXT
);

CREATE TABLE foods (
  ${SYNC_COLUMNS},
  name TEXT NOT NULL,
  brand TEXT,
  barcode TEXT,
  kcal_100 REAL NOT NULL CHECK (kcal_100 >= 0),
  protein_100 REAL NOT NULL DEFAULT 0 CHECK (protein_100 >= 0),
  carbs_100 REAL NOT NULL DEFAULT 0 CHECK (carbs_100 >= 0),
  fat_100 REAL NOT NULL DEFAULT 0 CHECK (fat_100 >= 0),
  fiber_100 REAL,
  sugar_100 REAL,
  salt_100 REAL,
  -- JSON: [{"label": "1 Scheibe", "grams": 30}, ...]
  portions TEXT NOT NULL DEFAULT '[]',
  origin TEXT NOT NULL DEFAULT 'custom' CHECK (origin IN ('off', 'custom', 'ai', 'label_photo')),
  favorite INTEGER NOT NULL DEFAULT 0 CHECK (favorite IN (0, 1))
);
CREATE INDEX idx_foods_barcode ON foods (barcode);
CREATE INDEX idx_foods_name ON foods (user_id, name);

-- Nährwerte werden beim Eintrag als Snapshot gespeichert, damit spätere Änderungen
-- am Lebensmittel die Vergangenheit nicht verfälschen.
CREATE TABLE food_entries (
  ${SYNC_COLUMNS},
  eaten_at TEXT NOT NULL,
  day TEXT NOT NULL,
  meal TEXT NOT NULL CHECK (meal IN ('breakfast', 'lunch', 'dinner', 'snack')),
  food_id TEXT REFERENCES foods (id),
  name TEXT NOT NULL,
  amount_g REAL CHECK (amount_g >= 0),
  portion_label TEXT,
  kcal REAL NOT NULL CHECK (kcal >= 0),
  protein_g REAL NOT NULL DEFAULT 0 CHECK (protein_g >= 0),
  carbs_g REAL NOT NULL DEFAULT 0 CHECK (carbs_g >= 0),
  fat_g REAL NOT NULL DEFAULT 0 CHECK (fat_g >= 0),
  confidence TEXT NOT NULL DEFAULT 'exact' CHECK (confidence IN ('exact', 'estimated', 'uncertain')),
  note TEXT
);
CREATE INDEX idx_food_entries_day ON food_entries (user_id, day);

CREATE TABLE daily_targets (
  ${SYNC_COLUMNS},
  valid_from TEXT NOT NULL,
  kcal REAL NOT NULL CHECK (kcal > 0),
  protein_g REAL NOT NULL CHECK (protein_g >= 0),
  carbs_g REAL CHECK (carbs_g >= 0),
  fat_g REAL CHECK (fat_g >= 0),
  reason TEXT
);
CREATE INDEX idx_daily_targets ON daily_targets (user_id, valid_from);

CREATE TABLE health_daily (
  ${SYNC_COLUMNS},
  day TEXT NOT NULL,
  steps INTEGER CHECK (steps >= 0),
  sleep_minutes INTEGER CHECK (sleep_minutes >= 0),
  active_kcal REAL CHECK (active_kcal >= 0),
  resting_hr INTEGER CHECK (resting_hr > 0)
);
CREATE UNIQUE INDEX idx_health_daily_day ON health_daily (user_id, day);

CREATE TABLE coach_memory (
  ${SYNC_COLUMNS},
  kind TEXT NOT NULL CHECK (kind IN ('goal', 'preference', 'fact', 'decision', 'constraint')),
  content TEXT NOT NULL
);

CREATE TABLE coach_messages (
  ${SYNC_COLUMNS},
  role TEXT NOT NULL CHECK (role IN ('user', 'coach')),
  kind TEXT NOT NULL DEFAULT 'chat' CHECK (kind IN ('chat', 'checkin', 'weekly_report', 'proposal')),
  content TEXT NOT NULL,
  -- JSON eines Vorschlags (was ändert sich, warum, welche Daten) + Status.
  proposal TEXT,
  proposal_status TEXT CHECK (proposal_status IN ('open', 'accepted', 'rejected'))
);

CREATE TABLE import_batches (
  ${SYNC_COLUMNS},
  file_name TEXT NOT NULL,
  imported_at TEXT NOT NULL,
  report TEXT NOT NULL DEFAULT '{}'
);
`;

const sql = (value: string | number | null) =>
  value === null ? 'NULL' : typeof value === 'number' ? String(value) : `'${value.replace(/'/g, "''")}'`;

/** v2: Pausenzeit pro Übung + Start-Übungskatalog. */
const v2 = `
ALTER TABLE exercises ADD COLUMN rest_seconds INTEGER CHECK (rest_seconds > 0);
${EXERCISE_CATALOG.map(
  (e) =>
    `INSERT INTO exercises (id, user_id, source, name, area, primary_muscles, secondary_muscles, equipment, tracking, weight_step_kg)
     VALUES (${[
       e.id,
       LOCAL_USER_ID,
       'seed',
       e.name,
       e.area,
       JSON.stringify(e.primary),
       JSON.stringify(e.secondary),
       e.equipment,
       e.tracking,
       e.stepKg,
     ]
       .map(sql)
       .join(', ')});`,
).join('\n')}
`;

/** v3: Profil für Zielberechnung + Grundnahrungsmittel. */
const v3 = `
ALTER TABLE profile ADD COLUMN activity_level TEXT CHECK (activity_level IN ('low', 'light', 'moderate', 'high'));
ALTER TABLE profile ADD COLUMN training_days INTEGER CHECK (training_days BETWEEN 1 AND 7);
ALTER TABLE profile ADD COLUMN weekly_rate_kg REAL CHECK (weekly_rate_kg BETWEEN -1.5 AND 1);
ALTER TABLE profile ADD COLUMN kcal_target REAL CHECK (kcal_target BETWEEN 800 AND 6000);
ALTER TABLE profile ADD COLUMN protein_target_g REAL CHECK (protein_target_g BETWEEN 20 AND 400);
ALTER TABLE profile ADD COLUMN rest_seconds INTEGER CHECK (rest_seconds BETWEEN 15 AND 600);
CREATE INDEX idx_food_entries_food ON food_entries (user_id, food_id, eaten_at);
${BASIC_FOODS.map(
  (b) =>
    `INSERT INTO foods (id, user_id, source, name, kcal_100, protein_100, carbs_100, fat_100, portions, origin)
     VALUES (${[
       `basic_${exerciseSlug(b.name).slice(3)}`,
       LOCAL_USER_ID,
       'seed',
       b.name,
       b.kcal,
       b.protein,
       b.carbs,
       b.fat,
       JSON.stringify(b.portions),
       'custom',
     ]
       .map(sql)
       .join(', ')});`,
).join('\n')}
`;

/** v4: Trainingsplan – Vorlagen mit Plan-Kennung und Platz in der Rotation. */
const v4 = `
ALTER TABLE workout_templates ADD COLUMN plan_key TEXT;
ALTER TABLE workout_templates ADD COLUMN plan_slot INTEGER CHECK (plan_slot >= 0);
CREATE INDEX idx_templates_plan ON workout_templates (user_id, plan_key, plan_slot);
`;

/**
 * v5: Makro- und Ballaststoffziele, Ballaststoffe pro Eintrag, Schlafziel,
 * Trainingspläne als eigene Tabelle (eigene Pläne, Vorlagen, später Coach-Vorschläge).
 */
const v5 = `
ALTER TABLE profile ADD COLUMN carbs_target_g REAL CHECK (carbs_target_g BETWEEN 0 AND 1000);
ALTER TABLE profile ADD COLUMN fat_target_g REAL CHECK (fat_target_g BETWEEN 10 AND 400);
ALTER TABLE profile ADD COLUMN fiber_target_g REAL CHECK (fiber_target_g BETWEEN 5 AND 100);
ALTER TABLE profile ADD COLUMN sleep_goal_min INTEGER CHECK (sleep_goal_min BETWEEN 240 AND 720);
ALTER TABLE food_entries ADD COLUMN fiber_g REAL CHECK (fiber_g >= 0);
UPDATE food_entries SET fiber_g = (
  SELECT ROUND(f.fiber_100 * food_entries.amount_g / 10.0) / 10.0 FROM foods f WHERE f.id = food_entries.food_id
) WHERE food_id IS NOT NULL AND amount_g IS NOT NULL;

CREATE TABLE training_plans (
  ${SYNC_COLUMNS},
  name TEXT NOT NULL,
  days_per_week INTEGER NOT NULL CHECK (days_per_week BETWEEN 1 AND 7),
  goal TEXT,
  -- Vorlage, aus der der Plan stammt (null = selbst erstellt).
  template_key TEXT,
  active INTEGER NOT NULL DEFAULT 0 CHECK (active IN (0, 1))
);
CREATE INDEX idx_training_plans_active ON training_plans (user_id, active);
ALTER TABLE workout_templates ADD COLUMN plan_id TEXT REFERENCES training_plans (id);

-- Bisherige automatische Pläne (v4) übernehmen.
INSERT INTO training_plans (id, user_id, name, days_per_week, template_key, active)
  SELECT 'plan_' || t.plan_key, t.user_id, COALESCE(MAX(t.notes), 'Mein Plan'),
    MIN(7, MAX(1, COALESCE((SELECT p.training_days FROM profile p WHERE p.user_id = t.user_id AND p.deleted_at IS NULL), COUNT(*)))),
    t.plan_key, 1
  FROM workout_templates t WHERE t.plan_key IS NOT NULL AND t.deleted_at IS NULL
  GROUP BY t.user_id, t.plan_key;
UPDATE workout_templates SET plan_id = 'plan_' || plan_key
  WHERE plan_key IS NOT NULL AND 'plan_' || plan_key IN (SELECT id FROM training_plans);
`;

// Indizes für Abfragen, die mit den Jahren wachsen: „letztes Mal“, Bestwerte und Übungsverlauf
// suchen nach Übung, Portionen und Vorschläge nach Lebensmittel – ohne diese Indizes wird jedes Mal
// die ganze Tabelle durchlaufen.
const v6 = `
CREATE INDEX idx_workout_sets_by_exercise ON workout_sets (exercise_id, completed);
CREATE INDEX idx_food_entries_by_food ON food_entries (food_id, eaten_at);
`;

/**
 * v7: Coach mit Langzeitgedächtnis – Gespräche statt Endlos-Chat, Coach-Akte in Rubriken,
 * Vereinbarungen mit Messgröße und wöchentliche Check-ins (subjektive Werte, die es sonst nirgends gibt).
 */
const v7 = `
CREATE TABLE coach_conversations (
  ${SYNC_COLUMNS},
  kind TEXT NOT NULL DEFAULT 'chat' CHECK (kind IN ('chat', 'checkin')),
  title TEXT NOT NULL DEFAULT '',
  started_at TEXT NOT NULL,
  last_at TEXT NOT NULL
);
CREATE INDEX idx_coach_conversations_last ON coach_conversations (user_id, last_at);

ALTER TABLE coach_messages ADD COLUMN conversation_id TEXT REFERENCES coach_conversations (id);
-- JSON mit Modell, Kosten, Vorschlägen, Notizen – alles, was nur die Anzeige braucht.
ALTER TABLE coach_messages ADD COLUMN meta TEXT NOT NULL DEFAULT '{}';
CREATE INDEX idx_coach_messages_conversation ON coach_messages (conversation_id, created_at);

-- Coach-Akte: kurze Fakten in festen Rubriken.
ALTER TABLE coach_memory ADD COLUMN section TEXT NOT NULL DEFAULT 'sonstiges'
  CHECK (section IN ('ziel', 'training', 'gesundheit', 'essen', 'alltag', 'motivation', 'sonstiges'));

CREATE TABLE coach_agreements (
  ${SYNC_COLUMNS},
  text TEXT NOT NULL,
  metric TEXT NOT NULL DEFAULT 'keine'
    CHECK (metric IN ('protein_tage', 'kalorien_tage', 'trainings', 'eintrag_tage', 'keine')),
  target REAL CHECK (target >= 0),
  start_day TEXT NOT NULL,
  due_day TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'done', 'missed', 'cancelled')),
  closed_at TEXT
);
CREATE INDEX idx_coach_agreements_status ON coach_agreements (user_id, status, due_day);

CREATE TABLE coach_checkins (
  ${SYNC_COLUMNS},
  week TEXT NOT NULL,
  day TEXT NOT NULL,
  sleep INTEGER CHECK (sleep BETWEEN 1 AND 5),
  stress INTEGER CHECK (stress BETWEEN 1 AND 5),
  hunger INTEGER CHECK (hunger BETWEEN 1 AND 5),
  motivation INTEGER CHECK (motivation BETWEEN 1 AND 5),
  note TEXT
);
CREATE UNIQUE INDEX idx_coach_checkins_week ON coach_checkins (user_id, week);
`;

const v8 = `
-- Kurzfassung eines Gesprächs (ein Satz), damit der Coach in späteren Gesprächen anknüpfen kann.
-- NULL = noch nicht zusammengefasst, '' = nichts Bleibendes.
ALTER TABLE coach_conversations ADD COLUMN summary TEXT;

-- Gemessener Verbrauch (aus Essen + Gewichtstrend), von dir als Grundlage fürs Kalorienziel übernommen.
ALTER TABLE profile ADD COLUMN tdee_measured REAL;
ALTER TABLE profile ADD COLUMN tdee_measured_at TEXT;
`;

/** v9: Einheit je Lebensmittel – Getränke in ml (Nährwerte dann pro 100 ml). */
const v9 = `
ALTER TABLE foods ADD COLUMN unit TEXT NOT NULL DEFAULT 'g' CHECK (unit IN ('g', 'ml'));
${BASIC_FOODS.filter((b) => b.unit === 'ml')
  .map((b) => `UPDATE foods SET unit = 'ml' WHERE source = 'seed' AND name = ${sql(b.name)};`)
  .join('\n')}
`;

/** v10: Supplements – was du nimmst und wann du es genommen hast. */
const v10 = `
CREATE TABLE supplements (
  ${SYNC_COLUMNS},
  name TEXT NOT NULL,
  dose TEXT,
  position INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE supplement_intakes (
  ${SYNC_COLUMNS},
  supplement_id TEXT NOT NULL REFERENCES supplements (id),
  day TEXT NOT NULL,
  taken_at TEXT NOT NULL
);
CREATE INDEX idx_supplement_intakes ON supplement_intakes (user_id, supplement_id, taken_at);
CREATE INDEX idx_supplement_intakes_day ON supplement_intakes (user_id, day);
`;

/**
 * v11: Apple Health – Schlafphasen, Einschlaf-/Aufwachzeit, HRV und Schrittziel.
 * sleep_manual = 1: Schlaf selbst eingetragen – der Abgleich mit Apple Health überschreibt ihn dann nicht.
 */
const v11 = `
ALTER TABLE health_daily ADD COLUMN hrv_ms REAL CHECK (hrv_ms > 0);
ALTER TABLE health_daily ADD COLUMN sleep_deep_min INTEGER CHECK (sleep_deep_min >= 0);
ALTER TABLE health_daily ADD COLUMN sleep_rem_min INTEGER CHECK (sleep_rem_min >= 0);
ALTER TABLE health_daily ADD COLUMN sleep_core_min INTEGER CHECK (sleep_core_min >= 0);
ALTER TABLE health_daily ADD COLUMN sleep_awake_min INTEGER CHECK (sleep_awake_min >= 0);
ALTER TABLE health_daily ADD COLUMN sleep_start TEXT;
ALTER TABLE health_daily ADD COLUMN sleep_end TEXT;
ALTER TABLE health_daily ADD COLUMN sleep_manual INTEGER NOT NULL DEFAULT 0 CHECK (sleep_manual IN (0, 1));
UPDATE health_daily SET sleep_manual = 1 WHERE sleep_minutes IS NOT NULL;
ALTER TABLE profile ADD COLUMN steps_goal INTEGER CHECK (steps_goal BETWEEN 1000 AND 40000);
`;

/** v12: Gewicht ↔ Apple Health – Kennung der Health-Messung (eingetragen oder von der Waage übernommen). */
const v12 = `
ALTER TABLE body_weights ADD COLUMN health_uuid TEXT;
CREATE INDEX idx_body_weights_health ON body_weights (health_uuid);
`;

/**
 * v13: Apple-Watch-Werte je Einheit (aus Apple Health zugeordnet): Puls, aktive Kalorien, Pulskurve.
 * Eine Zeile je Einheit; `match_key` merkt, aus welchen Watch-Trainings sie berechnet wurde.
 */
const v13 = `
CREATE TABLE workout_health (
  ${SYNC_COLUMNS},
  workout_id TEXT NOT NULL REFERENCES workouts (id),
  match_key TEXT NOT NULL,
  activity TEXT,
  start_at TEXT NOT NULL,
  end_at TEXT NOT NULL,
  duration_s INTEGER NOT NULL CHECK (duration_s >= 0),
  hr_avg REAL CHECK (hr_avg > 0),
  hr_max REAL CHECK (hr_max > 0),
  hr_min REAL CHECK (hr_min > 0),
  active_kcal REAL CHECK (active_kcal >= 0),
  hr_series TEXT
);
CREATE UNIQUE INDEX idx_workout_health_workout ON workout_health (workout_id);
`;

/**
 * v14: Ballaststoffe für die Grundnahrungsmittel (vorher leer – das Ballaststoff-Ziel blieb sonst bei 0 g).
 * Ergänzt auch frühere Einträge dieser Lebensmittel, wenn dort noch kein Wert stand.
 */
const v14 = `
${BASIC_FOODS.map((b) => `UPDATE foods SET fiber_100 = ${b.fiber} WHERE source = 'seed' AND name = ${sql(b.name)} AND fiber_100 IS NULL;`).join('\n')}
UPDATE food_entries SET fiber_g = (
  SELECT ROUND(f.fiber_100 * food_entries.amount_g / 10.0) / 10.0 FROM foods f WHERE f.id = food_entries.food_id
) WHERE fiber_g IS NULL AND food_id IN (SELECT id FROM foods WHERE source = 'seed') AND amount_g IS NOT NULL;
`;

export const migrations: readonly string[] = [v1, v2, v3, v4, v5, v6, v7, v8, v9, v10, v11, v12, v13, v14];

/**
 * Datenkorrekturen der Migrationen (ohne Tabellenänderungen) – für das Wiederherstellen älterer Sicherungen:
 * Die Sicherung ersetzt alle Daten, die Migrationen laufen danach aber nicht noch einmal. Ohne diese Liste kämen
 * z. B. Getränke wieder in g und Grundnahrungsmittel ohne Ballaststoffe zurück.
 * Alles hier darf mehrfach laufen (OR IGNORE, nur leere Felder) – auch auf Daten, die schon korrigiert sind.
 * Schlüssel = Migration, deren Datenteil nachgeholt wird.
 */
export const RESTORE_FIXES: Readonly<Record<number, string>> = {
  2: EXERCISE_CATALOG.map(
    (e) =>
      `INSERT OR IGNORE INTO exercises (id, user_id, source, name, area, primary_muscles, secondary_muscles, equipment, tracking, weight_step_kg)
       VALUES (${[e.id, LOCAL_USER_ID, 'seed', e.name, e.area, JSON.stringify(e.primary), JSON.stringify(e.secondary), e.equipment, e.tracking, e.stepKg]
         .map(sql)
         .join(', ')});`,
  ).join('\n'),
  3: BASIC_FOODS.map(
    (b) =>
      `INSERT OR IGNORE INTO foods (id, user_id, source, name, kcal_100, protein_100, carbs_100, fat_100, portions, origin)
       VALUES (${[`basic_${exerciseSlug(b.name).slice(3)}`, LOCAL_USER_ID, 'seed', b.name, b.kcal, b.protein, b.carbs, b.fat, JSON.stringify(b.portions), 'custom']
         .map(sql)
         .join(', ')});`,
  ).join('\n'),
  5: `
UPDATE food_entries SET fiber_g = (
  SELECT ROUND(f.fiber_100 * food_entries.amount_g / 10.0) / 10.0 FROM foods f WHERE f.id = food_entries.food_id
) WHERE fiber_g IS NULL AND food_id IS NOT NULL AND amount_g IS NOT NULL;
INSERT OR IGNORE INTO training_plans (id, user_id, name, days_per_week, template_key, active)
  SELECT 'plan_' || t.plan_key, t.user_id, COALESCE(MAX(t.notes), 'Mein Plan'),
    MIN(7, MAX(1, COALESCE((SELECT p.training_days FROM profile p WHERE p.user_id = t.user_id AND p.deleted_at IS NULL), COUNT(*)))),
    t.plan_key, 1
  FROM workout_templates t WHERE t.plan_key IS NOT NULL AND t.deleted_at IS NULL
  GROUP BY t.user_id, t.plan_key;
UPDATE workout_templates SET plan_id = 'plan_' || plan_key
  WHERE plan_id IS NULL AND plan_key IS NOT NULL AND 'plan_' || plan_key IN (SELECT id FROM training_plans);
`,
  9: BASIC_FOODS.filter((b) => b.unit === 'ml')
    .map((b) => `UPDATE foods SET unit = 'ml' WHERE source = 'seed' AND name = ${sql(b.name)};`)
    .join('\n'),
  11: `UPDATE health_daily SET sleep_manual = 1 WHERE sleep_minutes IS NOT NULL;`,
  14: v14,
};

/** Datenkorrekturen für eine Sicherung der Version `from` – in Reihenfolge der Migrationen. */
export function restoreFixes(from: number): string[] {
  return Object.keys(RESTORE_FIXES)
    .map(Number)
    .filter((v) => v > from && v <= LATEST_VERSION)
    .sort((a, b) => a - b)
    .map((v) => RESTORE_FIXES[v]);
}

export const LATEST_VERSION = migrations.length;

/** Minimale Schnittstelle, die expo-sqlite und der Node-Testadapter beide erfüllen. */
export type MigratableDb = {
  execAsync(sql: string): Promise<void>;
  getFirstAsync<T>(sql: string): Promise<T | null>;
};

/**
 * Bringt die Datenbank auf den neuesten Stand. Jede Migration läuft in einer eigenen
 * Transaktion; schlägt eine fehl, bleibt die Datenbank auf der vorherigen Version.
 */
export async function migrate(db: MigratableDb): Promise<number> {
  await db.execAsync('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');
  const row = await db.getFirstAsync<{ user_version: number }>('PRAGMA user_version');
  let version = row?.user_version ?? 0;

  if (version > LATEST_VERSION) {
    throw new Error(`Datenbank-Version ${version} ist neuer als diese App (${LATEST_VERSION}). Bitte App aktualisieren.`);
  }

  while (version < LATEST_VERSION) {
    const next = version + 1;
    await db.execAsync(`BEGIN; ${migrations[version]} PRAGMA user_version = ${next}; COMMIT;`).catch(async (error: unknown) => {
      await db.execAsync('ROLLBACK;').catch(() => {});
      throw error;
    });
    version = next;
  }
  return version;
}
