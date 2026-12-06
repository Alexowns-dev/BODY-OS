import Constants from 'expo-constants';
import { Platform } from 'react-native';

import type { Db } from '@/db';
import { importHealthDays, type HealthImport } from '@/db/health';
import { clearWatchData, saveWatchData, sessionSpans, watchMatchKeys } from '@/db/watch';
import { getWeight, importHealthWeights, setWeightHealthUuid } from '@/db/weights';
import { nightsFromSamples } from '@/domain/health';
import {
  activitiesLabel,
  assignWatchWorkouts,
  combineWatch,
  heartSeries,
  watchKey,
  watchWindow,
  type WatchPart,
  type WatchWorkout,
} from '@/domain/watch';
import { addDays } from '@/domain/weight';
import { fromDayKey, toDayKey } from '@/lib/date';

import { getHealthSettings, setHealthSettings } from './health-settings';

/**
 * Apple Health: liest Schlaf (mit Phasen), Schritte, aktive Kalorien, Ruhepuls, HRV, Gewicht (z. B. von einer Waage)
 * und Watch-Trainings mit Puls – die werden deinen Einheiten zugeordnet. Schreibt nur eins: dein in BODY OS eingetragenes Gewicht – damit es auch andere Apps sehen.
 * Läuft nur in der echten iPhone-App (nicht in Expo Go, nicht im Web). Alles bleibt lokal in der App-Datenbank.
 */

type HK = typeof import('@kingstinct/react-native-healthkit');

const READ = [
  'HKCategoryTypeIdentifierSleepAnalysis',
  'HKQuantityTypeIdentifierStepCount',
  'HKQuantityTypeIdentifierActiveEnergyBurned',
  'HKQuantityTypeIdentifierRestingHeartRate',
  'HKQuantityTypeIdentifierHeartRateVariabilitySDNN',
  'HKQuantityTypeIdentifierBodyMass',
  'HKWorkoutTypeIdentifier',
  'HKQuantityTypeIdentifierHeartRate',
] as const;
const WRITE = ['HKQuantityTypeIdentifierBodyMass'] as const;
const AUTH = { toRead: READ, toShare: WRITE };
const OWN_BUNDLE = Constants.expoConfig?.ios?.bundleIdentifier ?? 'de.bodyos.app';

/** Beim ersten Verbinden so weit zurück; danach nur die letzten Tage (Watch-Daten kommen oft verspätet). */
const FIRST_IMPORT_DAYS = 365;
const RECENT_DAYS = 7;
const MIN_GAP_MS = 3 * 60_000;

let module: HK | null | undefined;

function healthKit(): HK | null {
  if (module !== undefined) return module;
  module = null;
  if (Platform.OS !== 'ios') return null;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const hk = require('@kingstinct/react-native-healthkit') as HK;
    if (hk.isHealthDataAvailable()) module = hk;
  } catch {
    // Expo Go oder alte App-Version ohne HealthKit – dann eben ohne.
  }
  return module;
}

/** Gibt es Apple Health auf diesem Gerät in dieser App-Version? */
export function healthSupported(): boolean {
  return healthKit() !== null;
}

/** Fragt (einmalig) nach der Lese-Erlaubnis und holt danach die Daten. */
export async function connectHealth(db: Db): Promise<SyncResult> {
  const hk = healthKit();
  if (!hk) throw new Error('Apple Health gibt es nur in der iPhone-App.');
  await hk.requestAuthorization(AUTH);
  setHealthSettings({ enabled: true });
  return syncHealth(db, { force: true });
}

export function disconnectHealth(): void {
  setHealthSettings({ enabled: false });
}

export type SyncResult = { status: 'ok'; days: number } | { status: 'skipped' } | { status: 'permission' } | { status: 'error'; message: string };

let running: Promise<SyncResult> | null = null;

/**
 * Gleicht ab: beim ersten Mal ein Jahr, danach die letzten Tage. Höchstens alle paar Minuten (außer `force`).
 * Ohne Erlaubnis wird nicht gefragt – das passiert nur beim Verbinden.
 */
export function syncHealth(db: Db, opts: { force?: boolean; now?: Date } = {}): Promise<SyncResult> {
  if (running) return running;
  running = doSync(db, opts)
    .catch((e: unknown): SyncResult => ({ status: 'error', message: e instanceof Error ? e.message : String(e) }))
    .finally(() => {
      running = null;
    });
  return running;
}

