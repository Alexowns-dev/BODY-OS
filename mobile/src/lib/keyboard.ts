import { useEffect, useRef } from 'react';
import { Dimensions, Keyboard, Platform } from 'react-native';
import { Easing, useSharedValue, withTiming } from 'react-native-reanimated';

/**
 * Wie weit die Tastatur unten in den Bildschirm ragt (animiert, im Takt der Tastatur).
 * Eigene Messung statt KeyboardAvoidingView: Im iOS-Modal ist das Blatt nach unten versetzt, dort rechnet
 * KeyboardAvoidingView zu wenig ein. Das Blatt reicht bis zum unteren Rand – die Überdeckung ist also
 * Fensterhöhe minus Tastatur-Oberkante. `onShow` läuft, sobald die Tastatur steht (z. B. um ans Ende zu scrollen).
 */
export function useKeyboardInset(onShow?: () => void) {
  return useKeyboard(onShow).inset;
}

/** Wie `useKeyboardInset`, dazu `target`: die Höhe, auf die die Tastatur gerade fährt (0 = keine). */
export function useKeyboard(onShow?: () => void) {
  const inset = useSharedValue(0);
  const target = useSharedValue(0);
  const onShowRef = useRef(onShow);
  useEffect(() => {
    onShowRef.current = onShow;
  });
  useEffect(() => {
    if (Platform.OS !== 'ios') return; // Android verkleinert das Fenster selbst.
    const move = (screenY: number, duration: number) => {
      const h = Math.max(0, Dimensions.get('window').height - screenY);
      target.value = h;
      inset.value = withTiming(h, { duration: duration || 250, easing: Easing.bezier(0.17, 0.59, 0.4, 0.77) });
    };
    const subs = [
      Keyboard.addListener('keyboardWillChangeFrame', (e) => move(e.endCoordinates.screenY, e.duration)),
      Keyboard.addListener('keyboardWillHide', (e) => move(Dimensions.get('window').height, e.duration)),
      Keyboard.addListener('keyboardDidShow', () => onShowRef.current?.()),
    ];
    return () => subs.forEach((s) => s.remove());
  }, [inset, target]);
  return { inset, target };
}
