import type Anthropic from '@anthropic-ai/sdk';
import { Platform } from 'react-native';
import { useSyncExternalStore } from 'react';

import type { Db } from '@/db';
import {
  addAgreement,
  addAkteFact,
  addMessage,
  closeAgreement,
  conversationsToSummarize,
  createConversation,
  deleteAkteFact,
  healthBetween,
  latestConversation,
  listAgreements,
  listAkte,
  listCheckins,
  listMessages,
  recentSummaries,
  saveCheckin,
  setConversationSummary,
  updateAkteFact,
  updateMessage,
  type Agreement,
} from '@/db/coach';
import { addEstimatedEntry, addFoodEntry, firstFoodDay, listEntries, nutritionByDay, saveCoachFood, searchFoods } from '@/db/food';
import { healthDays } from '@/db/health';
import { searchExercises } from '@/db/exercises';
import { getPlan, getPlanDraft, savePlan } from '@/db/plan';
import { supplementDays } from '@/db/supplements';
import { updateProfile } from '@/db/profile';
import { listWeights, toDaily } from '@/db/weights';
import { firstWorkoutAt, strengthOverview, workoutDays, workSetsByExercise } from '@/db/workouts';
import {
  addUsage,
  AI_ERROR_TEXT,
  AI_MODELS,
  budget,
  COACH_SYSTEM,
  contextText,
  costUsd,
  currentUsage,
  DEFAULT_LIMIT_USD,
  DEFAULT_SHARE,
  draftItem,
  errorKind,
  estimateToFood,
  FOOD_TOOL,
  foodQueries,
  mergeProposals,
  monthKey,
  parseFoodProposal,
  parseSummary,
  pickFoodMatch,
  pickModel,
  readReply,
  summariesText,
  supplementsText,
  SUMMARY_SYSTEM,
  toApiMessages,
  transcriptForSummary,
  type AiErrorKind,
  type AiMode,
  type ChatMessage,
  type CoachShare,
  type CoachSnapshot,
  type DraftItem,
  type FoodLogDraft,
  type FoodProposal,
  type UsageMonth,
} from '@/domain/coach-ai';
import {
  calibratedTdee,
  calorieSuggestionText,
  estimateTdee,
  findPatterns,
  formatWeek,
  shiftDay,
  tdeeText,
  weeklySummaries,
  type CalorieSuggestion,
  type TdeeEstimate,
  type WeekSummary,
} from '@/domain/coach-insights';
import {
  AGREEMENT_TOOL,
  agreementOutcome,
  agreementProgress,
  agreementsText,
  AKTE_TOOL,
  akteText,
  checkinMessage,
  checkinWeek,
  lastCheckinText,
  parseAgreement,
  planAkteChange,
  type AgreementDraft,
  type AkteFact,
  type AkteSection,
  type Checkin,
} from '@/domain/coach-memory';
import {
  CHANGE_TOOL,
  applySwap,
  asksForChange,
  changeRulesText,
  cooldownLeft,
  nextAllowedDay,
  parseProteinChange,
  parseSwap,
  type ChangeDraft,
  type ChangeKind,
  type ChangeLog,
} from '@/domain/coach-change';
import { healthSummaryText } from '@/domain/health';
import { setsPerGroup, volumeText } from '@/domain/muscle-volume';
import { ESTIMATE_SYSTEM, ESTIMATE_TOOL, ESTIMATE_TOOL_NAME, estimatePrompt, parseFoodEstimate } from '@/domain/food-estimate';
import { LABEL_PROMPT, LABEL_SYSTEM, LABEL_TOOL, LABEL_TOOL_NAME, parseLabelReading, type LabelReading } from '@/domain/label-reading';
import { ACTIVITY_LEVELS, computeTargets, formatGram, formatKcal, proteinReferenceKg, sumNutrients, type Meal, type Per100 } from '@/domain/nutrition';
import { addDays, weightStats } from '@/domain/weight';
import { deleteApiKey, getApiKey, setApiKey } from '@/lib/api-key';
import { formatTime, fromDayKey, toDayKey } from '@/lib/date';
import { newId, nowIso } from '@/lib/id';
import { kv } from '@/lib/kv';

import { isLookup, loadFoodDays, loadTrendPoints, loadWorkoutDayKeys, lookupTools, runLookup } from './coach-tools';
import { loadTargets, targetInput, type TargetsWithContext } from './targets';

/**
 * KI-Coach auf dem Gerät: Einstellungen, Verbrauch, Gespräche, Langzeit-Wissen und die Anfrage an Claude.
 *
 * Die App spricht direkt mit Anthropic – mit deinem eigenen Schlüssel aus dem Schlüsselbund.
 * Es geht nur etwas raus, wenn du eine Frage abschickst (oder die Verbindung testest).
 * Gespräche, Coach-Akte, Vereinbarungen und Check-ins liegen in SQLite und damit in der Datensicherung.
 */

const API = 'https://api.anthropic.com/v1';
const API_VERSION = '2026-10-21';
const TIMEOUT_MS = 60_000;
const NL = '\n';

// ---------- kleine Speicher mit Hook (wie die Ring-Einstellungen) ----------

function store<T>(key: string, fallback: () => T, normalize: (raw: unknown) => T = (raw) => raw as T) {
  const listeners = new Set<() => void>();
  let current: T | null = null;
  const get = (): T => {
    if (current === null) {
      try {
        const raw = kv.get(key);
        current = raw ? normalize(JSON.parse(raw)) : fallback();
      } catch {
        current = fallback();
      }
    }
    return current;
  };
  const set = (next: T) => {
    current = next;
    kv.set(key, JSON.stringify(next));
    listeners.forEach((l) => l());
  };
  const subscribe = (l: () => void) => {
    listeners.add(l);
    return () => {
      listeners.delete(l);
    };
  };
  return { get, set, subscribe };
}

/** Speicher nur im Arbeitsspeicher (für das laufende Gespräch). */
function memory<T>(initial: T) {
  const listeners = new Set<() => void>();
  let current = initial;
  return {
    get: () => current,
    set: (next: T) => {
      current = next;
      listeners.forEach((l) => l());
    },
    subscribe: (l: () => void) => {
      listeners.add(l);
      return () => {
        listeners.delete(l);
      };
    },
  };
}

export type CoachAiSettings = {
  enabled: boolean;
  mode: AiMode;
  limitUsd: number;
  share: CoachShare;
  /** Letzte vier Zeichen des Schlüssels (zum Wiedererkennen) – der Schlüssel selbst liegt im Schlüsselbund. */
  keyHint: string | null;
};

const DEFAULTS: CoachAiSettings = { enabled: true, mode: 'auto', limitUsd: DEFAULT_LIMIT_USD, share: DEFAULT_SHARE, keyHint: null };