async function doSync(db: Db, { force = false, now = new Date() }: { force?: boolean; now?: Date }): Promise<SyncResult> {
  const hk = healthKit();
  const settings = getHealthSettings();
  if (!hk || !settings.enabled) return { status: 'skipped' };
  if (!force && settings.lastSyncAt && now.getTime() - Date.parse(settings.lastSyncAt) < MIN_GAP_MS) return { status: 'skipped' };

  // Neue Werte seit dem letzten Verbinden (z. B. nach einem App-Update): einmal nachfragen.
  // Ohne Nachfrage abfragen ließe HealthKit abstürzen.
  if ((await hk.getRequestStatusForAuthorization(AUTH)) === 1 /* shouldRequest */) {
    await hk.requestAuthorization(AUTH);
    if ((await hk.getRequestStatusForAuthorization(AUTH)) === 1) return { status: 'permission' };
  }

  const today = toDayKey(now);
  const span = settings.lastSyncAt ? RECENT_DAYS : FIRST_IMPORT_DAYS;
  const fromDay = addDays(today, -(span - 1));
  const from = fromDayKey(fromDay);
  const days = new Map<string, HealthImport>();
  const at = (day: string) => {
    let d = days.get(day);
    if (!d) {
      d = { day };
      days.set(day, d);
    }
    return d;
  };

  const daily = async (
    id: (typeof READ)[number] & `HKQuantityTypeIdentifier${string}`,
    stat: 'cumulativeSum' | 'discreteAverage',
    unit: string,
    put: (d: HealthImport, v: number) => void,
  ) => {
    const list = await hk.queryStatisticsCollectionForQuantity(id, [stat], from, { day: 1 }, {
      filter: { date: { startDate: from, endDate: now } },
      unit: unit as never,
    });
    for (const s of list) {
      const q = stat === 'cumulativeSum' ? s.sumQuantity : s.averageQuantity;
      if (!s.startDate || !q || !Number.isFinite(q.quantity)) continue;
      put(at(toDayKey(s.startDate)), q.quantity);
    }
  };

  await daily('HKQuantityTypeIdentifierStepCount', 'cumulativeSum', 'count', (d, v) => (d.steps = v));
  await daily('HKQuantityTypeIdentifierActiveEnergyBurned', 'cumulativeSum', 'kcal', (d, v) => (d.activeKcal = v));
  await daily('HKQuantityTypeIdentifierRestingHeartRate', 'discreteAverage', 'count/min', (d, v) => (d.restingHr = v));
  await daily('HKQuantityTypeIdentifierHeartRateVariabilitySDNN', 'discreteAverage', 'ms', (d, v) => (d.hrvMs = v));

  // Schlaf in Abschnitten von 60 Tagen holen (eine Watch liefert viele Phasen pro Nacht).
  // Ab 18 Uhr am Vortag des ersten Tages, damit dessen Nacht vollständig ist.
  const sleepFrom = new Date(from.getTime() - 6 * 3_600_000);
  const samples: { start: Date; end: Date; value: number }[] = [];
  for (let start = sleepFrom; start < now; ) {
    const end = new Date(Math.min(now.getTime(), start.getTime() + 60 * 86_400_000));
    const chunk = await hk.queryCategorySamples('HKCategoryTypeIdentifierSleepAnalysis', {
      limit: 0,
      filter: { date: { startDate: start, endDate: end } },
    });
    for (const s of chunk) samples.push({ start: s.startDate, end: s.endDate, value: Number(s.value) });
    start = end;
  }
  // Doppelte Proben an den Abschnittsgrenzen stören nicht – Überlappungen zählen nur einmal.
  for (const n of nightsFromSamples(samples, toDayKey)) {
    if (n.day < fromDay || n.day > today) continue;
    at(n.day).sleep = {
      minutes: n.asleepMin,
      deepMin: n.deepMin,
      remMin: n.remMin,
      coreMin: n.coreMin,
      awakeMin: n.awakeMin,
      start: n.start,
      end: n.end,
    };
  }

  // Gewicht von Waagen und anderen Apps – was BODY OS selbst eingetragen hat, kennt es schon.
  const weights = await hk.queryQuantitySamples('HKQuantityTypeIdentifierBodyMass', {
    limit: 0,
    unit: 'kg',
    filter: { date: { startDate: from, endDate: now } },
  });
  const newWeights = await importHealthWeights(
    db,
    weights
      .filter((w) => w.sourceRevision?.source?.bundleIdentifier !== OWN_BUNDLE)
      .map((w) => ({ uuid: w.uuid, measuredAt: w.startDate.toISOString(), kg: w.quantity })),
  );

  // Watch-Trainings deinen Einheiten zuordnen. Ein Fehler hier darf den restlichen Abgleich nicht kippen.
  let watchChanged = 0;
  try {
    watchChanged = await matchWatch(hk, db, from, now);
  } catch {
    // z. B. keine Erlaubnis für Trainings – dann bleiben die Einheiten ohne Watch-Werte.
  }

  const changed = (await importHealthDays(db, [...days.values()])) + newWeights + watchChanged;
  setHealthSettings({ lastSyncAt: now.toISOString() });
  return { status: 'ok', days: changed };
}

