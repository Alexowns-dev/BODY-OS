import { useRef, useState } from 'react';
import { Pressable, StyleSheet, TextInput, View, type ScrollViewInstance } from 'react-native';
import Animated, { useAnimatedStyle } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Button, Icon, ModalHeader, Text } from '@/components/ui';
import { useDb } from '@/db';
import { healthDays } from '@/db/health';
import { shiftDay } from '@/domain/coach-insights';
import { CHECKIN_QUESTIONS, CHECKIN_SLEEP_NIGHTS, checkinWeek, type Checkin, type CheckinKey } from '@/domain/coach-memory';
import { formatSleep } from '@/domain/health';
import { submitCheckin, useCoachAi } from '@/features/coach-ai';
import { toDayKey } from '@/lib/date';
import { haptic } from '@/lib/haptics';
import { useKeyboardInset } from '@/lib/keyboard';
import { closeModal } from '@/lib/navigation';
import { useLoad } from '@/lib/use-load';
import { fontFamily } from '@/theme/fonts';
import { areas, colors, metricColors, radius, space } from '@/theme/tokens';

const COACH = areas.coach;
const LEVELS = [1, 2, 3, 4, 5] as const;
/** Höhe der Leiste mit dem Knopf (ohne Abstand unten) – so weit endet der Inhalt darüber. */
const BAR_HEIGHT = 50 + space.md * 2;

const dm = (day: string) => `${day.slice(8, 10)}.${day.slice(5, 7)}.`;

type Scores = Record<CheckinKey, number | null>;

/**
 * Wochen-Check-in, bewusst kurz: drei Einschätzungen, jede freiwillig, plus eine optionale Notiz.
 * Schlaf wird nur gefragt, wenn die App für die Woche keine Schlafdaten hat – was gemessen ist, erfragt sie nicht.
 * Der Knopf sitzt fest unten und fährt mit der Tastatur hoch; die Notiz bleibt dabei sichtbar.
 */
export default function CoachCheckinScreen() {
  const db = useDb();
  const insets = useSafeAreaInsets();
  const { share } = useCoachAi();
  const today = toDayKey(new Date());
  const w = checkinWeek(today);
  const monday = shiftDay(w.sunday, -6);
  const scroll = useRef<ScrollViewInstance>(null);
  const [scores, setScores] = useState<Scores>({ sleep: null, stress: null, hunger: null, motivation: null });
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);

  // Schlaf der Woche aus den Daten – nur, wenn der Coach Gesundheitsdaten sehen darf.
  const { data: nights } = useLoad(async () => {
    const days = await healthDays(db, monday, w.sunday);
    return days.map((d) => d.sleepMinutes).filter((m): m is number => m !== null && m > 0);
  }, w.sunday);
  const sleepKnown = share.health && (nights?.length ?? 0) >= CHECKIN_SLEEP_NIGHTS;
  const measured =
    sleepKnown && nights
      ? `Schlaf laut Daten: Ø ${formatSleep(nights.reduce((a, b) => a + b, 0) / nights.length)} an ${nights.length} Nächten`
      : null;
  const questions = CHECKIN_QUESTIONS.filter((q) => q.key !== 'sleep' || (nights !== undefined && !sleepKnown));

  const restBottom = Math.max(insets.bottom, space.md);
  const keyboard = useKeyboardInset(() => scroll.current?.scrollToEnd({ animated: true }));
  const barStyle = useAnimatedStyle(() => ({ paddingBottom: Math.max(restBottom, keyboard.value + space.sm) }));
  const spacerStyle = useAnimatedStyle(() => ({ height: BAR_HEIGHT + Math.max(restBottom, keyboard.value + space.sm) }));

  const answered = Object.values(scores).some((v) => v !== null) || note.trim().length > 0;

  async function save() {
    if (!answered || saving) return;
    setSaving(true);
    const c: Checkin = { week: w.week, day: today, ...scores, sleep: sleepKnown ? null : scores.sleep, note: note.trim() || null };
    try {
      await submitCheckin(db, c, measured);
      haptic.success();
      closeModal();
    } catch {
      haptic.error();
      setSaving(false);
    }
  }

  return (
    <View style={styles.root}>
      <Animated.ScrollView
        ref={scroll}
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="interactive">
        <ModalHeader title="Wochen-Check-in" back />
        <View style={styles.intro}>
          <Text variant="callout" tone="muted">
            {w.week.slice(5).replace('W', 'KW ')} · {dm(monday)}–{dm(w.sunday)}
          </Text>
          <Text variant="body" style={{ lineHeight: 22 }}>
            Tippe nur, was passt – alles ist freiwillig. Den Rest kennt die App schon aus deinen Einträgen.
          </Text>
        </View>

        <View style={styles.panel}>
          {questions.map((q, i) => (
            <ScoreRow
              key={q.key}
              label={q.label}
              words={q.words}
              value={scores[q.key]}
              first={i === 0}
              onChange={(v) => setScores((s) => ({ ...s, [q.key]: v }))}
            />
          ))}
        </View>

        {measured ? (
          <View style={styles.measured}>
            <Icon name="moon" size={15} color={metricColors.sleep} />
            <Text variant="caption" tone="muted" style={{ flex: 1 }}>
              {measured.replace('Schlaf laut Daten: ', 'Schlaf kommt aus deinen Daten: ')} – danach fragen wir nicht.
            </Text>
          </View>
        ) : null}

        <View style={styles.noteBox}>
          <Text variant="caption" tone="faint" style={styles.noteLabel}>
            NOTIZ · OPTIONAL
          </Text>
          <TextInput
            value={note}
            onChangeText={setNote}
            placeholder="Etwas Besonderes? Krank, Urlaub, viel Arbeit …"
            placeholderTextColor={colors.textFaint}
            multiline
            maxLength={400}
            style={styles.note}
            accessibilityLabel="Notiz zur Woche"
          />
        </View>

        <Animated.View style={spacerStyle} />
      </Animated.ScrollView>

      <Animated.View style={[styles.bar, barStyle]}>
        <Button
          title={saving ? 'Speichere …' : 'Auswerten lassen'}
          disabled={!answered || saving}
          onPress={() => void save()}
        />
      </Animated.View>
    </View>
  );
}