const settingsStore = store<CoachAiSettings>(
  'bodyos-coach-ai',
  () => DEFAULTS,
  (raw) => {
    const r = (raw ?? {}) as Partial<CoachAiSettings>;
    return { ...DEFAULTS, ...r, share: { ...DEFAULT_SHARE, ...r.share } };
  },
);
const usageStore = store<UsageMonth | null>('bodyos-coach-usage', () => null);

export const getCoachAi = settingsStore.get;
export function updateCoachAi(patch: Partial<CoachAiSettings>): void {
  settingsStore.set({ ...settingsStore.get(), ...patch });
}
export function useCoachAi(): CoachAiSettings {
  return useSyncExternalStore(settingsStore.subscribe, settingsStore.get);
}

export function useCoachUsage(): UsageMonth {
  const saved = useSyncExternalStore(usageStore.subscribe, usageStore.get);
  return currentUsage(saved, monthKey(new Date()));
}

/** Ist der Coach startklar? (an + Schlüssel hinterlegt) */
export function coachReady(s: CoachAiSettings): boolean {
  return s.enabled && s.keyHint !== null;
}

/** Zählt hoch, wenn sich Akte, Vereinbarungen, Check-ins oder Einträge über den Coach geändert haben. */
const dataTick = memory(0);
function touchCoachData(): void {
  dataTick.set(dataTick.get() + 1);
}
export function useCoachDataTick(): number {
  return useSyncExternalStore(dataTick.subscribe, dataTick.get);
}

// ---------- Gespräche ----------

/** Nach so vielen Stunden Pause beginnt ein neues Gespräch – das alte bleibt im Verlauf. */
const FRESH_AFTER_H = 6;

export type CoachChat = {
  /** null: neues Gespräch, wird mit der ersten Nachricht angelegt. */
  id: string | null;
  kind: 'chat' | 'checkin';
  title: string;
  messages: ChatMessage[];
  /** Aus der Datenbank geladen. */
  ready: boolean;
  /** Der Coach denkt gerade nach. */
  pending: boolean;
};

const chatStore = memory<CoachChat>({ id: null, kind: 'chat', title: '', messages: [], ready: false, pending: false });

function patchChatState(patch: Partial<CoachChat>): void {
  chatStore.set({ ...chatStore.get(), ...patch });
}

export function useCoachChat(): CoachChat {
  return useSyncExternalStore(chatStore.subscribe, chatStore.get);
}

const isFresh = (at: string | undefined) => !!at && Date.now() - Date.parse(at) < FRESH_AFTER_H * 3_600_000;

/**
 * Lädt das laufende Gespräch (beim Öffnen des Coaches). Nach längerer Pause startet ein neues;
 * ältere Gespräche stehen im Verlauf.
 */
export async function loadCoachChat(db: Db): Promise<void> {
  const c = chatStore.get();
  if (c.pending) return;
  if (c.ready) {
    if (c.messages.length && !isFresh(c.messages.at(-1)?.at)) {
      startNewConversation();
      void summarizePending(db);
    }
    return;
  }
  await moveLegacyData(db);
  const last = await latestConversation(db);
  if (last && isFresh(last.lastAt)) {
    const messages = await listMessages(db, last.id);
    patchChatState({ id: last.id, kind: last.kind, title: last.title, messages, ready: true });
  } else {
    patchChatState({ ready: true });
  }
  void summarizePending(db);
}

/** Neues, leeres Gespräch – wird erst mit der ersten Nachricht gespeichert. */
export function startNewConversation(): void {
  if (chatStore.get().pending) return;
  chatStore.set({ id: null, kind: 'chat', title: '', messages: [], ready: true, pending: false });
}

/**
 * Beim Öffnen des Coaches (und nach längerer Abwesenheit): immer eine aufgeräumte, leere Seite.
 * Das letzte Gespräch bleibt gespeichert und lässt sich mit einem Tipp fortsetzen; seine Kurzfassung kennt der Coach.
 * Läuft gerade eine Anfrage, bleibt alles, wie es ist.
 */
export async function openCoach(db: Db): Promise<void> {
  const c = chatStore.get();
  if (c.pending) return;
  if (!c.ready) await moveLegacyData(db);
  if (chatStore.get().pending) return;
  chatStore.set({ id: null, kind: 'chat', title: '', messages: [], ready: true, pending: false });
  void summarizePending(db);
}

/** Ein älteres Gespräch fortsetzen. */
export async function resumeConversation(db: Db, id: string, kind: 'chat' | 'checkin', title: string): Promise<void> {
  if (chatStore.get().pending) return;
  const messages = await listMessages(db, id);
  chatStore.set({ id, kind, title, messages, ready: true, pending: false });
}

/** Nach „Alle Gespräche löschen“. */
export function resetCoachChat(): void {
  chatStore.set({ id: null, kind: 'chat', title: '', messages: [], ready: true, pending: false });
}

async function ensureConversation(db: Db, kind: 'chat' | 'checkin', title: string): Promise<string> {
  const c = chatStore.get();
  if (c.id) return c.id;
  const id = await createConversation(db, { kind, title });
  patchChatState({ id, kind, title });
  return id;
}

async function appendMessage(db: Db, conversationId: string, m: ChatMessage): Promise<void> {
  await addMessage(db, conversationId, m);
  const c = chatStore.get();
  if (c.id === conversationId) patchChatState({ messages: [...c.messages, m] });
}

async function patchMessage(db: Db, id: string, patch: Partial<ChatMessage>): Promise<void> {
  const c = chatStore.get();
  const m = c.messages.find((x) => x.id === id);
  if (!m) return;
  const next = { ...m, ...patch };
  await updateMessage(db, next);
  patchChatState({ messages: chatStore.get().messages.map((x) => (x.id === id ? next : x)) });
}

/** Einmalig: Verlauf und Notizen aus dem alten Schlüssel-Speicher in die Datenbank umziehen. */
async function moveLegacyData(db: Db): Promise<void> {
  const DONE = 'bodyos-coach-moved-v7';
  if (kv.get(DONE)) return;
  const read = <T>(key: string): T[] => {
    try {
      const raw = JSON.parse(kv.get(key) ?? '[]');
      return Array.isArray(raw) ? (raw as T[]) : [];
    } catch {
      return [];
    }
  };
  const messages = read<ChatMessage>('bodyos-coach-chat').filter((m) => m && typeof m.text === 'string' && m.at);
  const notes = read<{ text: string }>('bodyos-coach-memory').filter((n) => n && typeof n.text === 'string');
  await db.withTransactionAsync(async () => {
    if (messages.length) {
      const id = await createConversation(db, { at: messages[0].at });
      for (const m of messages) await addMessage(db, id, { ...m, id: newId() });
    }
    for (const n of notes) await addAkteFact(db, 'sonstiges', n.text, true);
  });
  kv.set('bodyos-coach-chat', '[]');
  kv.set('bodyos-coach-memory', '[]');
  kv.set(DONE, '1');
  if (messages.length || notes.length) touchCoachData();
}

