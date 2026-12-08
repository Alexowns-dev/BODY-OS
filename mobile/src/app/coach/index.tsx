import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { AppState, Pressable, ScrollView, StyleSheet, TextInput, View, type ScrollViewInstance, type TextInputInstance } from 'react-native';
import Animated, { FadeIn, FadeInDown, useAnimatedStyle, ZoomIn, ZoomOut } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { CoachOrb, ThinkingDots } from '@/components/coach/CoachOrb';
import { Button, Card, CardSurface, Group, Icon, IconButton, PressableScale, Segmented, Sheet, Text, type IconName } from '@/components/ui';
import { useDb } from '@/db';
import { latestConversation } from '@/db/coach';
import { budget, formatCents, formatUsd, modelLabel, type ChatMessage, type FoodLogDraft } from '@/domain/coach-ai';
import type { ChangeDraft } from '@/domain/coach-change';
import { calorieSuggestionText, shiftDay, type CalorieSuggestion } from '@/domain/coach-insights';
import { METRIC_LABEL, type AgreementDraft } from '@/domain/coach-memory';
import { formatGram, formatKcal, MEALS, sumNutrients, type Meal } from '@/domain/nutrition';
import {
  acceptAgreement,
  acceptCalorieSuggestion,
  acceptChange,
  appendCoachError,
  coachReady,
  confirmFoodDraft,
  declineAgreement,
  declineChange,
  dismissFoodDraft,
  finishAgreement,
  loadCoachOverview,
  openCoach,
  resumeConversation,
  sendToCoach,
  skipCheckin,
  snoozeCalorieSuggestion,
  startNewConversation,
  summarizePending,
  syncKeyHint,
  useCoachAi,
  useCoachChat,
  useCoachDataTick,
  useCoachUsage,
  type AgreementItem,
  type CoachOverview,
} from '@/features/coach-ai';
import { useDictation } from '@/features/dictation';
import { loadToday } from '@/features/today';
import { formatTime, toDayKey } from '@/lib/date';
import { haptic } from '@/lib/haptics';
import { useKeyboardInset } from '@/lib/keyboard';
import { closeModal } from '@/lib/navigation';
import { useLoad } from '@/lib/use-load';
import { bodyFont, fontFamily } from '@/theme/fonts';
import { areas, colors, radius, space } from '@/theme/tokens';

const COACH = areas.coach;
const FOOD = areas.food;

/** Einstiege: Fragen gehen direkt raus, „Essen eintragen“ füllt nur das Feld vor (zum Weiterschreiben oder Diktieren). */
const STARTERS: { label: string; icon: IconName; color: string; send?: string; prefill?: string }[] = [
  { label: 'Essen eintragen', icon: 'food', color: areas.food.color, prefill: 'Ich habe gegessen: ' },
  { label: 'Was esse ich heute noch?', icon: 'flame', color: areas.food.color, send: 'Was soll ich heute noch essen?' },
  { label: 'Wie lief meine Woche?', icon: 'progress', color: areas.progress.color, send: 'Wie lief meine Woche?' },
  { label: 'Was trainiere ich als Nächstes?', icon: 'training', color: areas.training.color, send: 'Was trainiere ich als Nächstes, und worauf achte ich?' },
];

// Gleiche Kurznamen wie im Bearbeiten-Fenster des Essen-Tabs.
const MEAL_SHORT: { value: Meal; label: string }[] = [
  { value: 'breakfast', label: 'Früh' },
  { value: 'lunch', label: 'Mittag' },
  { value: 'dinner', label: 'Abend' },
  { value: 'snack', label: 'Snack' },
];

/** Nach so langer Abwesenheit (App im Hintergrund) beginnt der Coach wieder mit einer leeren Seite. */
const AWAY_RESET_MS = 10 * 60_000;
/** So lange wird das letzte Gespräch zum Fortsetzen angeboten – ältere stehen im Verlauf. */
const RESUME_WITHIN_MS = 24 * 3_600_000;

/**
 * Coach-Zentrale. Leer: die Kugel und deine Woche in einem Satz (lokal berechnet, kostet nichts), darunter nur,
 * was gerade auf dich wartet, und Einstiege. Im Gespräch: nur noch der Chat, die Kugel sitzt klein im Kopf.
 * Jedes Öffnen beginnt leer – das letzte Gespräch lässt sich mit einem Tipp fortsetzen.
 */
