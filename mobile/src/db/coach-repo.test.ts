/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import type { ChatMessage } from '../domain/coach-ai.ts';
import {
  addAgreement,
  addAkteFact,
  addMessage,
  clearAkte,
  closeAgreement,
  conversationsToSummarize,
  createConversation,
  deleteAkteFact,
  deleteAllConversations,
  deleteConversation,
  getConversation,
  healthBetween,
  latestConversation,
  listAgreements,
  listAkte,
  listCheckins,
  listConversations,
  listMessages,
  recentSummaries,
  saveCheckin,
  setConversationSummary,
  updateAkteFact,
  updateMessage,
} from './coach.ts';
import { LOCAL_USER_ID } from './constants.ts';
import { getProfile, updateProfile } from './profile.ts';
import { createTestDb } from './test-db.ts';

// Alle Werte sind erfundene Testwerte.
const msg = (id: string, role: ChatMessage['role'], text: string, at: string, extra: Partial<ChatMessage> = {}): ChatMessage => ({
  id,
  role,
  text,
  at,
  ...extra,
});

describe('Coach-Gespräche', () => {
  it('speichert Nachrichten samt Zusatzdaten und benennt das Gespräch nach der ersten Frage', async () => {
    const db = await createTestDb();
    const c = await createConversation(db, { at: '2026-12-01T08:00:00.000Z' });
    await addMessage(db, c, msg('m1', 'user', 'Was habe ich letzte Woche trainiert?', '2026-12-01T08:00:01.000Z'));
    await addMessage(db, c, msg('m2', 'coach', 'Zwei Einheiten.', '2026-12-01T08:00:05.000Z', { model: 'haiku', costUsd: 0.001, lookups: ['Training'] }));
    const list = await listMessages(db, c);
    assert.deepEqual(
      list.map((m) => [m.id, m.role, m.text]),
      [
        ['m1', 'user', 'Was habe ich letzte Woche trainiert?'],
        ['m2', 'coach', 'Zwei Einheiten.'],
      ],
    );
    assert.deepEqual(list[1].lookups, ['Training']);
    assert.equal(list[1].model, 'haiku');

    await updateMessage(db, { ...list[1], text: 'Drei Einheiten.', draft: undefined });
    assert.equal((await listMessages(db, c))[1].text, 'Drei Einheiten.');

    const convs = await listConversations(db);
    assert.equal(convs[0].title, 'Was habe ich letzte Woche trainiert?');
    assert.equal(convs[0].count, 2);
    assert.equal(convs[0].lastAt, '2026-12-01T08:00:05.000Z');
  });

  it('löscht einzelne und alle Gespräche', async () => {
    const db = await createTestDb();
    const a = await createConversation(db, { at: '2026-12-01T08:00:00.000Z' });
    const b = await createConversation(db, { kind: 'checkin', title: 'Check-in KW 49', at: '2026-12-02T08:00:00.000Z' });
    await addMessage(db, a, msg('x', 'user', 'Hallo', '2026-12-01T08:00:01.000Z'));
    assert.equal((await latestConversation(db))?.id, b);
    await deleteConversation(db, b);
    assert.equal((await latestConversation(db))?.id, a);
    await deleteAllConversations(db);
    assert.equal((await listConversations(db)).length, 0);
    assert.equal((await listMessages(db, a)).length, 0);
  });
});

describe('Coach-Akte', () => {
  it('legt an, ändert und löscht – mit Herkunft', async () => {
    const db = await createTestDb();
    const id = await addAkteFact(db, 'essen', 'Isst keinen Fisch.', true);
    await addAkteFact(db, 'ziel', 'Will fitter werden.', false);
    let akte = await listAkte(db);
    assert.deepEqual(
      akte.map((f) => [f.section, f.text, f.byCoach]),
      [
        ['essen', 'Isst keinen Fisch.', true],
        ['ziel', 'Will fitter werden.', false],
      ],
    );
    await updateAkteFact(db, id, 'Isst wieder Fisch.', false);
    akte = await listAkte(db);
    assert.equal(akte[0].text, 'Isst wieder Fisch.');
    assert.equal(akte[0].byCoach, false);
    await deleteAkteFact(db, id);
    assert.equal((await listAkte(db)).length, 1);
    await clearAkte(db);
    assert.equal((await listAkte(db)).length, 0);
  });
});

