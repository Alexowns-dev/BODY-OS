import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';

import { Button, Icon, ModalHeader, Segmented, Sheet, Text } from '@/components/ui';
import { useDb } from '@/db';
import { deletePlan, getPlanDraft, savePlan } from '@/db/plan';
import { getProfile } from '@/db/profile';
import { emptyDraft, estimateMinutes, formatScheme, nextSessionName, validateDraft, type DraftExercise, type PlanDraft } from '@/domain/plan';
import { awaitExercisePick } from '@/features/exercise-pick';
import { haptic } from '@/lib/haptics';
import { closeAllModals } from '@/lib/navigation';
import { fontFamily } from '@/theme/fonts';
import { areas, colors, radius, space } from '@/theme/tokens';

const DAYS = ['2', '3', '4', '5', '6'] as const;

/** Plan erstellen oder bearbeiten: Einheiten, Übungen, Sätze, Wiederholungen. */
export default function PlanEditor() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const db = useDb();
  const [draft, setDraft] = useState<PlanDraft | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);

  useEffect(() => {
    let alive = true;
    (async () => {
      const d = id ? await getPlanDraft(db, id) : emptyDraft((await getProfile(db)).trainingDays ?? 3);
      if (alive) setDraft(d ?? emptyDraft());
    })();
    return () => {
      alive = false;
    };
  }, [db, id]);

  if (!draft) return <View style={styles.root} />;

  const change = (fn: (d: PlanDraft) => void) => {
    const next: PlanDraft = structuredClone(draft);
    fn(next);
    setDraft(next);
    setError(null);
  };

  const addExercise = (si: number) => {
    awaitExercisePick((e) =>
      setDraft((cur) => {
        if (!cur) return cur;
        const next: PlanDraft = structuredClone(cur);
        const s = next.sessions[si];
        if (!s || s.exercises.some((x) => x.exerciseId === e.id)) return cur;
        s.exercises.push({ exerciseId: e.id, name: e.name, sets: 3, repMin: 8, repMax: 12 });
        return next;
      }),
    );
    router.push({ pathname: '/uebungen', params: { mode: 'pick' } });
  };

  const save = async () => {
    const problem = validateDraft(draft);
    if (problem) {
      haptic.error();
      setError(problem);
      return;
    }
    try {
      await savePlan(db, draft, id);
      haptic.success();
      closeAllModals('/training');
      router.navigate('/training');
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  };

  return (
    <KeyboardAvoidingView style={styles.root} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <ModalHeader title={id ? 'Plan bearbeiten' : 'Neuer Plan'} />

        <TextInput
          value={draft.name}
          onChangeText={(name) => change((d) => (d.name = name))}
          placeholder="Name des Plans"
          placeholderTextColor={colors.textFaint}
          maxLength={40}
          style={styles.nameInput}
          accessibilityLabel="Name des Plans"
        />

        <View style={{ gap: space.sm }}>
          <Text variant="overline" tone="muted">
            Trainingstage pro Woche
          </Text>
          <Segmented
            options={DAYS.map((d) => ({ value: d, label: d }))}
            value={String(draft.daysPerWeek)}
            onChange={(v) => change((d) => (d.daysPerWeek = Number(v)))}
            color={areas.training.color}
          />
          <Text variant="caption" tone="muted">
            Die Einheiten laufen der Reihe nach durch – ohne feste Wochentage.
          </Text>
        </View>

        {draft.sessions.map((s, si) => {
          const sets = s.exercises.reduce((n, e) => n + e.sets, 0);
          return (
            <View key={s.templateId ?? `neu-${si}`} style={styles.session}>
              <View style={styles.sessionHead}>
                <TextInput
                  value={s.name}
                  onChangeText={(name) => change((d) => (d.sessions[si].name = name))}
                  maxLength={30}
                  style={styles.sessionName}
                  accessibilityLabel="Name der Einheit"
                />
                <Text variant="caption" tone="muted" numberOfLines={1} style={{ flexShrink: 0 }}>
                  {sets ? `ca. ${estimateMinutes(sets)} Min` : ''}
                </Text>
                {draft.sessions.length > 1 ? (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`${s.name} entfernen`}
                    hitSlop={8}
                    onPress={() => change((d) => d.sessions.splice(si, 1))}>
                    <Icon name="trash" size={16} color={colors.textMuted} />
                  </Pressable>
                ) : null}
              </View>

              {s.exercises.map((e, ei) => {
                const key = `${si}-${e.exerciseId}`;
                const expanded = open === key;
                return (
                  <View key={key} style={styles.exercise}>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityHint="Sätze und Wiederholungen ändern"
                      onPress={() => setOpen(expanded ? null : key)}
                      style={styles.exerciseRow}>
                      <Text variant="callout" style={{ flex: 1 }} numberOfLines={1}>
                        {e.name}
                      </Text>
                      <Text variant="callout" style={[styles.scheme, expanded && { color: areas.training.color }]}>
                        {formatScheme(e)}
                      </Text>
                    </Pressable>
                    {expanded ? (
                      <ExerciseEditor
                        exercise={e}
                        first={ei === 0}
                        last={ei === s.exercises.length - 1}
                        onChange={(patch) => change((d) => Object.assign(d.sessions[si].exercises[ei], patch))}
                        onMove={(dir) =>
                          change((d) => {
                            const list = d.sessions[si].exercises;
                            [list[ei], list[ei + dir]] = [list[ei + dir], list[ei]];
                          })
                        }
                        onRemove={() => {
                          setOpen(null);
                          change((d) => d.sessions[si].exercises.splice(ei, 1));
                        }}
                      />
                    ) : null}
                  </View>
                );
              })}

              <Pressable accessibilityRole="button" onPress={() => addExercise(si)} style={styles.addRow} hitSlop={4}>
                <Icon name="plus" size={16} color={colors.accent} />
                <Text variant="callout" tone="accent">
                  Übung
                </Text>
              </Pressable>
            </View>
          );
        })}

        {draft.sessions.length < 7 ? (
          <Button
            title="Einheit hinzufügen"
            icon="plus"
            variant="secondary"
            onPress={() => change((d) => d.sessions.push({ name: nextSessionName(d), exercises: [] }))}
          />
        ) : null}

        {error ? (
          <Text variant="callout" tone="danger" align="center">
            {error}
          </Text>
        ) : null}
        <Button title="Plan speichern" onPress={save} />
        {id ? (
          <Pressable accessibilityRole="button" onPress={() => setConfirmDelete(true)} style={styles.delete}>
            <Text variant="callout" tone="danger">
              Plan beenden
            </Text>
          </Pressable>
        ) : null}
      </ScrollView>

      <Sheet
        visible={confirmDelete}
        onClose={() => setConfirmDelete(false)}
        title="Plan beenden?"
        message="Der Plan verschwindet aus Heute und Training. Deine gemachten Trainings bleiben im Verlauf."
        actions={[
          {
            label: 'Plan beenden',
            tone: 'danger',
            onPress: async () => {
              setConfirmDelete(false);
              if (id) await deletePlan(db, id);
              closeAllModals('/training');
            },
          },
        ]}
      />
    </KeyboardAvoidingView>
  );
}

