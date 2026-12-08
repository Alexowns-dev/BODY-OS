import { router, useFocusEffect, type Href } from 'expo-router';
import { Fragment, useCallback, useEffect, useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import Animated, { FadeInDown, LinearTransition } from 'react-native-reanimated';

import { Rings } from '@/components/charts/Rings';
import { Sparkline } from '@/components/charts/Sparkline';
import { ClockProvider, useDesignClock } from '@/components/home/design-clock';
import { DesignGraphic, lighten, vivid } from '@/components/home/DesignGraphic';
import { BAR_KIND, DesignLegendRow } from '@/components/home/DesignLegend';
import { DesignSheet } from '@/components/home/DesignSheet';
import { CARD_META } from '@/components/home/card-meta';
import { HomeEditor } from '@/components/home/HomeEditor';
import { Card, HeroDivider, Icon, Screen, SkeletonList, Text } from '@/components/ui';
import { useDb } from '@/db';
import type { PlanSessionInfo } from '@/db/plan';
import { takeSupplement, untakeSupplement, type Supplement } from '@/db/supplements';
import { startWorkout } from '@/db/workouts';
import { COMEBACK_WEEKS } from '@/domain/comeback';
import { formatSleep } from '@/domain/health';
import type { HomeCard } from '@/domain/home-cards';
import { formatKcal, MEALS, type Meal } from '@/domain/nutrition';
import { formatDurationShort } from '@/domain/training';
import { isGoalRing, ringDetail, ringView, type RingDetail, type RingInput, type RingView } from '@/domain/rings';
import { formatSigned, formatWeight } from '@/domain/weight';
import { setHomeCards, useHomeCards } from '@/features/home-cards';
import {
  openDesignSheet,
  previewInput,
  replayHomeDesign,
  setPreviewMode,
  useHomeDesign,
  type HomeDesign,
} from '@/features/home-design';
import { RING_COLOR, useRingSettings } from '@/features/ring-settings';
import { needsWelcome } from '@/features/first-run';
import { useHealthSettings } from '@/features/health-settings';
import { loadToday, type TodayData } from '@/features/today';
import { formatDayLong, formatDayShort, formatMonthRange, fromDayKey, toDayKey } from '@/lib/date';
import { haptic } from '@/lib/haptics';
import { kv } from '@/lib/kv';
import { useLoad } from '@/lib/use-load';
import { areas, colors, radius, space, withAlpha } from '@/theme/tokens';

/** Farbe je Kennzahl – gleiche Farbe in Ring, Legende und Essen-Tab. */
const TONE: Record<RingView['tone'], string> = { ...RING_COLOR, over: colors.warn };

const HREF: Record<RingView['metric'], Href> = {
  kcal: '/essen',
  protein: '/essen',
  carbs: '/essen',
  fat: '/essen',
  fiber: '/essen',
  training: '/training',
  sleep: '/schlaf',
  steps: '/einstellungen/apple-health',
};

/** Dezentes, gestaffeltes Einblenden der Karten beim ersten Öffnen. */
function Reveal({ i, children }: { i: number; children: ReactNode }) {
  // `layout`: klappen die Ringe auf, gleiten die Karten weich nach unten statt zu springen.
  return (
    <Animated.View entering={FadeInDown.duration(420).delay(80 + i * 60)} layout={LinearTransition.duration(420)}>
      {children}
    </Animated.View>
  );
}

export default function TodayScreen() {
  const db = useDb();
  // Nach jedem Abgleich mit Apple Health neu laden (Schritte, Schlaf).
  const { lastSyncAt } = useHealthSettings();
  const { data, reload } = useLoad(() => loadToday(db), lastSyncAt ?? '');
  const cards = useHomeCards();
  const [editing, setEditing] = useState(false);
  const [dragging, setDragging] = useState(false);

  // Wer den Tab verlässt, beendet das Anpassen – beim Zurückkommen ist „Heute“ wieder normal.
  useFocusEffect(
    useCallback(
      () => () => {
        setEditing(false);
        setDragging(false);
      },
      [],
    ),
  );
  const edit = () => {
    haptic.impact();
    setEditing(true);
  };

  // Design-Auswahl aus dem Profil: öffnet hier, sobald das Profil zu ist – so sieht man den Bereich dahinter live.
  const { pendingSheet } = useHomeDesign();
  useFocusEffect(
    useCallback(() => {
      if (!pendingSheet) return;
      const timer = setTimeout(openDesignSheet, 450);
      return () => clearTimeout(timer);
    }, [pendingSheet]),
  );

  // Solange gar nichts eingetragen ist: erst das Willkommen-Fenster, damit Ziele und Coach etwas haben.
  // Bei jedem Zurückkommen auf „Heute“ geprüft – z. B. nach „Wiederherstellen“ ohne Sicherung.
  useFocusEffect(
    useCallback(() => {
      let active = true;
      needsWelcome(db)
        .then((need) => {
          if (need && active) router.push({ pathname: '/profil', params: { start: '1' } });
        })
        .catch(() => undefined);
      return () => {
        active = false;
      };
    }, [db]),
  );

  return (
    <Screen title="Heute" area="today" eyebrow={formatDayLong(new Date())} showSettings scrollEnabled={!dragging}>
      {data ? (
        <>
          <DayRings d={data} />
          <HeroDivider area="today" afterOpen />
          <DesignSheet />
          {editing ? (
            <HomeEditor cards={cards} onChange={setHomeCards} onDone={() => setEditing(false)} onDragging={setDragging} />
          ) : (
            <>
              {/* Ein laufendes Training steht immer oben – das lässt sich nicht wegräumen. */}
              {data.activeWorkoutId ? (
                <Reveal i={1}>
                  <ActiveWorkout id={data.activeWorkoutId} />
                </Reveal>
              ) : null}
              {cards
                .filter((id) => isVisible(id, data))
                .map((id, i) => (
                  <Reveal key={id} i={i + 2}>
                    <HomeCardView id={id} d={data} onEdit={edit} reload={reload} />
                  </Reveal>
                ))}
              <Pressable
                accessibilityRole="button"
                accessibilityHint="Karten verschieben, entfernen und hinzufügen"
                onPress={edit}
                hitSlop={8}
                style={({ pressed }) => [styles.editLink, pressed && { opacity: 0.6 }]}>
                <Icon name="edit" size={13} color={colors.textFaint} />
                <Text variant="caption" tone="faint">
                  Karten anpassen
                </Text>
              </Pressable>
            </>
          )}
        </>
      ) : (
        <SkeletonList heights={[180, 130, 84]} />
      )}
    </Screen>
  );
}

/** Karten ohne Inhalt bleiben weg (z. B. „Nächste Einheit“, wenn heute schon trainiert wurde). */
function isVisible(id: HomeCard, d: TodayData): boolean {
  if (id === 'training') return !d.activeWorkoutId && !!d.nextSession && !d.trainedToday;
  if (id === 'lastWorkout') return d.lastWorkout !== null;
  return true;
}

function HomeCardView({ id, d, onEdit, reload }: { id: HomeCard; d: TodayData; onEdit: () => void; reload: () => void }) {
  switch (id) {
    case 'coach':
      return <BriefCard d={d} onEdit={onEdit} />;
    case 'training':
      return d.nextSession ? <NextSession session={d.nextSession} onEdit={onEdit} /> : null;
    case 'weight':
      return <WeightCard d={d} onEdit={onEdit} />;
    case 'comeback':
      return <ComebackCard d={d} onEdit={onEdit} />;
    case 'meals':
      return <MealsCard d={d} onEdit={onEdit} />;
    case 'supplements':
      // Neu aufbauen, wenn sich die Einnahmen ändern – so gilt nie ein veralteter Haken.
      return (
        <SupplementsCard
          key={d.supplements.map((s) => `${s.id}:${s.takenOnDay ? 1 : 0}`).join()}
          items={d.supplements}
          day={d.day}
          onEdit={onEdit}
          reload={reload}
        />
      );
    case 'lastWorkout':
      return d.lastWorkout ? <LastWorkoutCard w={d.lastWorkout} onEdit={onEdit} /> : null;
    case 'recovery':
      return <RecoveryCard d={d} onEdit={onEdit} />;
  }
}

/** Goldener Schnitt: Ring : Legende ≈ 1 : 1,618 der Breite. */
const PHI_MINOR = 0.382;

const CELEBRATED_KEY = 'rings.celebrated';

/** Feine Linie zwischen Ringen und Kacheln, die zu den Rändern hin ausblendet – trennt, ohne zu rahmen. */
/**
 * Die Ringe liegen direkt auf dem Hintergrund – das Erste, was du siehst. Auswahl im Profil.
 * Kleines Easter Egg: Antippen lässt alle Ringe kurz auf voll fahren (mit Vibration) und wieder zurück.
 */
function DayRings({ d }: { d: TodayData }) {
  const { width } = useWindowDimensions();
  const metrics = useRingSettings();
  const { design, preview, replay } = useHomeDesign();
  const [boost, setBoost] = useState(0);
  const inner = Math.min(width, 640) - space.lg * 2;
  const ringSize = Math.round(Math.max(112, Math.min(156, inner * PHI_MINOR)));
  const live: RingInput = {
    food: d.food,
    targets: d.targets,
    workoutsThisWeek: d.workoutsThisWeek,
    trainingGoal: d.trainingDays,
    trainedToday: d.trainedToday,
    sleepMinutes: d.sleepMinutes,
    sleepGoalMinutes: d.sleepGoalMinutes,
    steps: d.steps,
    stepsGoal: d.stepsGoal,
  };
  // Vorschau „Alles voll“ / „Überzogen“ aus der Design-Auswahl – nur angezeigt, nie gespeichert oder gefeiert.
  const input = previewInput(live, preview);
  const views = metrics.map((m) => ringView(m, input));
  const celebrate = useCelebration(preview === 'today' ? metrics.map((m) => ringDetail(m, input)) : []);
  const stroke = Math.round(ringSize * (views.length >= 4 ? 0.075 : views.length === 3 ? 0.095 : 0.11));
  if (design !== 'original') {
    return (
      <View>
        {preview !== 'today' ? <PreviewPill /> : null}
        <DesignHero key={`${design}-${preview}-${replay}`} design={design} views={views} size={ringSize} />
      </View>
    );
  }
  return (
    <View>
      {preview !== 'today' ? <PreviewPill /> : null}
      <View style={styles.hero}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Tagesringe"
          onPress={() => {
            haptic.select();
            setBoost((b) => b + 1);
            // Vibration genau dann, wenn die Ringe voll sind.
            setTimeout(() => haptic.success(), 400);
          }}>
          <Rings
            key={replay}
            size={ringSize}
            stroke={stroke}
            gap={3}
            boost={boost}
            rings={views.map((v) => ({
              progress: v.progress,
              color: TONE[v.tone],
              celebrate: celebrate.includes(v.metric),
              // Voll heißt nur bei Ziel-Ringen geschafft – Kalorien, KH und Fett sind Obergrenzen, dort leuchtet nichts.
              done: isGoalRing(v.metric) && v.progress >= 1,
            }))}
          />
        </Pressable>
        <View style={[styles.legend, views.length >= 4 && { gap: space.sm }]}>
          {views.map((v) => (
            <Legend key={v.metric} view={v} />
          ))}
        </View>
      </View>
    </View>
  );
}

/** Oberer Bereich in einem der neuen Designs: Grafik links, Werte mit passender Leiste rechts – gleiche Anordnung wie die Ringe. */
function DesignHero({ design, views, size }: { design: Exclude<HomeDesign, 'original'>; views: RingView[]; size: number }) {
  const clock = useDesignClock();
  const color = (v: RingView) => vivid(RING_COLOR[v.metric]);
  return (
    <ClockProvider clock={clock}>
      <View style={styles.hero}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Tagesziele – Animation neu starten"
          onPress={() => {
            haptic.select();
            replayHomeDesign();
          }}>
          <DesignGraphic
            design={design}
            size={size}
            items={views.map((v) => ({
              progress: v.progress,
              color: color(v),
              light: lighten(color(v), 0.6),
              goal: isGoalRing(v.metric),
            }))}
          />
        </Pressable>
        <View style={[styles.legend, views.length >= 4 && { gap: space.sm }]}>
          {views.map((v) => (
            <DesignLegendRow
              key={v.metric}
              view={v}
              kind={BAR_KIND[design]}
              color={color(v)}
              light={lighten(color(v), 0.6)}
              goal={isGoalRing(v.metric)}
              onPress={() => {
                haptic.select();
                router.push(HREF[v.metric]);
              }}
            />
          ))}
        </View>
      </View>
    </ClockProvider>
  );
}

/** Solange ein Vorschau-Stand aktiv ist: gut sichtbarer Hinweis, Antippen = zurück zu den echten Werten. */
function PreviewPill() {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="Vorschau beenden, echte Werte zeigen"
      hitSlop={8}
      onPress={() => {
        haptic.select();
        setPreviewMode('today');
      }}
      style={({ pressed }) => [styles.previewPill, pressed && { opacity: 0.7 }]}>
      <Text variant="caption" style={styles.previewText}>
        Vorschau
      </Text>
      <Icon name="close" size={11} color={colors.warn} />
    </Pressable>
  );
}

