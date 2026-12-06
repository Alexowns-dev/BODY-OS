import { router } from 'expo-router';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import Animated, { FadeIn, FadeOut, useAnimatedStyle, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';

import { CoachMark, Icon, Text } from '@/components/ui';
import { hiddenCards, moveCard, type HomeCard } from '@/domain/home-cards';
import { haptic } from '@/lib/haptics';
import { areas, colors, motion, radius, space } from '@/theme/tokens';

import { CARD_META } from './card-meta';

const ROW = 62;
const GAP = space.sm;
const STEP = ROW + GAP;
const SPRING = { damping: 24, stiffness: 300, mass: 0.9 };

type Props = {
  cards: readonly HomeCard[];
  onChange: (cards: HomeCard[]) => void;
  onDone: () => void;
  /** true, solange eine Karte gezogen wird – die Seite darf dann nicht scrollen. */
  onDragging: (dragging: boolean) => void;
};

/**
 * „Heute“ anpassen: Karten halten und ziehen, mit ⊖ entfernen, unten wieder hinzufügen.
 * Gespeichert wird sofort; „Fertig“ schließt nur den Modus.
 */
export function HomeEditor({ cards, onChange, onDone, onDragging }: Props) {
  const hidden = hiddenCards(cards);
  return (
    <Animated.View entering={FadeIn.duration(motion.normal)} style={styles.root}>
      <View style={styles.head}>
        <View style={{ flex: 1, gap: 2 }}>
          <Text variant="headline">Karten anpassen</Text>
          <Text variant="caption" tone="muted">
            Halten und ziehen zum Verschieben.
          </Text>
        </View>
        <Pressable
          accessibilityRole="button"
          onPress={() => {
            haptic.success();
            onDone();
          }}
          hitSlop={8}
          style={({ pressed }) => [styles.done, pressed && { opacity: 0.75 }]}>
          <Text variant="callout" style={styles.doneLabel}>
            Fertig
          </Text>
        </Pressable>
      </View>

      {cards.length ? (
        <SortableList cards={cards} onChange={onChange} onDragging={onDragging} />
      ) : (
        <View style={styles.empty}>
          <Text variant="callout" tone="muted" align="center">
            Keine Karten – oben bleiben deine Ringe. Unten kannst du Karten hinzufügen.
          </Text>
        </View>
      )}

      {hidden.length ? (
        <View style={{ gap: GAP }}>
          <Text variant="overline" tone="muted" style={styles.section}>
            Hinzufügen
          </Text>
          {hidden.map((id) => (
            <Animated.View key={id} entering={FadeIn.duration(motion.normal)} exiting={FadeOut.duration(motion.fast)}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`${CARD_META[id].label} hinzufügen`}
                onPress={() => {
                  haptic.select();
                  onChange([...cards, id]);
                }}
                style={({ pressed }) => [styles.row, styles.rowFlat, pressed && styles.rowPressed]}>
                <Icon name="addCircle" size={22} color={colors.accent} />
                <CardLabel id={id} />
              </Pressable>
            </Animated.View>
          ))}
        </View>
      ) : null}

      <Pressable
        accessibilityRole="button"
        onPress={() => {
          haptic.select();
          router.push('/ringe');
        }}
        style={({ pressed }) => [styles.ringsLink, pressed && { opacity: 0.6 }]}>
        <Icon name="rings" size={14} color={colors.textMuted} />
        <Text variant="callout" tone="muted">
          Ringe oben anpassen
        </Text>
        <Icon name="chevron" size={12} color={colors.textFaint} />
      </Pressable>
    </Animated.View>
  );
}

function CardLabel({ id }: { id: HomeCard }) {
  const meta = CARD_META[id];
  const tint = areas[meta.area];
  return (
    <>
      {meta.icon === 'coach' ? (
        <CoachMark size={28} />
      ) : (
        <View style={[styles.badge, { backgroundColor: tint.soft }]}>
          <Icon name={meta.icon} size={14} color={tint.color} />
        </View>
      )}
      <View style={{ flex: 1, gap: 1 }}>
        <Text variant="headline" numberOfLines={1}>
          {meta.label}
        </Text>
        <Text variant="caption" tone="muted" numberOfLines={1}>
          {meta.detail}
        </Text>
      </View>
    </>
  );
}

/**
 * Sortierbare Liste mit festen Zeilenhöhen: Die gezogene Zeile folgt dem Finger,
 * die anderen gleiten weich an ihren neuen Platz. Losgelassen wird die neue Reihenfolge gespeichert.
 */