// ---------- Schlüssel ----------

export async function saveKey(key: string): Promise<void> {
  await setApiKey(key);
  updateCoachAi({ keyHint: key.slice(-4) });
}

export async function removeKey(): Promise<void> {
  await deleteApiKey();
  updateCoachAi({ keyHint: null });
}

/** Gleicht den Hinweis mit dem Schlüsselbund ab (z. B. nach Neuinstallation). */
export async function syncKeyHint(): Promise<void> {
  const key = await getApiKey();
  const hint = key ? key.slice(-4) : null;
  if (hint !== getCoachAi().keyHint) updateCoachAi({ keyHint: hint });
}

function headers(key: string): Record<string, string> {
  return {
    'content-type': 'application/json',
    'x-api-key': key,
    'anthropic-version': API_VERSION,
    // Nur die Web-Vorschau braucht das (CORS); auf dem iPhone gibt es keinen Browser dazwischen.
    ...(Platform.OS === 'web' ? { 'anthropic-dangerous-direct-browser-access': 'true' } : {}),
  };
}

async function request(path: string, key: string, init: { method: 'GET' | 'POST'; body?: string }): Promise<Response> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  try {
    return await fetch(`${API}${path}`, { ...init, headers: headers(key), signal: ctrl.signal });
  } finally {
    clearTimeout(timer);
  }
}

async function failureInfo(res: Response): Promise<{ kind: AiErrorKind; detail: string }> {
  let body: unknown = null;
  try {
    body = await res.json();
  } catch {
    // Kein JSON – Status reicht.
  }
  const err = (body as { error?: { type?: string; message?: string } } | null)?.error;
  const msg = err?.message ? ` – ${err.message.slice(0, 120)}` : '';
  return { kind: errorKind(res.status, body), detail: `HTTP ${res.status}${err?.type ? ` ${err.type}` : ''}${msg}` };
}

export class CoachAiError extends Error {
  /** `detail`: kurzer technischer Hinweis (Status, Fehlertyp) – hilft bei der Fehlersuche, enthält nie den Schlüssel. */
  constructor(
    readonly kind: AiErrorKind,
    readonly detail?: string,
  ) {
    super(kind);
  }
}

/** Prüft den Schlüssel kostenlos (Modell-Liste, keine Tokens). */
export async function testConnection(key?: string): Promise<{ ok: true } | { ok: false; kind: AiErrorKind }> {
  const k = key ?? (await getApiKey());
  if (!k) return { ok: false, kind: 'nokey' };
  try {
    const res = await request('/models?limit=1', k, { method: 'GET' });
    return res.ok ? { ok: true } : { ok: false, kind: (await failureInfo(res)).kind };
  } catch {
    return { ok: false, kind: 'network' };
  }
}

// ---------- Datenpaket ----------

export async function loadCoachSnapshot(db: Db, now = new Date()): Promise<CoachSnapshot> {
  const today = toDayKey(now);
  const [t, entries, week, weights, days, plan, strength, firstWorkout, firstFood, workSets] = await Promise.all([
    loadTargets(db),
    listEntries(db, today),
    nutritionByDay(db, addDays(today, -7), today),
    listWeights(db),
    workoutDays(db, 60),
    getPlan(db),
    strengthOverview(db),
    firstWorkoutAt(db),
    firstFoodDay(db),
    workSetsByExercise(db, fromDayKey(addDays(today, -6)).toISOString()),
  ]);
  const p = t.profile;
  const w = weightStats(toDaily(weights));
  const food = sumNutrients(entries);
  const targets = t.result.ok ? t.result.targets : null;
  const trainingDays = [...new Set(days.map((d) => toDayKey(new Date(d))))];
  return {
    today,
    time: formatTime(now),
    body: {
      sex: p.sex === 'male' || p.sex === 'female' ? p.sex : null,
      age: p.birthYear ? now.getFullYear() - p.birthYear : null,
      heightCm: p.heightCm,
      activity: ACTIVITY_LEVELS.find((a) => a.value === p.activity)?.label.toLowerCase() ?? null,
      trainingDays: p.trainingDays,
    },
    goal: { goalWeightKg: p.goalWeightKg, weeklyRateKg: p.weeklyRateKg },
    targets: targets ? { kcal: targets.kcal, proteinG: targets.proteinG, carbsG: targets.carbsG, fatG: targets.fatG } : null,
    foodToday: { kcal: food.kcal, proteinG: food.proteinG },
    todayEntries: entries.map((e) => ({ meal: e.meal, name: e.amountG ? `${e.name} ${Math.round(e.amountG)} g` : e.name, kcal: e.kcal })),
    since: {
      training: firstWorkout ? toDayKey(new Date(firstWorkout)) : null,
      food: firstFood,
      weight: weights[0]?.day ?? null,
    },
    week,
    weight: w ? { trendKg: w.trendKg, perWeekKg: w.perWeekKg, latestDay: w.latest.day } : null,
    training: {
      lastDays: trainingDays,
      plan: plan?.name ?? null,
      next: plan?.next.name ?? null,
      sessions: plan?.sessions.map((x) => ({ name: x.name, exercises: x.exerciseNames })),
      volume: volumeText(setsPerGroup(workSets)),
      lifts: strength.slice(0, 5).map((s) => ({
        name: s.name,
        firstE1rm: s.firstE1rm,
        lastE1rm: s.lastE1rm,
        bestE1rm: s.bestE1rm,
        sessions: s.sessions,
      })),
    },
  };
}

// ---------- Langzeit-Überblick (Coach-Zentrale + Datenpaket) ----------

export type AgreementItem = Agreement & { progress: number | null; outcome: 'active' | 'done' | 'missed' | 'ask' };

export type CoachOverview = {
  today: string;
  akte: AkteFact[];
  agreements: AgreementItem[];
  checkin: { week: string; sunday: string; due: boolean; done: boolean; skipped: boolean };
  lastCheckin: Checkin | null;
  tdee: TdeeEstimate | null;
  patterns: string[];
  lastWeek: WeekSummary | null;
  targets: { kcal: number; proteinG: number } | null;
  /** Vorschlag, das Kalorienziel an den gemessenen Verbrauch anzupassen (höchstens einmal pro Woche). */
  calorie: CalorieSuggestion | null;
  /** Seit wann das Kalorienziel mit gemessenem Verbrauch rechnet (JJJJ-MM-TT). */
  measuredTdeeAt: string | null;
};

