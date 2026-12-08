import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { Button, Card, EmptyState, Group, Icon, Row, Screen, Sheet, SkeletonList, Text, type IconName } from '@/components/ui';
import { useDb } from '@/db';
import { getPlan } from '@/db/plan';
import { deleteTemplate, listTemplates, type TemplateSummary } from '@/db/templates';
import { watchDataFor } from '@/db/watch';
import { getActiveWorkoutId, getWorkout, listWorkouts, startWorkout } from '@/db/workouts';
import { useHealthSettings } from '@/features/health-settings';
import { formatDayShort, formatTime } from '@/lib/date';
import { haptic } from '@/lib/haptics';
import { useLoad } from '@/lib/use-load';
import { areas, colors, space } from '@/theme/tokens';

/** So viele Einheiten zeigt der Verlauf, bevor „Alle anzeigen“ kommt. */
const HISTORY_PREVIEW = 3;

export default function TrainingScreen() {
  const db = useDb();
  const [templateSheet, setTemplateSheet] = useState<TemplateSummary | null>(null);
  const [allHistory, setAllHistory] = useState(false);

  const { lastSyncAt } = useHealthSettings();
  const { data, reload } = useLoad(async () => {
    const activeId = await getActiveWorkoutId(db);
    const [active, templates, history, plan] = await Promise.all([
      activeId ? getWorkout(db, activeId) : null,
      listTemplates(db),
      listWorkouts(db, { limit: 20 }),
      getPlan(db),
    ]);
    const watch = await watchDataFor(
      db,
      history.map((w) => w.id),
    );
    return { active, templates, history, plan, watch };
  }, lastSyncAt ?? '');

  const open = (id: string) => router.push({ pathname: '/einheit/[id]', params: { id } });
  const start = async (templateId?: string) => open(await startWorkout(db, { templateId }));

  const busy = !!data?.active;
  const plan = data?.plan ?? null;
  const next = plan?.next ?? null;
  const others = plan ? plan.sessions.filter((s) => s.templateId !== next?.templateId) : [];
  const history = data ? (allHistory ? data.history : data.history.slice(0, HISTORY_PREVIEW)) : [];

  return (
    <Screen title="Training" area="training">
      {!data ? <SkeletonList heights={[170, 150, 110]} /> : null}

      {data?.active ? (
        <Card label="Läuft gerade" icon="timer" area="training" glow>
          <Text variant="title" style={styles.heroTitle} numberOfLines={2}>
            {data.active.title}
          </Text>
          <View style={styles.meta}>
            <MetaItem icon="timer" text={`seit ${formatTime(new Date(data.active.startedAt))} Uhr`} />
            <MetaItem
              icon="checkCircle"
              text={`${data.active.exercises.flatMap((e) => e.sets).filter((s) => s.completed).length} Sätze erledigt`}
            />
          </View>
          <Button title="Weiter trainieren" icon="play" variant="light" sheen onPress={() => open(data.active!.id)} />
        </Card>
      ) : null}

      {/* Die nächste Einheit ist die eine Entscheidung auf diesem Screen – groß, ruhig, ein Knopf. */}
      {plan && next ? (
        <Card label="Als Nächstes" icon="training" area="training" glow style={busy && styles.dimmed}>
          <Text variant="title" style={styles.heroTitle} numberOfLines={2}>
            {next.name}
          </Text>
          <View style={styles.meta}>
            <MetaItem icon="timer" text={`ca. ${next.minutes} Min`} />
            <MetaItem
              icon="list"
              text={`${next.exerciseNames.length} ${next.exerciseNames.length === 1 ? 'Übung' : 'Übungen'}`}
            />
          </View>
          <Button title="Starten" icon="play" variant="light" sheen disabled={busy} onPress={() => start(next.templateId)} />
        </Card>
      ) : data && !busy ? (
        <Card label="Trainingsplan" icon="plan" area="training" glow>
          <Text variant="headline">Mit Plan trainierst du gezielter</Text>
          <Text variant="callout" tone="muted">
            Feste Übungen, die Gewichte steigen automatisch mit. Verpasste Tage verschieben nur die Reihenfolge.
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

      {plan && next ? (
        <Group
          title={plan.name}
          action={{
            label: 'Bearbeiten',
            onPress: () => router.push({ pathname: '/plan-bearbeiten', params: { id: plan.id } }),
          }}>
          {others.map((s) => (
            <ItemRow
              key={s.templateId}
              title={s.name}
              meta={`${s.minutes} Min`}
              accessibilityLabel={`${s.name} starten`}
              disabled={busy}
              trailing="play"
              onPress={() => start(s.templateId)}
            />
          ))}
        </Group>
      ) : null}

      {data ? (
        <Group>
          {!busy ? <Row icon="plus" area="training" label="Freies Training" value="" onPress={() => start()} /> : null}
          <Row icon="list" area="training" label="Alle Übungen" value="" onPress={() => router.push('/uebungen')} />
          {plan ? <Row icon="plan" area="training" label="Plan wechseln" value="" onPress={() => router.push('/plaene')} /> : null}
        </Group>
      ) : null}

      {data?.templates.length ? (
        <Group title="Eigene Vorlagen">
          {data.templates.map((t) => (
            <ItemRow
              key={t.id}
              title={t.name}
              meta={`${t.exerciseNames.length} ${t.exerciseNames.length === 1 ? 'Übung' : 'Übungen'}`}
              accessibilityLabel={`${t.name} starten`}
              accessibilityHint="Startet ein Training mit dieser Vorlage. Lange drücken für Optionen."
              disabled={busy}
              trailing="play"
              onPress={() => start(t.id)}
              onLongPress={() => setTemplateSheet(t)}
            />
          ))}
        </Group>
      ) : null}

      {data && data.history.length === 0 ? (
        <Card label="Verlauf" icon="history" area="training">
          <EmptyState
            area="training"
            icon="history"
            title="Noch keine Einheit"
            message="Nach deinem ersten Training steht hier jede Einheit."
          />
        </Card>
      ) : null}
      {history.length > 0 ? (
        <Group
          title="Verlauf"
          action={
            data && data.history.length > HISTORY_PREVIEW
              ? { label: allHistory ? 'Weniger' : 'Alle anzeigen', onPress: () => setAllHistory((v) => !v) }
              : undefined
          }>
          {history.map((w) => (
            <ItemRow
              key={w.id}
              title={w.title}
              meta={formatDayShort(new Date(w.startedAt))}
              pulse={data?.watch.get(w.id)?.hrAvg ?? null}
              trailing="chevron"
              onPress={() => router.push({ pathname: '/verlauf/[id]', params: { id: w.id } })}
            />
          ))}
        </Group>
      ) : null}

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

/** Kleine Angabe mit Symbol in Trainingsfarbe, z. B. „ca. 45 Min“. */
function MetaItem({ icon, text }: { icon: IconName; text: string }) {
  return (
    <View style={styles.metaItem}>
      <Icon name={icon} size={15} color={areas.training.color} />
      <Text variant="callout" tone="muted" style={styles.metaText}>
        {text}
      </Text>
    </View>
  );
}

/** Listenzeile: Titel links, eine knappe Angabe rechts, dahinter ein leises Symbol. */
function ItemRow({
  title,
  meta,
  pulse = null,
  trailing,
  onPress,
  onLongPress,
  disabled,
  accessibilityLabel,
  accessibilityHint,
}: {
  title: string;
  meta: string;
  /** Ø Puls aus der Apple Watch, falls eine lief. */
  pulse?: number | null;
  trailing: 'play' | 'chevron';
  onPress: () => void;
  onLongPress?: () => void;
  disabled?: boolean;
  accessibilityLabel?: string;
  accessibilityHint?: string;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityHint={accessibilityHint}
      disabled={disabled}
      onPress={() => {
        haptic.select();
        onPress();
      }}
      onLongPress={onLongPress}
      style={({ pressed }) => [styles.row, disabled && styles.dimmed, pressed && styles.pressed]}>
      <Text variant="body" numberOfLines={1} style={styles.rowTitle}>
        {title}
      </Text>
      {pulse !== null ? (
        <View style={styles.pulse} accessibilityLabel={`Durchschnittspuls ${Math.round(pulse)}`}>
          <Icon name="heart" size={10} color={colors.danger} />
          <Text variant="caption" tone="muted" style={styles.tabular}>
            {Math.round(pulse)}
          </Text>
        </View>
      ) : null}
      <Text variant="callout" tone="muted" numberOfLines={1}>
        {meta}
      </Text>
      {trailing === 'play' ? (
        <View style={styles.play}>
          <Icon name="play" size={13} color={colors.text} />
        </View>
      ) : (
        <Icon name="chevron" size={13} color={colors.textFaint} />
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  heroTitle: { fontSize: 30, lineHeight: 33, letterSpacing: -0.9, marginTop: 8 },
  meta: { flexDirection: 'row', alignItems: 'center', gap: 14, marginBottom: 12 },
  metaItem: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  metaText: { fontSize: 14 },
  choices: { flexDirection: 'row', gap: space.sm, marginTop: space.sm },
  dimmed: { opacity: 0.5 },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: 52, paddingHorizontal: space.lg },
  rowTitle: { flex: 1 },
  pulse: { flexDirection: 'row', alignItems: 'center', gap: 3 },
  tabular: { fontVariant: ['tabular-nums'] },
  pressed: { backgroundColor: colors.surfacePressed },
  play: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: colors.surface2,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
