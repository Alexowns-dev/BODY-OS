import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { Button, Card, EmptyState, Icon, Screen, Sheet, Text } from '@/components/ui';
import { useDb } from '@/db';
import { getPlan } from '@/db/plan';
import { deleteTemplate, listTemplates, type TemplateSummary } from '@/db/templates';
import { getActiveWorkoutId, getWorkout, listWorkouts, startWorkout } from '@/db/workouts';
import { formatDuration, formatKg } from '@/domain/training';
import { formatDayShort, formatTime } from '@/lib/date';
import { useLoad } from '@/lib/use-load';
import { areas, colors, radius, space } from '@/theme/tokens';

export default function TrainingScreen() {
  const db = useDb();
  const [templateSheet, setTemplateSheet] = useState<TemplateSummary | null>(null);

  const { data, reload } = useLoad(async () => {
    const activeId = await getActiveWorkoutId(db);
    const [active, templates, history, plan] = await Promise.all([
      activeId ? getWorkout(db, activeId) : null,
      listTemplates(db),
      listWorkouts(db, { limit: 20 }),
      getPlan(db),
    ]);
    return { active, templates, history, plan };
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
      ) : null}

      {data?.plan ? (
        <>
          <View style={styles.planHead}>
            <Text variant="overline" tone="muted" style={{ flex: 1 }} numberOfLines={1}>
              Dein Plan · {data.plan.name}
            </Text>
            <Pressable
              accessibilityRole="button"
              hitSlop={8}
              onPress={() => router.push({ pathname: '/plan-bearbeiten', params: { id: data.plan!.id } })}>
              <Text variant="callout" tone="accent">
                Bearbeiten
              </Text>
            </Pressable>
          </View>
          {data.plan.sessions.map((p) => {
            const next = p.templateId === data.plan!.next.templateId;
            return (
              <Pressable
                key={p.templateId}
                accessibilityRole="button"
                accessibilityLabel={`${p.name} starten`}
                disabled={!!data.active}
                onPress={() => start(p.templateId)}
                style={({ pressed }) => [
                  styles.template,
                  next && styles.next,
                  data.active && { opacity: 0.5 },
                  pressed && styles.pressed,
                ]}>
                <View style={styles.templateMain}>
                  <View style={styles.titleRow}>
                    <Text variant="headline">{p.name}</Text>
                    {next ? (
                      <View style={styles.nextPill}>
                        <Text variant="caption" style={{ color: areas.training.color }}>
                          Als Nächstes
                        </Text>
                      </View>
                    ) : null}
                  </View>
                  <Text variant="caption" tone="muted" numberOfLines={2}>
                    {p.exerciseNames.join(' · ')}
                  </Text>
                </View>
                <View style={[styles.play, !next && styles.playQuiet]}>
                  <Icon name="play" size={16} color={next ? colors.onAccent : colors.textMuted} />
                </View>
              </Pressable>
            );
          })}
          <Pressable accessibilityRole="button" onPress={() => router.push('/plaene')} style={styles.switch} hitSlop={4}>
            <Text variant="callout" tone="muted">
              Anderen Plan wählen oder neu erstellen
            </Text>
            <Icon name="chevron" size={12} color={colors.textFaint} />
          </Pressable>
        </>
      ) : data ? (
        <Card label="Trainingsplan" icon="plan" area="training">
          <Text variant="headline">Mit Plan trainierst du gezielter</Text>
          <Text variant="callout" tone="muted">
            Feste Übungen und Wiederholungsziele – die Gewichte steigen automatisch mit. Verpasste Tage verschieben einfach die Reihenfolge.
          </Text>
          <View style={styles.choices}>
            <View style={{ flex: 1 }}>
              <Button title="Plan wählen" onPress={() => router.push('/plaene')} />
            </View>
            <View style={{ flex: 1 }}>
              <Button title="Selbst erstellen" variant="secondary" onPress={() => router.push('/plan-bearbeiten')} />
            </View>
          </View>
        </Card>
      ) : null}

      {data && !data.active ? (
        <Button
          title={data.plan ? 'Freies Training' : 'Leeres Training starten'}
          variant={data.plan ? 'secondary' : 'primary'}
          icon={data.plan ? 'plus' : 'play'}
          onPress={() => start()}
        />
      ) : null}

      {data?.templates.length ? (
        <>
          <SectionTitle>Eigene Vorlagen</SectionTitle>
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
  next: { borderColor: areas.training.color },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  nextPill: { paddingHorizontal: space.sm, paddingVertical: 2, borderRadius: radius.pill, backgroundColor: areas.training.soft },
  playQuiet: { backgroundColor: colors.surface2 },
  planHead: { flexDirection: 'row', alignItems: 'center', gap: space.md, marginTop: space.md, marginHorizontal: space.xs },
  choices: { flexDirection: 'row', gap: space.sm, marginTop: space.sm },
  switch: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingVertical: space.sm },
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