export default function CoachScreen() {
  const db = useDb();
  const insets = useSafeAreaInsets();
  const s = useCoachAi();
  const chat = useCoachChat();
  const usage = useCoachUsage();
  const tick = useCoachDataTick();
  const shareKey = Object.values(s.share).map(Number).join('');
  const { data } = useLoad(() => loadToday(db));
  const { data: overview } = useLoad(() => loadCoachOverview(db, s.share), `${tick}-${shareKey}`);
  const [draft, setDraft] = useState('');
  const busy = chat.pending;
  const scroll = useRef<ScrollViewInstance>(null);
  const input = useRef<TextInputInstance>(null);
  const dictation = useDictation(draft, setDraft);
  const action: 'mic' | 'stop' | 'send' = dictation.listening ? 'stop' : draft.trim() ? 'send' : 'mic';
  const ready = coachReady(s);
  const b = budget(usage, s.limitUsd);
  // Aus der Coach-Kachel auf „Heute“: „Essen eintragen“ füllt das Feld vor, „Training planen“ fragt direkt.
  const { start } = useLocalSearchParams<{ start?: string }>();
  const started = useRef(false);

  const restBottom = Math.max(insets.bottom, space.md);
  const keyboard = useKeyboardInset(() => scroll.current?.scrollToEnd({ animated: true }));
  const composerStyle = useAnimatedStyle(() => ({
    paddingBottom: Math.max(restBottom, keyboard.value + space.sm),
  }));

  useEffect(() => {
    void syncKeyHint();
  }, []);

  // Beim Öffnen leer beginnen; ebenso, wenn die App länger im Hintergrund war.
  useEffect(() => {
    void openCoach(db);
    let awaySince = 0;
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'background') awaySince = Date.now();
      else if (state === 'active' && awaySince) {
        if (Date.now() - awaySince > AWAY_RESET_MS) void openCoach(db);
        awaySince = 0;
      }
    });
    return () => sub.remove();
  }, [db]);

  const inChat = chat.messages.length > 0 || busy;
  const { data: recent } = useLoad(async () => {
    const c = await latestConversation(db);
    return c && Date.now() - Date.parse(c.lastAt) < RESUME_WITHIN_MS ? c : null;
  }, `${chat.id ?? 'neu'}-${chat.messages.length}`);
  const resume = inChat ? null : (recent ?? null);

  function newChat() {
    startNewConversation();
    void summarizePending(db);
  }

  async function send(text: string) {
    const q = text.trim();
    if (!q || busy) return;
    haptic.tick();
    dictation.cancel();
    setDraft('');
    const ok = await sendToCoach(db, q);
    if (ok) haptic.success();
    else haptic.error();
  }

  function starter(st: (typeof STARTERS)[number]) {
    if (st.send) return void send(st.send);
    haptic.select();
    setDraft(st.prefill ?? '');
    input.current?.focus();
  }

  useEffect(() => {
    if (started.current || !ready || (start !== 'food' && start !== 'training')) return;
    started.current = true;
    // Kurz warten, bis das Öffnen (leere Seite) durch ist – sonst würde es die Frage gleich wieder wegräumen.
    const timer = setTimeout(() => {
      const st = STARTERS[start === 'food' ? 0 : 3];
      if (st.send) void sendToCoach(db, st.send);
      else {
        setDraft(st.prefill ?? '');
        input.current?.focus();
      }
    }, 450);
    return () => clearTimeout(timer);
  }, [start, ready, db]);

  const openSettings = () => router.push('/coach/einstellungen');
  const checkinDue = !!(
    ready &&
    overview?.checkin.due &&
    !overview.checkin.done &&
    !overview.checkin.skipped &&
    !(busy && chat.kind === 'checkin')
  );
  const agreements = overview ? visibleAgreements(overview) : [];

  return (
    <View style={styles.root}>
      <View style={styles.header}>
        {inChat ? (
          <Animated.View entering={FadeIn.duration(300)}>
            <CoachOrb size={30} halo={false} active={busy} />
          </Animated.View>
        ) : null}
        <Text variant="title" accessibilityRole="header" style={{ flex: 1 }}>
          Coach
        </Text>
        {inChat ? <IconButton icon="edit" label="Neues Gespräch" onPress={newChat} /> : null}
        <IconButton icon="history" label="Frühere Gespräche" onPress={() => router.push('/coach/verlauf')} />
        <IconButton icon="more" label="KI-Einstellungen" onPress={openSettings} />
        <IconButton icon="close" label="Schließen" onPress={closeModal} />
      </View>

      <ScrollView
        ref={scroll}
        style={{ flex: 1 }}
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        // Beim Scrollen schließt die Tastatur sauber (mitziehen per Finger würde das Eingabefeld zurücklassen).
        keyboardDismissMode="on-drag"
        onContentSizeChange={() => scroll.current?.scrollToEnd({ animated: true })}>
        {inChat ? null : (
          <>
            {/* Die Kugel und deine Woche in einem Satz – lokal berechnet, kostet nichts und ist sofort da. */}
            <Animated.View entering={FadeIn.duration(500)} style={styles.hero}>
              <CoachOrb size={92} active={busy} />
              <Text style={styles.heroText} align="center">
                {data?.insight.text ?? ' '}
              </Text>
            </Animated.View>

            {/* Nur, wenn etwas auf dich wartet. */}
            {checkinDue || overview?.calorie || agreements.length ? (
              <>
                <SectionHead title="Zu tun" hint={todoHint(checkinDue, !!overview?.calorie, agreements)} />
                {checkinDue && overview ? <CheckinCard week={overview.checkin.week} /> : null}
                {overview?.calorie ? <CalorieCard s={overview.calorie} /> : null}
                <AgreementsGroup list={agreements} />
              </>
            ) : null}

            {!ready ? (
              <SetupCard enabled={s.enabled} onSetup={openSettings} />
            ) : (
              <Animated.View entering={FadeInDown.delay(120).duration(400)} style={styles.ask}>
                {resume ? (
                  <PressableScale
                    accessibilityRole="button"
                    accessibilityLabel={`Gespräch fortsetzen: ${resumeTitle(resume)}`}
                    onPress={() => {
                      haptic.select();
                      void resumeConversation(db, resume.id, resume.kind, resume.title);
                    }}
                    scaleTo={0.975}
                    style={styles.resume}>
                    <CardSurface />
                    <View style={styles.resumeIcon}>
                      <Icon name="history" size={15} color={COACH.color} />
                    </View>
                    <View style={styles.resumeText}>
                      <Text variant="callout" numberOfLines={1} style={{ fontWeight: '600' }}>
                        {resumeTitle(resume)}
                      </Text>
                      <Text variant="caption" tone="muted" numberOfLines={1}>
                        Weitermachen · {threadStart(resume.lastAt)}
                      </Text>
                    </View>
                    <Icon name="chevron" size={13} color={colors.textFaint} />
                  </PressableScale>
                ) : null}
                <View style={styles.tiles}>
                  {STARTERS.map((st) => (
                    <PressableScale
                      key={st.label}
                      accessibilityRole="button"
                      onPress={() => starter(st)}
                      scaleTo={0.975}
                      style={styles.tile}>
                      <CardSurface />
                      <Icon name={st.icon} size={17} color={st.color} />
                      <Text variant="callout" style={styles.tileText} numberOfLines={2}>
                        {st.label}
                      </Text>
                    </PressableScale>
                  ))}
                </View>
              </Animated.View>
            )}
          </>
        )}

        {chat.messages.map((m) => (m.role === 'user' ? <UserLine key={m.id} m={m} /> : <CoachLine key={m.id} m={m} />))}

        {busy ? (
          <Animated.View entering={FadeIn.duration(200)}>
            <ThinkingDots />
          </Animated.View>
        ) : null}
      </ScrollView>

      {ready ? (
        <Animated.View style={[styles.composerWrap, composerStyle]}>
          {b.warn ? (
            <Pressable onPress={openSettings} accessibilityRole="button">
              <Text variant="caption" tone={b.blocked ? 'danger' : 'warn'} align="center">
                {b.blocked
                  ? 'Monatslimit erreicht – in den KI-Einstellungen erhöhen'
                  : `Noch ${formatUsd(b.left)} bis zum Monatslimit`}
              </Text>
            </Pressable>
          ) : null}
          {dictation.error ? (
            <Text variant="caption" tone="warn" align="center">
              {dictation.error}
            </Text>
          ) : null}
          <View style={styles.composer}>
            <TextInput
              ref={input}
              value={draft}
              onChangeText={setDraft}
              placeholder={dictation.listening ? 'Ich höre zu …' : 'Frag oder sag, was du gegessen hast …'}
              placeholderTextColor={colors.textFaint}
              multiline
              maxLength={1000}
              style={styles.input}
              accessibilityLabel="Nachricht an den Coach"
            />
            {/* Ein Knopf wie bei Messengern: leer = Mikrofon, beim Zuhören = Stopp, sobald Text da ist = Senden. */}
            <PressableScale
              accessibilityRole="button"
              accessibilityLabel={action === 'send' ? 'Senden' : action === 'stop' ? 'Diktieren beenden' : 'Diktieren'}
              disabled={busy}
              scaleTo={0.9}
              onPress={() => {
                if (action === 'send') return void send(draft);
                haptic.select();
                dictation.toggle();
              }}
              style={[styles.send, action === 'mic' && styles.mic, busy && { opacity: 0.35 }]}>
              <Animated.View key={action} entering={ZoomIn.duration(160)} exiting={ZoomOut.duration(120)}>
                <Icon
                  name={action === 'send' ? 'send' : action === 'stop' ? 'stop' : 'mic'}
                  size={action === 'send' ? 17 : 16}
                  color={action === 'mic' ? COACH.color : colors.bg}
                />
              </Animated.View>
            </PressableScale>
          </View>
        </Animated.View>
      ) : null}
    </View>
  );
}