/**
 * Alles, was der Coach langfristig über dich weiß – lokal berechnet, kostet nichts.
 * Fällige messbare Vereinbarungen werden dabei automatisch als geschafft oder nicht geschafft abgeschlossen.
 */
export async function loadCoachOverview(db: Db, share: CoachShare = getCoachAi().share, now = new Date()): Promise<CoachOverview> {
  const today = toDayKey(now);
  const from = shiftDay(today, -63);
  const [t, akte, rawAgreements, checkins, food, dayKeys, trend, health, strength] = await Promise.all([
    loadTargets(db),
    listAkte(db),
    listAgreements(db),
    listCheckins(db, 60),
    loadFoodDays(db, from, today),
    loadWorkoutDayKeys(db),
    loadTrendPoints(db),
    share.health ? healthBetween(db, from, today) : Promise.resolve([]),
    strengthOverview(db),
  ]);
  const targets = t.result.ok ? { kcal: t.result.targets.kcal, proteinG: t.result.targets.proteinG } : null;

  const agreements: AgreementItem[] = [];
  let closed = false;
  for (const a of rawAgreements) {
    if (a.status !== 'active') {
      agreements.push({ ...a, progress: null, outcome: a.status === 'cancelled' ? 'missed' : a.status });
      continue;
    }
    const progress = agreementProgress(a, food, dayKeys, targets);
    const outcome = agreementOutcome(a, progress, today);
    if (outcome === 'done' || outcome === 'missed') {
      await closeAgreement(db, a.id, outcome);
      closed = true;
      agreements.push({ ...a, status: outcome, progress, outcome, closedAt: nowIso() });
    } else {
      agreements.push({ ...a, progress, outcome });
    }
  }
  if (closed) agreements.sort((x, y) => Number(y.status === 'active') - Number(x.status === 'active'));

  const week = checkinWeek(today);
  const lastCheckin = checkins[0] ?? null;
  const tdee = share.food && share.weight ? estimateTdee(food, trend, today) : null;
  const shareFood = share.food ? food : [];
  const shareDays = share.training ? dayKeys : [];
  const shareTrend = share.weight ? trend : [];
  const weeks = weeklySummaries({
    today,
    weeks: 2,
    food: shareFood,
    workoutDays: shareDays,
    weights: shareTrend,
    health,
    checkins,
    proteinTargetG: share.food ? (targets?.proteinG ?? null) : null,
  });
  return {
    today,
    akte,
    agreements,
    checkin: { ...week, done: checkins.some((c) => c.week === week.week), skipped: kv.get(CHECKIN_SKIP_KEY) === week.week },
    lastCheckin,
    tdee,
    patterns: findPatterns({
      today,
      food: shareFood,
      workoutDays: shareDays,
      health,
      lifts: share.training
        ? strength.slice(0, 5).map((s) => ({ name: s.name, sessions: s.recent.map((r) => ({ day: toDayKey(new Date(r.at)), e1rm: r.e1rm })) }))
        : [],
      proteinTargetG: share.food ? (targets?.proteinG ?? null) : null,
      plannedTrainingDays: share.training ? t.profile.trainingDays : null,
    }),
    lastWeek: weeks.find((w) => !w.current) ?? null,
    targets,
    calorie: tdee ? calorieSuggestionFor(t, tdee, today) : null,
    measuredTdeeAt: t.profile.measuredTdee !== null ? t.profile.measuredTdeeAt : null,
  };
}

// ---------- Kalorienziel nachjustieren ----------

const CALORIE_KEY = 'bodyos-kcal-check';
const CALORIE_PAUSE_DAYS = 7;

/** Höchstens einmal pro Woche: nach einer Entscheidung (übernommen oder „nicht jetzt“) ist eine Woche Ruhe. */
function calorieSuggestionFor(t: TargetsWithContext, est: TdeeEstimate, today: string): CalorieSuggestion | null {
  if (!t.result.ok || !est.ok) return null;
  const last = kv.get(CALORIE_KEY) ?? t.profile.measuredTdeeAt;
  if (last && last > shiftDay(today, -CALORIE_PAUSE_DAYS)) return null;
  const current = t.result.targets;
  const newTdee = calibratedTdee(est, current.tdee);
  if (newTdee === null) return null;
  const next = computeTargets({ ...targetInput(t.profile, t.weightKg), tdeeOverride: newTdee, kcalOverride: null });
  if (!next.ok || Math.abs(next.targets.kcal - current.kcal) < 50) return null;
  return {
    fromKcal: current.kcal,
    toKcal: next.targets.kcal,
    measuredKcal: est.kcal,
    currentTdee: current.tdee,
    newTdee,
    basis: current.measuredTdee ? 'messung' : 'formel',
    replacesManual: current.manualKcal,
    trendChangeKg: est.trendChangeKg,
    loggedDays: est.loggedDays,
  };
}

/** Übernimmt den gemessenen Verbrauch als Grundlage – das Ziel rechnet ab jetzt damit (auch wenn sich dein Gewicht ändert). */
export async function acceptCalorieSuggestion(db: Db, s: CalorieSuggestion): Promise<void> {
  const today = toDayKey(new Date());
  await updateProfile(db, { measuredTdee: s.newTdee, measuredTdeeAt: today, kcalTarget: null });
  kv.set(CALORIE_KEY, today);
  touchCoachData();
}

export function snoozeCalorieSuggestion(): void {
  kv.set(CALORIE_KEY, toDayKey(new Date()));
  touchCoachData();
}

/** Zurück zur Formel (Ernährungsziele). */
export async function resetMeasuredTdee(db: Db): Promise<void> {
  await updateProfile(db, { measuredTdee: null, measuredTdeeAt: null });
  touchCoachData();
}

// ---------- Kurzfassungen früherer Gespräche ----------

let summarizing = false;

/**
 * Fasst abgeschlossene Gespräche in je einem Satz zusammen (Haiku, Bruchteil eines Cents), damit der Coach
 * später daran anknüpfen kann. Läuft still im Hintergrund, nur mit KI an, Schlüssel und Budget; klappt es nicht,
 * wird es beim nächsten Mal nachgeholt.
 */
