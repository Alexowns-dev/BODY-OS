import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';

import { Group, Icon, ModalHeader, Sheet, Text } from '@/components/ui';
import { useDb } from '@/db';
import { clearAkte, listAkte } from '@/db/coach';
import { AKTE_SECTIONS, type AkteFact, type AkteSection } from '@/domain/coach-memory';
import { addOwnAkteFact, removeAkteFact, useCoachDataTick } from '@/features/coach-ai';
import { haptic } from '@/lib/haptics';
import { useLoad } from '@/lib/use-load';
import { fontFamily } from '@/theme/fonts';
import { colors, radius, space } from '@/theme/tokens';

const shortDate = (at: string) => {
  const d = new Date(at);
  return `${String(d.getDate()).padStart(2, '0')}.${String(d.getMonth() + 1).padStart(2, '0')}.`;
};

/**
 * Coach-Akte: was der Coach dauerhaft über dich weiß – in festen Rubriken, einsehbar, ergänzbar, löschbar.
 * Geht bei jeder Frage mit; durch die Grenzen pro Rubrik bleibt sie klein und günstig.
 */
export default function CoachAkteScreen() {
  const db = useDb();
  const tick = useCoachDataTick();
  const { data, reload } = useLoad(() => listAkte(db), String(tick));
  const [adding, setAdding] = useState<AkteSection | null>(null);
  const [text, setText] = useState('');
  const [confirm, setConfirm] = useState(false);
  const facts = data ?? [];
  const section = AKTE_SECTIONS.find((s) => s.value === adding);

  async function save() {
    if (!adding || !text.trim()) return;
    await addOwnAkteFact(db, adding, text);
    haptic.success();
    setText('');
    setAdding(null);
  }

  return (
    <ScrollView style={styles.root} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      <ModalHeader title="Was ich über dich weiß" back />
      <Text variant="callout" tone="muted" style={{ lineHeight: 21, marginTop: -space.md }}>
        Dauerhaftes, das du dem Coach erzählst, landet hier – sortiert und begrenzt. Zahlen wie Gewicht, Essen oder Training stehen nicht
        hier, die rechnet die App jedes Mal frisch aus. Alles bleibt auf diesem iPhone und in deiner Datensicherung.
      </Text>

      {AKTE_SECTIONS.map((sec) => {
        const list = facts.filter((f) => f.section === sec.value);
        return (
          <Group
            key={sec.value}
            title={sec.label}
            action={{ label: 'Hinzufügen', onPress: () => (setAdding(sec.value), setText('')) }}>
            {list.map((f) => (
              <FactRow key={f.id} f={f} onDelete={() => void removeAkteFact(db, f.id).then(() => haptic.remove(), () => haptic.error())} />
            ))}
            {!list.length ? (
              <Text variant="callout" tone="faint" style={styles.empty}>
                {sec.hint}
              </Text>
            ) : null}
          </Group>
        );
      })}

      {facts.length ? (
        <Pressable accessibilityRole="button" onPress={() => setConfirm(true)} style={({ pressed }) => [styles.clear, pressed && { opacity: 0.6 }]}>
          <Icon name="trash" size={15} color={colors.danger} />
          <Text variant="callout" tone="danger">
            Akte leeren
          </Text>
        </Pressable>
      ) : null}

      {/* Eingabe unten im Sheet – sitzt immer direkt über der Tastatur. */}
      <Sheet
        visible={section !== undefined}
        onClose={() => setAdding(null)}
        withKeyboard
        title={section?.label}
        actions={text.trim() ? [{ label: 'Speichern', tone: 'primary', onPress: () => void save() }] : []}>
        <TextInput
          value={text}
          onChangeText={setText}
          autoFocus
          placeholder={section?.hint}
          placeholderTextColor={colors.textFaint}
          maxLength={160}
          multiline
          style={styles.input}
          accessibilityLabel={`Neuer Eintrag: ${section?.label ?? ''}`}
        />
      </Sheet>

      <Sheet
        visible={confirm}
        onClose={() => setConfirm(false)}
        title="Akte leeren?"
        message="Alles, was der Coach dauerhaft über dich weiß, wird gelöscht. Gespräche, Vereinbarungen und deine Daten bleiben."
        actions={[
          {
            label: 'Leeren',
            tone: 'danger',
            onPress: async () => {
              await clearAkte(db);
              haptic.remove();
              setConfirm(false);
              reload();
            },
          },
        ]}
      />
    </ScrollView>
  );
}

function FactRow({ f, onDelete }: { f: AkteFact; onDelete: () => void }) {
  return (
    <View style={styles.row}>
      <View style={{ flex: 1, gap: 2 }}>
        <Text variant="callout">{f.text}</Text>
        <Text variant="caption" tone="faint">
          {f.byCoach ? 'vom Coach notiert' : 'von dir'} · {shortDate(f.at)}
        </Text>
      </View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`„${f.text}“ löschen`}
        hitSlop={12}
        onPress={onDelete}
        style={({ pressed }) => [styles.delete, pressed && { opacity: 0.5 }]}>
        <Icon name="close" size={13} color={colors.textMuted} />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  content: { padding: space.lg, paddingBottom: 64, gap: space.xl },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: 52, paddingVertical: space.sm, paddingLeft: space.md, paddingRight: space.sm },
  delete: { width: 28, height: 28, borderRadius: 14, backgroundColor: colors.surface2, alignItems: 'center', justifyContent: 'center' },
  empty: { paddingHorizontal: space.md, paddingVertical: space.md },
  input: {
    fontFamily: fontFamily('body'),
    color: colors.text,
    fontSize: 16,
    lineHeight: 21,
    minHeight: 88,
    maxHeight: 160,
    padding: space.md,
    paddingTop: space.md,
    borderRadius: radius.field,
    backgroundColor: colors.surface2,
    textAlignVertical: 'top',
  },
  clear: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: space.sm, minHeight: 44 },
});
