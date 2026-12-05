import { useEffect } from 'react';
import { View, type StyleProp, type ViewStyle } from 'react-native';
import Animated, {
  FadeIn,
  FadeOut,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';

import { radius as radii, space } from '@/theme/tokens';

/**
 * Platzhalter beim Laden: sanft pulsierende Glasflächen in der Form des späteren Inhalts.
 * Erscheint erst nach 150 ms – lädt es schneller, sieht man ihn gar nicht (kein Flackern).
 */
export function Skeleton({ height, radius = radii.card, style }: { height: number; radius?: number; style?: StyleProp<ViewStyle> }) {
  const reduced = useReducedMotion();
  const pulse = useSharedValue(0.55);

  useEffect(() => {
    if (!reduced) pulse.set(withRepeat(withTiming(1, { duration: 900 }), -1, true));
  }, [reduced, pulse]);

  const animated = useAnimatedStyle(() => ({ opacity: pulse.value }));

  return (
    <Animated.View entering={FadeIn.delay(150).duration(250)} exiting={FadeOut.duration(150)} style={style}>
      <Animated.View style={[{ height, borderRadius: radius, backgroundColor: 'rgba(255, 255, 255, 0.045)' }, animated]} />
    </Animated.View>
  );
}

/** Mehrere Karten-Platzhalter untereinander, z. B. für einen ganzen Tab. */
export function SkeletonList({ heights }: { heights: number[] }) {
  return (
    <View style={{ gap: space.md }}>
      {heights.map((h, i) => (
        <Skeleton key={i} height={h} />
      ))}
    </View>
  );
}