/** Eine Einschätzung als Pegel aus fünf Stufen; nochmal tippen nimmt sie zurück. */
function ScoreRow({
  label,
  words,
  value,
  first,
  onChange,
}: {
  label: string;
  words: readonly string[];
  value: number | null;
  first: boolean;
  onChange: (v: number | null) => void;
}) {
  return (
    <View style={[styles.question, !first && styles.questionBorder]}>
      <View style={styles.questionHead}>
        <Text variant="headline">{label}</Text>
        <Text variant="callout" style={{ color: value ? COACH.color : colors.textFaint, fontWeight: value ? '600' : '400' }}>
          {value ? words[value - 1] : 'antippen'}
        </Text>
      </View>
      <View style={styles.levels} accessibilityRole="radiogroup" accessibilityLabel={label}>
        {LEVELS.map((n) => {
          const on = value !== null && n <= value;
          const current = value === n;
          return (
            <Pressable
              key={n}
              accessibilityRole="radio"
              accessibilityState={{ selected: current }}
              accessibilityLabel={`${n} von 5: ${words[n - 1]}`}
              hitSlop={{ top: 8, bottom: 8 }}
              onPress={() => {
                haptic.select();
                onChange(current ? null : n);
              }}
              style={[styles.level, on && { backgroundColor: COACH.color, opacity: current ? 1 : 0.4 }]}
            />
          );
        })}
      </View>
      <View style={styles.scale}>
        <Text variant="caption" tone="faint">
          {words[0]}
        </Text>
        <Text variant="caption" tone="faint">
          {words[4]}
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  content: { paddingHorizontal: space.lg, paddingTop: space.lg, gap: space.lg },
  intro: { gap: space.xs, marginTop: -space.sm },
  panel: {
    backgroundColor: colors.glass,
    borderRadius: radius.card,
    borderCurve: 'continuous',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.glassBorder,
    paddingHorizontal: space.lg,
  },
  question: { gap: space.sm + 2, paddingVertical: space.lg },
  questionBorder: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.separator },
  questionHead: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between' },
  levels: { flexDirection: 'row', gap: 6 },
  level: { flex: 1, height: 12, borderRadius: radius.pill, backgroundColor: 'rgba(255, 255, 255, 0.08)' },
  scale: { flexDirection: 'row', justifyContent: 'space-between' },
  measured: { flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingHorizontal: space.xs, marginTop: -space.xs },
  noteBox: {
    backgroundColor: colors.glass,
    borderRadius: radius.card,
    borderCurve: 'continuous',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.glassBorder,
    paddingTop: space.md,
  },
  noteLabel: { paddingHorizontal: space.lg, letterSpacing: 0.6 },
  note: {
    fontFamily: fontFamily('body'),
    color: colors.text,
    fontSize: 16,
    lineHeight: 21,
    minHeight: 76,
    paddingHorizontal: space.lg,
    paddingTop: space.sm,
    paddingBottom: space.md,
    textAlignVertical: 'top',
  },
  bar: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    paddingHorizontal: space.lg,
    paddingTop: space.md,
    backgroundColor: colors.bg,
  },
});
