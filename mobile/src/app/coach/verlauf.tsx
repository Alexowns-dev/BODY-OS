import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { Button, EmptyState, Group, Icon, IconButton, ModalHeader, Sheet, Text } from '@/components/ui';
import { useDb } from '@/db';
import { deleteConversation, getConversation, listConversations, listMessages, type Conversation } from '@/db/coach';
import type { ChatMessage } from '@/domain/coach-ai';
import { resetCoachChat, resumeConversation, useCoachChat } from '@/features/coach-ai';
import { formatTime, toDayKey } from '@/lib/date';
import { haptic } from '@/lib/haptics';
import { closeModal, useCoachBase } from '@/lib/navigation';
import { useLoad } from '@/lib/use-load';
import { areas, colors, space } from '@/theme/tokens';

const COACH = areas.coach;
const WD = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'];

function when(at: string): string {
  const d = new Date(at);
  const today = toDayKey(new Date());
  const day = toDayKey(d);
  if (day === today) return `heute, ${formatTime(d)}`;
  return `${WD[d.getDay()]} ${String(d.getDate()).padStart(2, '0')}.${String(d.getMonth() + 1).padStart(2, '0')}.${
    day.slice(0, 4) !== today.slice(0, 4) ? day.slice(0, 4) : ''
  }`;
}

/** Frühere Gespräche: Liste nach Datum; ein Gespräch lässt sich nachlesen, fortsetzen oder löschen. */
export default function CoachHistoryScreen() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  return id ? <Thread id={id} /> : <List />;
}

function List() {
  const db = useDb();
  const { data } = useLoad(() => listConversations(db, 200));
  const list = data ?? [];

  return (
    <ScrollView style={styles.root} contentContainerStyle={styles.content}>
      <ModalHeader title="Gespräche" back />
      {data && !list.length ? (
        <EmptyState icon="coach" area="coach" title="Noch keine Gespräche" message="Was du mit dem Coach besprichst, findest du hier wieder." />
      ) : (
        <Group footer="Gespräche bleiben auf diesem iPhone und in deiner Datensicherung. Wichtiges merkt sich der Coach zusätzlich in der Akte – auch über Gespräche hinweg.">
          {list.map((c) => (
            <ConversationRow key={c.id} c={c} />
          ))}
        </Group>
      )}
    </ScrollView>
  );
}

function ConversationRow({ c }: { c: Conversation }) {
  const base = useCoachBase();
  return (
    <Pressable
      accessibilityRole="button"
      onPress={() => {
        haptic.select();
        router.push({ pathname: base === '/coach' ? '/coach/verlauf' : '/einstellungen/verlauf', params: { id: c.id } });
      }}
      style={({ pressed }) => [styles.row, pressed && { backgroundColor: colors.surfacePressed }]}>
      <View style={[styles.rowIcon, { backgroundColor: COACH.soft }]}>
        <Icon name={c.kind === 'checkin' ? 'flag' : 'coach'} size={15} color={COACH.color} />
      </View>
      <View style={{ flex: 1, gap: 2 }}>
        <Text variant="body" numberOfLines={1}>
          {c.title || 'Gespräch'}
        </Text>
        {c.summary ? (
          <Text variant="caption" tone="muted" numberOfLines={2}>
            {c.summary}
          </Text>
        ) : null}
        <Text variant="caption" tone="faint">
          {when(c.startedAt)} · {c.count} {c.count === 1 ? 'Nachricht' : 'Nachrichten'}
        </Text>
      </View>
      <Icon name="chevron" size={13} color={colors.textFaint} />
    </Pressable>
  );
}