function ExerciseEditor({
  exercise,
  first,
  last,
  onChange,
  onMove,
  onRemove,
}: {
  exercise: DraftExercise;
  first: boolean;
  last: boolean;
  onChange: (patch: Partial<DraftExercise>) => void;
  onMove: (dir: -1 | 1) => void;
  onRemove: () => void;
}) {
  return (
    <View style={styles.editor}>
      <Stepper label="Sätze" value={exercise.sets} min={1} max={10} onChange={(sets) => onChange({ sets })} />
      <Stepper
        label="Wdh. von"
        value={exercise.repMin}
        min={1}
        max={exercise.repMax}
        onChange={(repMin) => onChange({ repMin })}
      />
      <Stepper label="bis" value={exercise.repMax} min={exercise.repMin} max={50} onChange={(repMax) => onChange({ repMax })} />
      <View style={styles.editorActions}>
        <SmallButton icon="up" label="Nach oben" disabled={first} onPress={() => onMove(-1)} />
        <SmallButton icon="down" label="Nach unten" disabled={last} onPress={() => onMove(1)} />
        <View style={{ flex: 1 }} />
        <Pressable accessibilityRole="button" onPress={onRemove} hitSlop={8}>
          <Text variant="callout" tone="danger">
            Entfernen
          </Text>
        </Pressable>
      </View>
    </View>
  );
}

