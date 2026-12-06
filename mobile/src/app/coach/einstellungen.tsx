import { router } from 'expo-router';

import { useCoachBase } from '@/lib/navigation';
import { useEffect, useState } from 'react';
import { Linking, Pressable, ScrollView, StyleSheet, Switch, TextInput, View } from 'react-native';

import { Button, Group, Icon, ModalHeader, Row, Segmented, Sheet, Text, type IconName } from '@/components/ui';
import { useDb } from '@/db';
import { deleteAllConversations, listAkte, listConversations } from '@/db/coach';
import {
  AI_ERROR_TEXT,
  AI_MODELS,
  AI_MODES,
  budget,
  checkKey,
  formatUsd,
  LIMIT_OPTIONS,
  type AiErrorKind,
  type CoachShare,
} from '@/domain/coach-ai';
import {
  removeKey,
  resetCoachChat,
  saveKey,
  syncKeyHint,
  testConnection,
  updateCoachAi,
  useCoachAi,
  useCoachDataTick,
  useCoachUsage,
} from '@/features/coach-ai';
import { haptic } from '@/lib/haptics';
import { useLoad } from '@/lib/use-load';
import { areas, colors, radius, space } from '@/theme/tokens';

const COACH = areas.coach;
const CONSOLE_KEYS = 'https://console.anthropic.com/settings/keys';
const CONSOLE_LIMITS = 'https://console.anthropic.com/settings/limits';

type Check = { state: 'idle' } | { state: 'busy' } | { state: 'ok' } | { state: 'error'; text: string };

const SHARE_ROWS: { key: keyof CoachShare; icon: IconName; area: 'training' | 'food' | 'progress' | 'today'; label: string; detail: string }[] = [
  { key: 'training', icon: 'training', area: 'training', label: 'Training', detail: 'Plan, Kraftwerte; ältere Einheiten bei Bedarf' },
  { key: 'food', icon: 'food', area: 'food', label: 'Essen', detail: 'Ziele, heute, 7 Tage; älteres bei Bedarf' },
  { key: 'weight', icon: 'scale', area: 'progress', label: 'Gewicht', detail: 'Trend, Tempo, Ziel; Verlauf bei Bedarf' },
  { key: 'body', icon: 'settings', area: 'today', label: 'Körperdaten', detail: 'Alter, Größe, Geschlecht, Alltag' },
  { key: 'health', icon: 'heart', area: 'today', label: 'Gesundheit', detail: 'Schlaf, Schritte, Ruhepuls, HRV; Verlauf bei Bedarf' },
];

