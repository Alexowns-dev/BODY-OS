import type { ChatMessage } from '../domain/coach-ai.ts';
import type { AgreementMetric, AkteFact, AkteSection, Checkin } from '../domain/coach-memory.ts';
import { newId, nowIso } from '../lib/id.ts';
import { LOCAL_USER_ID } from './constants.ts';
import type { Db } from './types.ts';

/**
 * Langzeit-Speicher des Coaches in SQLite (landet damit auch in der Datensicherung):
 * Gespräche, Coach-Akte, Vereinbarungen und Wochen-Check-ins.
 */

// ---------- Gespräche ----------

export type Conversation = {
  id: string;
  kind: 'chat' | 'checkin';
  title: string;
  startedAt: string;
  lastAt: string;
  count: number;
  /** Ein Satz fürs spätere Anknüpfen; null = noch offen, '' = nichts Bleibendes. */
  summary: string | null;
};

type ConvRow = {
  id: string;
  kind: 'chat' | 'checkin';
  title: string;
  started_at: string;
  last_at: string;
  count: number;
  summary: string | null;
};

const toConv = (r: ConvRow): Conversation => ({
  id: r.id,
  kind: r.kind,
  title: r.title,
  startedAt: r.started_at,
  lastAt: r.last_at,
  count: r.count,
  summary: r.summary,
});

const CONV_SELECT = `SELECT c.id, c.kind, c.title, c.started_at, c.last_at, c.summary,
  (SELECT COUNT(*) FROM coach_messages m WHERE m.conversation_id = c.id AND m.deleted_at IS NULL) AS count
  FROM coach_conversations c WHERE c.user_id = ? AND c.deleted_at IS NULL`;

export async function listConversations(db: Db, limit = 100): Promise<Conversation[]> {
  const rows = await db.getAllAsync<ConvRow>(`${CONV_SELECT} ORDER BY c.last_at DESC LIMIT ?`, [LOCAL_USER_ID, limit]);
  return rows.map(toConv);
}

export async function getConversation(db: Db, id: string): Promise<Conversation | null> {
  const row = await db.getFirstAsync<ConvRow>(`${CONV_SELECT} AND c.id = ?`, [LOCAL_USER_ID, id]);
  return row ? toConv(row) : null;
}

export async function latestConversation(db: Db): Promise<Conversation | null> {
  const row = await db.getFirstAsync<ConvRow>(`${CONV_SELECT} ORDER BY c.last_at DESC LIMIT 1`, [LOCAL_USER_ID]);
  return row ? toConv(row) : null;
}

export async function createConversation(db: Db, opts: { kind?: 'chat' | 'checkin'; title?: string; at?: string } = {}): Promise<string> {
  const id = newId();
  const at = opts.at ?? nowIso();
  await db.runAsync(
    'INSERT INTO coach_conversations (id, user_id, kind, title, started_at, last_at) VALUES (?, ?, ?, ?, ?, ?)',
    [id, LOCAL_USER_ID, opts.kind ?? 'chat', opts.title ?? '', at, at],
  );
  return id;
}

type MsgRow = { id: string; role: 'user' | 'coach'; content: string; meta: string; created_at: string };

function toMessage(r: MsgRow): ChatMessage {
  let meta: Partial<ChatMessage> = {};
  try {
    meta = JSON.parse(r.meta) as Partial<ChatMessage>;
  } catch {
    meta = {};
  }
  return { ...meta, id: r.id, role: r.role, text: r.content, at: r.created_at };
}

function metaOf(m: ChatMessage): string {
  const { id: _id, role: _role, text: _text, at: _at, ...meta } = m;
  return JSON.stringify(meta);
}

export async function listMessages(db: Db, conversationId: string): Promise<ChatMessage[]> {
  const rows = await db.getAllAsync<MsgRow>(
    `SELECT id, role, content, meta, created_at FROM coach_messages
     WHERE conversation_id = ? AND deleted_at IS NULL ORDER BY created_at, rowid`,
    [conversationId],
  );
  return rows.map(toMessage);
}