function UserLine({ m }: { m: ChatMessage }) {
  return (
    <Animated.View entering={FadeInDown.duration(220)} style={styles.userRow}>
      <View style={styles.userBubble}>
        <Text variant="body" selectable style={styles.lineText}>
          {m.text}
        </Text>
      </View>
    </Animated.View>
  );
}

/** Coach-Antworten wie Notizen eines Trainers: kein Sprechblasen-Look, kurzer Text, ggf. ein Vorschlag zum Bestätigen. */
function CoachLine({ m }: { m: ChatMessage }) {
  return (
    <Animated.View entering={FadeInDown.duration(260)} style={styles.coachRow}>
      <View style={styles.coachBody}>
        {m.text ? (
          <View style={styles.coachTextRow}>
            {m.error ? <Icon name="alert" size={16} color={colors.warn} /> : null}
            <Text variant="body" selectable style={[styles.coachText, m.error && { color: colors.textMuted }]}>
              {m.text}
            </Text>
          </View>
        ) : null}
        {m.draft ? <FoodDraftCard messageId={m.id} draft={m.draft} /> : null}
        {m.agreement ? <AgreementDraftCard messageId={m.id} a={m.agreement} /> : null}
        {m.change ? <ChangeDraftCard messageId={m.id} c={m.change} /> : null}
        {m.memos?.map((t) => (
          <Pressable key={t} accessibilityRole="button" onPress={() => router.push('/coach/akte')} style={styles.note}>
            <Icon name="bookmark" size={13} color={COACH.color} />
            <Text variant="caption" tone="muted" style={{ flex: 1 }}>
              In der Akte: {t}
            </Text>
          </Pressable>
        ))}
        {m.errorDetail ? (
          <Text variant="caption" tone="faint" selectable>
            {m.errorDetail}
          </Text>
        ) : null}
        {m.model ? (
          <Text variant="caption" tone="faint">
            {[
              modelLabel(m.model),
              m.costUsd !== undefined ? formatCents(m.costUsd) : null,
              m.lookups?.length ? `nachgesehen: ${m.lookups.join(', ')}` : null,
            ]
              .filter(Boolean)
              .join(' · ')}
          </Text>
        ) : null}
      </View>
    </Animated.View>
  );
}