function Stepper({ label, value, min, max, onChange }: { label: string; value: number; min: number; max: number; onChange: (v: number) => void }) {
  const set = (v: number) => {
    if (v < min || v > max) return;
    haptic.select();
    onChange(v);
  };
  return (
    <View style={styles.stepper}>
      <Text variant="callout" tone="muted" style={{ flex: 1 }}>
        {label}
      </Text>
      <SmallButton icon="minus" label={`${label} weniger`} disabled={value <= min} onPress={() => set(value - 1)} />
      <Text variant="headline" style={styles.stepValue}>
        {value}
      </Text>
      <SmallButton icon="plus" label={`${label} mehr`} disabled={value >= max} onPress={() => set(value + 1)} />
    </View>
  );
}

function SmallButton({ icon, label, disabled, onPress }: { icon: 'plus' | 'minus' | 'up' | 'down'; label: string; disabled?: boolean; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      disabled={disabled}
      hitSlop={6}
      onPress={onPress}
      style={({ pressed }) => [styles.small, disabled && { opacity: 0.3 }, pressed && { opacity: 0.6 }]}>
      <Icon name={icon} size={14} color={colors.text} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  content: { padding: space.lg, paddingBottom: 80, gap: space.lg },
  nameInput: {
    fontSize: 22,
    fontFamily: fontFamily('display', '700'), fontWeight: 'normal',
    color: colors.text,
    paddingVertical: space.sm,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  session: {
    backgroundColor: colors.glass,
    borderRadius: radius.card,
    borderCurve: 'continuous',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    paddingHorizontal: space.lg,
    paddingVertical: space.md,
    gap: 2,
  },
  sessionHead: { flexDirection: 'row', alignItems: 'center', gap: space.md, marginBottom: space.xs },
  sessionName: { flex: 1, minWidth: 0, fontSize: 17, fontFamily: fontFamily('body', '600'), fontWeight: 'normal', color: areas.training.color, paddingVertical: 4 },
  // Trennlinien gehen bis an den Kartenrand (negativer Rand gleicht das Kartenpolster aus).
  exercise: {
    borderTopWidth: StyleSheet.hairlineWidth * 2,
    borderTopColor: colors.separator,
    marginHorizontal: -space.lg,
    paddingHorizontal: space.lg,
  },
  exerciseRow: { flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: 44 },
  scheme: { color: colors.textMuted, fontVariant: ['tabular-nums'] },
  editor: { gap: space.sm, paddingBottom: space.md },
  editorActions: { flexDirection: 'row', alignItems: 'center', gap: space.sm, marginTop: 2 },
  stepper: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  stepValue: { minWidth: 28, textAlign: 'center', fontVariant: ['tabular-nums'] },
  small: { width: 32, height: 32, borderRadius: 16, backgroundColor: colors.surface2, alignItems: 'center', justifyContent: 'center' },
  addRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    minHeight: 44,
    borderTopWidth: StyleSheet.hairlineWidth * 2,
    borderTopColor: colors.separator,
    marginHorizontal: -space.lg,
    paddingHorizontal: space.lg,
  },
  delete: { alignItems: 'center', paddingVertical: space.sm },
});