/** Legt eine Nachricht ab; die erste Nutzer-Nachricht gibt dem Gespräch seinen Titel. */
export async function addMessage(db: Db, conversationId: string, m: ChatMessage): Promise<void> {
  await db.runAsync(
    `INSERT INTO coach_messages (id, user_id, created_at, updated_at, conversation_id, role, kind, content, meta, source)
     VALUES (?, ?, ?, ?, ?, ?, 'chat', ?, ?, ?)`,
    [m.id, LOCAL_USER_ID, m.at, m.at, conversationId, m.role, m.text, metaOf(m), m.role === 'coach' ? 'ai' : 'manual'],
  );
  await db.runAsync(
    `UPDATE coach_conversations SET last_at = ?, updated_at = ?, dirty = 1, summary = NULL,
       title = CASE WHEN title = '' AND ? = 'user' THEN ? ELSE title END
     WHERE id = ?`,
    [m.at, nowIso(), m.role, conversationTitle(m.text), conversationId],
  );
}

export async function updateMessage(db: Db, m: ChatMessage): Promise<void> {
  await db.runAsync('UPDATE coach_messages SET content = ?, meta = ?, updated_at = ?, dirty = 1 WHERE id = ?', [
    m.text,
    metaOf(m),
    nowIso(),
    m.id,
  ]);
}

/** Gespräche, die noch keine Kurzfassung haben (ohne das laufende), mit mindestens einem Austausch. */
export async function conversationsToSummarize(db: Db, exceptId: string | null, limit = 3): Promise<Conversation[]> {
  const rows = await db.getAllAsync<ConvRow>(
    `${CONV_SELECT} AND c.summary IS NULL AND c.id != ? ORDER BY c.last_at DESC LIMIT ?`,
    [LOCAL_USER_ID, exceptId ?? '', limit * 3],
  );
  return rows
    .map(toConv)
    .filter((c) => c.count >= 2)
    .slice(0, limit);
}

export async function setConversationSummary(db: Db, id: string, summary: string): Promise<void> {
  await db.runAsync('UPDATE coach_conversations SET summary = ?, updated_at = ?, dirty = 1 WHERE id = ?', [summary, nowIso(), id]);
}

/** Die jüngsten Kurzfassungen (ohne leere) – gehen als „Frühere Gespräche“ an den Coach. */
export async function recentSummaries(db: Db, exceptId: string | null, limit = 6): Promise<{ at: string; summary: string }[]> {
  const rows = await db.getAllAsync<{ last_at: string; summary: string }>(
    `SELECT last_at, summary FROM coach_conversations
     WHERE user_id = ? AND deleted_at IS NULL AND summary IS NOT NULL AND summary != '' AND id != ?
     ORDER BY last_at DESC LIMIT ?`,
    [LOCAL_USER_ID, exceptId ?? '', limit],
  );
  return rows.map((r) => ({ at: r.last_at, summary: r.summary }));
}

export async function deleteConversation(db: Db, id: string): Promise<void> {
  const now = nowIso();
  await db.runAsync('UPDATE coach_messages SET deleted_at = ?, updated_at = ?, dirty = 1 WHERE conversation_id = ?', [now, now, id]);
  await db.runAsync('UPDATE coach_conversations SET deleted_at = ?, updated_at = ?, dirty = 1 WHERE id = ?', [now, now, id]);
}

export async function deleteAllConversations(db: Db): Promise<void> {
  const now = nowIso();
  await db.runAsync('UPDATE coach_messages SET deleted_at = ?, updated_at = ?, dirty = 1 WHERE user_id = ? AND deleted_at IS NULL', [
    now,
    now,
    LOCAL_USER_ID,
  ]);
  await db.runAsync(
    'UPDATE coach_conversations SET deleted_at = ?, updated_at = ?, dirty = 1 WHERE user_id = ? AND deleted_at IS NULL',
    [now, now, LOCAL_USER_ID],
  );
}