/** Vorschau eines Eintrags: Mahlzeit wählen, dann bestätigen – gespeichert wird erst hier. */
function FoodDraftCard({ messageId, draft }: { messageId: string; draft: FoodLogDraft }) {
  const db = useDb();
  const [meal, setMeal] = useState<Meal>(draft.meal);
  const [saving, setSaving] = useState(false);
  const total = sumNutrients(draft.items);
  const open = draft.status === 'open';
  const yesterday = draft.day !== toDayKey(new Date());
  const mealLabel = MEALS.find((x) => x.value === (open ? meal : draft.meal))?.label ?? '';

  async function confirm() {
    setSaving(true);
    try {
      await confirmFoodDraft(db, messageId, meal);
      haptic.success();
    } catch {
      haptic.error();
      await appendCoachError(db, 'Das Eintragen hat nicht geklappt. Versuch es noch mal oder trag es im Essen-Tab ein.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <View style={[styles.draft, !open && { opacity: draft.status === 'dismissed' ? 0.5 : 1 }]}>
      <View style={styles.draftHead}>
        <Icon name="food" size={15} color={FOOD.color} />
        <Text variant="overline" style={{ color: FOOD.color, flex: 1 }}>
          {open ? 'Eintragen?' : draft.status === 'saved' ? `Eingetragen · ${mealLabel}` : 'Verworfen'}
          {yesterday ? ' · gestern' : ''}
        </Text>
      </View>

      {draft.items.map((it, i) => (
        <View key={`${it.name}-${i}`} style={styles.draftItem}>
          <View style={{ flex: 1, gap: 1 }}>
            <Text variant="callout" numberOfLines={1}>
              {it.name}
            </Text>
            <Text variant="caption" tone="muted">
              {[it.portion, `${formatGram(it.grams)} g`, it.foodId ? null : 'neu in deiner Liste'].filter(Boolean).join(' · ')}
            </Text>
          </View>
          <Text variant="callout" tone="muted" style={styles.num}>
            {formatKcal(it.kcal)} kcal
          </Text>
        </View>
      ))}

      <View style={styles.draftTotal}>
        <Text variant="callout" style={{ flex: 1, fontWeight: '600' }}>
          Zusammen
        </Text>
        <Text variant="callout" style={[styles.num, { fontWeight: '600' }]}>
          {formatKcal(total.kcal)} kcal · {formatGram(total.proteinG)} g Protein
        </Text>
      </View>

      {open ? (
        <View style={{ gap: space.sm, marginTop: space.xs }}>
          <Segmented options={MEAL_SHORT} value={meal} onChange={setMeal} color={FOOD.color} accessibilityLabel="Mahlzeit" />
          <View style={styles.draftActions}>
            <View style={{ flex: 1 }}>
              <Button title="Verwerfen" variant="secondary" size="compact" disabled={saving} onPress={() => void dismissFoodDraft(db, messageId)} />
            </View>
            <View style={{ flex: 1 }}>
              <Button title="Eintragen" icon="check" size="compact" disabled={saving} onPress={() => void confirm()} />
            </View>
          </View>
        </View>
      ) : null}
    </View>
  );
}

const WD = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'];

/** „So 06.12.“ */
function dayLabel(day: string): string {
  const [y, m, d] = day.split('-').map(Number);
  return `${WD[new Date(y, m - 1, d).getDay()]} ${day.slice(8, 10)}.${day.slice(5, 7)}.`;
}

function threadStart(at: string): string {
  const d = new Date(at);
  const day = toDayKey(d);
  return `${day === toDayKey(new Date()) ? 'heute' : dayLabel(day)}, ${formatTime(d)}`;
}

/** Freiwillig und schnell wegzutippen – ausgelassen fragt die App diese Woche nicht mehr. */
function CheckinCard({ week }: { week: string }) {
  return (
    <Card label={`Wochen-Check-in · ${week.slice(5).replace('W', 'KW ')}`} icon="flag" area="coach">
      <Text variant="headline">Wie lief deine Woche?</Text>
      <Text variant="callout" tone="muted" style={{ lineHeight: 21 }}>
        Drei Taps, eine halbe Minute. Dein Coach wertet die Woche aus und schlägt einen Fokus vor.
      </Text>
      <View style={styles.checkinActions}>
        <View style={{ flex: 1 }}>
          <Button title="Diesmal nicht" variant="secondary" size="compact" onPress={() => skipCheckin(week)} />
        </View>
        <View style={{ flex: 1 }}>
          <Button title="Starten" size="compact" onPress={() => router.push('/coach/checkin')} />
        </View>
      </View>
    </Card>
  );
}

function resumeTitle(r: { kind: 'chat' | 'checkin'; title: string }): string {
  return r.kind === 'checkin' ? 'Wochen-Check-in' : r.title || 'Letztes Gespräch';
}

/** Kalorienziel an den gemessenen Verbrauch anpassen – höchstens einmal pro Woche, du entscheidest. */
function CalorieCard({ s }: { s: CalorieSuggestion }) {
  const db = useDb();
  const [saving, setSaving] = useState(false);
  const down = s.toKcal < s.fromKcal;

  async function accept() {
    setSaving(true);
    try {
      await acceptCalorieSuggestion(db, s);
      haptic.success();
    } catch {
      haptic.error();
      setSaving(false);
    }
  }

  return (
    <Card label="Kalorienziel anpassen?" icon="flame" area="food">
      <Text variant="headline">
        {formatKcal(s.fromKcal)} → {formatKcal(s.toKcal)} kcal
      </Text>
      <Text variant="callout" tone="muted" style={{ lineHeight: 21 }}>
        {calorieSuggestionText(s)} {down ? 'Mit dem neuen Ziel triffst du dein Tempo wieder.' : 'Du darfst mehr essen und bleibst trotzdem im Plan.'}
        {s.replacesManual ? ' Ersetzt dein selbst festgelegtes Ziel.' : ''}
      </Text>
      <View style={[styles.draftActions, { marginTop: space.sm }]}>
        <View style={{ flex: 1 }}>
          <Button
            title="Nicht jetzt"
            variant="secondary"
            size="compact"
            disabled={saving}
            onPress={() => {
              haptic.select();
              snoozeCalorieSuggestion();
            }}
          />
        </View>
        <View style={{ flex: 1 }}>
          <Button title="Übernehmen" icon="check" size="compact" disabled={saving} onPress={() => void accept()} />
        </View>
      </View>
    </Card>
  );
}

/** Bereichs-Überschrift: Name und in einem Satz, was hier passiert. */
function SectionHead({ title, hint }: { title: string; hint: string }) {
  return (
    <View style={styles.section}>
      <Text variant="headline" accessibilityRole="header">
        {title}
      </Text>
      <Text variant="caption" tone="muted" style={{ lineHeight: 18 }}>
        {hint}
      </Text>
    </View>
  );
}

/** Laufende plus die der letzten Woche, die geschafft oder verpasst wurden (selbst beendete verschwinden). */
function visibleAgreements(o: CoachOverview): AgreementItem[] {
  const weekAgo = shiftDay(o.today, -7);
  return o.agreements.filter(
    (a) => a.status === 'active' || (a.status !== 'cancelled' && a.closedAt && toDayKey(new Date(a.closedAt)) >= weekAgo),
  );
}

/** Ein Satz, was unter „Zu tun“ konkret von dir gebraucht wird. */
function todoHint(checkin: boolean, calorie: boolean, agreements: AgreementItem[]): string {
  const ask = agreements.some((a) => a.status === 'active' && a.outcome === 'ask');
  const running = agreements.filter((a) => a.status === 'active' && a.outcome === 'active').length;
  const parts = [
    checkin ? 'kurzer Check-in, wenn du magst' : null,
    calorie ? 'Kalorienziel übernehmen oder ablehnen' : null,
    ask ? 'abgelaufene Vereinbarung beantworten' : null,
    running ? `${running === 1 ? 'deine Vereinbarung' : 'deine Vereinbarungen'} diese Woche umsetzen – die App zählt mit` : null,
  ].filter((p): p is string => p !== null);
  if (!parts.length) return 'Rückblick auf die letzten Vereinbarungen.';
  const text = parts.length === 1 ? parts[0] : `${parts.slice(0, -1).join(', ')} und ${parts[parts.length - 1]}`;
  return `${text.charAt(0).toUpperCase()}${text.slice(1)}.`;
}

/** Vereinbarungen – laufende mit Fortschritt, abgelaufene mit Frage. */
function AgreementsGroup({ list }: { list: AgreementItem[] }) {
  const db = useDb();
  const [ending, setEnding] = useState<AgreementItem | null>(null);
  return (
    <>
      <Group title="Vereinbarungen">
        {list.map((a) => (
          <AgreementRow key={a.id} a={a} onEnd={() => setEnding(a)} />
        ))}
      </Group>
      <Sheet
        visible={ending !== null}
        onClose={() => setEnding(null)}
        title="Vereinbarung beenden?"
        message={ending ? `„${ending.text}“ wird ohne Wertung beendet – z. B. weil sich deine Woche geändert hat.` : ''}
        actions={[
          {
            label: 'Beenden',
            tone: 'danger',
            onPress: async () => {
              if (ending) await finishAgreement(db, ending.id, 'cancelled');
              haptic.remove();
              setEnding(null);
            },
          },
        ]}
      />
    </>
  );
}

function AgreementRow({ a, onEnd }: { a: AgreementItem; onEnd: () => void }) {
  const db = useDb();
  const measured = a.target !== null;
  const progress = Math.min(1, measured && a.progress !== null ? a.progress / (a.target || 1) : 0);
  const closed = a.status !== 'active';
  const state =
    a.status === 'done'
      ? 'Geschafft'
      : a.status === 'missed'
        ? 'Nicht geschafft'
        : a.status === 'cancelled'
          ? 'Beendet'
          : a.outcome === 'ask'
            ? 'Abgelaufen – geschafft?'
            : `bis ${dayLabel(a.dueDay)}`;
  const close = (status: 'done' | 'missed') => {
    haptic.select();
    void finishAgreement(db, a.id, status);
  };
  return (
    <View style={[styles.agRow, closed && { opacity: 0.6 }]}>
      <View style={{ flex: 1, gap: 6 }}>
        <View style={styles.agHead}>
          <Text variant="callout" style={{ flex: 1 }}>
            {a.text}
          </Text>
          {a.status === 'done' ? <Icon name="checkCircle" size={16} color={colors.accent} /> : null}
          {a.status === 'active' && a.outcome === 'active' ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`„${a.text}“ beenden`}
              hitSlop={12}
              onPress={onEnd}
              style={({ pressed }) => [styles.agEnd, pressed && { opacity: 0.5 }]}>
              <Icon name="close" size={12} color={colors.textMuted} />
            </Pressable>
          ) : null}
        </View>
        {measured && !closed ? (
          <View style={styles.bar}>
            <View style={[styles.barFill, { width: `${Math.max(progress * 100, 4)}%` }]} />
          </View>
        ) : null}
        <Text variant="caption" tone="muted">
          {measured ? `${a.progress ?? 0}/${a.target} ${METRIC_LABEL[a.metric]} · ` : ''}
          {state}
        </Text>
        {a.outcome === 'ask' && !closed ? (
          <View style={styles.draftActions}>
            <View style={{ flex: 1 }}>
              <Button title="Nein" variant="secondary" size="compact" onPress={() => close('missed')} />
            </View>
            <View style={{ flex: 1 }}>
              <Button title="Ja, geschafft" icon="check" size="compact" onPress={() => close('done')} />
            </View>
          </View>
        ) : null}
      </View>
    </View>
  );
}

