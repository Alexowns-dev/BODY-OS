import type { Db } from '@/db';
import { AI_MODES, type AiMode, type CoachShare } from '@/domain/coach-ai';
import { normalizeHome } from '@/domain/home-cards';
import { normalizeRecovery } from '@/domain/recovery-metrics';
import { normalizeRings } from '@/domain/rings';
import { DEFAULT_REMINDERS, type ReminderSettings } from '@/domain/reminders';

import { getCoachAi, updateCoachAi } from './coach-ai';
import { getHomeCards, setHomeCards } from './home-cards';
import { getRecoveryMetrics, setRecoveryMetrics } from './recovery-tile';
import { getReminderSettings, saveReminderSettings, syncReminders } from './reminders';
import { getRings, setRings } from './ring-settings';

/**
 * App-Einstellungen für die Datensicherung: Ringe, Karten auf „Heute“, Erinnerungen, KI-Modus/Limit/Freigaben.
 * NIE dabei: der KI-Schlüssel (bleibt im Schlüsselbund dieses iPhones) und sein Kürzel.
 * Apple Health auch nicht – die Erlaubnis gilt nur auf dem iPhone, auf dem du sie gegeben hast.
 */
export type AppSettingsBackup = {
  rings?: unknown;
  homeCards?: unknown;
  recoveryTile?: unknown;
  reminders?: unknown;
  coachAi?: unknown;
};

export function exportAppSettings(): AppSettingsBackup {
  const ai = getCoachAi();
  return {
    rings: getRings(),
    homeCards: getHomeCards(),
    recoveryTile: getRecoveryMetrics(),
    reminders: getReminderSettings(),
    coachAi: { enabled: ai.enabled, mode: ai.mode, limitUsd: ai.limitUsd, share: ai.share },
  };
}

/** Übernimmt Einstellungen aus einer Sicherung. Unbekanntes oder Kaputtes wird still übergangen. */
export async function importAppSettings(db: Db, raw: unknown): Promise<void> {
  if (!isObject(raw)) return;
  if (Array.isArray(raw.rings)) setRings(normalizeRings(raw.rings));
  if (Array.isArray(raw.homeCards)) setHomeCards(normalizeHome(raw.homeCards));
  if (Array.isArray(raw.recoveryTile)) setRecoveryMetrics(normalizeRecovery(raw.recoveryTile));

  const reminders = readReminders(raw.reminders);
  if (reminders) {
    saveReminderSettings(reminders);
    await syncReminders(db);
  }

  if (isObject(raw.coachAi)) {
    const a = raw.coachAi;
    const patch: Parameters<typeof updateCoachAi>[0] = {};
    if (typeof a.enabled === 'boolean') patch.enabled = a.enabled;
    if (typeof a.mode === 'string' && AI_MODES.some((m) => m.value === a.mode)) patch.mode = a.mode as AiMode;
    if (typeof a.limitUsd === 'number' && Number.isFinite(a.limitUsd) && a.limitUsd > 0 && a.limitUsd <= 100) {
      patch.limitUsd = a.limitUsd;
    }
    if (isObject(a.share)) {
      const share = { ...getCoachAi().share };
      for (const k of Object.keys(share) as (keyof CoachShare)[]) {
        if (typeof a.share[k] === 'boolean') share[k] = a.share[k] as boolean;
      }
      patch.share = share;
    }
    updateCoachAi(patch); // keyHint bleibt, wie es auf diesem iPhone ist
  }
}

function readReminders(v: unknown): ReminderSettings | null {
  if (!isObject(v)) return null;
  const out = { ...DEFAULT_REMINDERS };
  for (const k of Object.keys(out) as (keyof ReminderSettings)[]) {
    const r = v[k];
    if (!isObject(r)) continue;
    out[k] = {
      on: typeof r.on === 'boolean' ? r.on : out[k].on,
      time: typeof r.time === 'string' && /^\d{2}:\d{2}$/.test(r.time) ? r.time : out[k].time,
    };
  }
  return out;
}

function isObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}