/** „Was habe ich vor 3 Wochen trainiert?“ → Titel aus der ersten Frage, höchstens 60 Zeichen. */
export function conversationTitle(text: string): string {
  const t = text.replace(/\s+/g, ' ').trim();
  return t.length > 60 ? `${t.slice(0, 57).trimEnd()} …` : t;
}

// ---------- Coach-Akte ----------

type FactRow = { id: string; section: AkteSection; content: string; source: string; updated_at: string };

export async function listAkte(db: Db): Promise<AkteFact[]> {
  const rows = await db.getAllAsync<FactRow>(
    `SELECT id, section, content, source, updated_at FROM coach_memory
     WHERE user_id = ? AND deleted_at IS NULL ORDER BY created_at, rowid`,
    [LOCAL_USER_ID],
  );
  return rows.map((r) => ({ id: r.id, section: r.section, text: r.content, byCoach: r.source === 'ai', at: r.updated_at }));
}

export async function addAkteFact(db: Db, section: AkteSection, text: string, byCoach: boolean): Promise<string> {
  const id = newId();
  await db.runAsync("INSERT INTO coach_memory (id, user_id, kind, content, section, source) VALUES (?, ?, 'fact', ?, ?, ?)", [
    id,
    LOCAL_USER_ID,
    text,
    section,
    byCoach ? 'ai' : 'manual',
  ]);
  return id;
}

export async function updateAkteFact(db: Db, id: string, text: string, byCoach: boolean): Promise<void> {
  await db.runAsync('UPDATE coach_memory SET content = ?, source = ?, updated_at = ?, dirty = 1 WHERE id = ?', [
    text,
    byCoach ? 'ai' : 'manual',
    nowIso(),
    id,
  ]);
}

export async function deleteAkteFact(db: Db, id: string): Promise<void> {
  const now = nowIso();
  await db.runAsync('UPDATE coach_memory SET deleted_at = ?, updated_at = ?, dirty = 1 WHERE id = ?', [now, now, id]);
}

export async function clearAkte(db: Db): Promise<void> {
  const now = nowIso();
  await db.runAsync('UPDATE coach_memory SET deleted_at = ?, updated_at = ?, dirty = 1 WHERE user_id = ? AND deleted_at IS NULL', [
    now,
    now,
    LOCAL_USER_ID,
  ]);
}

// ---------- Vereinbarungen ----------

export type Agreement = {
  id: string;
  text: string;
  metric: AgreementMetric;
  target: number | null;
  startDay: string;
  dueDay: string;
  status: 'active' | 'done' | 'missed' | 'cancelled';
  closedAt: string | null;
};

type AgreementRow = {
  id: string;
  text: string;
  metric: AgreementMetric;
  target: number | null;
  start_day: string;
  due_day: string;
  status: Agreement['status'];
  closed_at: string | null;
};

const toAgreement = (r: AgreementRow): Agreement => ({
  id: r.id,
  text: r.text,
  metric: r.metric,
  target: r.target,
  startDay: r.start_day,
  dueDay: r.due_day,
  status: r.status,
  closedAt: r.closed_at,
});

/** Aktive zuerst, dann die zuletzt abgeschlossenen. */
export async function listAgreements(db: Db, closedLimit = 6): Promise<Agreement[]> {
  const cols = 'id, text, metric, target, start_day, due_day, status, closed_at';
  const active = await db.getAllAsync<AgreementRow>(
    `SELECT ${cols} FROM coach_agreements WHERE user_id = ? AND deleted_at IS NULL AND status = 'active' ORDER BY due_day`,
    [LOCAL_USER_ID],
  );
  const closed = await db.getAllAsync<AgreementRow>(
    `SELECT ${cols} FROM coach_agreements WHERE user_id = ? AND deleted_at IS NULL AND status != 'active'
     ORDER BY closed_at DESC LIMIT ?`,
    [LOCAL_USER_ID, closedLimit],
  );
  return [...active, ...closed].map(toAgreement);
}