describe('Vereinbarungen und Check-ins', () => {
  it('führt Vereinbarungen von aktiv bis abgeschlossen', async () => {
    const db = await createTestDb();
    const a = await addAgreement(db, { text: 'An 5 Tagen Protein', metric: 'protein_tage', target: 5, startDay: '2026-11-30', dueDay: '2026-12-06' });
    await addAgreement(db, { text: 'Abends spazieren', metric: 'keine', target: null, startDay: '2026-11-30', dueDay: '2026-12-13' });
    let list = await listAgreements(db);
    assert.deepEqual(
      list.map((x) => [x.text, x.status]),
      [
        ['An 5 Tagen Protein', 'active'],
        ['Abends spazieren', 'active'],
      ],
    );
    await closeAgreement(db, a, 'done');
    list = await listAgreements(db);
    assert.equal(list[0].text, 'Abends spazieren');
    assert.equal(list[1].status, 'done');
    assert.ok(list[1].closedAt);
  });

  it('speichert einen Check-in pro Woche', async () => {
    const db = await createTestDb();
    const base = { week: '2026-W49', day: '2026-12-06', sleep: 3, stress: 4, hunger: 2, motivation: 4, note: null };
    await saveCheckin(db, base);
    await saveCheckin(db, { ...base, sleep: 5, note: 'Besser' });
    const list = await listCheckins(db);
    assert.equal(list.length, 1);
    assert.equal(list[0].sleep, 5);
    assert.equal(list[0].note, 'Besser');
  });

  it('liest Tageswerte für Schlaf und Schritte', async () => {
    const db = await createTestDb();
    await db.runAsync('INSERT INTO health_daily (id, user_id, day, steps, sleep_minutes) VALUES (?, ?, ?, ?, ?)', [
      'h1',
      LOCAL_USER_ID,
      '2026-12-01',
      8000,
      420,
    ]);
    const h = await healthBetween(db, '2026-11-30', '2026-12-06');
    assert.deepEqual(h, [{ day: '2026-12-01', sleepMinutes: 420, steps: 8000, restingHr: null }]);
  });
});

describe('Gesprächs-Kurzfassungen', () => {
  it('findet offene, speichert und setzt sie bei neuen Nachrichten zurück', async () => {
    const db = await createTestDb();
    const a = await createConversation(db, { at: '2026-12-01T08:00:00.000Z' });
    await addMessage(db, a, msg('a1', 'user', 'Knie zwickt', '2026-12-01T08:00:01.000Z'));
    await addMessage(db, a, msg('a2', 'coach', 'Dann leichter.', '2026-12-01T08:00:05.000Z'));
    const short = await createConversation(db, { at: '2026-12-02T08:00:00.000Z' });
    await addMessage(db, short, msg('s1', 'user', 'Hallo', '2026-12-02T08:00:01.000Z'));
    const current = await createConversation(db, { at: '2026-12-03T08:00:00.000Z' });
    await addMessage(db, current, msg('c1', 'user', 'Frage', '2026-12-03T08:00:01.000Z'));
    await addMessage(db, current, msg('c2', 'coach', 'Antwort', '2026-12-03T08:00:02.000Z'));

    assert.deepEqual(
      (await conversationsToSummarize(db, current)).map((c) => c.id),
      [a],
    );
    await setConversationSummary(db, a, 'Knie zwickt, Kniebeuge leichter.');
    assert.deepEqual(await recentSummaries(db, current), [{ at: '2026-12-01T08:00:05.000Z', summary: 'Knie zwickt, Kniebeuge leichter.' }]);
    assert.equal((await conversationsToSummarize(db, current)).length, 0);

    await addMessage(db, a, msg('a3', 'user', 'Wieder da', '2026-12-04T08:00:00.000Z'));
    assert.equal((await getConversation(db, a))?.summary, null);
  });

  it('merkt sich den gemessenen Verbrauch im Profil', async () => {
    const db = await createTestDb();
    await updateProfile(db, { measuredTdee: 2650, measuredTdeeAt: '2026-12-05' });
    const p = await getProfile(db);
    assert.equal(p.measuredTdee, 2650);
    assert.equal(p.measuredTdeeAt, '2026-12-05');
  });
});
