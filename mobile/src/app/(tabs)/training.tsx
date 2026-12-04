import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { Button, Card, EmptyState, Icon, Screen, Sheet, Text } from '@/components/ui';
import { useDb } from '@/db';
import { deleteTemplate, listTemplates, type TemplateSummary } from '@/db/templates';
import { getActiveWorkoutId, getWorkout, listWorkouts, startWorkout } from '@/db/workouts';
import { formatDuration, formatKg } from '@/domain/training';
import { formatDayShort, formatTime } from '@/lib/date';
import { useLoad } from '@/lib/use-load';
import { colors, radius, space } from '@/theme/tokens';

export default function TrainingScreen() {
  const db = useDb();
  const [templateSheet, setTemplateSheet] = useState<TemplateSummary | null>(null);

  const { data, reload } = useLoad(async () => {
    const activeId = await getActiveWorkoutId(db);
    const [active, templates, history] = await Promise.all([
      activeId ? getWorkout(db, activeId) : null,
      listTemplates(db),
      listWorkouts(db, { limit: 20 }),
    ]);
    return { active, templates, history };
  });

  const open = (id: string) => router.push({ pathname: '/einheit/[id]', params: { id } });
  const start = async (templateId?: string) => open(await startWorkout(db, { templateId }));

  return (
    <Screen title="Training" area="training">
      {data?.active ? (
        <Card label="Läuft gerade" icon="timer" area="training">
          <Text variant="title">{data.active.title}</Text>
          <Text variant="callout" tone="muted">
            Gestartet {formatTime(new Date(data.active.startedAt))} Uhr ·{' '}
            {data.active.exercises.flatMap((e) => e.sets).filter((s) => s.completed).length} Sätze erledigt
          </Text>
          <View style={{ marginTop: space.sm }}>
            <Button title="Weiter trainieren" icon="play" onPress={() => open(data.active!.id)} />
          </View>
        </Card>
      ) : (
        <Button title="Leeres Training starten" icon="play" onPress={() => start()} />
      )}

      {data?.templates.length ? (
        <>
          <SectionTitle>Vorlagen</SectionTitle>
          {data.templates.map((t) => (
            // Geschwister statt verschachtelter Buttons (im Web ungültiges HTML).
            <View key={t.id} style={[styles.template, data.active && { opacity: 0.5 }]}>
              <Pressable
                accessibilityRole="button"
                accessibilityHint="Startet ein Training mit dieser Vorlage"
                disabled={!!data.active}
                onPress={() => start(t.id)}
                onLongPress={() => setTemplateSheet(t)}
                style={({ pressed }) => [styles.templateMain, pressed && { opacity: 0.7 }]}>
                <Text variant="headline">{t.name}</Text>
                <Text variant="caption" tone="muted" numberOfLines={2}>
                  {t.exerciseNames.join(' · ')}
                </Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`Optionen für ${t.name}`}
                hitSlop={10}
                onPress={() => setTemplateSheet(t)}>
                <Icon name="more" size={20} color={colors.textMuted} />
              </Pressable>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`${t.name} starten`}
                disabled={!!data.active}
                hitSlop={8}
                onPress={() => start(t.id)}
                style={({ pressed }) => [styles.play, pressed && { opacity: 0.7 }]}>
                <Icon name="play" size={16} color={colors.onAccent} />
              </Pressable>
            </View>
          ))}
        </>
      ) : null}

      <SectionTitle>Verlauf</SectionTitle>
      {data && data.history.length === 0 ? (
        <Card>
          <EmptyState
            area="training"
            icon="history"
            title="Noch keine Einheit"
            message="Nach deinem ersten Training findest du hier jede Einheit. Speichere sie als Vorlage, um sie mit einem Tap zu wiederholen."
          />
        </Card>
      ) : null}
      {data?.history.map((w) => (
        <Pressable
          key={w.id}
          accessibilityRole="button"
          onPress={() => router.push({ pathname: '/verlauf/[id]', params: { id: w.id } })}
          style={({ pressed }) => [styles.historyRow, pressed && styles.pressed]}>
          <View style={{ flex: 1, gap: 2 }}>
            <Text variant="headline">{w.title}</Text>
            <Text variant="caption" tone="muted">
              {formatDayShort(new Date(w.startedAt))} · {formatDuration(w.durationS)} · {w.setCount} Sätze
              {w.volumeKg > 0 ? ` · ${formatKg(Math.round(w.volumeKg))} kg` : ''}
            </Text>
          </View>
          <Icon name="chevron" size={14} color={colors.textFaint} />
        </Pressable>
      ))}

      <Pressable
        accessibilityRole="button"
        onPress={() => router.push('/uebungen')}
        style={({ pressed }) => [styles.historyRow, pressed && styles.pressed]}>
        <Icon name="list" size={18} color={colors.textMuted} />
        <Text variant="body" style={{ flex: 1 }}>
          Alle Übungen
        </Text>
        <Icon name="chevron" size={14} color={colors.textFaint} />
      </Pressable>

      <Sheet
        visible={!!templateSheet}
        onClose={() => setTemplateSheet(null)}
        title={templateSheet?.name}
        actions={[
          {
            label: 'Vorlage löschen',
            tone: 'danger',
            onPress: async () => {
              if (templateSheet) await deleteTemplate(db, templateSheet.id);
              setTemplateSheet(null);
              reload();
            },
          },
        ]}
      />
    </Screen>
  );
}

function SectionTitle({ children }: { children: string }) {
  return (
    <Text variant="overline" tone="muted" style={styles.section}>
      {children}
    </Text>
  );
}

const styles = StyleSheet.create({
  section: { marginTop: space.md, marginLeft: space.xs },
  template: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingRight: space.lg,
    borderRadius: radius.card,
    backgroundColor: colors.surface,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
  },
  templateMain: { flex: 1, gap: 2, padding: space.lg, paddingRight: 0 },
  play: {
    width: 36,
    height: 36,
    borderRadius: radius.pill,
    backgroundColor: colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  historyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingVertical: space.md,
    paddingHorizontal: space.lg,
    borderRadius: radius.card,
    backgroundColor: colors.surface,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
  },
  pressed: { backgroundColor: colors.surfacePressed },
});