export async function addAgreement(
  db: Db,
  a: { text: string; metric: AgreementMetric; target: number | null; startDay: string; dueDay: string },
): Promise<string> {
  const id = newId();
  await db.runAsync(
    `INSERT INTO coach_agreements (id, user_id, text, metric, target, start_day, due_day, source)
     VALUES (?, ?, ?, ?, ?, ?, ?, 'ai')`,
    [id, LOCAL_USER_ID, a.text, a.metric, a.target, a.startDay, a.dueDay],
  );
  return id;
}

export async function closeAgreement(db: Db, id: string, status: 'done' | 'missed' | 'cancelled'): Promise<void> {
  const now = nowIso();
  await db.runAsync('UPDATE coach_agreements SET status = ?, closed_at = ?, updated_at = ?, dirty = 1 WHERE id = ?', [
    status,
    now,
    now,
    id,
  ]);
}

// ---------- Check-ins ----------

type CheckinRow = {
  week: string;
  day: string;
  sleep: number | null;
  stress: number | null;
  hunger: number | null;
  motivation: number | null;
  note: string | null;
};

const toCheckin = (r: CheckinRow): Checkin => ({
  week: r.week,
  day: r.day,
  sleep: r.sleep,
  stress: r.stress,
  hunger: r.hunger,
  motivation: r.motivation,
  note: r.note,
});

export async function listCheckins(db: Db, limit = 60): Promise<Checkin[]> {
  const rows = await db.getAllAsync<CheckinRow>(
    `SELECT week, day, sleep, stress, hunger, motivation, note FROM coach_checkins
     WHERE user_id = ? AND deleted_at IS NULL ORDER BY week DESC LIMIT ?`,
    [LOCAL_USER_ID, limit],
  );
  return rows.map(toCheckin);
}

/** Ein Check-in pro Woche – erneutes Speichern überschreibt. */
export async function saveCheckin(db: Db, c: Checkin): Promise<void> {
  const existing = await db.getFirstAsync<{ id: string }>('SELECT id FROM coach_checkins WHERE user_id = ? AND week = ?', [
    LOCAL_USER_ID,
    c.week,
  ]);
  if (existing) {
    await db.runAsync(
      `UPDATE coach_checkins SET day = ?, sleep = ?, stress = ?, hunger = ?, motivation = ?, note = ?,
         deleted_at = NULL, updated_at = ?, dirty = 1 WHERE id = ?`,
      [c.day, c.sleep, c.stress, c.hunger, c.motivation, c.note, nowIso(), existing.id],
    );
    return;
  }
  await db.runAsync(
    `INSERT INTO coach_checkins (id, user_id, week, day, sleep, stress, hunger, motivation, note)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [newId(), LOCAL_USER_ID, c.week, c.day, c.sleep, c.stress, c.hunger, c.motivation, c.note],
  );
}

// ---------- Tageswerte (Schlaf, Schritte) ----------

export type HealthDay = { day: string; sleepMinutes: number | null; steps: number | null; restingHr: number | null };

export async function healthBetween(db: Db, fromDay: string, toDay: string): Promise<HealthDay[]> {
  const rows = await db.getAllAsync<{ day: string; sleep_minutes: number | null; steps: number | null; resting_hr: number | null }>(
    `SELECT day, sleep_minutes, steps, resting_hr FROM health_daily
     WHERE user_id = ? AND deleted_at IS NULL AND day >= ? AND day <= ? ORDER BY day`,
    [LOCAL_USER_ID, fromDay, toDay],
  );
  return rows.map((r) => ({ day: r.day, sleepMinutes: r.sleep_minutes, steps: r.steps, restingHr: r.resting_hr }));
}
