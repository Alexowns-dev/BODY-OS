import { useState, type ReactNode } from 'react';
import { Pressable, type PressableProps, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';

import { motion } from '@/theme/tokens';

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

type Props = Omit<PressableProps, 'style' | 'children'> & {
  style?: StyleProp<ViewStyle>;
  /** Stil nur während des Drückens (z. B. etwas hellerer Hintergrund). */
  pressedStyle?: StyleProp<ViewStyle>;
  /** Wie stark das Element beim Drücken schrumpft (1 = gar nicht). */
  scaleTo?: number;
  children: ReactNode;
};

/**
 * Antippbare Fläche mit kurzem, federndem Schrumpfen – fühlt sich nativ an
 * und läuft auf dem UI-Thread (kein Ruckeln, auch wenn JS beschäftigt ist).
 */
export function PressableScale({
  style,
  pressedStyle,
  scaleTo = motion.pressScale,
  children,
  onPressIn,
  onPressOut,
  ...rest
}: Props) {
  const scale = useSharedValue(1);
  const [pressed, setPressed] = useState(false);
  const animated = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));

  return (
    <AnimatedPressable
      {...rest}
      onPressIn={(e) => {
        setPressed(true);
        scale.set(withTiming(scaleTo, { duration: motion.fast }));
        onPressIn?.(e);
      }}
      onPressOut={(e) => {
        setPressed(false);
        scale.set(withSpring(1, motion.spring));
        onPressOut?.(e);
      }}
      style={[style, pressed && pressedStyle, animated]}>
      {children}
    </AnimatedPressable>
  );
}