function Thread({ id }: { id: string }) {
  const db = useDb();
  const chat = useCoachChat();
  const { data } = useLoad(async () => ({ c: await getConversation(db, id), messages: await listMessages(db, id) }), id);
  const [confirm, setConfirm] = useState(false);
  const c = data?.c;
  const current = chat.id === id;

  async function resume() {
    if (!c) return;
    haptic.select();
    await resumeConversation(db, c.id, c.kind, c.title);
    // Zurück bis zum Coach: Gesprächs-Ansicht und Liste schließen.
    router.dismissTo('/coach');
  }

  return (
    <ScrollView style={styles.root} contentContainerStyle={styles.content}>
      <View style={styles.threadHeader}>
        <IconButton icon="chevronLeft" label="Zurück" onPress={closeModal} />
        <View style={{ flex: 1 }}>
          <Text variant="headline" numberOfLines={1}>
            {c?.title || 'Gespräch'}
          </Text>
          {c ? (
            <Text variant="caption" tone="muted">
              {when(c.startedAt)}
            </Text>
          ) : null}
        </View>
        <IconButton icon="trash" label="Gespräch löschen" onPress={() => setConfirm(true)} />
      </View>

      {data?.messages.map((m) => <Line key={m.id} m={m} />)}

      {c && !current ? (
        <View style={{ marginTop: space.md }}>
          <Button title="Gespräch fortsetzen" icon="coach" variant="secondary" disabled={chat.pending} onPress={() => void resume()} />
        </View>
      ) : null}

      <Sheet
        visible={confirm}
        onClose={() => setConfirm(false)}
        title="Gespräch löschen?"
        message="Die Nachrichten werden von diesem iPhone gelöscht. Was in der Akte steht und deine Vereinbarungen bleiben."
        actions={[
          {
            label: 'Löschen',
            tone: 'danger',
            onPress: async () => {
              await deleteConversation(db, id);
              if (current) resetCoachChat();
              haptic.remove();
              setConfirm(false);
              closeModal();
            },
          },
        ]}
      />
    </ScrollView>
  );
}

/** Schlichte Leseansicht – Vorschläge zeigen nur ihren Stand. */
function Line({ m }: { m: ChatMessage }) {
  if (m.role === 'user') {
    return (
      <View style={styles.userRow}>
        <View style={styles.userBubble}>
          <Text variant="callout" selectable>
            {m.text}
          </Text>
        </View>
      </View>
    );
  }
  const notes = [
    m.draft
      ? `Essen: ${m.draft.items.map((i) => i.name).join(', ')} – ${m.draft.status === 'saved' ? 'eingetragen' : m.draft.status === 'dismissed' ? 'verworfen' : 'offen'}`
      : null,
    m.agreement
      ? `Vereinbarung: ${m.agreement.text} – ${m.agreement.status === 'accepted' ? 'angenommen' : m.agreement.status === 'declined' ? 'abgelehnt' : 'offen'}`
      : null,
    ...(m.memos ?? []).map((t) => `In der Akte: ${t}`),
    m.lookups?.length ? `Nachgesehen: ${m.lookups.join(', ')}` : null,
  ].filter((x): x is string => !!x);
  return (
    <View style={styles.coachRow}>
      <View style={styles.avatar}>
        <Icon name={m.error ? 'alert' : 'coach'} size={13} color={m.error ? colors.warn : COACH.color} />
      </View>
      <View style={{ flex: 1, gap: space.xs }}>
        {m.text ? (
          <Text variant="body" selectable style={[{ lineHeight: 23 }, m.error && { color: colors.textMuted }]}>
            {m.text}
          </Text>
        ) : null}
        {notes.map((n) => (
          <Text key={n} variant="caption" tone="muted">
            {n}
          </Text>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  content: { padding: space.lg, paddingBottom: 64, gap: space.lg },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: 60, paddingHorizontal: space.md, paddingVertical: space.sm },
  rowIcon: { width: 28, height: 28, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  threadHeader: { flexDirection: 'row', alignItems: 'center', gap: space.sm, marginBottom: space.sm },
  userRow: { alignItems: 'flex-end', paddingLeft: space.xxl },
  userBubble: {
    paddingHorizontal: space.md,
    paddingVertical: 9,
    borderRadius: 18,
    borderBottomRightRadius: 6,
    borderCurve: 'continuous',
    backgroundColor: COACH.soft,
  },
  coachRow: { flexDirection: 'row', alignItems: 'flex-start', gap: space.md },
  avatar: { width: 26, height: 26, borderRadius: 13, backgroundColor: COACH.soft, alignItems: 'center', justifyContent: 'center' },
});