export async function summarizePending(db: Db): Promise<void> {
  const s = getCoachAi();
  if (summarizing || !coachReady(s)) return;
  summarizing = true;
  try {
    const key = await getApiKey();
    if (!key) return;
    const month = monthKey(new Date());
    for (const c of await conversationsToSummarize(db, chatStore.get().id, 3)) {
      if (budget(currentUsage(usageStore.get(), month), s.limitUsd).blocked) return;
      const transcript = transcriptForSummary(await listMessages(db, c.id));
      if (!transcript) {
        await setConversationSummary(db, c.id, '');
        continue;
      }
      const body: Anthropic.MessageCreateParamsNonStreaming = {
        model: AI_MODELS.haiku.id,
        max_tokens: 300,
        system: SUMMARY_SYSTEM,
        messages: [{ role: 'user', content: transcript }],
        output_config: { effort: 'low' },
      };
      const res = await request('/messages', key, { method: 'POST', body: JSON.stringify(body) });
      if (!res.ok) return;
      const message = (await res.json()) as Anthropic.Message;
      usageStore.set(addUsage(usageStore.get(), month, costUsd(message.model, message.usage)));
      const text = message.content.flatMap((b) => (b.type === 'text' ? [b.text] : [])).join(' ');
      await setConversationSummary(db, c.id, message.stop_reason === 'refusal' ? '' : parseSummary(text));
    }
  } catch {
    // Kein Netz o. Ä. – beim nächsten Öffnen erneut.
  } finally {
    summarizing = false;
  }
}

/**
 * Nährwert-Foto: schickt nur dieses eine Foto (JPEG, Base64) an Claude – ohne deine Daten – und bekommt die Werte
 * pro 100 g/ml zurück. Braucht den eingeschalteten Coach und zählt wie jede Anfrage aufs Monatslimit (ca. 0,5 Cent).
 */
export async function readNutritionLabel(jpegBase64: string): Promise<LabelReading> {
  const s = getCoachAi();
  if (!s.enabled) throw new CoachAiError('off');
  const key = await getApiKey();
  if (!key) throw new CoachAiError('nokey');
  const month = monthKey(new Date());
  if (budget(currentUsage(usageStore.get(), month), s.limitUsd).blocked) throw new CoachAiError('limit');
  const body: Anthropic.MessageCreateParamsNonStreaming = {
    // Zahlen genau ablesen ist die ganze Aufgabe – deshalb Sonnet statt Haiku.
    model: AI_MODELS.sonnet.id,
    max_tokens: 400,
    system: LABEL_SYSTEM,
    tools: [LABEL_TOOL],
    tool_choice: { type: 'tool', name: LABEL_TOOL_NAME },
    messages: [
      {
        role: 'user',
        content: [
          { type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: jpegBase64 } },
          { type: 'text', text: LABEL_PROMPT },
        ],
      },
    ],
  };
  let res: Response;
  try {
    res = await request('/messages', key, { method: 'POST', body: JSON.stringify(body) });
  } catch {
    throw new CoachAiError('network');
  }
  if (!res.ok) {
    const f = await failureInfo(res);
    throw new CoachAiError(f.kind, f.detail);
  }
  const message = (await res.json()) as Anthropic.Message;
  usageStore.set(addUsage(usageStore.get(), month, costUsd(message.model, message.usage)));
  if (message.stop_reason === 'refusal') throw new CoachAiError('refusal');
  const use = message.content.find((b) => b.type === 'tool_use' && b.name === LABEL_TOOL_NAME);
  if (!use || use.type !== 'tool_use') throw new CoachAiError('other', `keine Werte (${message.stop_reason ?? '–'})`);
  return parseLabelReading(use.input);
}

/**
 * KI-Schätzung aus der Suche („Weckmann“): schickt nur den Suchbegriff an Claude – ohne deine Daten – und bekommt
 * typische Werte pro 100 g/ml zurück. Braucht den eingeschalteten Coach und zählt aufs Monatslimit (unter 1 Cent).
 */
export async function estimateFoodByName(term: string): Promise<LabelReading> {
  const s = getCoachAi();
  if (!s.enabled) throw new CoachAiError('off');
  const key = await getApiKey();
  if (!key) throw new CoachAiError('nokey');
  const month = monthKey(new Date());
  if (budget(currentUsage(usageStore.get(), month), s.limitUsd).blocked) throw new CoachAiError('limit');
  const body: Anthropic.MessageCreateParamsNonStreaming = {
    // Nährwert-Wissen statt Rechnerei – Sonnet trifft typische Werte deutlich verlässlicher als Haiku.
    model: AI_MODELS.sonnet.id,
    max_tokens: 400,
    system: ESTIMATE_SYSTEM,
    tools: [ESTIMATE_TOOL],
    tool_choice: { type: 'tool', name: ESTIMATE_TOOL_NAME },
    messages: [{ role: 'user', content: estimatePrompt(term) }],
  };
  let res: Response;
  try {
    res = await request('/messages', key, { method: 'POST', body: JSON.stringify(body) });
  } catch {
    throw new CoachAiError('network');
  }
  if (!res.ok) {
    const f = await failureInfo(res);
    throw new CoachAiError(f.kind, f.detail);
  }
  const message = (await res.json()) as Anthropic.Message;
  usageStore.set(addUsage(usageStore.get(), month, costUsd(message.model, message.usage)));
  if (message.stop_reason === 'refusal') throw new CoachAiError('refusal');
  const use = message.content.find((b) => b.type === 'tool_use' && b.name === ESTIMATE_TOOL_NAME);
  if (!use || use.type !== 'tool_use') throw new CoachAiError('other', `keine Werte (${message.stop_reason ?? '–'})`);
  return parseFoodEstimate(use.input, term);
}

/** Langzeit-Teil des Datenpakets – geht bei jeder Frage mit, bleibt durch feste Grenzen klein. */
export function overviewText(o: CoachOverview): string {
  const parts = [
    akteText(o.akte),
    agreementsText(
      o.agreements.map((a) => ({ text: a.text, metric: a.metric, target: a.target, progress: a.progress, dueDay: a.dueDay, status: a.status })),
    ),
    lastCheckinText(o.lastCheckin),
  ];
  if (o.checkin.due) {
    const state = o.checkin.done ? 'erledigt' : o.checkin.skipped ? 'diese Woche bewusst ausgelassen – nicht nachfragen' : 'offen (freiwillig)';
    parts.push(`Wochen-Check-in ${o.checkin.week.slice(5).replace('W', 'KW ')}: ${state}.`);
  }
  if (o.tdee) parts.push(tdeeText(o.tdee, o.targets?.kcal ?? null));
  if (o.lastWeek) parts.push(`Letzte Woche: ${formatWeek(o.lastWeek, o.targets?.proteinG ?? null)}.`);
  if (o.calorie) {
    parts.push(
      `Offener Vorschlag in der App: Kalorienziel ${formatKcal(o.calorie.fromKcal)} → ${formatKcal(o.calorie.toKcal)} kcal. ` +
        `${calorieSuggestionText(o.calorie)} Der Nutzer entscheidet selbst in der Coach-Zentrale.`,
    );
  } else if (o.measuredTdeeAt) {
    parts.push(`Das Kalorienziel rechnet mit dem gemessenen Verbrauch (übernommen am ${o.measuredTdeeAt}).`);
  }
  if (o.patterns.length) parts.push(`Auffällig (lokal berechnet):\n${o.patterns.map((p) => `• ${p}`).join('\n')}`);
  return parts.join('\n\n');
}

