import { useEffect, useRef, useState } from 'react';
import { StyleSheet, View, type LayoutChangeEvent } from 'react-native';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import Animated, { useAnimatedStyle, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';

import { haptic } from '@/lib/haptics';
import { colors, radius } from '@/theme/tokens';

type Props = {
  value: number;
  min: number;
  max: number;
  step: number;
  onChange: (value: number) => void;
  /** Empfohlener Wert: Strich auf der Leiste, der Knopf rastet dort magnetisch ein. */
  mark?: number;
  accessibilityLabel: string;
  /** Für VoiceOver, z. B. „180 g“. */
  format: (value: number) => string;
};

const THUMB = 26;
const HEIGHT = 40;
/** Magnetzone um den empfohlenen Wert, in Punkten. */
const MAGNET = 12;

/**
 * Regler mit nativer Pan-Geste:
 * - Waagerecht ziehen gehört dem Regler, senkrecht scrollt die Seite (kein Mitwackeln).
 * - Feiner Tick pro Schritt, spürbares Einrasten am empfohlenen Wert (Magnet).
 * - Der Knopf folgt dem Finger direkt; Werte gehen höchstens einmal pro Frame nach außen.
 * Werte außerhalb des Bereichs bleiben erlaubt – der Knopf sitzt dann am Rand.
 */
export function Slider({ value, min, max, step, onChange, mark, accessibilityLabel, format }: Props) {
  const [width, setWidth] = useState(0);
  const [active, setActive] = useState(false);
  const x = useSharedValue(0);
  const scale = useSharedValue(1);
  const drag = useRef({ active: false, current: value, sent: value, snapped: false, frame: 0 });
  const placed = useRef(false);

  const span = Math.max(1, max - min);
  const usable = Math.max(1, width - THUMB);
  const posOf = (v: number) => THUMB / 2 + ((Math.min(max, Math.max(min, v)) - min) / span) * usable;
  const clampX = (px: number) => Math.min(THUMB / 2 + usable, Math.max(THUMB / 2, px));
  const valueAt = (px: number) => Math.round((min + ((clampX(px) - THUMB / 2) / usable) * span) / step) * step;

  // Von außen geänderte Werte (Eingabefeld, „Vorschlag“) übernehmen – nicht während des Ziehens.
  useEffect(() => {
    if (width === 0 || drag.current.active) return;
    if (!placed.current) {
      placed.current = true;
      x.set(posOf(value));
      return;
    }
    x.set(withTiming(posOf(value), { duration: 160 }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value, width, min, max]);

  const flush = () => {
    const d = drag.current;
    d.frame = 0;
    if (d.current !== d.sent) {
      d.sent = d.current;
      onChange(d.current);
    }
  };

  const follow = (fingerX: number) => {
    const d = drag.current;
    let px = clampX(fingerX);
    let v = valueAt(px);
    if (mark !== undefined && width > 0 && Math.abs(px - posOf(mark)) <= MAGNET) {
      px = posOf(mark);
      v = mark;
      if (!d.snapped) haptic.snap();
      d.snapped = true;
    } else {
      if (v !== d.current) haptic.tick();
      d.snapped = false;
    }
    x.set(px);
    d.current = v;
    if (!d.frame) d.frame = requestAnimationFrame(flush);
  };

  const pan = usePanGesture({
    runOnJS: true,
    // Erst nach kurzer waagerechter Bewegung aktiv; geht der Finger zuerst nach oben/unten, scrollt die Seite.
    activeOffsetX: [-4, 4],
    failOffsetY: [-12, 12],
    onActivate: (e) => {
      const d = drag.current;
      d.active = true;
      d.current = value;
      d.sent = value;
      d.snapped = value === mark;
      setActive(true);
      scale.set(withSpring(1.12, { damping: 18, stiffness: 320 }));
      follow(e.x);
    },
    onUpdate: (e) => follow(e.x),
    onFinalize: () => {
      const d = drag.current;
      if (!d.active) return;
      d.active = false;
      if (d.frame) cancelAnimationFrame(d.frame);
      flush();
      setActive(false);
      scale.set(withSpring(1, { damping: 18, stiffness: 320 }));
      x.set(withTiming(posOf(d.current), { duration: 120 }));
    },
  });

  const nudge = (dir: 1 | -1) => onChange(Math.min(max, Math.max(min, Math.round(value / step) * step + dir * step)));

  const thumbStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: x.value - THUMB / 2 }, { scale: scale.value }],
  }));
  const fillStyle = useAnimatedStyle(() => ({ width: x.value }));
  const onMark = mark !== undefined && value === mark;

  return (
    <GestureDetector gesture={pan}>
      <View
        onLayout={(e: LayoutChangeEvent) => setWidth(e.nativeEvent.layout.width)}
        accessible
        accessibilityRole="adjustable"
        accessibilityLabel={accessibilityLabel}
        accessibilityValue={{ text: format(value) }}
        accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
        onAccessibilityAction={(e) => nudge(e.nativeEvent.actionName === 'increment' ? 1 : -1)}
        style={styles.root}>
        <View pointerEvents="none" style={styles.track}>
          <Animated.View style={[styles.fill, active && styles.fillActive, fillStyle]} />
        </View>
        {mark !== undefined && width > 0 ? (
          <View pointerEvents="none" style={[styles.mark, onMark && styles.markOn, { left: posOf(mark) - 1 }]} />
        ) : null}
        {width > 0 ? <Animated.View pointerEvents="none" style={[styles.thumb, thumbStyle]} /> : null}
      </View>
    </GestureDetector>
  );
}

const styles = StyleSheet.create({
  root: { height: HEIGHT, justifyContent: 'center', userSelect: 'none' },
  track: { height: 4, borderRadius: radius.pill, backgroundColor: colors.track, overflow: 'hidden' },
  fill: { height: 4, borderRadius: radius.pill, backgroundColor: 'rgba(255, 255, 255, 0.38)' },
  fillActive: { backgroundColor: 'rgba(255, 255, 255, 0.6)' },
  mark: {
    position: 'absolute',
    width: 2,
    height: 12,
    top: (HEIGHT - 12) / 2,
    borderRadius: 1,
    backgroundColor: 'rgba(255, 255, 255, 0.45)',
  },
  markOn: { backgroundColor: colors.accent },
  thumb: {
    position: 'absolute',
    left: 0,
    top: (HEIGHT - THUMB) / 2,
    width: THUMB,
    height: THUMB,
    borderRadius: THUMB / 2,
    backgroundColor: colors.text,
    shadowColor: '#000',
    shadowOpacity: 0.3,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 1 },
    elevation: 2,
  },
});