function SortableList({
  cards,
  onChange,
  onDragging,
}: {
  cards: readonly HomeCard[];
  onChange: (cards: HomeCard[]) => void;
  onDragging: (dragging: boolean) => void;
}) {
  // Während des Ziehens eine eigene Reihenfolge, damit nicht bei jedem Platzwechsel gespeichert wird.
  const [draft, setDraft] = useState<HomeCard[] | null>(null);
  const [dragId, setDragId] = useState<HomeCard | null>(null);
  const draftRef = useRef<HomeCard[] | null>(null);
  const order = draft ?? [...cards];

  // Verschwindet die Liste mitten im Ziehen (z. B. Tab-Wechsel), darf die Seite nicht gesperrt bleiben.
  useEffect(() => () => onDragging(false), [onDragging]);

  const start = (id: HomeCard) => {
    draftRef.current = [...cards];
    setDraft(draftRef.current);
    setDragId(id);
    onDragging(true);
    haptic.impact();
  };
  const move = (id: HomeCard, target: number) => {
    const list = draftRef.current;
    if (!list) return;
    const from = list.indexOf(id);
    const to = Math.max(0, Math.min(list.length - 1, target));
    if (from < 0 || from === to) return;
    draftRef.current = moveCard(list, from, to);
    setDraft(draftRef.current);
    haptic.tick();
  };
  const end = () => {
    const list = draftRef.current;
    draftRef.current = null;
    // Erst speichern, dann den Entwurf verwerfen – so springt keine Zeile kurz an den alten Platz.
    if (list && list.join() !== cards.join()) onChange(list);
    setDragId(null);
    setDraft(null);
    onDragging(false);
  };
  const shift = (id: HomeCard, by: -1 | 1) => {
    const from = cards.indexOf(id);
    const to = from + by;
    if (from < 0 || to < 0 || to >= cards.length) return;
    haptic.select();
    onChange(moveCard(cards, from, to));
  };

  return (
    <View style={{ height: order.length * STEP - GAP }}>
      {order.map((id, index) => (
        <SortableRow
          key={id}
          id={id}
          index={index}
          count={order.length}
          dragging={dragId === id}
          onStart={start}
          onMove={move}
          onEnd={end}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`${CARD_META[id].label} entfernen`}
            hitSlop={10}
            onPress={() => {
              haptic.select();
              onChange(cards.filter((c) => c !== id));
            }}>
            <Icon name="removeCircle" size={22} color={colors.danger} />
          </Pressable>
          <View
            style={styles.rowBody}
            accessible
            accessibilityLabel={`${CARD_META[id].label}, Position ${index + 1} von ${order.length}`}
            accessibilityHint="Halten und ziehen zum Verschieben"
            accessibilityActions={[
              { name: 'up', label: 'Nach oben' },
              { name: 'down', label: 'Nach unten' },
            ]}
            onAccessibilityAction={(e) => shift(id, e.nativeEvent.actionName === 'up' ? -1 : 1)}>
            <CardLabel id={id} />
          </View>
          <Icon name="drag" size={18} color={colors.textFaint} />
        </SortableRow>
      ))}
    </View>
  );
}

function SortableRow({
  id,
  index,
  count,
  dragging,
  onStart,
  onMove,
  onEnd,
  children,
}: {
  id: HomeCard;
  index: number;
  count: number;
  dragging: boolean;
  onStart: (id: HomeCard) => void;
  onMove: (id: HomeCard, target: number) => void;
  onEnd: () => void;
  children: ReactNode;
}) {
  const top = useSharedValue(index * STEP);
  const lift = useSharedValue(0);
  const origin = useRef(0);
  const active = useRef(false);

  // Nicht gezogene Zeilen (und die gezogene nach dem Loslassen) gleiten an ihren Platz.
  useEffect(() => {
    if (!dragging) top.set(withSpring(index * STEP, SPRING));
  }, [index, dragging, top]);

  const pan = usePanGesture({
    runOnJS: true,
    // Erst nach kurzem Halten – ein normaler Wisch scrollt weiter die Seite.
    activateAfterLongPress: 180,
    onActivate: () => {
      active.current = true;
      origin.current = top.get();
      lift.set(withTiming(1, { duration: motion.fast }));
      onStart(id);
    },
    onUpdate: (e) => {
      if (!active.current) return;
      const y = Math.max(-STEP / 3, Math.min((count - 1) * STEP + STEP / 3, origin.current + e.translationY));
      top.set(y);
      onMove(id, Math.round(y / STEP));
    },
    onFinalize: () => {
      lift.set(withTiming(0, { duration: motion.normal }));
      if (!active.current) return;
      active.current = false;
      onEnd();
    },
  });

  const style = useAnimatedStyle(() => ({
    top: top.value,
    zIndex: lift.value > 0 ? 10 : 0,
    transform: [{ scale: 1 + lift.value * 0.025 }],
    shadowOpacity: lift.value * 0.35,
  }));

  return (
    <GestureDetector gesture={pan}>
      <Animated.View
        entering={FadeIn.duration(motion.normal)}
        exiting={FadeOut.duration(motion.fast)}
        style={[styles.row, styles.rowAbs, dragging && styles.rowLifted, style]}>
        {children}
      </Animated.View>
    </GestureDetector>
  );
}

const styles = StyleSheet.create({
  root: { gap: space.md },
  head: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingHorizontal: space.xs },
  done: {
    height: 34,
    paddingHorizontal: space.lg,
    borderRadius: radius.pill,
    backgroundColor: colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  doneLabel: { color: colors.onAccent, fontWeight: '600' },
  empty: { paddingVertical: space.lg, paddingHorizontal: space.lg },
  section: { marginHorizontal: space.md, marginTop: space.sm },
  row: {
    height: ROW,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingHorizontal: space.md,
    backgroundColor: colors.glass,
    borderRadius: radius.card - 4,
    borderCurve: 'continuous',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.glassBorder,
    borderTopColor: colors.glassEdge,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 8 },
    shadowRadius: 16,
    shadowOpacity: 0,
  },
  rowAbs: { position: 'absolute', left: 0, right: 0 },
  rowLifted: { backgroundColor: colors.surface2, borderColor: colors.glassEdge },
  rowFlat: { backgroundColor: 'transparent', borderStyle: 'dashed', borderColor: colors.separator, borderTopColor: colors.separator },
  rowPressed: { backgroundColor: colors.glass },
  rowBody: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: space.md },
  badge: { width: 28, height: 28, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  ringsLink: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingVertical: space.sm },
});
