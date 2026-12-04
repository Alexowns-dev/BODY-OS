import { useEffect, useRef, useState } from 'react';
import { StyleSheet, View, type GestureResponderEvent, type LayoutChangeEvent } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';

import { haptic } from '@/lib/haptics';
import { colors, radius } from '@/theme/tokens';

type Props = {
  value: number;
  min: number;
  max: number;
  step: number;
  onChange: (value: number) => void;
  /** Empfohlener Wert: feine Markierung; liegt der Knopf beim Loslassen nah dran, rastet er dort ein. */
  mark?: number;
  accessibilityLabel: string;
  /** Für VoiceOver, z. B. „180 g“. */
  format: (value: number) => string;
  /** Meldet Beginn/Ende des Ziehens – z. B. um das Scrollen solange anzuhalten. */
  onDragChange?: (dragging: boolean) => void;
};

const THUMB = 24;
const HEIGHT = 36;
/** Einrastbereich beim Loslassen, Anteil der Reglerbreite. */
const SNAP = 0.02;

/**
 * Schlanker Regler ohne Zusatzbibliothek (Responder-System, läuft auch im Web).
 * Der Knopf folgt dem Finger direkt (Reanimated), Werte gehen höchstens einmal pro Frame
 * nach außen – so bleibt das Ziehen flüssig, auch wenn der Bildschirm viel neu berechnet.
 * Werte außerhalb des Bereichs bleiben erlaubt – der Knopf sitzt dann am Rand.
 */
export function Slider({ value, min, max, step, onChange, mark, accessibilityLabel, format, onDragChange }: Props) {
  const [width, setWidth] = useState(0);
  const x = useSharedValue(0);
  const drag = useRef({ active: false, origin: 0, sent: value, pending: null as number | null, frame: 0 });

  const span = Math.max(1, max - min);
  const usable = Math.max(1, width - THUMB);
  const posOf = (v: number) => THUMB / 2 + ((Math.min(max, Math.max(min, v)) - min) / span) * usable;
  const clampX = (px: number) => Math.min(THUMB / 2 + usable, Math.max(THUMB / 2, px));
  const valueAt = (px: number) => {
    const raw = min + ((clampX(px) - THUMB / 2) / usable) * span;
    return Math.round(raw / step) * step;
  };

  // Von außen geänderte Werte (Eingabefeld, „Vorschlag“) weich übernehmen – nicht während des Ziehens.
  const placed = useRef(false);
  useEffect(() => {
    if (width === 0 || drag.current.active) return;
    // Erste Position sofort setzen, danach weich gleiten.
    if (!placed.current) {
      placed.current = true;
      x.set(posOf(value));
      return;
    }
    x.set(withTiming(posOf(value), { duration: 160 }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value, width, min, max]);

  const send = (v: number) => {
    const d = drag.current;
    if (v === d.sent) return;
    d.pending = v;
    if (d.frame) return;
    d.frame = requestAnimationFrame(() => {
      d.frame = 0;
      if (d.pending !== null && d.pending !== d.sent) {
        d.sent = d.pending;
        onChange(d.pending);
      }
      d.pending = null;
    });
  };

  const move = (e: GestureResponderEvent) => {
    const px = clampX(e.nativeEvent.pageX - drag.current.origin);
    x.set(px);
    send(valueAt(px));
  };

  const end = () => {
    const d = drag.current;
    if (!d.active) return;
    d.active = false;
    if (d.frame) cancelAnimationFrame(d.frame);
    d.frame = 0;
    let final = valueAt(x.get());
    if (mark !== undefined && Math.abs(final - mark) <= span * SNAP) {
      final = mark;
      haptic.select();
    }
    d.pending = null;
    if (final !== d.sent) {
      d.sent = final;
      onChange(final);
    }
    x.set(withTiming(posOf(final), { duration: 120 }));
    onDragChange?.(false);
  };

  const nudge = (dir: 1 | -1) => onChange(Math.min(max, Math.max(min, Math.round(value / step) * step + dir * step)));

  const thumbStyle = useAnimatedStyle(() => ({ transform: [{ translateX: x.value - THUMB / 2 }] }));
  const fillStyle = useAnimatedStyle(() => ({ width: x.value }));

  return (
    <View
      onLayout={(e: LayoutChangeEvent) => setWidth(e.nativeEvent.layout.width)}
      onStartShouldSetResponder={() => true}
      onMoveShouldSetResponder={() => true}
      onResponderTerminationRequest={() => false}
      onResponderGrant={(e) => {
        const d = drag.current;
        d.active = true;
        d.sent = value;
        d.origin = e.nativeEvent.pageX - e.nativeEvent.locationX;
        onDragChange?.(true);
        move(e);
      }}
      onResponderMove={move}
      onResponderRelease={end}
      onResponderTerminate={end}
      accessible
      accessibilityRole="adjustable"
      accessibilityLabel={accessibilityLabel}
      accessibilityValue={{ text: format(value) }}
      accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
      onAccessibilityAction={(e) => nudge(e.nativeEvent.actionName === 'increment' ? 1 : -1)}
      style={styles.root}>
      <View pointerEvents="none" style={styles.track}>
        <Animated.View style={[styles.fill, fillStyle]} />
      </View>
      {mark !== undefined && width > 0 ? (
        <View pointerEvents="none" style={[styles.mark, { left: posOf(mark) - 1 }]} />
      ) : null}
      {width > 0 ? <Animated.View pointerEvents="none" style={[styles.thumb, thumbStyle]} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { height: HEIGHT, justifyContent: 'center', userSelect: 'none' },
  track: { height: 4, borderRadius: radius.pill, backgroundColor: colors.track, overflow: 'hidden' },
  fill: { height: 4, borderRadius: radius.pill, backgroundColor: 'rgba(255, 255, 255, 0.42)' },
  mark: {
    position: 'absolute',
    width: 2,
    height: 10,
    top: (HEIGHT - 10) / 2,
    borderRadius: 1,
    backgroundColor: 'rgba(255, 255, 255, 0.55)',
  },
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