/**
 * Welche Ringe heute zum ersten Mal voll sind: genau einmal pro Tag und Ring
 * kurz aufleuchten lassen und spürbar einrasten.
 */
function useCelebration(details: RingDetail[]): string[] {
  const key = details
    .filter((x) => x.achieved)
    .map((x) => x.metric)
    .join(',');
  // Bei neuen Erfolgen einmal nachsehen, was heute schon gefeiert wurde (Muster „State bei Prop-Änderung anpassen“).
  const [seen, setSeen] = useState<{ key: string; fresh: string[] }>({ key: '', fresh: [] });
  if (seen.key !== key) {
    const today = toDayKey(new Date());
    const [day, list] = (kv.get(CELEBRATED_KEY) ?? '').split('|');
    const done = day === today && list ? list.split(',') : [];
    setSeen({ key, fresh: key ? key.split(',').filter((m) => !done.includes(m)) : [] });
  }
  useEffect(() => {
    if (seen.fresh.length === 0) return;
    const today = toDayKey(new Date());
    const [day, list] = (kv.get(CELEBRATED_KEY) ?? '').split('|');
    const done = day === today && list ? list.split(',') : [];
    kv.set(CELEBRATED_KEY, `${today}|${[...new Set([...done, ...seen.fresh])].join(',')}`);
    const timer = setTimeout(() => haptic.snap(), 950);
    return () => clearTimeout(timer);
  }, [seen]);
  return seen.fresh;
}