// ---------- Frage stellen ----------

/** Höchstens so viele Runden „nachschlagen → weiterdenken“ pro Frage – hält Kosten und Wartezeit klein. */
const MAX_STEPS = 4;
const MAX_ACTIVE_AGREEMENTS = 3;

/**
 * Schickt eine Frage an den Coach und legt Frage und Antwort im laufenden Gespräch ab.
 * Braucht der Coach ältere Daten, schlägt er per Werkzeug nach; die App liefert sie lokal und fragt erneut.
 * Wirft `CoachAiError`, wenn etwas fehlt oder schiefgeht – die Frage bleibt dann im Gespräch stehen.
 */
async function askCoach(db: Db, question: string, opts: { kind?: 'chat' | 'checkin'; title?: string } = {}): Promise<void> {
  const text = question.trim();
  if (!text) return;
  const s = getCoachAi();
  if (!chatStore.get().ready) await loadCoachChat(db);
  const history = chatStore.get().messages;
  const conversationId = await ensureConversation(db, opts.kind ?? 'chat', opts.title ?? '');
  await appendMessage(db, conversationId, { id: newId(), role: 'user', text, at: nowIso() });

  if (!s.enabled) throw new CoachAiError('off');
  const key = await getApiKey();
  if (!key) throw new CoachAiError('nokey');
  const month = monthKey(new Date());
  if (budget(currentUsage(usageStore.get(), month), s.limitUsd).blocked) throw new CoachAiError('limit');

  const today = toDayKey(new Date());
  const [snapshot, overview, summaries, supplements, health] = await Promise.all([
    loadCoachSnapshot(db),
    loadCoachOverview(db, s.share),
    recentSummaries(db, conversationId, 6),
    s.share.food ? supplementDays(db, addDays(today, -6), today) : Promise.resolve([]),
    s.share.health ? healthDays(db, addDays(today, -34), today) : Promise.resolve([]),
  ]);
  const earlier = summariesText(summaries);
  const supps = supplementsText(supplements);
  const healthText = healthSummaryText(health, today);
  const choice = pickModel(s.mode, text);
  // Zwischenspeicher (Prompt-Caching): Werkzeuge + Anweisungen sind immer gleich und kosten ab der zweiten Frage
  // nur noch ein Zehntel; das Datenpaket wird innerhalb einer Frage (beim Nachschlagen) wiederverwendet.
  const system: Anthropic.TextBlockParam[] = [
    { type: 'text', text: COACH_SYSTEM, cache_control: { type: 'ephemeral' } },
    {
      type: 'text',
      text: [`Daten (aus der App, Stand jetzt):`, contextText(snapshot, s.share), '', overviewText(overview), ...(healthText ? [healthText] : []), ...(supps ? [supps] : []), ...(earlier ? ['', earlier] : [])].join(NL),
      cache_control: { type: 'ephemeral' },
    },
  ];
  // Änderungen nur mit Freigabe der betroffenen Daten: Protein braucht Essen, ein Tausch braucht Training.
  const asked = asksForChange(text);
  const changeLog = readChangeLog();
  const canChange = s.share.food || s.share.training;
  const tools = [FOOD_TOOL, AKTE_TOOL, AGREEMENT_TOOL, ...(canChange ? [CHANGE_TOOL] : []), ...lookupTools(s.share)];
  if (canChange) system[1].text += `${NL}${NL}${changeRulesText(changeLog, today, asked)}`;
  const messages = toApiMessages(history, text);
  const activeAgreements = overview.agreements.filter((a) => a.status === 'active').length;

  const texts: string[] = [];
  const foodInputs: unknown[] = [];
  const memos: string[] = [];
  const lookups: string[] = [];
  let agreement: AgreementDraft | undefined;
  let change: ChangeDraft | undefined;
  let totalUsd = 0;
  let model = AI_MODELS[choice.key].id;
  let truncated = false;

  for (let step = 0; step < MAX_STEPS; step++) {
    if (step > 0 && budget(currentUsage(usageStore.get(), month), s.limitUsd).blocked) break;
    const body: Anthropic.MessageCreateParamsNonStreaming = {
      model: AI_MODELS[choice.key].id,
      max_tokens: choice.maxTokens,
      system,
      messages,
      tools,
      output_config: { effort: choice.effort },
    };
    let res: Response;
    try {
      res = await request('/messages', key, { method: 'POST', body: JSON.stringify(body) });
    } catch {
      throw new CoachAiError('network');
    }
    if (!res.ok) {
      const f = await failureInfo(res);
      throw new CoachAiError(f.kind, f.detail);
    }

    const message = (await res.json()) as Anthropic.Message;
    const usd = costUsd(message.model, message.usage);
    totalUsd += usd;
    model = message.model;
    usageStore.set(addUsage(usageStore.get(), month, usd, step === 0 ? 1 : 0));

    const reply = readReply(message);
    if (reply.kind === 'refusal') throw new CoachAiError('refusal');
    if (reply.kind === 'empty') {
      if (texts.length || foodInputs.length || agreement || change || memos.length) break;
      throw new CoachAiError('other', `leere Antwort (${message.stop_reason ?? '–'})`);
    }
    if (reply.text) texts.push(reply.text);
    foodInputs.push(...reply.foodInputs);
    truncated = reply.truncated;

    // Jeder Werkzeug-Aufruf braucht eine Antwort, falls wir weitermachen.
    const results: Anthropic.ToolResultBlockParam[] = [];
    let looked = false;
    let quiet = false;
    for (const use of reply.toolUses) {
      const answer = (content: string, isError = false) =>
        results.push({ type: 'tool_result', tool_use_id: use.id, content, is_error: isError || undefined });
      if (use.name === FOOD_TOOL.name) {
        answer('Vorschau wird angezeigt; der Nutzer bestätigt selbst.');
      } else if (use.name === AKTE_TOOL.name) {
        quiet = true;
        const op = planAkteChange(await listAkte(db), use.input);
        if (op.op === 'add') {
          if (op.dropId) await deleteAkteFact(db, op.dropId);
          await addAkteFact(db, op.section, op.text, true);
          memos.push(op.text);
          answer('In der Akte festgehalten.');
        } else if (op.op === 'update') {
          await updateAkteFact(db, op.id, op.text, true);
          memos.push(op.text);
          answer('Eintrag ersetzt.');
        } else if (op.op === 'delete') {
          await deleteAkteFact(db, op.id);
          answer('Eintrag entfernt.');
        } else {
          answer(`Nicht geändert: ${op.reason}.`);
        }
        touchCoachData();
      } else if (use.name === AGREEMENT_TOOL.name) {
        quiet = true;
        const draft = parseAgreement(use.input, toDayKey(new Date()));
        if (activeAgreements >= MAX_ACTIVE_AGREEMENTS) answer('Schon drei laufende Vereinbarungen – erst eine abschließen.', true);
        else if (!draft) answer('Vorschlag unvollständig (Text, Messgröße mit Ziel ≥ 1 oder „keine“, Datum).', true);
        else {
          agreement = draft;
          answer('Vorschlag wird angezeigt; der Nutzer nimmt an oder lehnt ab.');
        }
      } else if (use.name === CHANGE_TOOL.name) {
        quiet = true;
        const r = await proposeChange(db, use.input, { asked, log: changeLog, today, share: s.share, already: !!change });
        if (typeof r === 'string') answer(r, true);
        else {
          change = r;
          answer('Vorschau wird angezeigt; der Nutzer übernimmt oder lehnt ab.');
        }
      } else if (isLookup(use.name)) {
        const r = await runLookup(db, use.name, use.input, s.share);
        if (!r.isError) lookups.push(r.label);
        looked = true;
        answer(r.text, r.isError);
      } else {
        answer('Unbekanntes Werkzeug.', true);
      }
    }

    // Weiter nur, wenn der Coach etwas nachgeschlagen hat – oder nur still etwas festgehalten und noch nichts gesagt hat.
    const needsAnswer = looked || (quiet && !reply.text && !reply.foodInputs.length);
    if (message.stop_reason !== 'tool_use' || !needsAnswer) break;
    messages.push({ role: 'assistant', content: message.content }, { role: 'user', content: results });
  }

  const proposal = mergeProposals(foodInputs.map(parseFoodProposal));
  const draft = proposal ? await resolveProposal(db, proposal) : undefined;
  let answer = texts.join('\n\n').trim();
  if (!answer && !draft && !agreement && !change) {
    if (foodInputs.length) answer = 'Das konnte ich nicht sauber erfassen. Nenn mir bitte Lebensmittel und ungefähre Menge.';
    else if (memos.length) answer = 'Alles klar, hab ich mir notiert.';
    else throw new CoachAiError('other', 'keine Antwort nach dem Nachschlagen');
  }
  await appendMessage(db, conversationId, {
    id: newId(),
    role: 'coach',
    text: truncated && answer ? `${answer} …` : answer,
    at: nowIso(),
    model,
    costUsd: totalUsd,
    draft,
    agreement,
    change,
    memos: memos.length ? memos : undefined,
    lookups: lookups.length ? [...new Set(lookups)] : undefined,
  });
  // Sperrfrist erst, wenn die Karte wirklich im Gespräch steht – bricht die Antwort vorher ab, zählt der Vorschlag nicht.
  // Danach zählt auch ein abgelehnter Vorschlag – sonst käme er morgen wieder.
  if (change) noteChange(change.kind, today);
}