// ---------- Apple Watch ↔ Einheiten ----------

/** Rand um die Einheiten beim Abfragen der Watch-Trainings – damit Grenzfälle richtig zugeordnet werden. */
const WATCH_QUERY_EDGE_MS = 12 * 3_600_000;

let watchQueue: Promise<unknown> = Promise.resolve();

/** Läuft nacheinander (nie zwei Zuordnungen gleichzeitig – sonst doppelte Zeilen). */
function queued<T>(task: () => Promise<T>): Promise<T> {
  const run = watchQueue.then(task);
  watchQueue = run.catch(() => undefined);
  return run;
}

/** Statistik-Abfrage, die bei „keine Daten“ oder fehlender Erlaubnis einfach nichts liefert. */
async function stat(
  hk: HK,
  id: 'HKQuantityTypeIdentifierHeartRate' | 'HKQuantityTypeIdentifierActiveEnergyBurned',
  kinds: ('discreteAverage' | 'discreteMax' | 'discreteMin' | 'cumulativeSum')[],
  unit: string,
  start: number,
  end: number,
) {
  try {
    return await hk.queryStatisticsForQuantity(id, kinds, {
      filter: { date: { startDate: new Date(start), endDate: new Date(end) } },
      unit: unit as never,
    });
  } catch {
    return null;
  }
}

/**
 * Ordnet die Watch-Trainings im Zeitraum deinen abgeschlossenen Einheiten zu und speichert Puls, Kalorien und
 * Pulskurve. Unveränderte Zuordnungen werden übersprungen; ohne passendes Watch-Training bleibt die Einheit leer.
 * Gibt zurück, bei wie vielen Einheiten sich etwas geändert hat.
 */
