import { useState } from 'react';
import { ScrollView, StyleSheet, TextInput, View } from 'react-native';

import { Button, ModalHeader, Segmented, Text } from '@/components/ui';
import { useDb } from '@/db';
import { shiftDay } from '@/domain/coach-insights';
import { CHECKIN_QUESTIONS, checkinWeek, type Checkin } from '@/domain/coach-memory';
import { submitCheckin } from '@/features/coach-ai';
import { toDayKey } from '@/lib/date';
import { haptic } from '@/lib/haptics';
import { closeModal } from '@/lib/navigation';
import { areas, colors, radius, space } from '@/theme/tokens';

const COACH = areas.coach;

type Score = '0' | '1' | '2' | '3' | '4' | '5';
const SCORES: { value: Score; label: string }[] = ['1', '2', '3', '4', '5'].map((v) => ({ value: v as Score, label: v }));

const dm = (day: string) => `${day.slice(8, 10)}.${day.slice(5, 7)}.`;

/** Wochen-Check-in: vier Einschätzungen und eine Notiz – der Coach wertet danach die Woche aus. */
export default function CoachCheckinScreen() {
  const db = useDb();
  const today = toDayKey(new Date());
  const w = checkinWeek(today);
  const [scores, setScores] = useState<Record<(typeof CHECKIN_QUESTIONS)[number]['key'], Score>>({
    sleep: '0',
    stress: '0',
    hunger: '0',
    motivation: '0',
  });
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);
  const complete = Object.values(scores).every((v) => v !== '0');

  async function save() {
    if (!complete || saving) return;
    setSaving(true);
    const n = (v: Score) => Number(v);
    const c: Checkin = {
      week: w.week,
      day: today,
      sleep: n(scores.sleep),
      stress: n(scores.stress),
      hunger: n(scores.hunger),
      motivation: n(scores.motivation),
      note: note.trim() || null,
    };
    try {
      await submitCheckin(db, c);
      haptic.success();
      closeModal();
    } catch {
      haptic.error();
      setSaving(false);
    }
  }

  return (
    <ScrollView style={styles.root} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag">
      <ModalHeader title="Wochen-Check-in" back />
      <Text variant="callout" tone="muted" style={{ marginTop: -space.md }}>
        {w.week.slice(5).replace('W', 'KW ')} · {dm(shiftDay(w.sunday, -6))}–{dm(w.sunday)} · dauert eine Minute
      </Text>

      {CHECKIN_QUESTIONS.map((q) => (
        <View key={q.key} style={styles.question}>
          <Text variant="headline">{q.label}</Text>
          <Segmented
            options={SCORES}
            value={scores[q.key]}
            onChange={(v) => setScores((s) => ({ ...s, [q.key]: v }))}
            color={COACH.color}
            accessibilityLabel={q.label}
          />
          <View style={styles.scale}>
            <Text variant="caption" tone="faint">
              1 = {q.low}
            </Text>
            <Text variant="caption" tone="faint">
              5 = {q.high}
            </Text>
          </View>
        </View>
      ))}

      <View style={styles.question}>
        <Text variant="headline">Was war los?</Text>
        <TextInput
          value={note}
          onChangeText={setNote}
          placeholder="Optional – z. B. viel Arbeit, krank, Urlaub, gut gelaufen …"
          placeholderTextColor={colors.textFaint}
          multiline
          maxLength={400}
          style={styles.note}
          accessibilityLabel="Notiz zur Woche"
        />
      </View>

      <View style={{ gap: space.sm }}>
        <Button title={saving ? 'Speichere …' : 'Speichern & auswerten'} icon="flag" disabled={!complete || saving} onPress={() => void save()} />
        <Text variant="caption" tone="muted" align="center">
          Danach schaut dein Coach auf die Woche und schlägt einen Fokus vor.
        </Text>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  content: { padding: space.lg, paddingBottom: 64, gap: space.xl },
  question: { gap: space.sm },
  scale: { flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: space.xs },
  note: {
    color: colors.text,
    fontSize: 16,
    lineHeight: 21,
    minHeight: 88,
    padding: space.md,
    textAlignVertical: 'top',
    backgroundColor: colors.glass,
    borderRadius: radius.card - 4,
    borderCurve: 'continuous',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.glassBorder,
  },
});