/** KI-Coach: Zugang, Modell, Kosten und was der Coach sehen darf – alles an einem Ort. */
export default function CoachSettingsScreen() {
  const base = useCoachBase();
  const s = useCoachAi();
  const usage = useCoachUsage();
  const db = useDb();
  const tick = useCoachDataTick();
  const { data: counts, reload } = useLoad(
    async () => ({ chats: (await listConversations(db, 1000)).length, akte: (await listAkte(db)).length }),
    String(tick),
  );
  const chats = counts?.chats ?? 0;
  const [check, setCheck] = useState<Check>({ state: 'idle' });
  const [editing, setEditing] = useState(false);
  const [confirm, setConfirm] = useState<'key' | 'chat' | null>(null);

  useEffect(() => {
    void syncKeyHint();
  }, []);

  const b = budget(usage, s.limitUsd);
  const month = new Intl.DateTimeFormat('de-DE', { month: 'long' }).format(new Date());
  const showInput = editing || !s.keyHint;

  async function runTest() {
    setCheck({ state: 'busy' });
    const r = await testConnection();
    if (r.ok) haptic.success();
    else haptic.error();
    setCheck(r.ok ? { state: 'ok' } : { state: 'error', text: AI_ERROR_TEXT[r.kind] });
  }

  return (
    <ScrollView style={styles.root} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      <ModalHeader title="KI-Coach" back />

      {/* Kopf: Anbieter + Hauptschalter – auf einen Blick, ob der Coach läuft. */}
      <View style={styles.hero}>
        <View style={styles.heroIcon}>
          <Icon name="coach" size={22} color={COACH.color} />
        </View>
        <View style={{ flex: 1, gap: 2 }}>
          <Text variant="headline">Claude von Anthropic</Text>
          <Text variant="caption" tone="muted" numberOfLines={1}>
            {!s.enabled ? 'Ausgeschaltet' : s.keyHint ? 'Bereit · dein eigener Schlüssel' : 'Schlüssel fehlt noch'}
          </Text>
        </View>
        <Switch
          value={s.enabled}
          onValueChange={(enabled) => {
            haptic.select();
            updateCoachAi({ enabled });
          }}
          trackColor={{ true: COACH.color, false: colors.surface2 }}
          accessibilityLabel="KI-Coach"
        />
      </View>

      <Group
        title="API-Schlüssel"
        footer="Der Schlüssel liegt nur im Schlüsselbund dieses iPhones – nicht in Backups, nicht in der Datensicherung – und geht ausschließlich an Anthropic. Abgerechnet wird über dein eigenes Anthropic-Konto.">
        {showInput ? (
          <KeyInput
            onCancel={s.keyHint ? () => setEditing(false) : undefined}
            onSaved={(ok) => {
              setEditing(false);
              setCheck(ok ? { state: 'ok' } : { state: 'idle' });
            }}
          />
        ) : (
          <View style={styles.keyRow}>
            <View style={[styles.rowIcon, { backgroundColor: COACH.soft }]}>
              <Icon name="key" size={14} color={COACH.color} />
            </View>
            <Text variant="body" style={styles.mono} numberOfLines={1}>
              sk-ant-••••{s.keyHint}
            </Text>
            <CheckBadge check={check} />
          </View>
        )}
        {check.state === 'error' && !showInput ? (
          <Text variant="caption" tone="danger" style={styles.inlineNote}>
            {check.text}
          </Text>
        ) : null}
        {!showInput ? (
          <ActionRow icon="bolt" label="Verbindung testen" busy={check.state === 'busy'} onPress={() => void runTest()} />
        ) : null}
        {!showInput ? <ActionRow icon="edit" label="Schlüssel ersetzen" onPress={() => setEditing(true)} /> : null}
        {!showInput ? <ActionRow icon="trash" label="Schlüssel entfernen" danger onPress={() => setConfirm('key')} /> : null}
        {showInput ? <ActionRow icon="share" label="Schlüssel bei Anthropic erstellen" onPress={() => void Linking.openURL(CONSOLE_KEYS)} /> : null}
      </Group>

      <Group title="Modell" footer="Unter jeder Antwort steht klein, welches Modell geantwortet hat und was sie gekostet hat.">
        {AI_MODES.map((m) => {
          const selected = s.mode === m.value;
          return (
            <Pressable
              key={m.value}
              accessibilityRole="radio"
              accessibilityState={{ selected }}
              onPress={() => {
                haptic.select();
                updateCoachAi({ mode: m.value });
              }}
              style={({ pressed }) => [styles.modeRow, pressed && { backgroundColor: colors.surfacePressed }]}>
              <View style={{ flex: 1, gap: 2 }}>
                <View style={styles.modeHead}>
                  <Text variant="body" style={{ fontWeight: '600' }}>
                    {m.label}
                  </Text>
                  {m.value === 'auto' ? (
                    <View style={styles.pill}>
                      <Text variant="caption" style={{ color: COACH.color, fontWeight: '600' }}>
                        Empfohlen
                      </Text>
                    </View>
                  ) : null}
                </View>
                <Text variant="caption" tone="muted">
                  {m.detail}
                </Text>
                <Text variant="caption" tone="faint">
                  {m.cost}
                </Text>
              </View>
              <Icon name={selected ? 'checkCircle' : 'circle'} size={22} color={selected ? COACH.color : colors.textFaint} />
            </Pressable>
          );
        })}
      </Group>

      <Group
        title={`Verbrauch · ${month}`}
        footer="Gezählt wird hier in der App anhand jeder Antwort – eine gute Näherung. Die harte Grenze setzt du zusätzlich in der Anthropic Console unter „Limits“.">
        <View style={styles.usage}>
          <View style={styles.usageHead}>
            <Text variant="title" style={{ fontVariant: ['tabular-nums'] }}>
              {formatUsd(usage.usd)}
            </Text>
            <Text variant="callout" tone="muted">
              von {formatUsd(s.limitUsd)}
            </Text>
            <View style={{ flex: 1 }} />
            <Text variant="caption" tone="muted">
              {usage.requests === 1 ? '1 Frage' : `${usage.requests} Fragen`}
            </Text>
          </View>
          <View style={styles.track}>
            <View
              style={[
                styles.fill,
                { width: `${Math.max(b.share * 100, usage.usd > 0 ? 2 : 0)}%`, backgroundColor: b.blocked ? colors.danger : COACH.color },
              ]}
            />
          </View>
          {b.blocked ? (
            <Text variant="caption" tone="danger">
              Limit erreicht – der Coach pausiert bis zum Monatsersten oder bis du das Limit erhöhst.
            </Text>
          ) : b.warn ? (
            <Text variant="caption" tone="warn">
              Noch {formatUsd(b.left)} bis zum Limit.
            </Text>
          ) : null}
          <View style={{ gap: space.sm, marginTop: space.xs }}>
            <Text variant="caption" tone="muted">
              Monatliches Limit in der App
            </Text>
            <Segmented
              options={LIMIT_OPTIONS.map((v) => ({ value: String(v), label: `${v} $` }))}
              value={String(s.limitUsd)}
              onChange={(v) => updateCoachAi({ limitUsd: Number(v) })}
              color={COACH.color}
              accessibilityLabel="Monatliches Limit"
            />
          </View>
        </View>
        <ActionRow icon="gauge" label="Limit in der Anthropic Console" onPress={() => void Linking.openURL(CONSOLE_LIMITS)} />
      </Group>

      <Group
        title="Was der Coach sieht"
        footer="Nur wenn du eine Frage stellst, geht eine kurze Zusammenfassung an Anthropic. Ältere Einträge schlägt der Coach nur nach, wenn die Frage sie braucht – unter der Antwort steht dann „Nachgesehen“. Nie dein Name. API-Daten nutzt Anthropic standardmäßig nicht zum Training.">
        {SHARE_ROWS.map((r) => (
          <View key={r.key} style={styles.shareRow}>
            <View style={[styles.rowIcon, { backgroundColor: areas[r.area].soft }]}>
              <Icon name={r.icon} size={14} color={areas[r.area].color} />
            </View>
            <View style={{ flex: 1, gap: 1 }}>
              <Text variant="body">{r.label}</Text>
              <Text variant="caption" tone="muted">
                {r.detail}
              </Text>
            </View>
            <Switch
              value={s.share[r.key]}
              onValueChange={(on) => {
                haptic.select();
                updateCoachAi({ share: { ...s.share, [r.key]: on } });
              }}
              trackColor={{ true: COACH.color, false: colors.surface2 }}
              accessibilityLabel={r.label}
            />
          </View>
        ))}
      </Group>

      <Group
        title="Gedächtnis"
        footer="Dauerhaftes, das du dem Coach erzählst, steht sortiert in der Akte und geht bei jeder Frage mit. Alles Messbare rechnet die App jedes Mal frisch aus – und der Coach schlägt Älteres bei Bedarf nach.">
        <Row
          icon="brain"
          area="coach"
          label="Coach-Akte"
          value={counts ? (counts.akte ? `${counts.akte} Einträge` : 'noch leer') : ''}
          onPress={() => router.push(base === '/coach' ? '/coach/akte' : '/einstellungen/akte')}
        />
      </Group>

      <Group title="Gespräche" footer="Gespräche liegen nur auf diesem iPhone. Mitgeschickt werden höchstens die letzten zwölf Nachrichten des laufenden Gesprächs.">
        <Row icon="history" area="coach" label="Frühere Gespräche" value={chats ? String(chats) : ''} onPress={() => router.push(base === '/coach' ? '/coach/verlauf' : '/einstellungen/verlauf')} />
        <ActionRow
          icon="trash"
          label={chats ? 'Alle Gespräche löschen' : 'Noch keine Gespräche'}
          danger={chats > 0}
          onPress={chats ? () => setConfirm('chat') : undefined}
        />
      </Group>

      <Text variant="caption" tone="faint" align="center">
        Modelle: {AI_MODELS.haiku.label} · {AI_MODELS.sonnet.label} · {AI_MODELS.opus.label}
      </Text>

      <Sheet
        visible={confirm !== null}
        onClose={() => setConfirm(null)}
        title={confirm === 'key' ? 'Schlüssel entfernen?' : 'Alle Gespräche löschen?'}
        message={
          confirm === 'key'
            ? 'Der Coach antwortet erst wieder, wenn du einen Schlüssel einfügst. Bei Anthropic bleibt der Schlüssel gültig – dort kannst du ihn sperren.'
            : 'Alle Nachrichten mit dem Coach werden von diesem iPhone gelöscht. Akte, Vereinbarungen und Check-ins bleiben.'
        }
        actions={[
          {
            label: confirm === 'key' ? 'Entfernen' : 'Löschen',
            tone: 'danger',
            onPress: async () => {
              if (confirm === 'key') {
                await removeKey();
                setCheck({ state: 'idle' });
              } else {
                await deleteAllConversations(db);
                resetCoachChat();
                reload();
              }
              haptic.remove();
              setConfirm(null);
            },
          },
        ]}
      />
    </ScrollView>
  );
}