/** Vorschlag des Coaches: annehmen → zählt ab heute automatisch mit. */
function AgreementDraftCard({ messageId, a }: { messageId: string; a: AgreementDraft }) {
  const db = useDb();
  const [saving, setSaving] = useState(false);
  const open = a.status === 'open';

  async function act(accept: boolean) {
    setSaving(true);
    try {
      if (accept) await acceptAgreement(db, messageId);
      else await declineAgreement(db, messageId);
      haptic.success();
    } catch {
      haptic.error();
    } finally {
      setSaving(false);
    }
  }

  return (
    <View style={[styles.draft, a.status === 'declined' && { opacity: 0.5 }]}>
      <View style={styles.draftHead}>
        <Icon name="flag" size={15} color={COACH.color} />
        <Text variant="overline" style={{ color: COACH.color, flex: 1 }}>
          {open ? 'Vereinbarung?' : a.status === 'accepted' ? 'Vereinbart' : 'Abgelehnt'}
        </Text>
      </View>
      <Text variant="body" style={{ fontWeight: '600' }}>
        {a.text}
      </Text>
      <Text variant="caption" tone="muted">
        {a.target !== null ? `Ziel: ${a.target} ${METRIC_LABEL[a.metric]} · zählt automatisch · ` : ''}bis {dayLabel(a.dueDay)}
      </Text>
      {open ? (
        <View style={[styles.draftActions, { marginTop: space.xs }]}>
          <View style={{ flex: 1 }}>
            <Button title="Ablehnen" variant="secondary" size="compact" disabled={saving} onPress={() => void act(false)} />
          </View>
          <View style={{ flex: 1 }}>
            <Button title="Annehmen" icon="check" size="compact" disabled={saving} onPress={() => void act(true)} />
          </View>
        </View>
      ) : null}
    </View>
  );
}