/**
 * Frage an den Coach – mit Fehlerbehandlung: Klappt etwas nicht, steht ein verständlicher Hinweis im Gespräch.
 * Gibt zurück, ob es geklappt hat.
 */
export async function sendToCoach(db: Db, question: string, opts: { kind?: 'chat' | 'checkin'; title?: string } = {}): Promise<boolean> {
  if (chatStore.get().pending) return false;
  patchChatState({ pending: true });
  try {
    await askCoach(db, question, opts);
    return true;
  } catch (e) {
    const kind = e instanceof CoachAiError ? e.kind : 'other';
    await appendCoachError(db, AI_ERROR_TEXT[kind], e instanceof CoachAiError ? e.detail : undefined).catch(() => undefined);
    return false;
  } finally {
    patchChatState({ pending: false });
    touchCoachData();
  }
}

/** Fehler als Coach-Hinweis im Gespräch (wird nicht an die KI geschickt). */
export async function appendCoachError(db: Db, text: string, detail?: string): Promise<void> {
  const c = chatStore.get();
  const id = c.id ?? (await ensureConversation(db, c.kind, c.title));
  await appendMessage(db, id, { id: newId(), role: 'coach', text, at: nowIso(), error: true, errorDetail: detail });
}

// ---------- Wochen-Check-in ----------

const CHECKIN_SKIP_KEY = 'bodyos-checkin-skip';

/**
 * Speichert den Check-in und startet dazu ein eigenes Gespräch, in dem der Coach die Woche auswertet.
 * `measured`: was die App selbst weiß und deshalb nicht gefragt hat (z. B. der Schlaf der Woche).
 */
export async function submitCheckin(db: Db, c: Checkin, measured?: string | null): Promise<void> {
  await saveCheckin(db, c);
  touchCoachData();
  if (chatStore.get().pending) return;
  chatStore.set({ id: null, kind: 'checkin', title: '', messages: [], ready: true, pending: false });
  void sendToCoach(db, checkinMessage(c, measured), { kind: 'checkin', title: `Check-in ${c.week.slice(5).replace('W', 'KW ')}` });
}

/** Check-in für diese Woche auslassen – die Karte verschwindet bis zur nächsten Woche, ohne Nachfragen. */
export function skipCheckin(week: string): void {
  kv.set(CHECKIN_SKIP_KEY, week);
  touchCoachData();
}

// ---------- Vereinbarungen und Akte (von dir) ----------

export async function acceptAgreement(db: Db, messageId: string): Promise<void> {
  const a = chatStore.get().messages.find((m) => m.id === messageId)?.agreement;
  if (!a || a.status !== 'open') return;
  await addAgreement(db, a);
  await patchMessage(db, messageId, { agreement: { ...a, status: 'accepted' } });
  touchCoachData();
}

export async function declineAgreement(db: Db, messageId: string): Promise<void> {
  const a = chatStore.get().messages.find((m) => m.id === messageId)?.agreement;
  if (!a || a.status !== 'open') return;
  await patchMessage(db, messageId, { agreement: { ...a, status: 'declined' } });
}

// ---------- Änderungen (Protein-Ziel, Übungstausch) ----------

const CHANGE_LOG_KEY = 'bodyos-coach-changes';

function readChangeLog(): ChangeLog {
  try {
    const v = JSON.parse(kv.get(CHANGE_LOG_KEY) ?? '{}') as ChangeLog;
    return v && typeof v === 'object' ? v : {};
  } catch {
    return {};
  }
}