function Legend({ view }: { view: RingView }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${view.label}: ${view.value} ${view.suffix ?? ''}`}
      onPress={() => {
        haptic.select();
        router.push(HREF[view.metric]);
      }}
      style={({ pressed }) => [styles.legendRow, pressed && { opacity: 0.6 }]}>
      <View style={{ flex: 1 }}>
        <Text variant="metricSmall" numberOfLines={1} tone={view.missing ? 'faint' : 'default'}>
          {view.value}
          {view.suffix ? (
            <Text variant="callout" tone="muted">
              {' '}
              {view.suffix}
            </Text>
          ) : null}
        </Text>
        <Text variant="caption" tone="muted" numberOfLines={1}>
          {view.label}
        </Text>
        {/* Dünner Balken in Ringfarbe: der Stand auf einen Blick, auch ohne den Ring zu lesen. */}
        <View style={[styles.legendTrack, { backgroundColor: withAlpha(TONE[view.tone], 0.15) }]}>
          <View
            style={[
              styles.legendFill,
              { backgroundColor: TONE[view.tone], width: `${Math.round(Math.max(0, Math.min(1, view.progress)) * 100)}%` },
            ]}
          />
        </View>
      </View>
    </Pressable>
  );
}

/** Begrüßung plus ein Wochenmuster – die Tageszahlen stehen schon in den Ringen darüber. */
function BriefCard({ d, onEdit }: { d: TodayData; onEdit: () => void }) {
  return (
    <Card label="Coach" icon="coach" area="coach" glow onPress={() => router.push('/coach')} onLongPress={onEdit}>
      <Text variant="headline">{d.greeting}</Text>
      <Text variant="callout" style={styles.insight}>
        {d.insight.text}
      </Text>
    </Card>
  );
}

function ActiveWorkout({ id }: { id: string }) {
  return (
    <Card
      label="Training läuft"
      icon="timer"
      area="training"
      onPress={() => router.push({ pathname: '/einheit/[id]', params: { id } })}>
      <Text variant="headline">Weiter zu deinen Sätzen</Text>
    </Card>
  );
}

/** Nächste Einheit aus dem Plan – ein Tap startet sie. Kein „verpasst“: die Rotation wartet einfach. */
function NextSession({ session, onEdit }: { session: PlanSessionInfo; onEdit: () => void }) {
  const db = useDb();
  const start = async () => {
    haptic.impact();
    const id = await startWorkout(db, { templateId: session.templateId });
    router.push({ pathname: '/einheit/[id]', params: { id } });
  };
  return (
    <Card label="Nächste Einheit" icon="training" area="training" onLongPress={onEdit}>
      <View style={styles.sessionRow}>
        <View style={{ flex: 1, gap: 2 }}>
          <Text variant="headline">{session.name}</Text>
          <Text variant="caption" tone="muted" numberOfLines={1}>
            {session.exerciseNames.length} Übungen · ca. {session.minutes} Min
          </Text>
        </View>
        {/* Zarter grüner Hof: die Hauptaktion der Karte, ohne lauter zu werden. */}
        <View style={styles.playHalo}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`${session.name} starten`}
            hitSlop={8}
            onPress={start}
            style={({ pressed }) => [styles.play, pressed && { opacity: 0.7, transform: [{ scale: 0.96 }] }]}>
            <Icon name="play" size={18} color={colors.onAccent} />
          </Pressable>
        </View>
      </View>
    </Card>
  );
}

function WeightCard({ d, onEdit }: { d: TodayData; onEdit: () => void }) {
  const w = d.weight;
  const blue = areas.progress.color;
  if (!w) {
    return (
      <Card label="Gewicht" icon="scale" area="progress" onPress={() => router.push('/gewicht')} onLongPress={onEdit}>
        <Text variant="headline">Erste Messung eintragen</Text>
        <Text variant="callout" tone="muted">
          Morgens nach dem Aufstehen – daraus entsteht dein Trend.
        </Text>
      </Card>
    );
  }
  const goalText =
    d.goalWeightKg !== null
      ? `Ziel ${formatWeight(d.goalWeightKg)} kg${
          d.goalEtaDay ? ` · ca. ${formatMonthRange(fromDayKey(d.goalEtaDay), fromDayKey(d.goalEtaLateDay ?? d.goalEtaDay))}` : ''
        }`
      : null;
  return (
    <Card label="Gewicht" icon="scale" area="progress" onPress={() => router.push('/fortschritt')} onLongPress={onEdit}>
      <View style={styles.weightRow}>
        <Text variant="metricSmall">
          {formatWeight(w.trendKg)}
          <Text variant="callout" tone="muted">
            {' '}
            kg
          </Text>
        </Text>
        {w.perWeekKg !== null ? (
          <View style={[styles.pill, { backgroundColor: areas.progress.soft }]}>
            <Text variant="caption" style={{ color: blue }}>
              {formatSigned(w.perWeekKg)} kg/Woche
            </Text>
          </View>
        ) : null}
      </View>
      {d.weightSeries.length >= 2 ? <Sparkline values={d.weightSeries} color={blue} /> : null}
      {/* Nach dem Wiegen: Ausreißer gleich einordnen – sonst das Ziel. */}
      {d.weightNote ? (
        <Text variant="caption" tone="muted" style={{ lineHeight: 17 }}>
          {d.weightNote}
        </Text>
      ) : goalText ? (
        <Text variant="caption" tone="muted">
          {goalText}
        </Text>
      ) : null}
    </Card>
  );
}

function ComebackCard({ d, onEdit }: { d: TodayData; onEdit: () => void }) {
  const c = d.comeback;
  const active = c ? c.perWeek.filter((n) => n > 0).length : 0;
  return (
    <Card label="Comeback" icon="flag" area="today" onLongPress={onEdit}>
      <View style={styles.comebackHead}>
        <Text variant="headline">{c ? `Woche ${c.week} von ${COMEBACK_WEEKS}` : 'Startet mit dem ersten Training'}</Text>
        {c ? (
          <Text variant="caption" tone="muted">
            {active} {active === 1 ? 'Woche' : 'Wochen'} aktiv
          </Text>
        ) : null}
      </View>
      <View
        style={styles.weeks}
        accessible
        accessibilityLabel={c ? `Woche ${c.week} von ${COMEBACK_WEEKS}` : 'Noch nicht gestartet'}>
        {Array.from({ length: COMEBACK_WEEKS }, (_, i) => {
          const trained = (c?.perWeek[i] ?? 0) > 0;
          const current = c ? i === c.week - 1 : false;
          return <View key={i} style={[styles.week, trained && styles.weekDone, current && !trained && styles.weekNow]} />;
        })}
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  hero: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.xl,
    paddingTop: space.xs,
    paddingBottom: space.md,
  },
  legend: { flex: 1, gap: space.md },
  previewPill: {
    // Nur während der Vorschau: klein über dem Bereich, verdeckt weder Grafik noch Werte.
    alignSelf: 'flex-start',
    marginBottom: space.xs,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    height: 24,
    paddingHorizontal: 10,
    borderRadius: radius.pill,
    backgroundColor: colors.warnSoft,
  },
  previewText: { color: colors.warn, fontWeight: '700' },
  legendRow: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  // Endet auf Höhe des Karteninhalts (Kartenrand minus Innenabstand) – nicht ganz am Rand.
  legendTrack: { height: 3, borderRadius: 2, marginTop: 5, marginRight: space.lg, overflow: 'hidden' },
  legendFill: { height: 3, borderRadius: 2 },
  // Punkt sitzt mittig auf der ersten Textzeile (Zeilenhöhe 20 → 7 px Abstand bei 6 px Punkt).
  insight: { color: colors.textMuted, lineHeight: 21 },
  sessionRow: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  playHalo: { padding: 4, borderRadius: radius.pill, backgroundColor: colors.accentSoft },
  play: {
    width: 44,
    height: 44,
    borderRadius: radius.pill,
    backgroundColor: colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  weightRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.sm },
  pill: { paddingHorizontal: space.sm, paddingVertical: 4, borderRadius: radius.pill },
  comebackHead: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: space.sm },
  weeks: { flexDirection: 'row', gap: 4, marginTop: space.xs },
  week: { flex: 1, height: 6, borderRadius: radius.pill, backgroundColor: colors.border },
  weekDone: { backgroundColor: areas.today.color },
  weekNow: { backgroundColor: areas.today.soft, borderWidth: 1, borderColor: areas.today.color },
  editLink: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, alignSelf: 'center', paddingVertical: space.sm },
  mealGrid: { flexDirection: 'row', marginTop: space.xs },
  mealTile: { flex: 1, alignItems: 'center', gap: 4, paddingVertical: space.xs },
  mealAdd: {
    width: 22,
    height: 22,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.separator,
    borderStyle: 'dashed',
    alignItems: 'center',
    justifyContent: 'center',
  },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, marginTop: space.xs },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    maxWidth: '100%',
    minHeight: 36,
    paddingHorizontal: space.md,
    borderRadius: radius.pill,
    backgroundColor: colors.surface2,
  },
  chipOn: { backgroundColor: colors.accentSoft },
  metaRow: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  pulse: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  triple: { flexDirection: 'row', marginTop: space.xs },
  tripleItem: { flex: 1, alignItems: 'center', gap: 2 },
  tripleDivider: { width: StyleSheet.hairlineWidth * 2, backgroundColor: colors.separator },
  tabular: { fontVariant: ['tabular-nums'] },
});

/** Kurze Namen, damit vier Mahlzeiten nebeneinander passen. */
const MEAL_SHORT: Record<Meal, string> = { breakfast: 'Früh', lunch: 'Mittag', dinner: 'Abend', snack: 'Snacks' };

/** Vier Mahlzeiten nebeneinander: Kalorien, sonst ein Plus – antippen trägt direkt in diese Mahlzeit ein. */
function MealsCard({ d, onEdit }: { d: TodayData; onEdit: () => void }) {
  const tint = areas.food.color;
  return (
    // Ohne eigenes Antippen: Die vier Mahlzeiten sind die Knöpfe (verschachtelte Knöpfe erreicht VoiceOver nicht).
    <Card label={CARD_META.meals.label} icon="food" area="food" onLongPress={onEdit}>
      <View style={styles.mealGrid}>
        {MEALS.map((m) => {
          const v = d.meals[m.value];
          const has = v.count > 0;
          return (
            <Pressable
              key={m.value}
              accessibilityRole="button"
              accessibilityLabel={`${m.label}: ${has ? `${formatKcal(v.kcal)} kcal` : 'noch nichts'}. Eintragen`}
              onPress={() => {
                haptic.select();
                router.push({ pathname: '/essen-suche', params: { meal: m.value } });
              }}
              onLongPress={onEdit}
              delayLongPress={450}
              style={({ pressed }) => [styles.mealTile, pressed && { opacity: 0.55 }]}>
              <Icon name={m.value} size={15} color={has ? tint : colors.textFaint} />
              {has ? (
                <Text variant="headline" style={styles.tabular}>
                  {formatKcal(v.kcal)}
                </Text>
              ) : (
                <View style={styles.mealAdd}>
                  <Icon name="plus" size={13} color={colors.textMuted} />
                </View>
              )}
              <Text variant="caption" tone="muted">
                {MEAL_SHORT[m.value]}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </Card>
  );
}

/** Supplements direkt hier abhaken – ohne Zähler, nur Haken. */
function SupplementsCard({
  items,
  day,
  onEdit,
  reload,
}: {
  items: Supplement[];
  day: string;
  onEdit: () => void;
  reload: () => void;
}) {
  const db = useDb();
  // Sofort umschalten, gespeichert wird im Hintergrund (bei Fehler zurück).
  const [over, setOver] = useState<Record<string, boolean>>({});
  if (!items.length) {
    return (
      <Card label={CARD_META.supplements.label} icon="pill" area="food" onPress={() => router.push('/essen')} onLongPress={onEdit}>
        <Text variant="callout" tone="muted">
          Noch keine angelegt – im Essen-Tab unter den Mahlzeiten hinzufügen.
        </Text>
      </Card>
    );
  }
  const toggle = async (s: Supplement, on: boolean) => {
    if (on) haptic.select();
    else haptic.success();
    setOver((o) => ({ ...o, [s.id]: !on }));
    try {
      if (on) await untakeSupplement(db, s.id, day);
      else await takeSupplement(db, s.id, day);
      reload();
    } catch {
      setOver((o) => ({ ...o, [s.id]: on }));
    }
  };
  return (
    <Card label={CARD_META.supplements.label} icon="pill" area="food" onLongPress={onEdit}>
      <View style={styles.chips}>
        {items.map((s) => {
          const on = over[s.id] ?? s.takenOnDay !== null;
          return (
            <Pressable
              key={s.id}
              accessibilityRole="checkbox"
              aria-checked={on}
              accessibilityLabel={s.dose ? `${s.name}, ${s.dose}` : s.name}
              onPress={() => void toggle(s, on)}
              onLongPress={onEdit}
              delayLongPress={450}
              style={({ pressed }) => [styles.chip, on && styles.chipOn, pressed && { opacity: 0.7 }]}>
              <Icon name={on ? 'checkCircle' : 'circle'} size={16} color={on ? colors.accent : colors.textFaint} />
              <Text variant="callout" numberOfLines={1} style={{ flexShrink: 1 }}>
                {s.name}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </Card>
  );
}

/** Das letzte Training in einer Zeile – mit Puls, wenn die Watch dabei war. */
function LastWorkoutCard({ w, onEdit }: { w: NonNullable<TodayData['lastWorkout']>; onEdit: () => void }) {
  return (
    <Card
      label={CARD_META.lastWorkout.label}
      icon="history"
      area="training"
      onPress={() => router.push({ pathname: '/verlauf/[id]', params: { id: w.id } })}
      onLongPress={onEdit}>
      <View style={styles.sessionRow}>
        <Text variant="headline" numberOfLines={1} style={{ flex: 1 }}>
          {w.title}
        </Text>
        <Text variant="caption" tone="muted">
          {formatDayShort(new Date(w.startedAt))}
        </Text>
      </View>
      <View style={styles.metaRow}>
        <Text variant="caption" tone="muted">
          {formatDurationShort(w.durationS)} · {w.setCount} {w.setCount === 1 ? 'Satz' : 'Sätze'}
        </Text>
        {w.hrAvg !== null ? (
          <View style={styles.pulse}>
            <Icon name="heart" size={11} color={colors.danger} />
            <Text variant="caption" tone="muted">
              Ø {Math.round(w.hrAvg)} bpm
            </Text>
          </View>
        ) : null}
      </View>
    </Card>
  );
}

/** Schlaf letzte Nacht, Ruhepuls und HRV im Wochenschnitt – nebeneinander, ohne Bewertung. */
function RecoveryCard({ d, onEdit }: { d: TodayData; onEdit: () => void }) {
  const items = [
    { label: 'Schlaf', value: d.sleepMinutes !== null ? `${formatSleep(d.sleepMinutes)} h` : null, hint: 'letzte Nacht' },
    { label: 'Ruhepuls', value: d.restingHr7 !== null ? `${Math.round(d.restingHr7)} /min` : null, hint: 'Ø 7 Tage' },
    { label: 'HRV', value: d.hrv7 !== null ? `${Math.round(d.hrv7)} ms` : null, hint: 'Ø 7 Tage' },
  ];
  if (items.every((it) => it.value === null)) {
    return (
      <Card
        label={CARD_META.recovery.label}
        icon="heart"
        area="progress"
        onPress={() => router.push('/einstellungen/apple-health')}
        onLongPress={onEdit}>
        <Text variant="callout" tone="muted">
          Kommt aus Apple Health und deiner Watch – noch keine Werte da.
        </Text>
      </Card>
    );
  }
  return (
    <Card label={CARD_META.recovery.label} icon="heart" area="progress" onPress={() => router.push('/fortschritt')} onLongPress={onEdit}>
      <View style={styles.triple}>
        {items.map((it, i) => (
          <Fragment key={it.label}>
            {i > 0 ? <View style={styles.tripleDivider} /> : null}
            <View style={styles.tripleItem}>
              <Text variant="caption" tone="muted">
                {it.label}
              </Text>
              <Text variant="headline" tone={it.value ? 'default' : 'faint'} style={styles.tabular}>
                {it.value ?? '–'}
              </Text>
              <Text variant="caption" tone="faint">
                {it.hint}
              </Text>
            </View>
          </Fragment>
        ))}
      </View>
    </Card>
  );
}