/** Änderungs-Vorschlag: zeigt vorher genau, was sich ändert – erst „Übernehmen“ stellt um. */
function ChangeDraftCard({ messageId, c }: { messageId: string; c: ChangeDraft }) {
  const db = useDb();
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);
  const open = c.status === 'open';

  async function act(accept: boolean) {
    setSaving(true);
    setFailed(false);
    try {
      if (accept) await acceptChange(db, messageId);
      else await declineChange(db, messageId);
      haptic.success();
    } catch {
      setFailed(true);
      haptic.error();
    } finally {
      setSaving(false);
    }
  }

  const title = c.kind === 'protein' ? `Protein-Ziel ${c.fromG} → ${c.toG} g` : `${c.fromName} → ${c.toName}`;
  const detail =
    c.kind === 'protein'
      ? 'Gilt sofort für Ring und Tagesziele. Im Profil jederzeit wieder änderbar.'
      : `Im Plan: ${c.sessions.join(', ')} · Sätze und Wiederholungen bleiben. Dein Verlauf bleibt erhalten.`;
  return (
    <View style={[styles.draft, c.status === 'declined' && { opacity: 0.5 }]}>
      <View style={styles.draftHead}>
        <Icon name={c.kind === 'protein' ? 'food' : 'plan'} size={15} color={COACH.color} />
        <Text variant="overline" style={{ color: COACH.color, flex: 1 }}>
          {open ? 'Änderung übernehmen?' : c.status === 'accepted' ? 'Übernommen' : 'Abgelehnt'}
        </Text>
      </View>
      <Text variant="body" style={{ fontWeight: '600' }}>
        {title}
      </Text>
      <Text variant="callout" tone="muted">
        {c.reason}
      </Text>
      {open ? (
        <Text variant="caption" tone="faint">
          {detail}
        </Text>
      ) : null}
      {failed ? (
        <Text variant="caption" style={{ color: colors.warn }}>
          Hat nicht geklappt – bitte noch einmal versuchen.
        </Text>
      ) : null}
      {open ? (
        <View style={[styles.draftActions, { marginTop: space.xs }]}>
          <View style={{ flex: 1 }}>
            <Button title="Ablehnen" variant="secondary" size="compact" disabled={saving} onPress={() => void act(false)} />
          </View>
          <View style={{ flex: 1 }}>
            <Button title="Übernehmen" icon="check" size="compact" disabled={saving} onPress={() => void act(true)} />
          </View>
        </View>
      ) : null}
    </View>
  );
}