/** Eingabe für den Schlüssel: verdeckt, mit Auge zum Prüfen – gespeichert wird erst nach dem Test. */
function KeyInput({ onSaved, onCancel }: { onSaved: (tested: boolean) => void; onCancel?: () => void }) {
  const [value, setValue] = useState('');
  const [visible, setVisible] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save() {
    const c = checkKey(value);
    if (!c.ok) {
      haptic.error();
      setError(c.reason === 'empty' ? 'Füg zuerst deinen Schlüssel ein.' : 'Das sieht nicht nach einem Anthropic-Schlüssel aus (beginnt mit „sk-ant-“).');
      return;
    }
    setBusy(true);
    setError(null);
    const r = await testConnection(c.key);
    // Ohne Netz trotzdem speichern – geprüft wird dann beim ersten Test.
    const rejected: AiErrorKind[] = ['key'];
    if (!r.ok && rejected.includes(r.kind)) {
      setBusy(false);
      haptic.error();
      setError(AI_ERROR_TEXT.key);
      return;
    }
    await saveKey(c.key);
    setBusy(false);
    setValue('');
    haptic.success();
    onSaved(r.ok);
  }

  return (
    <View style={styles.inputBox}>
      <View style={styles.inputRow}>
        <Icon name="key" size={16} color={COACH.color} />
        <TextInput
          value={value}
          onChangeText={(t) => {
            setValue(t);
            setError(null);
          }}
          placeholder="sk-ant-…"
          placeholderTextColor={colors.textFaint}
          secureTextEntry={!visible}
          autoCapitalize="none"
          autoCorrect={false}
          autoComplete="off"
          textContentType="none"
          spellCheck={false}
          style={styles.input}
          accessibilityLabel="API-Schlüssel"
          onSubmitEditing={() => void save()}
        />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={visible ? 'Schlüssel verbergen' : 'Schlüssel anzeigen'}
          hitSlop={10}
          onPress={() => setVisible((v) => !v)}>
          <Icon name={visible ? 'eyeOff' : 'eye'} size={18} color={colors.textMuted} />
        </Pressable>
      </View>
      {error ? (
        <Text variant="caption" tone="danger">
          {error}
        </Text>
      ) : (
        <Text variant="caption" tone="muted">
          In der Anthropic Console unter „API Keys“ erstellen und hier einfügen. Nie in Chats oder Nachrichten teilen.
        </Text>
      )}
      <View style={styles.inputActions}>
        {onCancel ? (
          <View style={{ flex: 1 }}>
            <Button title="Abbrechen" variant="secondary" onPress={onCancel} />
          </View>
        ) : null}
        <View style={{ flex: 1 }}>
          <Button title={busy ? 'Prüfe …' : 'Prüfen & speichern'} disabled={busy} onPress={() => void save()} />
        </View>
      </View>
    </View>
  );
}