function noteChange(kind: ChangeKind, day: string): void {
  kv.set(CHANGE_LOG_KEY, JSON.stringify({ ...readChangeLog(), [kind]: day }));
}

/** Prüft einen Änderungs-Vorschlag des Coaches: Sperrfrist, Freigabe, Plausibilität. Text = Grund für die Ablehnung. */
async function proposeChange(
  db: Db,
  input: unknown,
  o: { asked: boolean; log: ChangeLog; today: string; share: CoachShare; already: boolean },
): Promise<ChangeDraft | string> {
  if (o.already) return 'Nur eine Änderung pro Antwort.';
  const r = (input ?? {}) as Record<string, unknown>;
  const kind: ChangeKind | null = r.art === 'protein_ziel' ? 'protein' : r.art === 'uebung_tauschen' ? 'swap' : null;
  if (!kind) return 'Unbekannte Art.';
  if (kind === 'protein' && !o.share.food) return 'Essen ist nicht freigegeben.';
  if (kind === 'swap' && !o.share.training) return 'Training ist nicht freigegeben.';
  if (!o.asked && cooldownLeft(o.log, kind, o.today) > 0)
    return `Zuletzt vor Kurzem vorgeschlagen – von dir aus erst wieder ab ${nextAllowedDay(o.log, kind, o.today)}. Erst wirken lassen.`;
  let result: ChangeDraft | string;
  if (kind === 'protein') {
    const t = await loadTargets(db);
    const ref = t.weightKg && t.profile.heightCm ? proteinReferenceKg(t.weightKg, t.profile.heightCm, t.profile.goalWeightKg) : null;
    result = parseProteinChange(input, t.result.ok ? t.result.targets.proteinG : null, ref);
  } else {
    const [plan, catalog] = await Promise.all([getPlan(db), searchExercises(db)]);
    result = parseSwap(input, plan ? { id: plan.id, sessions: plan.sessions } : null, catalog);
  }
  return result;
}

export async function acceptChange(db: Db, messageId: string): Promise<void> {
  const c = chatStore.get().messages.find((m) => m.id === messageId)?.change;
  if (!c || c.status !== 'open') return;
  if (c.kind === 'protein') {
    await updateProfile(db, { proteinTargetG: c.toG });
  } else {
    const draft = await getPlanDraft(db, c.planId);
    if (!draft) throw new Error('Plan nicht gefunden.');
    if (!draft.sessions.some((x) => x.exercises.some((e) => e.exerciseId === c.fromId))) throw new Error('Übung steht nicht mehr im Plan.');
    await savePlan(db, applySwap(draft, c.fromId, { id: c.toId, name: c.toName }), c.planId);
  }
  await patchMessage(db, messageId, { change: { ...c, status: 'accepted' } });
  touchCoachData();
}

export async function declineChange(db: Db, messageId: string): Promise<void> {
  const c = chatStore.get().messages.find((m) => m.id === messageId)?.change;
  if (!c || c.status !== 'open') return;
  await patchMessage(db, messageId, { change: { ...c, status: 'declined' } });
}

/** Du schließt eine Vereinbarung selbst ab (z. B. „geschafft?“ bei nicht messbaren). */
export async function finishAgreement(db: Db, id: string, status: 'done' | 'missed' | 'cancelled'): Promise<void> {
  await closeAgreement(db, id, status);
  touchCoachData();
}

export async function addOwnAkteFact(db: Db, section: AkteSection, text: string): Promise<void> {
  const t = text.replace(/\s+/g, ' ').trim().slice(0, 160);
  if (!t) return;
  await addAkteFact(db, section, t, false);
  touchCoachData();
}

export async function removeAkteFact(db: Db, id: string): Promise<void> {
  await deleteAkteFact(db, id);
  touchCoachData();
}

export async function editAkteFact(db: Db, id: string, text: string): Promise<void> {
  const t = text.replace(/\s+/g, ' ').trim().slice(0, 160);
  if (!t) return;
  await updateAkteFact(db, id, t, false);
  touchCoachData();
}

// ---------- Essen eintragen ----------

/** Gleicht jeden Posten mit deiner Lebensmittel-Liste ab: Treffer → deren Werte, sonst Schätzung der KI. */
async function resolveProposal(db: Db, p: FoodProposal): Promise<FoodLogDraft> {
  const today = toDayKey(new Date());
  const items: DraftItem[] = [];
  for (const it of p.items) {
    let food: { id: string; label: string; per100: Per100 } | null = null;
    for (const q of foodQueries(it.name)) {
      const candidates = await searchFoods(db, q, 10);
      const id = pickFoodMatch(q, candidates);
      const hit = id ? candidates.find((c) => c.id === id) : undefined;
      if (hit) {
        food = { id: hit.id, label: hit.brand ? `${hit.name} (${hit.brand})` : hit.name, per100: hit.per100 };
        break;
      }
    }
    items.push(draftItem(it, food));
  }
  return { meal: p.meal, day: p.day === 'gestern' ? addDays(today, -1) : today, items, status: 'open' };
}

/** Trägt einen bestätigten Vorschlag ein – alles oder nichts. */
export async function confirmFoodDraft(db: Db, messageId: string, meal: Meal): Promise<void> {
  const d = chatStore.get().messages.find((m) => m.id === messageId)?.draft;
  if (!d || d.status !== 'open') return;
  await db.withTransactionAsync(async () => {
    for (const it of d.items) {
      if (it.foodId) {
        await addFoodEntry(db, { foodId: it.foodId, grams: it.grams, meal, day: d.day, portionLabel: it.portion });
        continue;
      }
      // Geschätzt (z. B. „Weckmann“): als eigenes Lebensmittel anlegen – beim nächsten Mal findest du es in der Suche.
      const food = estimateToFood(it);
      if (food) {
        const saved = await saveCoachFood(db, food);
        await addFoodEntry(db, { foodId: saved.id, grams: it.grams, meal, day: d.day, portionLabel: saved.created ? (food.portions[0]?.label ?? null) : null });
      } else {
        const amount = it.portion ?? `${formatGram(it.grams)} g`;
        await addEstimatedEntry(db, { ...it, name: `${it.name} (${amount})`, meal, day: d.day });
      }
    }
  });
  await patchMessage(db, messageId, { draft: { ...d, meal, status: 'saved' } });
  touchCoachData();
}

export async function dismissFoodDraft(db: Db, messageId: string): Promise<void> {
  const d = chatStore.get().messages.find((m) => m.id === messageId)?.draft;
  if (d && d.status === 'open') await patchMessage(db, messageId, { draft: { ...d, status: 'dismissed' } });
}