function SetupCard({ enabled, onSetup }: { enabled: boolean; onSetup: () => void }) {
  return (
    <Card label="KI-Coach" icon="key" area="coach">
      {enabled ? (
        <>
          <Text variant="headline">Frag mich alles zu Training und Essen</Text>
          <Text variant="callout" tone="muted" style={{ lineHeight: 21 }}>
            Mit deinem eigenen Anthropic-Schlüssel antworte ich auf deine Daten zugeschnitten und trage Essen für dich ein. Du zahlst
            nur, was du nutzt – meist unter einem Cent pro Nachricht, mit festem Monatslimit.
          </Text>
          <View style={styles.steps}>
            {['Konto in der Anthropic Console anlegen, Guthaben aufladen', 'API-Schlüssel erstellen', 'Hier einfügen – fertig'].map(
              (t, i) => (
                <View key={t} style={styles.step}>
                  <View style={styles.stepNo}>
                    <Text variant="caption" style={{ color: COACH.color, fontWeight: '700' }}>
                      {i + 1}
                    </Text>
                  </View>
                  <Text variant="callout" style={{ flex: 1 }}>
                    {t}
                  </Text>
                </View>
              ),
            )}
          </View>
        </>
      ) : (
        <Text variant="callout" tone="muted">
          Der KI-Coach ist ausgeschaltet. Die Wochenanalyse oben läuft weiter.
        </Text>
      )}
      <View style={{ marginTop: space.sm }}>
        <Button title={enabled ? 'Einrichten' : 'Einschalten'} onPress={onSetup} />
      </View>
    </Card>
  );
}