function matchWatch(hk: HK, db: Db, from: Date, to: Date): Promise<number> {
  return queued(async () => {
    const sessions = await sessionSpans(db, from.toISOString(), to.toISOString());
    if (!sessions.length) return 0;
    const qFrom = new Date(Math.min(...sessions.map((s) => s.start)) - WATCH_QUERY_EDGE_MS);
    const qTo = new Date(Math.max(...sessions.map((s) => s.end)) + WATCH_QUERY_EDGE_MS);
    const raw = await hk.queryWorkoutSamples({ limit: 0, filter: { date: { startDate: qFrom, endDate: qTo } } });
    const workouts: WatchWorkout[] = raw
      .filter((w) => w.sourceRevision?.source?.bundleIdentifier !== OWN_BUNDLE)
      .map((w) => ({ uuid: w.uuid, start: w.startDate.getTime(), end: w.endDate.getTime(), activityType: Number(w.workoutActivityType) }))
      .filter((w) => Number.isFinite(w.start) && Number.isFinite(w.end));

    const assigned = assignWatchWorkouts(sessions, workouts);
    const keys = await watchMatchKeys(db, sessions.map((s) => s.id));
    let changed = 0;
    for (const s of sessions) {
      try {
        const list = assigned.get(s.id);
        if (!list) {
          if (keys.has(s.id) && (await clearWatchData(db, s.id))) changed++;
          continue;
        }
        const key = watchKey(s, list);
        if (keys.get(s.id) === key) continue;

        const parts: WatchPart[] = [];
        const samples: { t: number; bpm: number }[] = [];
        for (const w of list) {
          const win = watchWindow(s, w);
          if (!(win.end > win.start)) continue;
          const hr = await stat(hk, 'HKQuantityTypeIdentifierHeartRate', ['discreteAverage', 'discreteMax', 'discreteMin'], 'count/min', win.start, win.end);
          const energy = await stat(hk, 'HKQuantityTypeIdentifierActiveEnergyBurned', ['cumulativeSum'], 'kcal', win.start, win.end);
          parts.push({
            start: win.start,
            end: win.end,
            hrAvg: hr?.averageQuantity?.quantity ?? null,
            hrMax: hr?.maximumQuantity?.quantity ?? null,
            hrMin: hr?.minimumQuantity?.quantity ?? null,
            kcal: energy?.sumQuantity?.quantity ?? null,
          });
          try {
            const beats = await hk.queryQuantitySamples('HKQuantityTypeIdentifierHeartRate', {
              limit: 0,
              unit: 'count/min',
              filter: { date: { startDate: new Date(win.start), endDate: new Date(win.end) } },
            });
            for (const b of beats) samples.push({ t: b.startDate.getTime(), bpm: b.quantity });
          } catch {
            // Ohne Pulskurve geht es auch.
          }
        }
        const summary = combineWatch(parts);
        if (!summary) {
          if (keys.has(s.id) && (await clearWatchData(db, s.id))) changed++;
          continue;
        }
        const series = heartSeries(samples, { start: summary.start, end: summary.end });
        await saveWatchData(db, s.id, key, activitiesLabel(list.map((w) => w.activityType)), summary, series);
        changed++;
      } catch {
        // Diese Einheit beim nächsten Abgleich nochmal versuchen.
      }
    }
    return changed;
  });
}

/**
 * Sucht gezielt das Watch-Training zu einer Einheit (z. B. direkt nach dem Training oder beim Öffnen).
 * Fragt nie nach Erlaubnis – das passiert nur beim Verbinden bzw. im normalen Abgleich.
 */
export async function refreshWatch(db: Db, session: { startedAt: string; endedAt: string | null }): Promise<number> {
  const hk = healthKit();
  if (!hk || !getHealthSettings().enabled || !session.endedAt) return 0;
  try {
    if ((await hk.getRequestStatusForAuthorization(AUTH)) === 1) return 0;
    const from = new Date(Date.parse(session.startedAt) - 60_000);
    const to = new Date(Date.parse(session.endedAt) + 60_000);
    return await matchWatch(hk, db, from, to);
  } catch {
    return 0;
  }
}

/**
 * Trägt eine in BODY OS eingegebene Messung in Apple Health ein (nur wenn verbunden). Fehler bleiben still –
 * z. B. wenn du das Schreiben in der Health-App nicht erlaubt hast; in BODY OS ist die Messung trotzdem gespeichert.
 */
export async function saveWeightToHealth(db: Db, weightId: string): Promise<void> {
  const hk = healthKit();
  if (!hk || !getHealthSettings().enabled) return;
  try {
    const w = await getWeight(db, weightId);
    if (!w || w.healthUuid || w.source !== 'manual') return;
    const at = new Date(w.measuredAt);
    const sample = await hk.saveQuantitySample('HKQuantityTypeIdentifierBodyMass', 'kg', w.kg, at, at);
    if (sample?.uuid) await setWeightHealthUuid(db, weightId, sample.uuid);
  } catch {
    // Kein Schreibrecht oder Health gerade nicht erreichbar.
  }
}

/** Löscht die zugehörige Messung in Apple Health – geht nur bei Messungen, die BODY OS selbst eingetragen hat. */
export async function deleteWeightFromHealth(db: Db, weightId: string): Promise<void> {
  const hk = healthKit();
  if (!hk || !getHealthSettings().enabled) return;
  try {
    const w = await getWeight(db, weightId);
    if (!w?.healthUuid || w.source !== 'manual') return;
    await hk.deleteObjects('HKQuantityTypeIdentifierBodyMass', { uuid: w.healthUuid });
  } catch {
    // Nicht kritisch.
  }
}