function CheckBadge({ check }: { check: Check }) {
  if (check.state === 'ok')
    return (
      <View style={styles.badge}>
        <Icon name="checkCircle" size={14} color={colors.accent} />
        <Text variant="caption" style={{ color: colors.accent }}>
          Verbunden
        </Text>
      </View>
    );
  if (check.state === 'busy')
    return (
      <Text variant="caption" tone="muted">
        Prüfe …
      </Text>
    );
  if (check.state === 'error')
    return (
      <View style={styles.badge}>
        <Icon name="alert" size={14} color={colors.danger} />
        <Text variant="caption" tone="danger">
          Fehler
        </Text>
      </View>
    );
  return null;
}

function ActionRow({
  icon,
  label,
  onPress,
  danger,
  busy,
}: {
  icon: IconName;
  label: string;
  onPress?: () => void;
  danger?: boolean;
  busy?: boolean;
}) {
  const color = danger ? colors.danger : onPress ? COACH.color : colors.textFaint;
  return (
    <Pressable
      accessibilityRole="button"
      disabled={!onPress || busy}
      onPress={() => {
        haptic.select();
        onPress?.();
      }}
      style={({ pressed }) => [styles.actionRow, pressed && { backgroundColor: colors.surfacePressed }]}>
      <Icon name={icon} size={16} color={color} />
      <Text variant="body" style={{ color, flex: 1 }}>
        {busy ? 'Prüfe …' : label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  content: { padding: space.lg, paddingBottom: 64, gap: space.xl },
  hero: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    padding: space.md,
    backgroundColor: colors.glass,
    borderRadius: radius.card - 4,
    borderCurve: 'continuous',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.glassBorder,
    borderTopColor: colors.glassEdge,
  },
  heroIcon: {
    width: 44,
    height: 44,
    borderRadius: 13,
    borderCurve: 'continuous',
    backgroundColor: COACH.soft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowIcon: { width: 28, height: 28, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  keyRow: { flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: 52, paddingHorizontal: space.md },
  mono: { flex: 1, fontVariant: ['tabular-nums'], letterSpacing: 0.3 },
  badge: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  inlineNote: { paddingHorizontal: space.md, paddingVertical: space.sm },
  memoRow: { flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: 48, paddingVertical: space.sm, paddingLeft: space.md, paddingRight: space.sm },
  memoDelete: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: colors.surface2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  actionRow: { flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: 48, paddingHorizontal: space.md },
  inputBox: { padding: space.md, gap: space.sm },
  inputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    height: 46,
    paddingHorizontal: space.md,
    borderRadius: radius.field,
    backgroundColor: colors.surface2,
  },
  input: { flex: 1, color: colors.text, fontSize: 16, height: '100%' },
  inputActions: { flexDirection: 'row', gap: space.sm, marginTop: space.xs },
  modeRow: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingHorizontal: space.md, paddingVertical: space.md },
  modeHead: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  pill: { paddingHorizontal: 7, paddingVertical: 1, borderRadius: radius.pill, backgroundColor: COACH.soft },
  usage: { padding: space.md, gap: space.sm },
  usageHead: { flexDirection: 'row', alignItems: 'baseline', gap: space.sm },
  track: { height: 6, borderRadius: 3, backgroundColor: colors.surface2, overflow: 'hidden' },
  fill: { height: '100%', borderRadius: 3 },
  shareRow: { flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: 56, paddingHorizontal: space.md, paddingVertical: space.sm },
});