const glass = {
  backgroundColor: colors.cardBottom,
  borderWidth: 1,
  borderColor: colors.cardBorder,
} as const;

/** Kachel-Fläche kommt von <CardSurface /> (Verlauf und Rand). */
const surface = { backgroundColor: colors.cardBottom } as const;

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingHorizontal: space.lg,
    paddingTop: space.lg,
    paddingBottom: space.md,
  },
  content: { paddingHorizontal: space.lg, paddingTop: space.sm, paddingBottom: space.xl, gap: space.lg },
  section: { gap: 2, marginTop: space.sm, marginBottom: -space.xs },
  hero: { alignItems: 'center', gap: space.md, paddingTop: space.md, paddingBottom: space.sm },
  heroText: {
    fontSize: 20,
    lineHeight: 26,
    letterSpacing: -0.3,
    fontFamily: fontFamily('display', '700'),
    color: colors.text,
    paddingHorizontal: space.md,
  },
  ask: { gap: space.md },
  resume: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingHorizontal: space.md,
    paddingVertical: space.md,
    borderRadius: radius.card,
    borderCurve: 'continuous',
    ...surface,
  },
  resumeIcon: { width: 36, height: 36, borderRadius: 18, backgroundColor: COACH.soft, alignItems: 'center', justifyContent: 'center' },
  resumeText: { flex: 1, gap: 1 },
  checkinActions: { flexDirection: 'row', gap: space.sm, marginTop: space.sm },
  agRow: { paddingHorizontal: space.md, paddingVertical: space.md },
  agHead: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  agEnd: { width: 24, height: 24, borderRadius: 12, backgroundColor: colors.surface2, alignItems: 'center', justifyContent: 'center' },
  bar: { height: 6, borderRadius: 3, backgroundColor: colors.surface2, overflow: 'hidden' },
  barFill: { height: 6, borderRadius: 3, backgroundColor: COACH.color },
  tiles: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  tile: {
    flexBasis: '47%',
    flexGrow: 1,
    minHeight: 84,
    justifyContent: 'space-between',
    gap: space.sm,
    padding: space.md,
    borderRadius: radius.card,
    borderCurve: 'continuous',
    ...surface,
  },
  tileText: { lineHeight: 19, fontWeight: '600' },
  userRow: { alignItems: 'flex-end', paddingLeft: space.xxl },
  userBubble: {
    paddingHorizontal: space.md,
    paddingVertical: 9,
    borderRadius: 18,
    borderBottomRightRadius: 6,
    borderCurve: 'continuous',
    backgroundColor: COACH.soft,
  },
  lineText: { fontSize: 16, lineHeight: 22 },
  coachRow: { flexDirection: 'row', alignItems: 'flex-start', gap: space.md },
  coachBody: { flex: 1, gap: space.sm },
  coachTextRow: { flexDirection: 'row', alignItems: 'flex-start', gap: space.sm },
  coachText: { flex: 1, fontSize: 16, lineHeight: 23 },
  note: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  draft: { ...glass, borderRadius: radius.card, borderCurve: 'continuous', padding: space.md, gap: space.sm },
  draftHead: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  draftItem: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  draftTotal: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingTop: space.sm,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.separator,
  },
  draftActions: { flexDirection: 'row', gap: space.sm },
  num: { fontVariant: ['tabular-nums'] },
  steps: { gap: space.sm, marginTop: space.xs },
  step: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  stepNo: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: COACH.soft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  composerWrap: {
    paddingHorizontal: space.lg,
    paddingTop: space.sm,
    gap: space.sm,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.separator,
    backgroundColor: colors.bg,
  },
  composer: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: space.sm,
    paddingLeft: space.md,
    paddingRight: 6,
    paddingVertical: 6,
    borderRadius: 22,
    borderCurve: 'continuous',
    ...glass,
  },
  input: { ...bodyFont(), flex: 1, color: colors.text, fontSize: 16, lineHeight: 21, maxHeight: 110, paddingTop: 7, paddingBottom: 7 },
  mic: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: COACH.soft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  send: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: COACH.color,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
