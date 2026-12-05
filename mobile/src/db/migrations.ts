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

export const migrations: readonly string[] = [v1, v2, v3, v4, v5, v6];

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
