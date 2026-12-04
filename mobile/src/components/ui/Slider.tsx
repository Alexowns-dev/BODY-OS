import { useRef, useState } from 'react';
import { StyleSheet, View, type GestureResponderEvent, type LayoutChangeEvent } from 'react-native';

import { haptic } from '@/lib/haptics';
import { colors, radius } from '@/theme/tokens';

type Props = {
  value: number;
  min: number;
  max: number;
  step: number;
  onChange: (value: number) => void;
  /** Empfohlener Wert: feine Markierung, der Regler rastet dort leicht ein. */
  mark?: number;
  color: string;
  accessibilityLabel: string;
  /** Für VoiceOver, z. B. „180 g“. */
  format: (value: number) => string;
};

const THUMB = 26;
const SNAP = 0.025;

/**
 * Schlanker Regler ohne Zusatzbibliothek (Responder-System, läuft auch im Web).
 * Werte außerhalb des Bereichs bleiben erlaubt – der Knopf sitzt dann einfach am Rand.
 */
export function Slider({ value, min, max, step, onChange, mark, color, accessibilityLabel, format }: Props) {
  const [width, setWidth] = useState(0);
  const [active, setActive] = useState(false);
  const origin = useRef(0);
  const snapped = useRef(false);

  const span = Math.max(1, max - min);
  const usable = Math.max(1, width - THUMB);
  const pos = (v: number) => THUMB / 2 + (Math.min(max, Math.max(min, v)) - min) / span * usable;

  const fromX = (x: number) => {
    const raw = min + Math.min(1, Math.max(0, (x - THUMB / 2) / usable)) * span;
    if (mark !== undefined && Math.abs(raw - mark) <= span * SNAP) {
      if (!snapped.current) haptic.select();
      snapped.current = true;
      return mark;
    }
    snapped.current = false;
    return Math.round(raw / step) * step;
  };

  const move = (e: GestureResponderEvent) => {
    const next = fromX(e.nativeEvent.pageX - origin.current);
    if (next !== value) onChange(next);
  };

  const nudge = (dir: 1 | -1) => onChange(Math.min(max, Math.max(min, Math.round(value / step) * step + dir * step)));

  return (
    <View
      onLayout={(e: LayoutChangeEvent) => setWidth(e.nativeEvent.layout.width)}
      onStartShouldSetResponder={() => true}
      onMoveShouldSetResponder={() => true}
      onResponderTerminationRequest={() => false}
      onResponderGrant={(e) => {
        origin.current = e.nativeEvent.pageX - e.nativeEvent.locationX;
        snapped.current = false;
        setActive(true);
        move(e);
      }}
      onResponderMove={move}
      onResponderRelease={() => setActive(false)}
      onResponderTerminate={() => setActive(false)}
      accessible
      accessibilityRole="adjustable"
      accessibilityLabel={accessibilityLabel}
      accessibilityValue={{ text: format(value) }}
      accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
      onAccessibilityAction={(e) => nudge(e.nativeEvent.actionName === 'increment' ? 1 : -1)}
      style={styles.root}>
      <View pointerEvents="none" style={styles.track}>
        <View style={[styles.fill, { width: Math.max(0, pos(value)), backgroundColor: color }]} />
      </View>
      {mark !== undefined && width > 0 ? (
        <View pointerEvents="none" style={[styles.mark, { left: pos(mark) - 1 }]} />
      ) : null}
      {width > 0 ? (
        <View
          pointerEvents="none"
          style={[styles.thumb, { left: pos(value) - THUMB / 2 }, active && { transform: [{ scale: 1.12 }] }]}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { height: 36, justifyContent: 'center' },
  track: { height: 6, borderRadius: radius.pill, backgroundColor: colors.track, overflow: 'hidden' },
  fill: { height: 6, borderRadius: radius.pill, opacity: 0.9 },
  mark: { position: 'absolute', width: 2, height: 14, top: 11, borderRadius: 1, backgroundColor: colors.textMuted },
  thumb: {
    position: 'absolute',
    top: (36 - THUMB) / 2,
    width: THUMB,
    height: THUMB,
    borderRadius: THUMB / 2,
    backgroundColor: colors.text,
    shadowColor: '#000',
    shadowOpacity: 0.35,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
    elevation: 3,
  },
});
